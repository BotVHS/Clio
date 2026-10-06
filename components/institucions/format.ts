/** Formatadors compartits del mòdul Institucions. */

export function euro(v: number | string | null | undefined, compacte = false): string {
  if (v === null || v === undefined || v === "") return "—";
  const n = typeof v === "string" ? Number(v) : v;
  if (!Number.isFinite(n)) return "—";
  if (compacte) {
    if (Math.abs(n) >= 1_000_000_000) return `${(n / 1_000_000_000).toLocaleString("ca-ES", { maximumFractionDigits: 1 })} mM€`;
    if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toLocaleString("ca-ES", { maximumFractionDigits: 1 })} M€`;
    if (Math.abs(n) >= 1_000) return `${Math.round(n / 1_000).toLocaleString("ca-ES")} k€`;
  }
  return n.toLocaleString("ca-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
}

export function data(v: string | number | Date | null | undefined, format: "curt" | "llarg" | "mes" = "curt"): string {
  if (v === null || v === undefined || v === "") return "—";
  const d = typeof v === "number" ? new Date(v * 1000) : new Date(v);
  if (Number.isNaN(d.getTime())) return "—";
  if (format === "mes") return d.toLocaleDateString("ca-ES", { month: "long", year: "numeric", timeZone: "UTC" });
  if (format === "llarg") return d.toLocaleDateString("ca-ES", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return d.toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function haFa(v: string | null | undefined): string {
  if (!v) return "mai";
  const s = (Date.now() - new Date(v).getTime()) / 1000;
  if (s < 90) return "fa un moment";
  if (s < 3600) return `fa ${Math.round(s / 60)} min`;
  if (s < 86400 * 2) return `fa ${Math.round(s / 3600)} h`;
  return `fa ${Math.round(s / 86400)} dies`;
}

export const COLOR_SEVERITAT: Record<string, string> = { ALTA: "#B91C1C", MITJANA: "#B45309", BAIXA: "#4B5563" };

export const LABEL_REGLA: Record<string, string> = {
  FRAGMENTACIO: "Possible fraccionament",
  MENOR_LLINDAR: "Menors arran del llindar",
  ADJUDICATARI_RECURRENT: "Adjudicatari recurrent",
  LICITADOR_UNIC: "Una sola oferta",
  SENSE_PUBLICITAT: "Sense publicitat / emergència",
  MODIFICACIO: "Modificació de contracte",
  INCREMENT_RETRIBUCIO: "Increment de retribució",
  CONCENTRACIO_SUBVENCIONS: "Concentració de subvencions",
  DESPESA_TEMATICA: "Despesa temàtica",
  DESVIACIO_PRESSUPOST: "Desviació pressupostària",
  ACTA_IA: "Actes (IA)",
};

export const LABEL_TIPUS_DOC: Record<string, string> = {
  acta: "Acta",
  licitacio: "Contracte",
  subvencio: "Subvenció",
  conveni: "Conveni",
  retribucio: "Retribució",
  agenda: "Agenda",
  pressupost: "Pressupost",
  carrec: "Càrrec",
  alerta: "Alerta",
};

export const COLOR_TIPUS_DOC: Record<string, string> = {
  acta: "#0F4C81",
  licitacio: "#B0001A",
  subvencio: "#15803D",
  conveni: "#7C3AED",
  retribucio: "#B45309",
  agenda: "#0891B2",
  pressupost: "#4B5563",
  carrec: "#BE185D",
  alerta: "#B91C1C",
};

export const LABEL_TIPUS_INSTITUCIO: Record<string, string> = {
  DIPUTACIO: "Diputacions",
  AREA_METROPOLITANA: "Àrea metropolitana",
  CONSELL_COMARCAL: "Consells comarcals",
  COMARCA: "Comarques",
};
