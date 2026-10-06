/**
 * Client Socrata (SODA 2.1) per al portal de dades obertes de la Generalitat
 * (analisi.transparenciacatalunya.cat). Totes les fonts estructurades noves
 * d'Institucions (PSCP, Registre públic de contractes, RAISC, convenis,
 * pressupostos, liquidacions, deute, catàleg d'ens) hi són, filtrables pel
 * codi d'ens (INE10/AOC) o pel nom de l'òrgan.
 *
 * Verificat en viu (2026-10): ybgg-dgi6, hb6v-jcbf, s9xt-n979, exh2-diuf,
 * 4g9s-gzp6, 8squ-bk4r, c9ag-cye6, 6nei-4b44. Fixtures a
 * __tests__/fixtures/institucions/.
 *
 * Opcional: SOCRATA_APP_TOKEN (X-App-Token) per ampliar el límit de peticions.
 */

import { fetchJson } from "./http";

export const SOCRATA_BASE = process.env.SOCRATA_BASE_URL || "https://analisi.transparenciacatalunya.cat";

export const DATASETS = {
  /** Contractació pública a Catalunya: publicacions a la PSCP */
  PSCP: "ybgg-dgi6",
  /** Registre públic de contractes (inclou contractes menors) */
  RPC: "hb6v-jcbf",
  /** Concessions del RAISC (subvencions i ajuts) */
  RAISC: "s9xt-n979",
  /** Registre de convenis de col·laboració i cooperació */
  CONVENIS: "exh2-diuf",
  /** Pressupostos dels ens municipals (aprovats) */
  PRESSUPOST: "4g9s-gzp6",
  /** Liquidació del pressupost (econòmic i per programes) */
  LIQUIDACIO: "8squ-bk4r",
  /** Endeutament ens local */
  DEUTE: "c9ag-cye6",
  /** Dades generals dels ens locals de Catalunya */
  ENS: "6nei-4b44",
} as const;

export function urlDataset(id: string): string {
  return `${SOCRATA_BASE}/d/${id}`;
}

/** Escapa un literal de text per a SoQL ('…' amb cometes dobles). */
export function soqlText(v: string): string {
  return `'${v.replace(/'/g, "''")}'`;
}

/** Data ISO sense zona per a SoQL floating_timestamp. */
export function soqlData(d: Date): string {
  return soqlText(d.toISOString().slice(0, 19));
}

export interface ConsultaSocrata {
  where?: string;
  /** Cerca de text completa ($q, indexada): molt més ràpida que `like '%…%'` */
  q?: string;
  select?: string;
  order?: string;
  group?: string;
  limit?: number;
  offset?: number;
}

export function urlConsulta(dataset: string, c: ConsultaSocrata): string {
  const u = new URL(`${SOCRATA_BASE}/resource/${dataset}.json`);
  if (c.select) u.searchParams.set("$select", c.select);
  if (c.where) u.searchParams.set("$where", c.where);
  if (c.q) u.searchParams.set("$q", c.q);
  if (c.order) u.searchParams.set("$order", c.order);
  if (c.group) u.searchParams.set("$group", c.group);
  u.searchParams.set("$limit", String(c.limit ?? 1000));
  if (c.offset) u.searchParams.set("$offset", String(c.offset));
  return u.toString();
}

function capçaleres(): Record<string, string> {
  const h: Record<string, string> = { Accept: "application/json" };
  if (process.env.SOCRATA_APP_TOKEN) h["X-App-Token"] = process.env.SOCRATA_APP_TOKEN;
  return h;
}

export async function consultaSocrata<T = Record<string, unknown>>(dataset: string, c: ConsultaSocrata): Promise<T[]> {
  const data = await fetchJson<unknown>(urlConsulta(dataset, c), { headers: capçaleres(), timeoutMs: 90_000, reintents: 3 });
  if (!Array.isArray(data)) {
    const msg = (data as { message?: string })?.message;
    throw new Error(`Socrata ${dataset}: ${msg || "resposta inesperada"}`);
  }
  return data as T[];
}

export async function comptaSocrata(dataset: string, where?: string): Promise<number> {
  const r = await consultaSocrata<{ n: string }>(dataset, { select: "count(*) as n", where, limit: 1 });
  return Number(r[0]?.n ?? 0);
}

/**
 * Recorre totes les pàgines d'una consulta. L'ordre sempre acaba amb `:id`
 * perquè la paginació per offset sigui estable.
 */
export async function* paginesSocrata<T = Record<string, unknown>>(
  dataset: string,
  c: ConsultaSocrata & { pageSize?: number; maxPages?: number }
): AsyncGenerator<T[]> {
  const pageSize = c.pageSize ?? 1000;
  const maxPages = c.maxPages ?? 500;
  const order = c.order ? (/:id\b/.test(c.order) ? c.order : `${c.order}, :id`) : ":id";
  for (let p = 0; p < maxPages; p++) {
    const rows = await consultaSocrata<T>(dataset, { ...c, order, limit: pageSize, offset: (c.offset ?? 0) + p * pageSize });
    if (rows.length) yield rows;
    if (rows.length < pageSize) return;
  }
}

// ─── Conversions de valors ───────────────────────────────────────────────────

/** Número des de text Socrata/català ("403500,00", "1.234,56", "97687.21"). */
export function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let s = String(v).trim().replace(/[€\s]/g, "");
  if (!s || s === "-") return null;
  if (s.includes(",") && s.includes(".")) {
    // 1.234,56 (català) o 1,234.56 (anglès): el darrer separador és el decimal
    s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (s.includes(",")) {
    s = s.replace(",", ".");
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function int(v: unknown): number | null {
  const n = num(v);
  return n === null ? null : Math.round(n);
}

/** Data des de floating_timestamp ("2022-03-15T00:00:00.000"), interpretada en UTC. */
export function data(v: unknown): Date | null {
  if (!v || typeof v !== "string") return null;
  const s = /[zZ]|[+-]\d\d:?\d\d$/.test(v) ? v : `${v.replace(/\.\d+$/, "")}Z`;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  const any = d.getUTCFullYear();
  return any < 1980 || any > 2100 ? null : d;
}

/** URL d'un camp «url» de Socrata (pot ser {url} o text). */
export function url(v: unknown): string | null {
  if (!v) return null;
  if (typeof v === "string") return v;
  if (typeof v === "object" && typeof (v as { url?: unknown }).url === "string") return (v as { url: string }).url;
  return null;
}

export function text(v: unknown, max = 4000): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
}
