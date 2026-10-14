/**
 * Dia D (Clio) — formatació en català (números, percentatges, dates, hores i temps relatiu).
 * PUR: testejat a __tests__/diad-ui-format.test.ts.
 */

const ZONA = "Europe/Madrid";
const NF = new Intl.NumberFormat("ca-ES");
const NF1 = new Intl.NumberFormat("ca-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const NF2 = new Intl.NumberFormat("ca-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 1.480 · "—" si és null. Agrupa també els milers de 4 xifres (1.480), com és habitual a Catalunya. */
export function fmtNum(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  const s = NF.format(n);
  // Intl ca-ES no agrupa els nombres de 4 xifres ("1480"): ho fem a mà per coherència visual
  if (Math.abs(n) >= 1000 && Math.abs(n) < 10000 && Number.isInteger(n)) {
    const abs = Math.abs(n).toString();
    return `${n < 0 ? "−" : ""}${abs.slice(0, 1)}.${abs.slice(1)}`;
  }
  return s.replace("-", "−");
}

/** 41,2 % (el valor ja és un percentatge 0-100). */
export function fmtPct(n: number | null | undefined, decimals: 0 | 1 | 2 = 1): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  const f = decimals === 0 ? NF.format(Math.round(n)) : decimals === 1 ? NF1.format(n) : NF2.format(n);
  return `${f.replace("-", "−")} %`;
}

/** +0,4 pp / −1,2 pp */
export function fmtPp(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  const r = (Math.sign(n) * Math.round(Math.abs(n) * 10)) / 10;
  const s = NF1.format(Math.abs(r));
  return `${r > 0 ? "+" : r < 0 ? "−" : "±"}${s} pp`;
}

/** +3 / −2 / 0 */
export function fmtDelta(n: number): string {
  if (n > 0) return `+${fmtNum(n)}`;
  if (n < 0) return `−${fmtNum(Math.abs(n))}`;
  return "0";
}

/** Percentatge segur (0 si el total és 0). */
export function pct(part: number, total: number): number {
  if (!total) return 0;
  return (part / total) * 100;
}

/** "diumenge, 23 de maig de 2027" a partir de "YYYY-MM-DD" (o ISO). */
export function fmtDataLlarga(data: string | null | undefined): string {
  if (!data) return "—";
  const d = data.length === 10 ? new Date(`${data}T12:00:00Z`) : new Date(data);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("ca-ES", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: data.length === 10 ? "UTC" : ZONA }).format(d);
}

/** "23/05/2027" */
export function fmtDataCurta(data: string | null | undefined): string {
  if (!data) return "—";
  const d = data.length === 10 ? new Date(`${data}T12:00:00Z`) : new Date(data);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("ca-ES", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: data.length === 10 ? "UTC" : ZONA }).format(d);
}

/** "14:32" (hora local de Catalunya). */
export function fmtHora(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("ca-ES", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: ZONA }).format(d);
}

/** "23/05 14:32" */
export function fmtDataHora(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const dia = new Intl.DateTimeFormat("ca-ES", { day: "2-digit", month: "2-digit", timeZone: ZONA }).format(d);
  return `${dia} ${fmtHora(iso)}`;
}

/** "fa 4 min", "fa 2 h", "d'aquí a 3 dies", "ara mateix". */
export function tempsRelatiu(iso: string | null | undefined, ara: number = Date.now()): string {
  if (!iso) return "—";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "—";
  const diff = Math.round((ara - t) / 1000);
  const futur = diff < 0;
  const s = Math.abs(diff);
  let text: string;
  if (s < 10) return "ara mateix";
  if (s < 60) text = `${s} s`;
  else if (s < 3600) text = `${Math.floor(s / 60)} min`;
  else if (s < 86400) text = `${Math.floor(s / 3600)} h`;
  else {
    const dies = Math.floor(s / 86400);
    text = dies === 1 ? "1 dia" : `${dies} dies`;
  }
  return futur ? `d'aquí a ${text}` : `fa ${text}`;
}

/** "6 min", "1 h 20 min" */
export function fmtMinuts(min: number | null | undefined): string {
  if (min === null || min === undefined || Number.isNaN(min)) return "—";
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** Dies naturals des d'avui fins a una data "YYYY-MM-DD" (negatiu si ja ha passat). */
export function diesFins(data: string, ara: Date = new Date()): number {
  const avui = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit" }).format(ara);
  const a = Date.UTC(+avui.slice(0, 4), +avui.slice(5, 7) - 1, +avui.slice(8, 10));
  const b = Date.UTC(+data.slice(0, 4), +data.slice(5, 7) - 1, +data.slice(8, 10));
  return Math.round((b - a) / 86400000);
}

/** "Falten 12 dies" / "És avui" / "Fa 3 dies" */
export function textDiesFins(dies: number): string {
  if (dies === 0) return "És avui";
  if (dies === 1) return "És demà";
  if (dies > 1) return `Falten ${fmtNum(dies)} dies`;
  if (dies === -1) return "Va ser ahir";
  return `Fa ${fmtNum(-dies)} dies`;
}

/** Plural simple: plural(3, "mesa", "meses") → "3 meses" */
export function plural(n: number, singular: string, pluralForm: string): string {
  return `${fmtNum(n)} ${n === 1 ? singular : pluralForm}`;
}

/** Mida de fitxer llegible. */
export function fmtMida(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${NF1.format(bytes / 1024)} kB`;
  return `${NF1.format(bytes / (1024 * 1024))} MB`;
}

/** Inicials ("Anna Roca Puig" → "AR") per a vistes de pantalla gran sense dades personals. */
export function inicials(nom: string | null | undefined): string {
  if (!nom) return "—";
  return nom
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

/**
 * Normalitza una hora escrita a mà a "HH:MM" (24 h): "9" → "09:00", "930" → "09:30",
 * "9.30" → "09:30", "9h" → "09:00". Retorna null si no és una hora vàlida (p. ex. "25:00", "20:5").
 */
export function normalitzaHora(text: string): string | null {
  const t = text.trim().replace(/[.,h]/gi, ":").replace(/:$/, "");
  let h: number, m: number;
  const amb = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (amb) {
    h = +amb[1];
    m = +amb[2];
  } else if (/^\d{1,4}$/.test(t)) {
    if (t.length <= 2) {
      h = +t;
      m = 0;
    } else {
      h = +t.slice(0, t.length - 2);
      m = +t.slice(-2);
    }
  } else return null;
  if (h > 23 || m > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
