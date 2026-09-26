/**
 * Helpers purs (sense BD) per a les eines MCP del Drive (lib/mcp-tools.ts) i
 * per a la font "drive" de la cerca universal (lib/cerca-universal.ts).
 * Testejats a __tests__/drive-mcp.test.ts.
 */

import { decideNodeAccess, type DriveChainRow, type DrivePermis } from "./drive-access-core";

export type { DriveChainRow } from "./drive-access-core";

export type DriveAccessResult =
  | { ok: true; via: "admin" | "owner" | "espai_comu" | "share" }
  | { ok: false; reason: "NOT_FOUND" | "FORBIDDEN" };

/**
 * Avalua l'accés d'un usuari a un node a partir de la seva cadena d'avantpassats
 * (node primer). Adaptador de la regla única (lib/drive-access-core.ts) al
 * format de les eines MCP:
 *  - node inexistent, a la paperera o sota un avantpassat a la paperera → NOT_FOUND
 *  - admin | Espai Comú | propietari → accés (`espai_comu` té prioritat sobre
 *    `owner`: els llistats MCP filtren per espai)
 *  - compartició USER/GRUP vigent sobre el node o qualsevol avantpassat → accés
 *    (`shares` = ids de la cadena amb compartició vigent per a l'usuari, o
 *    mapa id → permís)
 */
export function evaluateDriveAccess(
  chain: readonly DriveChainRow[],
  user: { id: string; role?: string | null },
  shares: ReadonlySet<string> | ReadonlyMap<string, DrivePermis> = new Set()
): DriveAccessResult {
  const map: ReadonlyMap<string, DrivePermis> =
    shares instanceof Map
      ? shares
      : new Map(Array.from(shares as ReadonlySet<string>).map((id) => [id, "LECTURA" as DrivePermis]));
  return toDriveAccessResult(decideNodeAccess(chain, user, map));
}

/** Converteix un NodeAccess (regla única) al format DriveAccessResult de les eines MCP. */
export function toDriveAccessResult(acc: ReturnType<typeof decideNodeAccess>): DriveAccessResult {
  if (!acc.node || acc.trashed) return { ok: false, reason: "NOT_FOUND" };
  if (!acc.canView || !acc.via) return { ok: false, reason: "FORBIDDEN" };
  if (acc.via === "admin") return { ok: true, via: "admin" };
  if (acc.node.esCompartit) return { ok: true, via: "espai_comu" };
  return { ok: true, via: acc.via === "comu" ? "espai_comu" : acc.via };
}

/**
 * Ruta de carpetes (sense el nom del node) per mostrar-la a l'usuari, amb el
 * nom de l'espai com a prefix: "Espai Comú/Actes/2026" o "El meu Drive/Notes".
 * Si l'arrel no és de l'usuari ni de l'Espai Comú (compartit o admin), "Drive de tercers".
 */
export function buildDriveRuta(chain: readonly DriveChainRow[], userId?: string): string {
  if (!chain.length) return "";
  const root = chain[chain.length - 1];
  const space = root.esCompartit
    ? "Espai Comú"
    : !userId || root.ownerId === userId
      ? "El meu Drive"
      : "Drive de tercers";
  const folders = chain.slice(1).reverse().map((r) => r.nom);
  return [space, ...folders].join("/");
}

/** Agrupa les files d'una CTE multi-origen (origin, depth) en cadenes ordenades per profunditat. */
export function groupChains<T extends DriveChainRow & { origin: string; depth: number }>(
  rows: readonly T[]
): Map<string, DriveChainRow[]> {
  const byOrigin = new Map<string, T[]>();
  for (const r of rows) {
    const list = byOrigin.get(r.origin) ?? [];
    list.push(r);
    byOrigin.set(r.origin, list);
  }
  const out = new Map<string, DriveChainRow[]>();
  byOrigin.forEach((list, origin) => {
    out.set(
      origin,
      list
        .slice()
        .sort((a, b) => a.depth - b.depth)
        .map(({ id, parentId, nom, tipus, ownerId, esCompartit, eliminat, classificacio }) => ({
          id, parentId, nom, tipus, ownerId, esCompartit, eliminat, classificacio: classificacio ?? null,
        }))
    );
  });
  return out;
}

/**
 * Fusiona resultats full-text (Meilisearch, bo per a títols/números exactes) i
 * semàntics (embeddings) amb Reciprocal Rank Fusion. Deduplica per id.
 * Retorna els ids ordenats per puntuació fusionada (0..1 normalitzada al màxim possible).
 */
