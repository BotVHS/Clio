/**
 * Dia D (Clio) — tons visuals per estat (fons -50 + text -700/-800, A-uiux §0) i etiquetes.
 * PUR (sense JSX): els components hi afegeixen la icona.
 */

import { DIAD_ETIQUETES } from "@/lib/diad-contracte";
import type {
  EstatActa,
  EstatAcces,
  EstatAcreditacio,
  EstatCobertura,
  EstatEleccio,
  EstatTriatge,
  Gravetat,
  Prioritat,
} from "@/lib/diad-contracte";

export type To = "ok" | "avis" | "error" | "curs" | "neutre" | "local" | "critic" | "marca";

export const CLASSES_TO: Record<To, string> = {
  ok: "bg-emerald-50 text-emerald-800 border-emerald-200",
  avis: "bg-amber-50 text-amber-800 border-amber-200",
  error: "bg-red-50 text-red-700 border-red-200",
  curs: "bg-sky-50 text-sky-800 border-sky-200",
  neutre: "bg-background text-text-secondary border-border",
  local: "bg-indigo-50 text-indigo-800 border-indigo-200",
  // Única excepció a la regla -50: ordre de prioritat immediata (A-uiux §0)
  critic: "bg-red-600 text-white border-red-600",
  marca: "bg-brand-light text-brand border-brand/20",
};

/** Color de vora esquerra (files de safata, targetes d'alerta). */
export const VORA_TO: Record<To, string> = {
  ok: "border-l-emerald-500",
  avis: "border-l-amber-500",
  error: "border-l-red-500",
  curs: "border-l-sky-500",
  neutre: "border-l-border",
  local: "border-l-indigo-500",
  critic: "border-l-red-600",
  marca: "border-l-brand",
};

/** Color de farciment de barres. */
export const BARRA_TO: Record<To, string> = {
  ok: "bg-emerald-500",
  avis: "bg-amber-500",
  error: "bg-red-500",
  curs: "bg-sky-500",
  neutre: "bg-text-tertiary",
  local: "bg-indigo-500",
  critic: "bg-red-600",
  marca: "bg-brand",
};

export const TO_COBERTURA: Record<EstatCobertura, To> = { COBERTA: "ok", ASSIGNADA: "curs", ABSENT: "error", SENSE_INTERVENTOR: "avis" };
export const TO_ACTA: Record<EstatActa, To> = { PENDENT_IA: "neutre", PROCESSANT_IA: "curs", PENDENT_REVISIO: "avis", VALIDADA: "ok", AMB_DISCREPANCIES: "error", REBUTJADA: "neutre" };
export const TO_TRIATGE: Record<EstatTriatge, To> = { OBERTA: "avis", PRESA: "curs", EN_CURS: "curs", RESOLTA: "ok", CANCELLADA: "neutre", DESCARTADA: "neutre" };
export const TO_GRAVETAT: Record<Gravetat, To> = { BAIXA: "curs", MITJANA: "avis", ALTA: "error", CRITICA: "critic" };
export const TO_PRIORITAT: Record<Prioritat, To> = { URGENT: "critic", ALTA: "error", NORMAL: "neutre", BAIXA: "neutre" };
export const TO_ACREDITACIO: Record<EstatAcreditacio, To> = { PENDENT_DADES: "avis", PREPARADA: "curs", PRESENTADA_JE: "curs", ACREDITADA: "ok", REBUTJADA: "error", ANULLADA: "neutre" };
export const TO_ACCES: Record<EstatAcces, To> = { ACTIU: "ok", CADUCAT: "neutre", REVOCAT: "neutre", BLOQUEJAT: "error" };
export const TO_ELECCIO: Record<EstatEleccio, To> = { PREPARACIO: "marca", ACTIVA: "ok", ESCRUTINI: "curs", TANCADA: "neutre", ARXIVADA: "neutre" };

export const ETIQUETA_ACCES: Record<EstatAcces, string> = { ACTIU: "Actiu", CADUCAT: "Caducat", REVOCAT: "Revocat", BLOQUEJAT: "Bloquejat (PIN)" };

export const E = DIAD_ETIQUETES;

/** To de l'element de safata (gravetat de la incidència o prioritat de la sol·licitud). */
export function toElement(el: { gravetat: Gravetat | null; prioritat: Prioritat }): To {
  if (el.gravetat) return TO_GRAVETAT[el.gravetat];
  if (el.prioritat === "URGENT") return "critic";
  if (el.prioritat === "ALTA") return "error";
  if (el.prioritat === "NORMAL") return "avis";
  return "curs";
}

/** Etiqueta curta de gravetat/urgència d'un element. */
export function etiquetaElement(el: { gravetat: Gravetat | null; prioritat: Prioritat }): string {
  if (el.gravetat) return DIAD_ETIQUETES.gravetat[el.gravetat];
  return DIAD_ETIQUETES.prioritat[el.prioritat];
}

/** To per a la cobertura en percentatge. */
export function toPercentatge(p: number): To {
  if (p >= 90) return "ok";
  if (p >= 60) return "avis";
  return "error";
}

/** To d'una diferència en punts percentuals (A-uiux §3.5). */
export function toDiferenciaPp(pp: number): To {
  const a = Math.abs(pp);
  if (a < 0.5) return "ok";
  if (a <= 1.5) return "avis";
  return "error";
}
