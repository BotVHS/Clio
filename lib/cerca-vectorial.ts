/**
 * Cerca per similitud d'embeddings (cosinus) sobre les taules del corpus. NOMÉS servidor.
 *
 * Els vectors es desen com a JSON (`embedding Json`). Dues estratègies:
 *
 *  1. pgvector disponible a PostgreSQL (extensió `vector`): el càlcul es fa a la
 *     BD (`embedding::text::vector <=> $q`), sense transferir cap vector.
 *     S'intenta `CREATE EXTENSION IF NOT EXISTS vector` un cop; si la imatge de
 *     PostgreSQL no la porta (p. ex. postgres:16-alpine), es passa a (2).
 *  2. Sense pgvector: els vectors (només id i vector, mai els textos) es
 *     carreguen un cop en memòria com a Float32Array i es reutilitzen mentre la
 *     taula no canviï (nombre de files i darrer `embeddingAt`).
 *
 * En tots dos casos es filtra pel MODEL d'embedding de la consulta i per la
 * dimensió: vectors de models diferents no són comparables.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";

export type TaulaVectorial = "Intervencio" | "PropostaResolucio" | "DocumentConeixement" | "PostSocial";

/** Filtres addicionals (columnes de la taula, sempre amb valors parametritzats) */
export interface FiltreVectorial {
  /** DocumentConeixement.tipus */
  tipus?: string;
  /** PostSocial.enBaseConeixement = true */
  nomesBaseConeixement?: boolean;
}

export interface ResultatVectorial {
  id: string;
  score: number;
}

const TAULES: Record<TaulaVectorial, Prisma.Sql> = {
  Intervencio: Prisma.sql`"Intervencio"`,
  PropostaResolucio: Prisma.sql`"PropostaResolucio"`,
  DocumentConeixement: Prisma.sql`"DocumentConeixement"`,
  PostSocial: Prisma.sql`"PostSocial"`,
};

let pgvector: Promise<boolean> | null = null;

/** Cert si l'extensió pgvector està (o es pot posar) en marxa. Es comprova un sol cop. */
export function pgvectorDisponible(): Promise<boolean> {
  if (!pgvector) {
    pgvector = (async () => {
      try {
        const r = await prisma.$queryRaw<Array<{ n: bigint }>>`SELECT count(*)::bigint AS n FROM pg_extension WHERE extname = 'vector'`;
        if (Number(r[0]?.n ?? 0) > 0) return true;
        await prisma.$executeRawUnsafe("CREATE EXTENSION IF NOT EXISTS vector");
        logger.info("[cerca-vectorial] extensió pgvector activada");
        return true;
      } catch {
        logger.info("[cerca-vectorial] pgvector no disponible: es fa servir la cache de vectors en memòria");
        return false;
      }
    })();
  }
  return pgvector;
}

function condicions(f: FiltreVectorial, model: string | null, dim: number): Prisma.Sql {
  const parts: Prisma.Sql[] = [Prisma.sql`"embeddingAt" IS NOT NULL`, Prisma.sql`jsonb_typeof("embedding") = 'array'`, Prisma.sql`jsonb_array_length("embedding") = ${dim}`];
  if (model) parts.push(Prisma.sql`("embeddingModel" = ${model} OR "embeddingModel" IS NULL)`);
  if (f.tipus) parts.push(Prisma.sql`"tipus"::text = ${f.tipus}`);
  if (f.nomesBaseConeixement) parts.push(Prisma.sql`"enBaseConeixement" = true`);
  return Prisma.join(parts, " AND ");
}

async function ambPgvector(taula: TaulaVectorial, q: number[], f: FiltreVectorial, model: string | null, limit: number): Promise<ResultatVectorial[]> {
  const vec = `[${q.join(",")}]`;
  const rows = await prisma.$queryRaw<Array<{ id: string; score: number }>>`
    SELECT id, (1 - (("embedding"::text)::vector <=> ${vec}::vector))::float8 AS score
    FROM ${TAULES[taula]}
    WHERE ${condicions(f, model, q.length)}
    ORDER BY ("embedding"::text)::vector <=> ${vec}::vector
    LIMIT ${limit}`;
  return rows.map((r) => ({ id: r.id, score: Number(r.score) }));
}

// ─── Cache en memòria ─────────────────────────────────────────────────────────

interface EntradaCache {
  clau: string;
  ids: string[];
  vectors: Float32Array[];
  normes: Float32Array;
  /** filtres per fila */
  tipus: Array<string | null>;
  base: boolean[];
}

/** Màxim de nombres en memòria per taula (~64 MB en float32) */
const MAX_FLOATS = 16_000_000;
const cache = new Map<string, EntradaCache>();

