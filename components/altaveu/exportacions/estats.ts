/**
 * Estats visuals d'Altaveu (projectes, exportacions) amb tres nivells d'atenció
 * (docs/altaveu/revisio-ui.md §2.6): en curs (brand), error (vermell) i la resta
 * (neutre). Res de pastilles ni d'una icona o un color per estat.
 */

import { exportActiu, type ExportEstat } from "@/lib/altaveu/base";
import type { ExportResum, ProjecteResum } from "@/lib/altaveu/api";

export type Nivell = "curs" | "error" | "neutre";

export interface EstatVisual {
  nivell: Nivell;
  /** Text curt: «Exportant», «A la cua · 2a», «Per editar», «Error»… */
  text: string;
  /** 0-100 si és en curs i se sap */
  progres: number | null;
  /** Missatge humà d'error (detall tècnic al `title`) */
  error: string | null;
  detall: string | null;
  /** «Per editar» es distingeix pel pes, no pel color */
  destacat: boolean;
}

export const PUNT: Record<Nivell, string> = { curs: "bg-brand", error: "bg-red-600", neutre: "bg-slate-300" };
export const TEXT: Record<Nivell, string> = { curs: "text-text-secondary", error: "text-red-700", neutre: "text-text-secondary" };

const ORDINAL = (n: number) => `${n}a`;

/** Error tècnic → missatge humà d'una línia (el text original va al `title`). */
export function errorHuma(e: string | null | undefined, on: "export" | "recurs" = "export"): string {
  const t = (e ?? "").toLowerCase();
  if (/priva|unavailable|eliminat|removed/.test(t)) return "Vídeo privat o eliminat a YouTube";
  if (/mem[oò]ria|memory|killed|oom/.test(t)) return on === "export" ? "L'exportació ha fallat (memòria)" : "La preparació ha fallat (memòria)";
  if (/disc|espai|no space|enospc/.test(t)) return "No queda espai al servidor";
  if (/timeout|temps/.test(t)) return "Ha trigat massa";
  if (/cancel/.test(t)) return "Cancel·lat";
  return on === "export" ? "L'exportació ha fallat" : "No s'ha pogut preparar el mitjà";
}

export function estatExport(e: Pick<ExportResum, "estat" | "progres" | "posicioCua" | "error" | "fase">): EstatVisual {
  const base = { error: null, detall: e.fase, destacat: false };
  switch (e.estat as ExportEstat) {
    case "PENDENT":
      return { ...base, nivell: "curs", text: e.posicioCua ? `A la cua · ${ORDINAL(e.posicioCua)}` : "A la cua", progres: null };
    case "RENDERITZANT":
      return { ...base, nivell: "curs", text: "Exportant", progres: e.progres };
    case "COMPLETAT":
      return { ...base, nivell: "neutre", text: "Exportat", progres: null };
    case "ERROR":
      return { ...base, nivell: "error", text: "Error", progres: null, error: errorHuma(e.error), detall: e.error };
    default:
      return { ...base, nivell: "neutre", text: "Cancel·lat", progres: null };
  }
}

/** Estat agregat d'un projecte: preparació dels mitjans + darrera exportació. */
export function estatProjecte(p: Pick<ProjecteResum, "preparacio" | "darreraExportacio" | "estat">): EstatVisual {
  const pr = p.preparacio;
  const d = p.darreraExportacio;
  if (p.estat === "ARXIVAT") return { nivell: "neutre", text: "Arxivat", progres: null, error: null, detall: null, destacat: false };
  if (pr.errors > 0) {
    return { nivell: "error", text: "Error", progres: null, error: pr.errors === 1 ? "Un mitjà no s'ha pogut preparar" : `${pr.errors} mitjans no s'han pogut preparar`, detall: null, destacat: false };
  }
  if (pr.actius > 0) {
    return { nivell: "curs", text: "Preparant", progres: null, error: null, detall: pr.total > 1 ? `${pr.llestos} de ${pr.total} mitjans llestos` : null, destacat: false };
  }
  if (d && exportActiu(d.estat)) return estatExport(d);
  if (d?.estat === "ERROR") return estatExport(d);
  if (d?.estat === "COMPLETAT") return { nivell: "neutre", text: d.desactualitzada ? "Modificat" : "Exportat", progres: null, error: null, detall: d.desactualitzada ? "Canvis posteriors a l'última exportació" : null, destacat: false };
  return { nivell: "neutre", text: "Per editar", progres: null, error: null, detall: null, destacat: true };
}

export type GrupProjecte = "editar" | "curs" | "exportats" | "error";

export function grupProjecte(e: EstatVisual): GrupProjecte {
  if (e.nivell === "curs") return "curs";
  if (e.nivell === "error") return "error";
  return e.destacat ? "editar" : "exportats";
}
