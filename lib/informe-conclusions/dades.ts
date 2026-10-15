/**
 * PDF de les conclusions d'un ple — dades (part pura).
 */

import type { InformeConclusions } from "../municipi-conclusions";
import type { GrupBasic, RegidorBasic } from "../municipi-preparacio-api";
import { enllacVideoPle } from "../municipi-plens";

export interface ConclusionsPdfDades {
  municipi: { nom: string };
  preparacio: { id: string; titol: string; dataPle: string | null };
  conclusions: InformeConclusions;
  versio: { id: string; origen: "APP" | "MCP"; model: string | null; createdAt: string; numero: number; total: number; avisos: string[] };
  grups: GrupBasic[];
  regidors: RegidorBasic[];
  /** Vídeo del ple vinculat (per enllaçar els minuts) */
  video: { youtubeId: string; font?: string; url?: string } | null;
  generat: { at: string; per: string };
}

export function nomFitxerConclusions(titol: string, ara: Date | string = new Date()): string {
  const d = typeof ara === "string" ? new Date(ara) : ara;
  const base = titol
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "ple";
  return `conclusions-${base.toLowerCase()}-${d.toISOString().slice(0, 10)}.pdf`;
}

/** Nom d'un grup (sigles) o regidor a partir dels ids */
export function nomQui(d: Pick<ConclusionsPdfDades, "grups" | "regidors">, q: { grupId?: string; regidorId?: string; nom?: string } | undefined): string {
  if (!q) return "";
  const r = q.regidorId ? d.regidors.find((x) => x.id === q.regidorId) : undefined;
  const g = q.grupId ? d.grups.find((x) => x.id === q.grupId) : r?.grupId ? d.grups.find((x) => x.id === r.grupId) : undefined;
  const nomG = g ? g.sigles || g.nom : "";
  if (r) return nomG ? `${r.nom} (${nomG})` : r.nom;
  return q.nom || nomG;
}

export function urlMinut(d: Pick<ConclusionsPdfDades, "video">, s: number | undefined): string | null {
  if (!d.video || s == null) return null;
  return enllacVideoPle({ font: d.video.font, youtubeUrl: d.video.url, youtubeId: d.video.youtubeId }, s);
}