async function clauTaula(taula: TaulaVectorial, model: string | null, dim: number): Promise<string> {
  const r = await prisma.$queryRaw<Array<{ n: bigint; m: Date | null }>>`
    SELECT count(*)::bigint AS n, max("embeddingAt") AS m FROM ${TAULES[taula]} WHERE ${condicions({}, model, dim)}`;
  return `${Number(r[0]?.n ?? 0)}|${r[0]?.m?.toISOString() ?? ""}`;
}

async function carregar(taula: TaulaVectorial, model: string | null, dim: number): Promise<EntradaCache | null> {
  const ck = `${taula}|${model ?? ""}|${dim}`;
  const clau = await clauTaula(taula, model, dim);
  const actual = cache.get(ck);
  if (actual && actual.clau === clau) return actual;
  const [n] = clau.split("|").map(Number);
  if (n * dim > MAX_FLOATS) return null;
  const extra = taula === "DocumentConeixement" ? Prisma.sql`, "tipus"::text AS "tipus"` : taula === "PostSocial" ? Prisma.sql`, "enBaseConeixement"` : Prisma.empty;
  const rows = await prisma.$queryRaw<Array<{ id: string; embedding: number[]; tipus?: string | null; enBaseConeixement?: boolean }>>`
    SELECT id, "embedding" ${extra} FROM ${TAULES[taula]} WHERE ${condicions({}, model, dim)}`;
  const e: EntradaCache = { clau, ids: [], vectors: [], normes: new Float32Array(rows.length), tipus: [], base: [] };
  rows.forEach((r, i) => {
    const v = Float32Array.from(r.embedding);
    let s = 0;
    for (let k = 0; k < v.length; k++) s += v[k] * v[k];
    e.ids.push(r.id);
    e.vectors.push(v);
    e.normes[i] = Math.sqrt(s);
    e.tipus.push(r.tipus ?? null);
    e.base.push(!!r.enBaseConeixement);
  });
  cache.set(ck, e);
  return e;
}

function ambCache(e: EntradaCache, q: number[], f: FiltreVectorial, limit: number): ResultatVectorial[] {
  let nq = 0;
  for (const x of q) nq += x * x;
  nq = Math.sqrt(nq) || 1;
  const out: ResultatVectorial[] = [];
  for (let i = 0; i < e.ids.length; i++) {
    if (f.tipus && e.tipus[i] !== f.tipus) continue;
    if (f.nomesBaseConeixement && !e.base[i]) continue;
    const v = e.vectors[i];
    let dot = 0;
    for (let k = 0; k < v.length; k++) dot += v[k] * q[k];
    out.push({ id: e.ids[i], score: dot / ((e.normes[i] || 1) * nq) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

/**
 * Les `limit` files més semblants a `q` (cosinus, de més a menys), del mateix
 * model d'embedding (`model`; null = no filtra) i dimensió.
 */
export async function cercaVectorial(taula: TaulaVectorial, q: number[], opts: { limit: number; model?: string | null; filtre?: FiltreVectorial }): Promise<ResultatVectorial[]> {
  if (!q.length) return [];
  const model = opts.model ?? null;
  const filtre = opts.filtre ?? {};
  if (await pgvectorDisponible()) {
    try {
      return await ambPgvector(taula, q, filtre, model, opts.limit);
    } catch (err) {
      logger.warn({ err: err instanceof Error ? err.message : String(err), taula }, "[cerca-vectorial] pgvector ha fallat: es fa servir la cache");
    }
  }
  const e = await carregar(taula, model, q.length);
  if (e) return ambCache(e, q, filtre, opts.limit);
  // Taula massa gran per a la cache: lectura per trossos (només id i vector)
  const out: ResultatVectorial[] = [];
  let cursor = "";
  for (;;) {
    const rows = await prisma.$queryRaw<Array<{ id: string; embedding: number[]; tipus?: string | null; enBaseConeixement?: boolean }>>`
      SELECT id, "embedding" FROM ${TAULES[taula]} WHERE ${condicions(filtre, model, q.length)} AND id > ${cursor} ORDER BY id LIMIT 2000`;
    if (!rows.length) break;
    const parcial = ambCache(
      { clau: "", ids: rows.map((r) => r.id), vectors: rows.map((r) => Float32Array.from(r.embedding)), normes: Float32Array.from(rows.map((r) => Math.hypot(...r.embedding))), tipus: [], base: [] },
      q,
      {},
      opts.limit
    );
    out.push(...parcial);
    out.sort((a, b) => b.score - a.score).splice(opts.limit);
    cursor = rows[rows.length - 1].id;
  }
  return out;
}

/** Per als tests */
export function _reiniciarCercaVectorial(pg: boolean | null = null): void {
  cache.clear();
  pgvector = pg === null ? null : Promise.resolve(pg);
}
