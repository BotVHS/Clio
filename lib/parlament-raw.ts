/**
 * Arxiu en brut de tot el que es descarrega de parlament.cat. NOMÉS servidor.
 *
 * Totes les peticions passen per la cua de lib/parlament-siap.ts (siapFetch),
 * que crida `arxivaResposta` amb una còpia de cada resposta correcta. Aquí:
 *  - es calcula la clau estable de la petició i el sha256 del contingut
 *    (lib/parlament-raw-core.ts);
 *  - si ja hi ha la mateixa petició amb el mateix contingut, només s'actualitza
 *    `vistAt`/`vegades` (no es dupliquen);
 *  - si no, es desa una fila nova: el cos comprimit (gzip) a la BD si és text
 *    petit, o a disc (DRIVE_ROOT_PATH/parlament-raw/<yyyy>/<mm>/<sha>.gz) si és
 *    gran o binari (PDF). El contingut idèntic (mateix sha) només s'escriu una vegada.
 *
 * Mai llança ni bloqueja la petició original: s'arxiva en segon pla amb pocs
 * treballadors (PARLAMENT_RAW_TREBALLADORS, 3) i una cua acotada (200 respostes;
 * les que no hi caben no s'arxiven). La compressió és asíncrona (no bloqueja
 * l'event loop amb PDFs grans).
 * Variables: PARLAMENT_RAW_DESACTIVAT, PARLAMENT_RAW_RETENCIO_DIES (0 = per
 * sempre), PARLAMENT_RAW_MAX_MB (80).
 */

import { gunzipSync, gzip as gzipCb } from "node:zlib";
import { promisify } from "node:util";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import {
  arxiuActiu,
  camiFitxer,
  clauObjecte,
  clauPeticio,
  decisioArxiu,
  diesRetencio,
  esIgnorable,
  fontDeUrl,
  midaMaxima,
  onDesar,
  peticioPerDesar,
  sha256,
  type FontRaw,
} from "./parlament-raw-core";

const gzip = promisify(gzipCb);

export interface PeticioArxiu {
  url: string;
  metode?: string;
  body?: string | null;
}

async function arrelDisc(): Promise<string> {
  const { join } = await import("node:path");
  return process.env.DRIVE_ROOT_PATH || join(process.cwd(), "storage");
}

async function escriuFitxer(rel: string, gz: Buffer): Promise<void> {
  const { join, dirname } = await import("node:path");
  const fs = await import("node:fs/promises");
  const abs = join(await arrelDisc(), rel);
  try {
    await fs.access(abs);
    return; // contingut idèntic ja escrit
  } catch {
    /* no hi és */
  }
  await fs.mkdir(dirname(abs), { recursive: true });
  const tmp = `${abs}.${process.pid}.tmp`;
  await fs.writeFile(tmp, gz);
  await fs.rename(tmp, abs);
}

async function llegeixFitxer(rel: string): Promise<Buffer> {
  const { join, normalize } = await import("node:path");
  const fs = await import("node:fs/promises");
  const n = normalize(rel);
  if (!n.startsWith("parlament-raw/") || n.includes("..")) throw new Error("Camí d'arxiu invàlid");
  return fs.readFile(join(await arrelDisc(), n));
}

// ─── Escriptura ──────────────────────────────────────────────────────────────

export interface CosArxiu extends PeticioArxiu {
  status: number;
  contentType: string | null;
  buf: Buffer;
}

/**
 * Desa (o marca com a vist) un contingut. Retorna l'id de la fila i si era nou.
 * Pot llançar (els cridadors de segon pla l'embolcallen).
 */
export async function arxivaCos(c: CosArxiu): Promise<{ id: string; nou: boolean; sha: string }> {
  const metode = (c.metode ?? "GET").toUpperCase();
  const urlClau = clauPeticio(metode, c.url, c.body);
  const sha = sha256(c.buf);
  // Dues respostes idèntiques simultànies (mateixa petició i contingut): la segona
  // espera la primera i es compta com a vista, sense topar amb l'índex únic.
  const clauVol = `${urlClau}|${sha}`;
  const enVol = arxiusEnVol.get(clauVol);
  if (enVol) {
    const r = await enVol.catch(() => null);
    if (r) {
      await prisma.parlamentFontRaw.update({ where: { id: r.id }, data: { vistAt: new Date(), vegades: { increment: 1 }, status: c.status } }).catch(() => null);
      return { id: r.id, nou: false, sha };
    }
  }
  const p = arxivaCosNou(c, metode, urlClau, sha);
  arxiusEnVol.set(clauVol, p);
  try {
    return await p;
  } finally {
    if (arxiusEnVol.get(clauVol) === p) arxiusEnVol.delete(clauVol);
  }
}

