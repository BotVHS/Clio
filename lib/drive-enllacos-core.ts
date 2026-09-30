/**
 * Vincles Drive ↔ registres de Clio (DriveEnllac) — part pura.
 *
 * Sense dependències de BD: es pot importar tant des del servidor com des dels
 * components de client (etiquetes, URLs) i es testeja a
 * __tests__/drive-enllacos.test.ts. La part amb BD és a lib/drive-enllacos.ts.
 */

import type { DriveEnllacTipus } from "@prisma/client";

export type { DriveEnllacTipus };

export const ENLLAC_TIPUS = [
  "INTERVENCIO",
  "PROPOSTA_RESOLUCIO",
  "MUNICIPI_DECRET",
  "CONEIXEMENT",
  "POST_SOCIAL",
  "MUNICIPI",
  "NOTICIA",
] as const satisfies readonly DriveEnllacTipus[];

export interface EnllacTipusInfo {
  /** Etiqueta curta en català per a la UI */
  label: string;
  /**
   * Clau del catàleg de permisos (lib/permissions-catalog.ts) del mòdul de l'entitat.
   * null: entitat compartimentada fora del catàleg global (decrets dels espais
   * municipals), que no es pot vincular ni consultar des del Drive.
   */
  permKey: string | null;
}

export const ENLLAC_TIPUS_INFO: Record<DriveEnllacTipus, EnllacTipusInfo> = {
  INTERVENCIO: { label: "Intervenció", permKey: "intervencions" },
  PROPOSTA_RESOLUCIO: { label: "Proposta de resolució", permKey: "propostes-resolucio" },
  // Decrets: compartimentats per espai municipal (lib/municipi-access.ts)
  MUNICIPI_DECRET: { label: "Decret municipal", permKey: null },
  CONEIXEMENT: { label: "Base de coneixement", permKey: "coneixement" },
  POST_SOCIAL: { label: "Post social", permKey: "xarxes-socials" },
  // Catàleg territorial (comarques i municipis), no pas els espais municipals
  MUNICIPI: { label: "Municipi", permKey: "drive" },
  NOTICIA: { label: "Notícia de premsa", permKey: "premsa" },
};

export function isEnllacTipus(v: unknown): v is DriveEnllacTipus {
  return typeof v === "string" && (ENLLAC_TIPUS as readonly string[]).includes(v);
}

/** Els ids de Clio són cuid (o, com a molt, uuid): alfanumèrics, guions i guions baixos. */
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function isValidEntitatId(v: unknown): v is string {
  return typeof v === "string" && ID_RE.test(v);
}

export type ParsedEnllacInput =
  | { ok: true; entitatTipus: DriveEnllacTipus; entitatId: string }
  | { ok: false; error: string };

/** Valida el cos de POST /api/drive/nodes/[id]/links i els paràmetres de /api/drive/links. */
export function parseEnllacInput(body: unknown): ParsedEnllacInput {
  if (!body || typeof body !== "object") return { ok: false, error: "Cos invàlid" };
  const { entitatTipus, entitatId } = body as Record<string, unknown>;
  if (!isEnllacTipus(entitatTipus)) return { ok: false, error: "Tipus d'entitat invàlid" };
  if (!isValidEntitatId(entitatId)) return { ok: false, error: "Identificador d'entitat invàlid" };
  return { ok: true, entitatTipus, entitatId };
}

/**
 * URL de la pàgina de detall de l'entitat. Els posts socials no tenen pàgina
 * pròpia: s'obre el compte (cal `compteId`, resolt al servidor).
 */
export function entitatUrl(tipus: DriveEnllacTipus, id: string, extra?: { compteId?: string | null; nom?: string | null; url?: string | null }): string | null {
  switch (tipus) {
    case "INTERVENCIO": return `/intervencio/${id}`;
    case "PROPOSTA_RESOLUCIO": return `/propostes-resolucio/${id}`;
    case "MUNICIPI_DECRET": return `/municipi/decrets/${id}`;
    case "CONEIXEMENT": return `/coneixement/${id}`;
    case "POST_SOCIAL": return extra?.compteId ? `/xarxes-socials/${extra.compteId}` : null;
    // Sense pàgina pròpia de municipi: cerca d'arxius pel nom (resolt al servidor)
    case "MUNICIPI": return extra?.nom ? `/arxius/cerca?${new URLSearchParams({ q: extra.nom }).toString()}` : null;
    // Notícia: sense pàgina de detall; s'obre l'article original (només http/https)
    case "NOTICIA": return extra?.url && /^https?:\/\//i.test(extra.url) ? extra.url : null;
  }
}

/** Clau única d'una entitat (per a Maps i deduplicació). */
export function entitatKey(tipus: DriveEnllacTipus, id: string): string {
  return `${tipus}:${id}`;
}

/** Retalla i neteja espais; null si queda buit. */
export function truncateText(text: string | null | undefined, max = 80): string | null {
  if (!text) return null;
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return null;
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

/** "Joan Garriga — pregunta govern" (mateix format que la cerca universal). */
export function intervencioTitle(politic: string, tipusIntervencio: string): string {
  return `${politic} — ${tipusIntervencio.replace(/_/g, " ").toLowerCase()}`;
}

/** Títol d'un post social: el compte i l'inici del text. */
export function postSocialTitle(compteNom: string, text: string | null | undefined): string {
  const t = truncateText(text, 60);
  return t ? `${compteNom}: ${t}` : `Post de ${compteNom}`;
}

/**
 * Normalitza la consulta del cercador d'entitats. Retorna null si és massa curta
 * (menys de 2 caràcters) per no fer escanejos inútils.
 */
export function normalizeEntitatQuery(q: string | null | undefined, max = 200): string | null {
  const clean = (q ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  return clean.length >= 2 ? clean : null;
}

// ─── Suggeriments per similitud d'embeddings ─────────────────────────────────

export interface EmbeddingCandidate<T> {
  item: T;
  embedding: unknown;
}

/** Converteix un Json de Prisma en vector numèric (null si no ho és). */
export function asVector(v: unknown): number[] | null {
  if (!Array.isArray(v) || v.length === 0) return null;
  for (const x of v) if (typeof x !== "number" || !Number.isFinite(x)) return null;
  return v as number[];
}

function cosine(a: number[], b: number[]): number {
  // Vectors de models diferents (dimensions diferents) no són comparables.
  if (a.length !== b.length) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  const d = Math.sqrt(na) * Math.sqrt(nb);
  return d === 0 ? 0 : dot / d;
}

/**
 * Ordena candidats per similitud de cosinus amb `query` i en retorna els
 * `limit` millors amb puntuació ≥ `minScore`.
 */
export function rankBySimilarity<T>(
  query: number[],
  candidates: EmbeddingCandidate<T>[],
  { minScore = 0.45, limit = 5 }: { minScore?: number; limit?: number } = {}
): Array<{ item: T; score: number }> {
  const out: Array<{ item: T; score: number }> = [];
  for (const c of candidates) {
    const v = asVector(c.embedding);
    if (!v) continue;
    const score = cosine(query, v);
    if (score >= minScore) out.push({ item: c.item, score });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}
