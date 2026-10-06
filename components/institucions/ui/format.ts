/**
 * Formatació econòmica i de xifres per al mòdul Institucions (català).
 * Part pura: s'importa des del servidor i del client.
 */

const LOCALE = "ca-ES";

/** 1234567 → "1,2 M€"; 45200 → "45,2 k€"; 830 → "830 €". */
export function formatEuroCompacte(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  const a = Math.abs(v);
  if (a >= 1e9) return `${(v / 1e9).toLocaleString(LOCALE, { maximumFractionDigits: 2 })} mM€`;
  if (a >= 1e6) return `${(v / 1e6).toLocaleString(LOCALE, { maximumFractionDigits: 1 })} M€`;
  if (a >= 1e3) return `${(v / 1e3).toLocaleString(LOCALE, { maximumFractionDigits: a >= 1e5 ? 0 : 1 })} k€`;
  return `${Math.round(v).toLocaleString(LOCALE)} €`;
}

/** 1234567.8 → "1.234.568 €" */
export function formatEuro(v: number | string | null | undefined, decimals = 0): string {
  if (v === null || v === undefined || v === "") return "—";
  const n = typeof v === "string" ? Number(v) : v;
  if (Number.isNaN(n)) return "—";
  return n.toLocaleString(LOCALE, { style: "currency", currency: "EUR", maximumFractionDigits: decimals, minimumFractionDigits: decimals });
}

/** Variació relativa: 0.124 → "+12,4 %"; -0.03 → "−3,0 %". */
export function formatDelta(ratio: number, decimals = 1): string {
  const s = Math.abs(ratio * 100).toLocaleString(LOCALE, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return `${ratio > 0 ? "+" : ratio < 0 ? "−" : "±"}${s} %`;
}

/** Valor per habitant: "37,4 €/hab." */
export function formatPerHabitant(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return `${v.toLocaleString(LOCALE, { maximumFractionDigits: v < 100 ? 1 : 0 })} €/hab.`;
}