export function mergeDriveRankings(
  fullTextIds: readonly string[],
  semanticIds: readonly string[],
  opts: { k?: number; fullTextWeight?: number } = {}
): { id: string; score: number; sources: ("fulltext" | "semantic")[] }[] {
  const k = opts.k ?? 20;
  const wFt = opts.fullTextWeight ?? 1.2; // lleuger avantatge: coincidència literal
  const acc = new Map<string, { score: number; sources: ("fulltext" | "semantic")[]; first: number }>();
  let order = 0;
  const add = (ids: readonly string[], weight: number, source: "fulltext" | "semantic") => {
    const seen = new Set<string>();
    ids.forEach((id, rank) => {
      if (seen.has(id)) return;
      seen.add(id);
      const cur = acc.get(id) ?? { score: 0, sources: [], first: order++ };
      cur.score += weight / (k + rank + 1);
      cur.sources.push(source);
      acc.set(id, cur);
    });
  };
  add(fullTextIds, wFt, "fulltext");
  add(semanticIds, 1, "semantic");
  const max = (wFt + 1) / (k + 1);
  return Array.from(acc.entries())
    .sort((a, b) => b[1].score - a[1].score || a[1].first - b[1].first)
    .map(([id, v]) => ({ id, score: v.score / max, sources: v.sources }));
}

const MARK_RE = /<\/?mark>/g;

/** Treu les etiquetes <mark> de Meilisearch i normalitza espais. */
export function stripHighlight(text: string): string {
  return text.replace(MARK_RE, "").replace(/\s+/g, " ").trim();
}

/**
 * Extreu un fragment curt de text al voltant de la primera coincidència
 * ressaltada (<mark>…</mark>) d'un camp formatat per Meilisearch. Retorna text
 * pla (sense etiquetes) o null si no hi ha cap coincidència.
 */
export function extractHighlightSnippet(formatted: string | null | undefined, max = 220): string | null {
  if (!formatted) return null;
  const idx = formatted.indexOf("<mark>");
  if (idx < 0) return null;
  const half = Math.floor(max / 2);
  let start = Math.max(0, idx - half);
  let end = Math.min(formatted.length, idx + max * 2); // marge per a les etiquetes
  // No tallar paraules / etiquetes pel mig
  if (start > 0) {
    const sp = formatted.indexOf(" ", start);
    if (sp >= 0 && sp < idx) start = sp + 1;
  }
  let chunk = stripHighlight(formatted.slice(start, end));
  if (chunk.length > max) {
    chunk = chunk.slice(0, max);
    const sp = chunk.lastIndexOf(" ");
    if (sp > max * 0.6) chunk = chunk.slice(0, sp);
    end = -1;
  }
  const prefix = start > 0 ? "…" : "";
  const suffix = end === -1 || end < formatted.length ? "…" : "";
  return chunk ? `${prefix}${chunk}${suffix}` : null;
}

/** Primer fragment ressaltat entre els camps habituals d'un hit del Drive. */
export function driveHitSnippet(
  formatted: { textExtret?: unknown; resumIA?: unknown; nom?: unknown } | null | undefined,
  max = 220
): string | null {
  if (!formatted) return null;
  for (const f of [formatted.textExtret, formatted.resumIA, formatted.nom]) {
    if (typeof f === "string") {
      const s = extractHighlightSnippet(f, max);
      if (s) return s;
    }
  }
  return null;
}

export const DRIVE_TEXT_PAGE_CHARS = 20_000;

/** Pàgina de `textExtret` per a obtenir_document (offset en caràcters). */
export function paginateText(
  text: string | null | undefined,
  offset = 0,
  pageSize = DRIVE_TEXT_PAGE_CHARS
): { text: string | null; offset: number; totalChars: number; nextOffset: number | null; truncated: boolean } {
  const total = text?.length ?? 0;
  const off = Math.min(Math.max(0, Math.floor(Number.isFinite(offset) ? offset : 0)), total);
  if (!text) return { text: null, offset: 0, totalChars: 0, nextOffset: null, truncated: false };
  const end = Math.min(total, off + pageSize);
  return {
    text: text.slice(off, end),
    offset: off,
    totalChars: total,
    nextOffset: end < total ? end : null,
    truncated: off > 0 || end < total,
  };
}