/** Arxius en curs per (urlClau, sha256) dins d'aquest procés. */
const arxiusEnVol = new Map<string, Promise<{ id: string; nou: boolean; sha: string }>>();

async function arxivaCosNou(c: CosArxiu, metode: string, urlClau: string, sha: string): Promise<{ id: string; nou: boolean; sha: string }> {
  const ara = new Date();

  const [mateixa, ambCos] = await Promise.all([
    prisma.parlamentFontRaw.findUnique({ where: { urlClau_sha256: { urlClau, sha256: sha } }, select: { id: true } }),
    prisma.parlamentFontRaw.findFirst({ where: { sha256: sha, OR: [{ cos: { not: null } }, { fitxer: { not: null } }] }, select: { id: true, fitxer: true } }),
  ]);
  const d = decisioArxiu(mateixa, !!ambCos);
  if (d.accio === "VIST") {
    await prisma.parlamentFontRaw.update({ where: { id: d.id }, data: { vistAt: ara, vegades: { increment: 1 }, status: c.status } });
    return { id: d.id, nou: false, sha };
  }

  let cos: Buffer | null = null;
  let fitxer: string | null = null;
  if (d.reutilitzaCos && ambCos?.fitxer) {
    fitxer = ambCos.fitxer;
  } else if (!d.reutilitzaCos) {
    const gz = await gzip(c.buf);
    if (onDesar(c.contentType, c.buf.length) === "db") cos = gz;
    else {
      fitxer = camiFitxer(sha, ara);
      await escriuFitxer(fitxer, gz);
    }
  }
  // Si reutilitza un cos desat a la BD d'una altra fila, no el copia (es llegeix per sha)
  // createMany + skipDuplicates: si una altra instància l'ha desat alhora, no hi ha
  // error (ni línia «Unique constraint failed» al registre de Prisma).
  const { count } = await prisma.parlamentFontRaw.createMany({
    data: [
      {
        url: c.url.slice(0, 4000),
        urlClau,
        metode,
        peticio: peticioPerDesar(c.body),
        font: fontDeUrl(c.url),
        clau: clauObjecte(c.url, c.body),
        status: c.status,
        contentType: c.contentType?.slice(0, 200) ?? null,
        sha256: sha,
        mida: c.buf.length,
        cos,
        fitxer,
        fetchedAt: ara,
        vistAt: ara,
      },
    ],
    skipDuplicates: true,
  });
  const row = await prisma.parlamentFontRaw.findUnique({ where: { urlClau_sha256: { urlClau, sha256: sha } }, select: { id: true } });
  if (!row) throw new Error("No s'ha pogut arxivar la resposta");
  return { id: row.id, nou: count > 0, sha };
}

// Cua acotada amb pocs treballadors. Dues respostes idèntiques simultànies no
// es dupliquen (vegeu arxivaCos).
const feines: Array<() => Promise<void>> = [];
let pendents = 0;
let actius = 0;
const MAX_PENDENTS = 200;
const MAX_BYTES_PENDENTS = 256 * 1024 * 1024;
let bytesPendents = 0;
let darreraPurga = 0;
/** Promeses de les feines encara no acabades (esperaArxiu espera les d'abans de la crida) */
const enCurs = new Set<Promise<void>>();

function treballadors(): number {
  const n = parseInt(process.env.PARLAMENT_RAW_TREBALLADORS ?? "", 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 16) : 3;
}

function bombaArxiu(): void {
  while (actius < treballadors() && feines.length) {
    const f = feines.shift()!;
    actius++;
    void f().finally(() => {
      actius--;
      bombaArxiu();
    });
  }
}

/**
 * Arxiva en segon pla una resposta que ningú més llegirà (el cridador n'ha fet
 * un `clone()` abans de retornar l'original). La consumeix sempre (o en
 * cancel·la el cos si la descarta) i mai llança.
 */
