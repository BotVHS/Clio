/**
 * Altaveu v2 — fitxers `sendcmd` (docs/altaveu/v2-pla.md §9.2). Pur.
 *
 * Per als paràmetres animats de filtres que NO admeten expressions per
 * fotograma (colortemperature, colorchannelmixer, gblur, rgbashift…) es genera
 * un fitxer de comandes amb un valor per fotograma, NOMÉS dins de l'interval on
 * el valor canvia (fora, una sola comanda). Els valors es calculen amb les
 * mateixes funcions que la previsualització (lib/altaveu/temps.ts), de manera
 * que cada fotograma rep exactament el valor que avalua `avaluaEscena`.
 *
 * El filtre `sendcmd` va al principi de la cadena del clip: els temps són els
 * de la cadena (temps relatiu al clip, més el desplaçament de la finestra).
 */

import { n } from "./expressions";

export interface OrdreSendcmd {
  /** segons (temps de la cadena on hi ha el filtre sendcmd) */
  t: number;
  /** `filtre@instancia` */
  objectiu: string;
  ordre: string;
  valor: string;
}

/** Mostreja un valor a cada fotograma de [0, durada) i emet una ordre quan canvia. */
export function ordresMostrejades(p: {
  durada: number;
  fps: number;
  objectiu: string;
  ordre: string;
  /** valor a l'instant `t` de la cadena */
  valor: (t: number) => string;
}): OrdreSendcmd[] {
  const out: OrdreSendcmd[] = [];
  const nf = Math.max(1, Math.ceil(p.durada * p.fps - 1e-6));
  let anterior: string | null = null;
  for (let k = 0; k < nf; k++) {
    const t = k / p.fps;
    const v = p.valor(t);
    if (v === anterior) continue;
    anterior = v;
    // Una mica abans del fotograma: s'aplica al fotograma amb pts ≥ t
    out.push({ t: Math.max(0, t - 0.25 / p.fps), objectiu: p.objectiu, ordre: p.ordre, valor: v });
  }
  return out;
}

/** Contingut del fitxer de sendcmd (ordres agrupades per instant). */
export function fitxerSendcmd(ordres: OrdreSendcmd[]): string {
  const perT = new Map<string, OrdreSendcmd[]>();
  for (const o of [...ordres].sort((a, b) => a.t - b.t)) {
    if (!/^[\w@.-]+$/.test(o.objectiu) || !/^\w+$/.test(o.ordre) || /[;,\s'"\\]/.test(o.valor)) throw new Error(`Ordre de sendcmd no vàlida: ${o.objectiu} ${o.ordre} ${o.valor}`);
    const k = n(o.t, 4);
    perT.set(k, [...(perT.get(k) ?? []), o]);
  }
  return Array.from(perT.entries())
    .map(([t, os]) => `${t} ${os.map((o) => `${o.objectiu} ${o.ordre} ${o.valor}`).join(", ")};`)
    .join("\n")
    .concat("\n");
}
