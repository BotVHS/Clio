/**
 * Estat de l'àudio de la previsualització (pur, sense DOM) — diagnosi de
 * «es veu però no es sent» (docs/altaveu/rendiment.md, «Àudio»).
 *
 * Causes cobertes pel MotorAudio i el Sincronitzador:
 *   - AudioContext suspès per la política d'autoplay (creat o represa fora d'un
 *     gest) o suspès pel navegador (canvi de pestanya, iOS «interrupted» en
 *     tornar de segon pla): es reprèn en el gest següent i en `statechange`.
 *   - Elements `<video>`/`<audio>` silenciats perquè `play()` amb so s'ha
 *     refusat (NotAllowedError): es desmuten en el gest següent.
 *   - `element.volume` = 0 que el camí de reserva havia posat ABANS de crear
 *     l'AudioContext (en pausa el guany és 0): un cop l'element passa per
 *     WebAudio, el volum de l'element continua multiplicant i el clip quedava
 *     mut per sempre. Ara, en encaminar-lo, volum 1 i `muted` = false.
 *   - Guanys NaN, negatius o infinits (corbes, fosos, volum −∞): es tallen a
 *     [0, GUANY_MAX] (un NaN feia petar `setTargetAtTime` dins del bucle).
 */

/** +24 dB: més enllà és un error de dades, no una intenció */
export const GUANY_MAX = 16;

/** Guany lineal segur per a un AudioParam (NaN, ±∞ i negatius → 0; sostre GUANY_MAX) */
export function guanySegur(x: number): number {
  if (!Number.isFinite(x) || x <= 0) return 0;
  return Math.min(GUANY_MAX, x);
}

export type EstatAudio =
  /** encara no hi ha AudioContext (cap gest de l'usuari) */
  | "inactiu"
  /** sona */
  | "actiu"
  /** el navegador no deixa sonar: cal un toc/clic («Toca per activar el so») */
  | "bloquejat"
  /** sense WebAudio (iOS antic): `element.volume`, sense ducking ni efectes */
  | "reserva";

export interface EntradaEstatAudio {
  reserva: boolean;
  /** estat de l'AudioContext (null si no s'ha creat) */
  ctx: AudioContextState | "interrupted" | null;
  /** elements silenciats per la política d'autoplay */
  mutsPerPolitica: number;
}

export function estatAudio(x: EntradaEstatAudio): EstatAudio {
  if (x.mutsPerPolitica > 0) return "bloquejat";
  if (x.reserva) return "reserva";
  if (x.ctx == null || x.ctx === "closed") return "inactiu";
  return x.ctx === "running" ? "actiu" : "bloquejat";
}

/**
 * L'indicador «Toca per activar el so» es mostra si es reprodueix, l'àudio és
 * bloquejat i fa una estona que dura (el `resume()` dins del gest triga uns
 * mil·lisegons a passar a «running»: sense marge, parpellejaria).
 */
export function mostraAvisBloqueig(estat: EstatAudio, reproduint: boolean, msBloquejat: number, marge = 450): boolean {
  return reproduint && estat === "bloquejat" && msBloquejat >= marge;
}
