/**
 * Altaveu v3 · P4 (D6) — model del mesclador. PUR (render i previsualització).
 *
 *   clip (volum, foses, efectes del clip, panoràmica del clip)
 *     → pista d'àudio (efectes de la pista, panoràmica; el volum de la pista
 *       ja entra al guany del clip, com a la v2)
 *     → bus (veu · música · efectes, o un bus propi `PistaAudio.busId`):
 *       efectes, volum, panoràmica, silenci i solo
 *     → màster (normalització, limitador).
 *
 * Els tres busos de ROL són implícits; si l'usuari en toca el fader, es desa
 * un `BusAudio` amb id = rol ("veu" | "musica" | "efectes") a `Edicio.busos`.
 * L'àudio dels clips de vídeo va directament al bus del seu rol.
 */

import type { BusAudio, Edicio, EfecteAplicat, Pista } from "../edicio";

export type RolAudio = "veu" | "musica" | "efectes";
export const ROLS_AUDIO: readonly RolAudio[] = ["veu", "musica", "efectes"];
export const NOMS_ROL: Record<RolAudio, string> = { veu: "Veu", musica: "Música", efectes: "Efectes" };

export function esRol(id: string): id is RolAudio {
  return id === "veu" || id === "musica" || id === "efectes";
}

/** Bus efectiu (id) d'una pista o d'un clip de vídeo d'un rol */
export function busDePista(e: Pick<Edicio, "busos">, p: Pista, rolClip: RolAudio): string {
  if (p.tipus === "audio") {
    if (p.busId && !esRol(p.busId) && e.busos?.some((b) => b.id === p.busId)) return p.busId;
    return p.busId && esRol(p.busId) ? p.busId : p.rol;
  }
  return rolClip;
}

/** Bus desat (o el neutre per defecte si és de rol i no n'hi ha) */
export function busPerId(e: Pick<Edicio, "busos">, id: string): BusAudio | null {
  const b = e.busos?.find((x) => x.id === id);
  if (b) return b;
  if (esRol(id)) return { id, nom: NOMS_ROL[id], volum: 0, efectes: [] };
  return null;
}

/** Tots els busos del mesclador: els tres de rol i els propis */
export function busosMesclador(e: Pick<Edicio, "busos">): BusAudio[] {
  const out: BusAudio[] = ROLS_AUDIO.map((r) => busPerId(e, r)!);
  for (const b of e.busos ?? []) if (!esRol(b.id)) out.push(b);
  return out;
}

/** El bus sona (silenci i solo dels busos) */
export function busAudible(e: Pick<Edicio, "busos">, id: string): boolean {
  const b = busPerId(e, id);
  if (!b || b.silenciat) return false;
  const hiHaSolo = (e.busos ?? []).some((x) => x.solo);
  return !hiHaSolo || !!b.solo;
}

export const efectesActius = (efs: EfecteAplicat[] | undefined) => (efs ?? []).filter((x) => x.actiu);

/** El bus modifica el senyal (cal processar-lo al render) */
export function busActiu(b: BusAudio | null): boolean {
  return !!b && (Math.abs(b.volum) > 1e-6 || Math.abs(b.pan ?? 0) > 0.005 || efectesActius(b.efectes).length > 0);
}

/** La pista d'àudio modifica el senyal (efectes o panoràmica) */
export function pistaProcessada(p: Pista): boolean {
  return p.tipus === "audio" && (Math.abs(p.pan ?? 0) > 0.005 || efectesActius(p.efectes).length > 0);
}

/**
 * L'edició fa servir alguna funció del mesclador v3 (si no, el render
 * produeix EXACTAMENT el mateix graf que la v2).
 */
export function usaMesclaV3(e: Edicio): boolean {
  if ((e.busos ?? []).some((b) => busActiu(b) || b.silenciat || b.solo)) return true;
  for (const p of e.pistes) {
    if (p.tipus === "grafics") continue;
    if (pistaProcessada(p)) return true;
    if (p.tipus === "audio" && p.busId) return true;
    for (const c of p.clips) if ((c.tipus === "video" || c.tipus === "audio") && Math.abs(c.audio.pan ?? 0) > 0.005) return true;
  }
  return false;
}
