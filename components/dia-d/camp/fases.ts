/**
 * App de camp — fase de la jornada i progrés de les checklists (PUR).
 *
 * La «fase actual» és la que toca per l'hora (Catalunya); si queden punts crítics
 * sense marcar en fases anteriors, es diuen a part perquè no quedin amagats.
 */

import type { Fase, ValorChecklist } from "@/lib/diad-contracte";
import { minutsDeHora } from "./format";

export const ORDRE_FASES_CAMP: Fase[] = ["PREPARACIO", "CONSTITUCIO", "OBERTURA", "VOTACIO", "TANCAMENT", "VOT_CORREU", "ESCRUTINI", "ACTES", "LLIURAMENT", "POSTERIOR"];

export interface EleccioHorari {
  diesFins: number;
  horaObertura: string;
  horaTancament: string;
}

/** Fase que toca segons el dia i l'hora local ("HH:mm"). */
export function faseHoraria(e: EleccioHorari, horaAra: string): Fase {
  if (e.diesFins > 0) return "PREPARACIO";
  if (e.diesFins < 0) return "POSTERIOR";
  const ara = minutsDeHora(horaAra);
  const obertura = minutsDeHora(e.horaObertura);
  const tancament = minutsDeHora(e.horaTancament);
  if (ara < obertura) return "CONSTITUCIO";
  if (ara < obertura + 30) return "OBERTURA";
  if (ara < tancament) return "VOTACIO";
  if (ara < tancament + 15) return "TANCAMENT";
  return "ESCRUTINI";
}

export interface ItemFase {
  id: string;
  fase: Fase;
  critic: boolean;
}

export interface ProgresFase {
  fase: Fase;
  total: number;
  fets: number;
  percentatge: number;
  critics: number;
  criticsPendents: number;
  /** Ítems marcats «No» (alguna cosa falla) */
  no: number;
}

/** Progrés de cada fase (només les que tenen ítems), en l'ordre de la jornada. */
export function progresPerFase(items: readonly ItemFase[], respostes: Readonly<Record<string, ValorChecklist | undefined>>): ProgresFase[] {
  const out: ProgresFase[] = [];
  for (const fase of ORDRE_FASES_CAMP) {
    const del = items.filter((i) => i.fase === fase);
    if (!del.length) continue;
    const fets = del.filter((i) => respostes[i.id]).length;
    const critics = del.filter((i) => i.critic);
    out.push({
      fase,
      total: del.length,
      fets,
      percentatge: Math.round((fets / del.length) * 100),
      critics: critics.length,
      criticsPendents: critics.filter((i) => !respostes[i.id]).length,
      no: del.filter((i) => respostes[i.id] === "NO").length,
    });
  }
  return out;
}

/** Fases anteriors a `actual` que encara tenen punts crítics sense marcar. */
export function fasesAmbCriticsPendents(progres: readonly ProgresFase[], actual: Fase): ProgresFase[] {
  const idx = ORDRE_FASES_CAMP.indexOf(actual);
  return progres.filter((p) => ORDRE_FASES_CAMP.indexOf(p.fase) < idx && p.fase !== "PREPARACIO" && p.criticsPendents > 0);
}

/** Següent ítem a revisar d'una fase: primer els crítics pendents, després la resta, en ordre. */
export function seguentPendent<T extends ItemFase>(items: readonly T[], respostes: Readonly<Record<string, ValorChecklist | undefined>>, fase: Fase): T | null {
  const del = items.filter((i) => i.fase === fase && !respostes[i.id]);
  return del.find((i) => i.critic) ?? del[0] ?? null;
}

/** Fase que s'ha de mostrar en obrir la checklist: la que toca, si té ítems; si no, la primera posterior que en tingui. */
export function faseVisible(progres: readonly ProgresFase[], actual: Fase): Fase | null {
  if (!progres.length) return null;
  if (progres.some((p) => p.fase === actual)) return actual;
  const idx = ORDRE_FASES_CAMP.indexOf(actual);
  return progres.find((p) => ORDRE_FASES_CAMP.indexOf(p.fase) > idx)?.fase ?? progres[progres.length - 1].fase;
}
