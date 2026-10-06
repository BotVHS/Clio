/**
 * Formatació en català (xifres, dates, hores, durades, temps relatiu) i
 * càlcul de dies hàbils per a les visualitzacions del mòdul Parlament.
 * Part pura (sense React): s'importa des del client i des dels tests.
 */

const LOCALE = "ca-ES";
const nf = new Intl.NumberFormat(LOCALE);
const pf = new Intl.NumberFormat(LOCALE, { style: "percent", maximumFractionDigits: 0 });
const rtf = new Intl.RelativeTimeFormat("ca", { numeric: "auto" });

type DateLike = string | number | Date;

export function toDate(d: DateLike): Date {
  if (d instanceof Date) return d;
  // "2026-10-06" s'interpreta com a data local (no UTC) per evitar salts de dia
  if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
    const [y, m, dd] = d.split("-").map(Number);
    return new Date(y, m - 1, dd);
  }
  return new Date(d);
}

/** 12345 → "12.345" */
export function formatNum(n: number | null | undefined): string {
  return n === null || n === undefined || Number.isNaN(n) ? "—" : nf.format(n);
}

/** 0.42 → "42 %" */
export function formatPct(ratio: number): string {
  return pf.format(ratio);
}

/** Forma singular/plural: plural(3, "dia", "dies") → "3 dies" */
export function plural(n: number, singular: string, pluralForm: string): string {
  return `${formatNum(n)} ${n === 1 ? singular : pluralForm}`;
}

/** "6 d’oct." · amb any si no és l'actual (o `any: true`). */
export function formatData(d: DateLike, opts: { any?: boolean; llarg?: boolean; diaSetmana?: boolean } = {}): string {
  const date = toDate(d);
  const mostraAny = opts.any ?? date.getFullYear() !== new Date().getFullYear();
  return date.toLocaleDateString(LOCALE, {
    day: "numeric",
    month: opts.llarg ? "long" : "short",
    ...(mostraAny && { year: "numeric" }),
    ...(opts.diaSetmana && { weekday: opts.llarg ? "long" : "short" }),
  });
}

/** Data compacta per a espais estrets: "22 set." o "22 set. 2025" si no és l'any de referència. */
export function formatDataCompacta(d: DateLike, ara: DateLike = new Date()): string {
  const date = toDate(d);
  const mes = date.toLocaleDateString(LOCALE, { month: "short" });
  const any = date.getFullYear() !== toDate(ara).getFullYear() ? ` ${date.getFullYear()}` : "";
  return `${date.getDate()} ${mes}${any}`;
}

