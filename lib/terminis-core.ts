/**
 * Terminis parlamentaris — part pura (sense BD). Es pot importar des del client
 * (etiquetes, colors, graella del mes) i des del servidor (validació, càlcul de
 * recordatoris). Testejat a __tests__/terminis.test.ts.
 *
 * Totes les dates "de calendari" (dia, mes, "el mateix dia") es calculen a la
 * zona Europe/Madrid, independentment de la zona del servidor.
 */

export const TERMINI_TZ = "Europe/Madrid";

export const TERMINI_TIPUS = ["ESMENES", "SESSIO_PLE", "COMISSIO", "RESPOSTA_GOVERN", "PRORROGA", "ALTRE"] as const;
export type TerminiTipusKey = (typeof TERMINI_TIPUS)[number];

export const TERMINI_TIPUS_INFO: Record<TerminiTipusKey, { label: string; color: string; badge: string }> = {
  ESMENES:         { label: "Esmenes",           color: "#dc2626", badge: "bg-red-50 text-red-700 border-red-200" },
  SESSIO_PLE:      { label: "Sessió plenària",   color: "#0f4c81", badge: "bg-blue-50 text-blue-700 border-blue-200" },
  COMISSIO:        { label: "Comissió",          color: "#7c3aed", badge: "bg-violet-50 text-violet-700 border-violet-200" },
  RESPOSTA_GOVERN: { label: "Resposta del Govern", color: "#d97706", badge: "bg-amber-50 text-amber-700 border-amber-200" },
  PRORROGA:        { label: "Pròrroga",          color: "#0891b2", badge: "bg-cyan-50 text-cyan-700 border-cyan-200" },
  ALTRE:           { label: "Altre",             color: "#64748b", badge: "bg-slate-50 text-slate-700 border-slate-200" },
};

export function isTerminiTipus(v: unknown): v is TerminiTipusKey {
  return typeof v === "string" && (TERMINI_TIPUS as readonly string[]).includes(v);
}

// ─── Zona horària ────────────────────────────────────────────────────────────

export interface ZonedParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
  /** 0 = diumenge … 6 = dissabte */
  weekday: number;
}

const partsFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TERMINI_TZ,
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
  weekday: "short", hourCycle: "h23",
});
const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Components de data/hora d'un instant a Europe/Madrid. */
export function madridParts(date: Date): ZonedParts {
  const p: Record<string, string> = {};
  for (const part of partsFmt.formatToParts(date)) p[part.type] = part.value;
  return {
    year: Number(p.year),
    month: Number(p.month),
    day: Number(p.day),
    hour: Number(p.hour) % 24,
    minute: Number(p.minute),
    second: Number(p.second),
    weekday: WEEKDAYS[p.weekday] ?? 0,
  };
}

/** Desplaçament (minuts) de Madrid respecte UTC en aquest instant (+60 hivern, +120 estiu). */
export function madridOffsetMinutes(date: Date): number {
  const p = madridParts(date);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}

/**
 * Instant UTC corresponent a una hora de rellotge de Madrid. Per a hores
 * inexistents (canvi d'hora de primavera) avança; per a les ambigües (tardor)
 * tria la primera.
 */
export function madridToUtc(year: number, month: number, day: number, hour = 0, minute = 0): Date {
  const naive = Date.UTC(year, month - 1, day, hour, minute);
  let guess = naive - madridOffsetMinutes(new Date(naive)) * 60000;
  const off2 = madridOffsetMinutes(new Date(guess));
  guess = naive - off2 * 60000;
  // Ambigüitat de tardor: si una hora abans també representa la mateixa hora local, tria la primera
  const earlier = guess - 3600000;
  const pe = madridParts(new Date(earlier));
  if (pe.year === year && pe.month === month && pe.day === day && pe.hour === hour && pe.minute === minute) return new Date(earlier);
  return new Date(guess);
}

