/**
 * Vigilàncies del Drive ("watch queries") — part pura, testejada a
 * __tests__/drive-vigilancies.test.ts. La part amb BD és a lib/drive-vigilancies.ts.
 *
 * Una vigilància és una consulta semàntica guardada (amb el seu embedding): quan
 * un fitxer acaba el processament IA, es compara el seu embedding amb el de
 * cada vigilància activa (cosinus) i, si supera el llindar i els filtres, es
 * registra la coincidència i s'avisa l'usuari (si el pot veure).
 */

import { cosineSimilarity } from "./vector-math";

export const DEFAULT_LLINDAR = 0.78;
export const MIN_LLINDAR = 0.5;
export const MAX_LLINDAR = 0.99;
export const CONSULTA_MIN = 3;
export const CONSULTA_MAX = 300;
export const MAX_VIGILANCIES_PER_USUARI = 50;

export type VigilanciaScope = "all" | "personal" | "comu";
export type VigilanciaKind = "all" | "docs" | "images" | "media" | "other";
const SCOPES: readonly VigilanciaScope[] = ["all", "personal", "comu"];
const KINDS: readonly VigilanciaKind[] = ["all", "docs", "images", "media", "other"];

export interface VigilanciaFiltres {
  scope?: VigilanciaScope;
  kind?: VigilanciaKind;
}

/** Filtres desats (Json) → objecte net; null si no n'hi ha cap d'efectiu. */
export function normalizeFiltres(v: unknown): VigilanciaFiltres | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const out: VigilanciaFiltres = {};
  if (typeof o.scope === "string" && (SCOPES as readonly string[]).includes(o.scope) && o.scope !== "all") {
    out.scope = o.scope as VigilanciaScope;
  }
  if (typeof o.kind === "string" && (KINDS as readonly string[]).includes(o.kind) && o.kind !== "all") {
    out.kind = o.kind as VigilanciaKind;
  }
  return Object.keys(out).length ? out : null;
}

/** Mateixa classificació que la cerca d'arxius (categorizeMime). */
export function mimeKind(mime: string | null | undefined): Exclude<VigilanciaKind, "all"> {
  const m = (mime ?? "").toLowerCase();
  if (m.startsWith("image/")) return "images";
  if (m.startsWith("video/") || m.startsWith("audio/")) return "media";
  if (
    m === "application/pdf" || m.startsWith("text/") || m.includes("word") || m.includes("document") ||
    m.includes("sheet") || m.includes("excel") || m.includes("presentation") || m.includes("powerpoint") ||
    m.includes("json") || m.includes("xml") || m.includes("rtf") || m.includes("csv")
  ) return "docs";
  return "other";
}

export interface NodeForMatch {
  mimetype: string | null;
  ownerId: string | null;
  esCompartit: boolean;
}

export function matchesFiltres(filtres: VigilanciaFiltres | null, node: NodeForMatch, userId: string): boolean {
  if (!filtres) return true;
  if (filtres.scope === "personal" && node.ownerId !== userId) return false;
  if (filtres.scope === "comu" && !node.esCompartit) return false;
  if (filtres.kind && mimeKind(node.mimetype) !== filtres.kind) return false;
  return true;
}

/** Vector numèric d'un Json (null si no ho és). */
export function asEmbedding(v: unknown): number[] | null {
  if (!Array.isArray(v) || v.length === 0) return null;
  for (const x of v) if (typeof x !== "number" || !Number.isFinite(x)) return null;
  return v as number[];
}

/** Cosinus; 0 si les dimensions no coincideixen (models d'embedding diferents). */
export function scoreEmbedding(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  return cosineSimilarity(a, b);
}

export function clampLlindar(v: unknown): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return DEFAULT_LLINDAR;
  return Math.min(MAX_LLINDAR, Math.max(MIN_LLINDAR, Math.round(n * 100) / 100));
}

export interface VigilanciaCandidate {
  id: string;
  userId: string;
  embedding: unknown;
  filtres: unknown;
  llindar: number;
}

/** Vigilàncies que casen amb el node (llindar + filtres), ordenades per puntuació. */
export function selectCoincidencies<T extends VigilanciaCandidate>(
  vigilancies: readonly T[],
  nodeEmbedding: number[],
  node: NodeForMatch
): Array<{ vigilancia: T; score: number }> {
  const out: Array<{ vigilancia: T; score: number }> = [];
  for (const v of vigilancies) {
    const vec = asEmbedding(v.embedding);
    if (!vec) continue;
    const score = scoreEmbedding(vec, nodeEmbedding);
    if (score < v.llindar) continue;
    if (!matchesFiltres(normalizeFiltres(v.filtres), node, v.userId)) continue;
    out.push({ vigilancia: v, score });
  }
  return out.sort((a, b) => b.score - a.score);
}

export type VigilanciaInput =
  | { ok: true; value: { consulta?: string; llindar?: number; filtres?: VigilanciaFiltres | null; actiu?: boolean } }
  | { ok: false; error: string };

/** Valida el cos de POST (partial=false: consulta obligatòria) o PATCH (partial=true). */
export function parseVigilanciaInput(body: unknown, partial: boolean): VigilanciaInput {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "Cos invàlid" };
  const b = body as Record<string, unknown>;
  const value: { consulta?: string; llindar?: number; filtres?: VigilanciaFiltres | null; actiu?: boolean } = {};
  if (b.consulta !== undefined || !partial) {
    if (typeof b.consulta !== "string") return { ok: false, error: "Cal una consulta" };
    const c = b.consulta.replace(/\s+/g, " ").trim();
    if (c.length < CONSULTA_MIN) return { ok: false, error: `La consulta ha de tenir almenys ${CONSULTA_MIN} caràcters` };
    if (c.length > CONSULTA_MAX) return { ok: false, error: `La consulta no pot superar ${CONSULTA_MAX} caràcters` };
    value.consulta = c;
  }
  if (b.llindar !== undefined) {
    if (typeof b.llindar !== "number" || !Number.isFinite(b.llindar)) return { ok: false, error: "Llindar invàlid" };
    value.llindar = clampLlindar(b.llindar);
  }
  if (b.filtres !== undefined) value.filtres = normalizeFiltres(b.filtres);
  if (b.actiu !== undefined) {
    if (typeof b.actiu !== "boolean") return { ok: false, error: "Valor 'actiu' invàlid" };
    value.actiu = b.actiu;
  }
  if (partial && !Object.keys(value).length) return { ok: false, error: "Res a actualitzar" };
  return { ok: true, value };
}

/** Interpreta la resposta sí/no del model de confirmació (opcional). */
export function parseConfirmacio(raw: string | null | undefined): boolean | null {
  if (!raw) return null;
  const m = raw.match(/"(?:rellevant|relevant|resposta)"\s*:\s*(true|false|"s[ií]"|"no")/i);
  const v = (m?.[1] ?? raw).toLowerCase().replace(/"/g, "").trim();
  if (/^(true|s[ií]|yes)(?![a-z])/.test(v)) return true;
  if (/^(false|no)(?![a-z])/.test(v)) return false;
  return null;
}
