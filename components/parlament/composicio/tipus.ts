/**
 * Tipus i utilitats de client de la composició del Parlament (grups i diputats).
 */

import type { GrupTipus } from "@/lib/parlament-composicio";

export interface GrupRow {
  id: string;
  codi: string;
  nom: string;
  sigles: string | null;
  color: string | null;
  tipus: GrupTipus;
  grupPareId: string | null;
  propi: boolean;
  govern: boolean;
  url: string | null;
  dataConstitucio: string | null;
  carrecs: Array<{ carrec: string; diputatCodi?: string | null; nom?: string | null }> | null;
  nDiputats: number | null;
  notes: string | null;
}

export interface DiputatRow {
  id: string;
  codi: string;
  nom: string | null;
  cognoms: string | null;
  nomComplet: string;
  grupId: string | null;
  circumscripcio: string | null;
  partit: string | null;
  carrecGrup: string | null;
  carrecs: Array<{ organ?: string | null; carrec: string; desde?: string | null; fins?: string | null }> | null;
  dataAlta: string | null;
  dataBaixa: string | null;
  actiu: boolean;
  propi: boolean;
  email: string | null;
  web: string | null;
  xarxes: Partial<Record<string, string>> | null;
  foto: string | null;
  biografia: string | null;
  url: string | null;
  notes: string | null;
}

export interface ComposicioData {
  legislatura: string | null;
  legislatures: string[];
  grups: GrupRow[];
  diputats: DiputatRow[];
}

/** Colors de reserva per als grups sense color (ordre estable per codi). */
const PALETA = ["#2563eb", "#dc2626", "#16a34a", "#9333ea", "#ea580c", "#0891b2", "#ca8a04", "#db2777", "#4f46e5", "#65a30d", "#0d9488", "#78716c"];

export function colorGrup(grup: Pick<GrupRow, "color" | "codi"> | null | undefined, index = 0): string {
  if (!grup) return "#94a3b8";
  if (grup.color) return grup.color;
  let h = index;
  for (const ch of grup.codi) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETA[h % PALETA.length];
}

/** Text clar o fosc sobre un color de fons. */
export function textSobre(hex: string): string {
  const m = hex.replace("#", "");
  if (m.length !== 6) return "#fff";
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 160 ? "#0f172a" : "#ffffff";
}

export function etiquetaGrup(g: Pick<GrupRow, "sigles" | "nom"> | null | undefined): string {
  if (!g) return "Sense grup";
  return g.sigles || g.nom.replace(/^Grup Parlamentari\s+(de\s+|d['’]\s*|del\s+|dels\s+)?/i, "");
}

/** Enllaç a la fitxa del diputat a parlament.cat (la del fitxer o la construïda amb el codi). */
export function urlFitxaDiputat(d: Pick<DiputatRow, "url" | "codi">): string | null {
  if (d.url) return d.url;
  return /^\d+$/.test(d.codi) ? `https://www.parlament.cat/web/composicio/diputats-fitxa/index.html?p_codi=${d.codi}` : null;
}

export function formatData(d: string | null): string | null {
  if (!d) return null;
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return d;
  return dt.toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function inicialsDiputat(nom: string): string {
  const parts = nom.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

export const XARXA_LABELS: Record<string, string> = {
  x: "X (Twitter)",
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  youtube: "YouTube",
  linkedin: "LinkedIn",
};

/** URL de la xarxa (accepta usuaris tipus «@nom» per a X/Instagram/TikTok). */
export function urlXarxa(key: string, v: string): string {
  if (/^https?:\/\//i.test(v)) return v;
  const u = v.replace(/^@/, "");
  const base: Record<string, string> = {
    x: "https://x.com/",
    instagram: "https://www.instagram.com/",
    facebook: "https://www.facebook.com/",
    tiktok: "https://www.tiktok.com/@",
    youtube: "https://www.youtube.com/@",
    linkedin: "https://www.linkedin.com/in/",
  };
  return (base[key] ?? "https://") + u;
}