/** "06/10/2026" */
export function formatDataCurta(d: DateLike): string {
  return toDate(d).toLocaleDateString(LOCALE, { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** "15:00" */
export function formatHora(d: DateLike): string {
  return toDate(d).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" });
}

/** Nom del dia: "dimarts" (o "dt." curt). */
export function formatDiaSetmana(d: DateLike, curt = false): string {
  return toDate(d).toLocaleDateString(LOCALE, { weekday: curt ? "short" : "long" });
}

/** "octubre de 2026" */
export function formatMes(d: DateLike): string {
  return toDate(d).toLocaleDateString(LOCALE, { month: "long", year: "numeric" });
}

/** Segons → "1:02:05" o "9:37" (rellotge de vídeo). */
export function formatRellotge(seg: number): string {
  const s = Math.max(0, Math.round(seg));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(ss)}` : `${m}:${pad(ss)}`;
}

/** Segons → "1 h 02 min", "9 min 37 s", "45 s". */
export function formatDurada(seg: number, precisio: "s" | "min" = "min"): string {
  const s = Math.max(0, Math.round(seg));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")} min`;
  if (m > 0) return precisio === "s" && ss ? `${m} min ${ss} s` : `${m} min`;
  return `${ss} s`;
}

/** Mil·lisegons → "1,4 s", "2 min 05 s". */
export function formatDuradaMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toLocaleString(LOCALE, { maximumFractionDigits: 1 })} s`;
  const m = Math.floor(ms / 60_000);
  const s = Math.round((ms % 60_000) / 1000);
  return `${m} min ${String(s).padStart(2, "0")} s`;
}

/** "HH:MM:SS" o "MM:SS" → segons (null si no és vàlid). */
export function parseRellotge(s: string | null | undefined): number | null {
  const m = (s ?? "").trim().match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

/** Temps relatiu: "fa 3 hores", "ahir", "d’aquí a 2 dies". */
export function formatRelatiu(d: DateLike, ara: DateLike = new Date()): string {
  const diff = (toDate(d).getTime() - toDate(ara).getTime()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 45) return "ara mateix";
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86_400) return rtf.format(Math.round(diff / 3600), "hour");
  if (abs < 86_400 * 30) return rtf.format(Math.round(diff / 86_400), "day");
  if (abs < 86_400 * 365) return rtf.format(Math.round(diff / (86_400 * 30)), "month");
  return rtf.format(Math.round(diff / (86_400 * 365)), "year");
}

// ─── Dies hàbils ──────────────────────────────────────────────────────────────

function clauDia(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function inicDia(d: DateLike): Date {
  const x = toDate(d);
  return new Date(x.getFullYear(), x.getMonth(), x.getDate());
}

/** Dissabte, diumenge o festiu ("AAAA-MM-DD"). */
export function esInhabil(d: Date, festius: ReadonlySet<string> | string[] = []): boolean {
  const set = festius instanceof Set ? festius : new Set(festius as string[]);
  const dia = d.getDay();
  return dia === 0 || dia === 6 || set.has(clauDia(d));
}

/**
 * Dies hàbils que queden des de `ara` fins a `fi` (inclòs), sense comptar
 * avui. 0 = venç avui; negatiu = vençut (dies hàbils passats des de `fi`).
 */
export function diesHabilsFins(fi: DateLike, ara: DateLike = new Date(), festius: string[] = []): number {
  const set = new Set(festius);
  const a = inicDia(ara);
  const f = inicDia(fi);
  if (f.getTime() === a.getTime()) return 0;
  const dir = f > a ? 1 : -1;
  let n = 0;
  const cur = new Date(a);
  while (cur.getTime() !== f.getTime()) {
    cur.setDate(cur.getDate() + dir);
    if (!esInhabil(cur, set)) n += dir;
  }
  // Si `fi` cau en dia inhàbil i ja ha passat, compta com a vençut
  return n === 0 && dir < 0 ? -1 : n;
}

/** Dies naturals fins a `fi` (0 = avui). */
export function diesNaturalsFins(fi: DateLike, ara: DateLike = new Date()): number {
  return Math.round((inicDia(fi).getTime() - inicDia(ara).getTime()) / 86_400_000);
}

/** Text d'un termini: "queden 3 dies hàbils", "venç avui", "vençut fa 2 dies". */
export function textTermini(dies: number, habils = true): string {
  const unitat = (n: number) => (habils ? (n === 1 ? "dia hàbil" : "dies hàbils") : n === 1 ? "dia" : "dies");
  if (dies === 0) return "venç avui";
  if (dies === 1) return habils ? "queda 1 dia hàbil" : "venç demà";
  if (dies > 1) return `queden ${dies} ${unitat(dies)}`;
  return `vençut fa ${-dies} ${unitat(-dies)}`;
}

/** Mateix dia natural. */
export function mateixDia(a: DateLike, b: DateLike): boolean {
  return clauDia(toDate(a)) === clauDia(toDate(b));
}

/** Dilluns de la setmana de `d`. */
export function inicSetmana(d: DateLike): Date {
  const x = inicDia(d);
  const dow = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - dow);
  return x;
}

export function sumaDies(d: DateLike, n: number): Date {
  const x = inicDia(d);
  x.setDate(x.getDate() + n);
  return x;
}

export { clauDia };
