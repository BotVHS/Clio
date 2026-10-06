/**
 * Motor de consulta del Cercador del Parlament. NOMÉS servidor.
 *
 * Permisos primer: les restriccions (àrees i àmbits d'òrgan/tipologia que el
 * membre pot veure, lib/parlament-cerca-core.ts restriccionsCerca) s'apliquen
 * com a filtre dins del motor de cerca, mai després; sense cap àrea permesa no
 * es fa cap consulta.
 *
 * Camins (de millor a pitjor):
 *  1. Meilisearch híbrid: text + vector userProvided (`hybrid.semanticRatio`).
 *  2. Meilisearch de text + reordenació amb els embeddings de ParlamentChunk
 *     (0,35 rànquing + 0,65 cosinus: mateixa fórmula que la Cerca IA de Clio).
 *  3. PostgreSQL: coincidència literal (ILIKE) i/o recorregut semàntic acotat.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { generateEmbedding } from "./embeddings";
import { cosineSimilarity } from "./vector-math";
import { TopK } from "./top-k";
import type { ParlamentAccess } from "./parlament-espai-access";
import {
  FACETES,
  esTipusChunk,
  extracte,
  filtreMeili,
  marca,
  puntuacioHibrida,
  puntuacioLiteral,
  restriccionsCerca,
  termesConsulta,
  wherePrisma,
  type FacetaValor,
  type FiltresCerca,
  type ModeCerca,
  type RespostaCerca,
  type RestriccioArea,
  type ResultatCerca,
  type TipusChunk,
} from "./parlament-cerca-core";
import { cercaMeili, meiliDisponible, type HitMeili } from "./parlament-cerca-meili";

const MIN_SEMANTIC = 0.3;
const MAX_ESCANEJATS = 60_000;

export interface ParamsCerca {
  q: string;
  mode: ModeCerca;
  filtres: FiltresCerca;
  /** Només iniciatives pròpies o seguides (i el contingut que les cita) */
  nomes?: "propies" | "seguides" | null;
  limit?: number;
  offset?: number;
}

/** Restriccions de permisos d'un membre per a la cerca. */
export async function restriccionsDe(access: Pick<ParlamentAccess, "espai" | "efectius">): Promise<RestriccioArea[]> {
  const espaiId = access.espai.id;
  const [organs, tips] = await Promise.all([
    prisma.parlamentOrgan.findMany({ where: { espaiId }, select: { codi: true, sigla: true } }),
    prisma.parlamentIniciativa.findMany({ where: { espaiId }, select: { tipologia: true }, distinct: ["tipologia"] }),
  ]);
  const claus = new Map<string, string[]>();
  for (const o of organs) claus.set(o.codi, Array.from(new Set([...(claus.get(o.codi) ?? []), o.sigla ?? ""].filter(Boolean))));
  return restriccionsCerca(access.efectius.permeses, access.efectius.ambits, (c) => claus.get(c) ?? [], tips.map((t) => t.tipologia));
}

function aResultat(h: {
  id: string; tipus: string; titol: string; text: string; data: Date | number | null; legislatura: string | null; organ: string | null; numTram: string | null;
  tipologia: string | null; grupCodi: string | null; diputatCodi: string | null; ruta: string | null; url: string | null; meta?: Record<string, unknown> | null;
  organNom?: string | null; grupNom?: string | null; orador?: string | null; pagina?: number | null; segons?: number | null;
}, ext: string, puntuacio: number, coincidencia: ResultatCerca["coincidencia"]): ResultatCerca {
  const m = h.meta ?? {};
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const data = h.data === null ? null : typeof h.data === "number" ? new Date(h.data * 1000) : h.data;
  return {
    id: h.id,
    tipus: (esTipusChunk(h.tipus) ? h.tipus : "INICIATIVA") as TipusChunk,
    titol: h.titol,
    extracte: ext,
    data: data ? data.toISOString() : null,
    legislatura: h.legislatura,
    organ: h.organ,
    organNom: h.organNom ?? str(m.organNom),
    numTram: h.numTram,
    tipologia: h.tipologia,
    grupCodi: h.grupCodi,
    grupNom: h.grupNom ?? str(m.grupNom),
    diputatCodi: h.diputatCodi,
    orador: h.orador ?? str(m.orador),
    ruta: h.ruta,
    url: h.url,
    pagina: h.pagina ?? num(m.pagina),
    segons: h.segons ?? num(m.segons),
    puntuacio: Math.round(puntuacio * 1000) / 1000,
    coincidencia,
  };
}