/** Clau de dia "YYYY-MM-DD" a Madrid. */
export function madridDayKey(date: Date): string {
  const p = madridParts(date);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** Interval [inici, fi) en UTC del mes (1-12) a Madrid. */
export function madridMonthRange(year: number, month: number): { from: Date; to: Date } {
  const next = month === 12 ? { y: year + 1, m: 1 } : { y: year, m: month + 1 };
  return { from: madridToUtc(year, month, 1), to: madridToUtc(next.y, next.m, 1) };
}

/**
 * Graella del mes (setmanes començant en dilluns): 42 o menys cel·les amb la
 * clau de dia; `null` per a les cel·les de farciment.
 */
export function monthGrid(year: number, month: number): (string | null)[] {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay(); // 0 = diumenge
  const lead = (firstWeekday + 6) % 7; // dilluns = 0
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(`${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

const dateTimeFmt = new Intl.DateTimeFormat("ca-ES", {
  timeZone: TERMINI_TZ, weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
});
const dateFmt = new Intl.DateTimeFormat("ca-ES", { timeZone: TERMINI_TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("ca-ES", { timeZone: TERMINI_TZ, hour: "2-digit", minute: "2-digit" });

export function formatTerminiDateTime(date: Date): string {
  return dateTimeFmt.format(date);
}
export function formatTerminiDate(date: Date): string {
  return dateFmt.format(date);
}
export function formatTerminiTime(date: Date): string {
  return timeFmt.format(date);
}

/** Valor per a <input type="datetime-local"> (hora de Madrid). */
export function toMadridInputValue(date: Date): string {
  const p = madridParts(date);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** Parseja "YYYY-MM-DDTHH:mm" com a hora de Madrid. */
export function fromMadridInputValue(v: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(v);
  if (!m) return null;
  const [y, mo, d, h, mi] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0)];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  return madridToUtc(y, mo, d, h, mi);
}

// ─── Recordatoris ────────────────────────────────────────────────────────────

export type RecordatoriTipus = "H72" | "H24" | "DIA";

const HOUR = 3600 * 1000;
/** Hora (Madrid) a partir de la qual s'envia el recordatori "avui". */
export const DIA_HORA_INICI = 7;

/**
 * Quin recordatori toca enviar ara per a un termini (o null). Es tria només la
 * finestra més propera, de manera que un termini creat amb poca antelació no
 * rep de cop els tres avisos:
 *   - DIA:  el termini és avui (Madrid), encara no ha passat i ja són ≥ 07:00.
 *   - H24:  falten ≤ 24 h (i no és avui, o encara no són les 07:00).
 *   - H72:  falten entre 24 h i 72 h.
 */
export function dueRecordatori(data: Date, now: Date): RecordatoriTipus | null {
  const diff = data.getTime() - now.getTime();
  if (diff <= 0) return null;
  if (madridDayKey(data) === madridDayKey(now) && madridParts(now).hour >= DIA_HORA_INICI) return "DIA";
  if (diff <= 24 * HOUR) return "H24";
  if (diff <= 72 * HOUR) return "H72";
  return null;
}

/** Instants que qualsevol recordatori pot tocar: terminis entre `now` i `now + 72 h`. */
export function recordatoriWindow(now: Date): { from: Date; to: Date } {
  return { from: now, to: new Date(now.getTime() + 72 * HOUR) };
}

export function recordatoriTitol(tipus: RecordatoriTipus, titol: string): string {
  const prefix = tipus === "DIA" ? "Avui" : tipus === "H24" ? "Demà (24 h)" : "En 3 dies";
  return `${prefix}: ${titol}`;
}

// ─── Validació d'entrada ─────────────────────────────────────────────────────

export interface TerminiInput {
  tipus: TerminiTipusKey;
  titol: string;
  descripcio: string | null;
  data: Date;
  comissioId: string | null;
  numTram: string | null;
  seguidors: string[];
}

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
export const MAX_SEGUIDORS = 50;

export function isValidId(v: unknown): v is string {
  return typeof v === "string" && ID_RE.test(v);
}

function optStr(v: unknown, max: number): string | null | undefined | false {
  if (v === undefined) return undefined;
  if (v === null) return null;
  if (typeof v !== "string") return false;
  const t = v.trim();
  if (!t) return null;
  return t.length > max ? false : t;
}

/**
 * Valida el cos de POST (partial=false) o PATCH (partial=true). Retorna només
 * els camps presents.
 */
export function parseTerminiInput(
  body: unknown,
  partial: boolean
): { ok: true; value: Partial<TerminiInput> } | { ok: false; error: string } {
  if (!body || typeof body !== "object") return { ok: false, error: "Cos invàlid" };
  const b = body as Record<string, unknown>;
  const out: Partial<TerminiInput> = {};

  if (b.tipus !== undefined || !partial) {
    if (!isTerminiTipus(b.tipus)) return { ok: false, error: "Tipus de termini invàlid" };
    out.tipus = b.tipus;
  }
  if (b.titol !== undefined || !partial) {
    const t = optStr(b.titol, 300);
    if (!t) return { ok: false, error: "El títol és obligatori (màx. 300 caràcters)" };
    out.titol = t;
  }
  if (b.data !== undefined || !partial) {
    const d = typeof b.data === "string" ? new Date(b.data) : null;
    if (!d || isNaN(d.getTime())) return { ok: false, error: "Data invàlida" };
    const y = d.getUTCFullYear();
    if (y < 2000 || y > 2100) return { ok: false, error: "Data fora de rang" };
    out.data = d;
  }
  const desc = optStr(b.descripcio, 5000);
  if (desc === false) return { ok: false, error: "Descripció invàlida (màx. 5000 caràcters)" };
  if (desc !== undefined) out.descripcio = desc;
  const num = optStr(b.numTram, 100);
  if (num === false) return { ok: false, error: "Número de tramitació invàlid" };
  if (num !== undefined) out.numTram = num;
  if (b.comissioId !== undefined) {
    if (b.comissioId === null || b.comissioId === "") out.comissioId = null;
    else if (isValidId(b.comissioId)) out.comissioId = b.comissioId;
    else return { ok: false, error: "Comissió invàlida" };
  }
  if (b.seguidors !== undefined) {
    if (!Array.isArray(b.seguidors) || !b.seguidors.every(isValidId)) return { ok: false, error: "Seguidors invàlids" };
    const uniq = Array.from(new Set(b.seguidors as string[]));
    if (uniq.length > MAX_SEGUIDORS) return { ok: false, error: `Com a màxim ${MAX_SEGUIDORS} seguidors` };
    out.seguidors = uniq;
  }
  return { ok: true, value: out };
}

// ─── Dossier ─────────────────────────────────────────────────────────────────

/** Nom de fitxer segur per al ZIP del dossier. */
export function dossierFilename(titol: string, data: Date): string {
  const slug = titol
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 60) || "termini";
  return `dossier-${madridDayKey(data)}-${slug}.zip`;
}