export function arxivaResposta(p: PeticioArxiu, copia: Response): void {
  const ct = copia.headers.get("content-type");
  const len = parseInt(copia.headers.get("content-length") ?? "0", 10);
  if (!arxiuActiu() || esIgnorable(ct, p.url) || len > midaMaxima() || pendents >= MAX_PENDENTS || bytesPendents + len > MAX_BYTES_PENDENTS) {
    void copia.body?.cancel().catch(() => null);
    return;
  }
  pendents++;
  const status = copia.status;
  // El cos es llegeix de seguida (el tee del clone() no ha d'acumular-se); s'arxiva quan hi ha torn
  let mida = 0;
  const cos = copia.arrayBuffer().then((b) => {
    mida = b.byteLength;
    bytesPendents += mida;
    return b;
  });
  cos.catch(() => null);
  let acaba!: () => void;
  const feta = new Promise<void>((r) => (acaba = r));
  enCurs.add(feta);
  feines.push(async () => {
    try {
      const buf = Buffer.from(await cos);
      if (!buf.length || buf.length > midaMaxima()) return;
      await arxivaCos({ ...p, status, contentType: ct, buf });
      if (Date.now() - darreraPurga > 6 * 3600_000) {
        darreraPurga = Date.now();
        await purgaRetencio().catch(() => null);
      }
    } catch (err) {
      logger.warn({ err: String(err), url: p.url.slice(0, 200) }, "[parlament-raw] No s'ha pogut arxivar la resposta");
    } finally {
      pendents--;
      bytesPendents -= mida;
      enCurs.delete(feta);
      acaba();
    }
  });
  bombaArxiu();
}

/** Respostes pendents d'arxivar (per al progrés de la càrrega). */
export function pendentsArxiu(): number {
  return pendents;
}

/** Espera que s'hagin arxivat les respostes pendents (proves, scripts). */
export async function esperaArxiu(): Promise<void> {
  await Promise.all(Array.from(enCurs));
}

// ─── Lectura ─────────────────────────────────────────────────────────────────

export interface RawMeta {
  id: string;
  url: string;
  metode: string;
  font: string;
  clau: string | null;
  status: number;
  contentType: string | null;
  sha256: string;
  mida: number;
  aDisc: boolean;
  fetchedAt: string;
  vistAt: string;
  vegades: number;
}

const META_SELECT = {
  id: true, url: true, metode: true, font: true, clau: true, status: true, contentType: true,
  sha256: true, mida: true, fitxer: true, fetchedAt: true, vistAt: true, vegades: true,
} as const;

type FilaMeta = Prisma.ParlamentFontRawGetPayload<{ select: typeof META_SELECT }>;

function aMeta(r: FilaMeta): RawMeta {
  return {
    id: r.id, url: r.url, metode: r.metode, font: r.font, clau: r.clau, status: r.status, contentType: r.contentType,
    sha256: r.sha256, mida: r.mida, aDisc: !!r.fitxer, fetchedAt: r.fetchedAt.toISOString(), vistAt: r.vistAt.toISOString(), vegades: r.vegades,
  };
}

/** Cos descomprimit d'una fila (o null si no s'ha trobat). */
export async function llegeixRaw(id: string): Promise<{ meta: RawMeta; cos: Buffer } | null> {
  const r = await prisma.parlamentFontRaw.findUnique({ where: { id }, select: { ...META_SELECT, cos: true } });
  if (!r) return null;
  let gz: Buffer | null = r.cos ? Buffer.from(r.cos) : null;
  if (!gz && r.fitxer) gz = await llegeixFitxer(r.fitxer);
  if (!gz) {
    // Cos compartit amb una altra fila del mateix sha
    const altra = await prisma.parlamentFontRaw.findFirst({
      where: { sha256: r.sha256, OR: [{ cos: { not: null } }, { fitxer: { not: null } }] },
      select: { cos: true, fitxer: true },
    });
    if (altra?.cos) gz = Buffer.from(altra.cos);
    else if (altra?.fitxer) gz = await llegeixFitxer(altra.fitxer);
  }
  if (!gz) return null;
  return { meta: aMeta(r), cos: gunzipSync(gz) };
}