function facetesDeMeili(fd: Record<string, Record<string, number>>): Record<string, FacetaValor[]> {
  const out: Record<string, FacetaValor[]> = {};
  for (const f of FACETES) {
    out[f] = Object.entries(fd[f] ?? {})
      .map(([valor, n]) => ({ valor, n }))
      .sort((a, b) => b.n - a.n)
      .slice(0, 60);
  }
  return out;
}

function facetesDeResultats(rs: ResultatCerca[]): Record<string, FacetaValor[]> {
  const out: Record<string, FacetaValor[]> = {};
  for (const f of FACETES) {
    const m = new Map<string, number>();
    for (const r of rs) {
      const v = (r as unknown as Record<string, string | null>)[f];
      if (v) m.set(v, (m.get(v) ?? 0) + 1);
    }
    out[f] = Array.from(m.entries()).map(([valor, n]) => ({ valor, n })).sort((a, b) => b.n - a.n).slice(0, 60);
  }
  return out;
}

/** Noms llegibles dels valors de facetes (grups, diputats, òrgans). */
async function etiquetes(espaiId: string, facetes: Record<string, FacetaValor[]>): Promise<Record<string, Record<string, string>>> {
  const v = (k: string) => (facetes[k] ?? []).map((x) => x.valor);
  const [grups, dips, organs] = await Promise.all([
    v("grupCodi").length ? prisma.parlamentGrup.findMany({ where: { espaiId, codi: { in: v("grupCodi") } }, select: { codi: true, nom: true, sigles: true } }) : [],
    v("diputatCodi").length ? prisma.parlamentDiputat.findMany({ where: { espaiId, codi: { in: v("diputatCodi") } }, select: { codi: true, nomComplet: true } }) : [],
    v("organ").length ? prisma.parlamentOrgan.findMany({ where: { espaiId, OR: [{ codi: { in: v("organ") } }, { sigla: { in: v("organ") } }] }, select: { codi: true, sigla: true, nom: true } }) : [],
  ]);
  const organ: Record<string, string> = {};
  for (const o of organs) {
    organ[o.codi] = o.nom;
    if (o.sigla) organ[o.sigla] = o.nom;
  }
  return {
    grupCodi: Object.fromEntries(grups.map((g) => [g.codi, g.sigles ?? g.nom])),
    diputatCodi: Object.fromEntries(dips.map((d) => [d.codi, d.nomComplet])),
    organ,
  };
}

async function numTramsDe(espaiId: string, nomes: ParamsCerca["nomes"]): Promise<string[] | null> {
  if (!nomes) return null;
  const rows = await prisma.parlamentIniciativa.findMany({
    where: { espaiId, ...(nomes === "propies" ? { propia: true } : { seguida: true }) },
    select: { numTram: true },
  });
  return rows.map((r) => r.numTram);
}

const SELECT_PG = {
  id: true, tipus: true, titol: true, text: true, data: true, legislatura: true, organ: true, numTram: true, tipologia: true,
  grupCodi: true, diputatCodi: true, ruta: true, url: true, meta: true,
} as const;
type FilaPg = Prisma.ParlamentChunkGetPayload<{ select: typeof SELECT_PG }>;
const metaDe = (r: FilaPg) => ({ ...r, meta: (r.meta as Record<string, unknown> | null) ?? null });

/** Cerca dins d'un espai amb els permisos del membre. */
export async function cercaParlament(access: Pick<ParlamentAccess, "espai" | "efectius">, p: ParamsCerca): Promise<RespostaCerca> {
  const t0 = Date.now();
  const espaiId = access.espai.id;
  const q = p.q.trim().slice(0, 500);
  const limit = Math.min(Math.max(p.limit ?? 30, 1), 100);
  const offset = Math.max(p.offset ?? 0, 0);
  const avisos: string[] = [];
  const buida = (motor: RespostaCerca["motor"], modeEfectiu: ModeCerca): RespostaCerca => ({
    q, mode: p.mode, modeEfectiu, motor, total: 0, resultats: [], facetes: {}, durada: Date.now() - t0, avisos, etiquetes: {},
  });

  const restriccions = await restriccionsDe(access);
  const filtres: FiltresCerca = { ...p.filtres, numTrams: (await numTramsDe(espaiId, p.nomes)) ?? p.filtres.numTrams ?? null };
  const filtre = filtreMeili(espaiId, restriccions, filtres);
  const where = wherePrisma(espaiId, restriccions, filtres) as Prisma.ParlamentChunkWhereInput | null;
  if (!filtre || !where) {
    avisos.push("El teu rol no permet veure cap contingut cercable d'aquest espai.");
    return buida("postgres", p.mode);
  }
  const termes = termesConsulta(q);

  // Embedding de la consulta (no per al mode text ni sense consulta)
  let qEmb: number[] | null = null;
  if (q && p.mode !== "text") {
    try {
      qEmb = await generateEmbedding(q);
    } catch (err) {
      logger.warn({ err: String(err) }, "[parlament-cerca] Sense embedding de la consulta");
      avisos.push("El servei d'embeddings no respon: s'ha fet una cerca només de text.");
    }
  }
  const modeEfectiu: ModeCerca = qEmb ? p.mode : "text";

  // ── 1-2) Meilisearch ────────────────────────────────────────────────────
  if (await meiliDisponible()) {
    try {
      const sort = q ? undefined : ["data:desc"];
      const r = await cercaMeili(q, {
        filter: filtre,
        limit: qEmb && modeEfectiu !== "text" ? Math.max(limit + offset, 100) : limit,
        offset: qEmb && modeEfectiu !== "text" ? 0 : offset,
        vector: qEmb,
        semanticRatio: modeEfectiu === "semantic" ? 1 : 0.6,
        facets: [...FACETES],
        sort,
      });
      let hits: Array<{ h: HitMeili; score: number; coinc: ResultatCerca["coincidencia"] }>;
      let motor: RespostaCerca["motor"] = "meilisearch";
      if (qEmb && !r.hibrida && modeEfectiu !== "text") {
        // 2) Reordenació amb els embeddings desats (com la Cerca IA)
        motor = "meilisearch+rerank";
        const embs = await prisma.parlamentChunk.findMany({ where: { id: { in: r.hits.map((h) => h.id) }, espaiId }, select: { id: true, embedding: true } });
        const perId = new Map(embs.map((e) => [e.id, Array.isArray(e.embedding) ? (e.embedding as number[]) : null]));
        hits = r.hits.map((h, i) => {
          const v = perId.get(h.id);
          const sem = v ? cosineSimilarity(qEmb!, v) : null;
          return { h, score: modeEfectiu === "semantic" ? sem ?? 0 : puntuacioHibrida(i, r.hits.length, sem), coinc: sem !== null && sem >= MIN_SEMANTIC ? "ambdues" : "text" };
        });
        hits.sort((a, b) => b.score - a.score);
        hits = hits.slice(offset, offset + limit);
      } else {
        const base = qEmb && modeEfectiu !== "text" ? r.hits.slice(offset, offset + limit) : r.hits;
        hits = base.map((h, i) => ({
          h,
          score: h._rankingScore ?? 1 - i / Math.max(base.length, 1),
          coinc: r.hibrida ? (puntuacioLiteral(`${h.titol} ${h.text}`, termes, q) > 0 ? "ambdues" : "semantica") : "text",
        }));
      }
      const resultats = hits.map(({ h, score, coinc }) => {
        const fm = h._formatted?.text;
        const ext = fm && fm.includes("\u0001") ? fm : extracte(h.text, termes);
        return aResultat({ ...h, data: h.data }, ext, score, coinc);
      });
      const facetes = facetesDeMeili(r.facetes);
      return { q, mode: p.mode, modeEfectiu, motor, total: r.total, resultats, facetes, durada: Date.now() - t0, avisos, etiquetes: await etiquetes(espaiId, facetes) };
    } catch (err) {
      logger.warn({ err: String(err) }, "[parlament-cerca] Meilisearch ha fallat: es cerca a PostgreSQL");
      avisos.push("L'índex de cerca no està disponible: resultats de la base de dades.");
    }
  } else {
    avisos.push("L'índex de cerca no està disponible: resultats de la base de dades.");
  }

  // ── 3) PostgreSQL ───────────────────────────────────────────────────────
  const literal = new Map<string, number>();
  const files = new Map<string, FilaPg>();
  if (modeEfectiu !== "semantic") {
    const or = termes.slice(0, 8).flatMap((t) => [{ text: { contains: t, mode: "insensitive" as const } }, { titol: { contains: t, mode: "insensitive" as const } }]);
    const rows = await prisma.parlamentChunk.findMany({
      where: { AND: [where, ...(or.length ? [{ OR: or }] : [])] },
      select: SELECT_PG,
      orderBy: { data: "desc" },
      take: 1500,
    });
    for (const r of rows) {
      const s = q ? puntuacioLiteral(`${r.titol} ${r.text}`, termes, q) : 0.5;
      if (s > 0) {
        literal.set(r.id, s);
        files.set(r.id, r);
      }
    }
  }
  const semantica = new Map<string, number>();
  if (qEmb) {
    const top = new TopK<string>(300);
    let cursor: string | undefined;
    let escanejats = 0;
    while (escanejats < MAX_ESCANEJATS) {
      const pag = await prisma.parlamentChunk.findMany({
        where: { AND: [where, { NOT: { embedding: { equals: Prisma.DbNull } } }] },
        select: { id: true, embedding: true },
        orderBy: { id: "asc" },
        take: 1000,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      if (!pag.length) break;
      for (const r of pag) if (Array.isArray(r.embedding)) top.push(cosineSimilarity(qEmb, r.embedding as number[]), r.id);
      escanejats += pag.length;
      cursor = pag[pag.length - 1].id;
      if (pag.length < 1000) break;
    }
    if (escanejats >= MAX_ESCANEJATS) avisos.push("Cerca semàntica parcial (índex massa gran sense Meilisearch).");
    for (const { score, item } of top.ordenats()) if (score >= MIN_SEMANTIC) semantica.set(item, score);
    const falten = Array.from(semantica.keys()).filter((id) => !files.has(id));
    if (falten.length) for (const r of await prisma.parlamentChunk.findMany({ where: { id: { in: falten } }, select: SELECT_PG })) files.set(r.id, r);
  }
  const tots = Array.from(files.values())
    .map((r) => {
      const lit = literal.get(r.id) ?? 0;
      const sem = semantica.get(r.id) ?? 0;
      const score = sem && lit ? Math.min(1, 0.65 * sem + 0.35 * lit + 0.1) : sem ? sem : lit * 0.85;
      const coinc: ResultatCerca["coincidencia"] = sem && lit ? "ambdues" : sem ? "semantica" : "text";
      return { r, score, coinc };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || (b.r.data?.getTime() ?? 0) - (a.r.data?.getTime() ?? 0));
  const resultats = tots.slice(offset, offset + limit).map(({ r, score, coinc }) => aResultat(metaDe(r), q ? extracte(r.text, termes) : marca(r.text.slice(0, 280), []), score, coinc));
  const facetes = facetesDeResultats(tots.map(({ r, score, coinc }) => aResultat(metaDe(r), "", score, coinc)));
  return { q, mode: p.mode, modeEfectiu, motor: "postgres", total: tots.length, resultats, facetes, durada: Date.now() - t0, avisos, etiquetes: await etiquetes(espaiId, facetes) };
}