/** Darrera còpia arxivada d'un GET (p. ex. un PDF ja descarregat per una altra font). */
export async function rawDeUrl(url: string): Promise<{ id: string; cos: Buffer; contentType: string | null; fetchedAt: Date; vistAt: Date } | null> {
  const r = await prisma.parlamentFontRaw.findFirst({
    where: { urlClau: clauPeticio("GET", url) },
    orderBy: { fetchedAt: "desc" },
    select: { id: true },
  });
  if (!r) return null;
  const l = await llegeixRaw(r.id).catch(() => null);
  return l ? { id: l.meta.id, cos: l.cos, contentType: l.meta.contentType, fetchedAt: new Date(l.meta.fetchedAt), vistAt: new Date(l.meta.vistAt) } : null;
}

export interface EstadistiquesRaw {
  total: number;
  mida: number;
  versions: number;
  perFont: Array<{ font: FontRaw | string; n: number; mida: number; darrera: string | null; aDisc: number }>;
  retencioDies: number;
  actiu: boolean;
}

export async function estadistiquesRaw(): Promise<EstadistiquesRaw> {
  const [g, disc] = await Promise.all([
    prisma.parlamentFontRaw.groupBy({ by: ["font"], _count: { _all: true }, _sum: { mida: true, vegades: true }, _max: { vistAt: true } }),
    prisma.parlamentFontRaw.groupBy({ by: ["font"], where: { fitxer: { not: null } }, _count: { _all: true } }),
  ]);
  const discPer = new Map(disc.map((d) => [d.font, d._count._all]));
  const perFont = g
    .map((x) => ({ font: x.font, n: x._count._all, mida: x._sum.mida ?? 0, darrera: x._max.vistAt?.toISOString() ?? null, aDisc: discPer.get(x.font) ?? 0 }))
    .sort((a, b) => b.n - a.n);
  return {
    total: perFont.reduce((s, f) => s + f.n, 0),
    mida: perFont.reduce((s, f) => s + f.mida, 0),
    versions: g.reduce((s, x) => s + (x._sum.vegades ?? 0), 0),
    perFont,
    retencioDies: diesRetencio(),
    actiu: arxiuActiu(),
  };
}

/** Llista paginada (més recents primer), filtrable per font i text de l'URL/clau. */
export async function llistaRaw(o: { font?: string | null; q?: string | null; cursor?: string | null; limit?: number }): Promise<{ items: RawMeta[]; seguent: string | null }> {
  const limit = Math.min(Math.max(o.limit ?? 50, 1), 200);
  const q = o.q?.trim();
  const rows = await prisma.parlamentFontRaw.findMany({
    where: {
      ...(o.font ? { font: o.font } : {}),
      ...(q ? { OR: [{ url: { contains: q, mode: "insensitive" } }, { clau: { contains: q, mode: "insensitive" } }, { sha256: { startsWith: q.toLowerCase() } }] } : {}),
    },
    orderBy: [{ fetchedAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(o.cursor ? { cursor: { id: o.cursor }, skip: 1 } : {}),
    select: META_SELECT,
  });
  const mes = rows.length > limit;
  const items = rows.slice(0, limit).map(aMeta);
  return { items, seguent: mes ? items[items.length - 1].id : null };
}

/**
 * Retenció: amb PARLAMENT_RAW_RETENCIO_DIES > 0 esborra les versions antigues
 * (fetchedAt anterior al límit) que NO són la darrera de la seva petició. La
 * darrera versió de cada petició es conserva sempre. Els fitxers de disc
 * orfes es deixen (contingut adreçat per sha, el pot compartir una altra fila).
 */
export async function purgaRetencio(): Promise<number> {
  const dies = diesRetencio();
  if (!dies) return 0;
  const limit = new Date(Date.now() - dies * 86400_000);
  const n = await prisma.$executeRaw`
    DELETE FROM "ParlamentFontRaw" r
    WHERE r."fetchedAt" < ${limit}
      AND EXISTS (SELECT 1 FROM "ParlamentFontRaw" x WHERE x."urlClau" = r."urlClau" AND x."fetchedAt" > r."fetchedAt")
      AND NOT (r."cos" IS NOT NULL AND EXISTS (SELECT 1 FROM "ParlamentFontRaw" y WHERE y."sha256" = r."sha256" AND y."id" <> r."id"))`;
  if (n) logger.info({ n, dies }, "[parlament-raw] Versions antigues purgades");
  return n;
}
