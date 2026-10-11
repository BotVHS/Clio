/**
 * Altaveu v3 · P4 (D8) — ajustar la durada d'una música tallant o repetint
 * COMPASSOS sencers perquè encaixi amb el vídeo. PUR.
 *
 * Es conserva el principi i el final de la cançó (l'entrada i la sortida
 * musicals): si sobra música, es treuen compassos del mig; si en falta, es
 * repeteixen compassos del mig. Els talls cauen sempre en un primer temps de
 * compàs; el fos creuat el fa l'expansor «fosos-creuats» (D7) amb
 * `PistaAudio.fosCreuat`.
 */

export interface EntradaCompassos {
  /** temps del recurs on comença la música (es desplaça al primer temps més proper) */
  entrada: number;
  /** final disponible del recurs (s, temps del recurs) */
  fiRecurs: number;
  bpm: number;
  /** temps per compàs */
  compas: number;
  /** temps del recurs d'un primer temps de compàs */
  primerTemps: number;
  /** durada que ha d'ocupar a la línia de temps (s) */
  objectiu: number;
  /** compassos mínims que es conserven al final (defecte 4) */
  compassosFinal?: number;
}

export interface TramMusica {
  /** temps del recurs */
  entrada: number;
  sortida: number;
  /** posició relativa a l'inici del clip original (s) */
  inici: number;
}

export interface PlaCompassos {
  trams: TramMusica[];
  /** durada d'un compàs (s) */
  compasS: number;
  /** compassos de música resultants */
  compassos: number;
  /** durada total (s) */
  durada: number;
  /** l'últim tram s'ha retallat al final del vídeo (cal fosa de sortida) */
  retallat: boolean;
}

/** Durada d'un compàs (s) */
export function duradaCompas(bpm: number, compas: number): number {
  return (compas * 60) / Math.max(1, bpm);
}

/**
 * Planifica els trams. Retorna null si no hi ha cap compàs sencer disponible.
 */
export function planificaCompassos(x: EntradaCompassos): PlaCompassos | null {
  const L = duradaCompas(x.bpm, x.compas);
  if (!(L > 0) || !(x.objectiu > 0)) return null;
  // Graella de compassos (temps del recurs)
  const k0 = Math.round((x.entrada - x.primerTemps) / L);
  let s0 = x.primerTemps + k0 * L;
  if (s0 < 0) s0 += L * Math.ceil(-s0 / L);
  const B = Math.floor((x.fiRecurs - s0) / L + 1e-6);
  if (B < 1) return null;
  const N = Math.max(1, Math.round(x.objectiu / L));
  const t = Math.min(x.compassosFinal ?? 4, Math.floor(B / 2), Math.floor(N / 2));
  // Seqüència d'índexs de compàs
  const seq: number[] = [];
  if (N <= B) {
    const cap = N - Math.min(t, N);
    for (let i = 0; i < cap; i++) seq.push(i);
    for (let i = B - (N - cap); i < B; i++) seq.push(i);
  } else {
    const cos = B - t;
    for (let i = 0; i < cos; i++) seq.push(i);
    // Es repeteix el mig (a partir del primer quart, per no tornar a la introducció)
    const iniciBucle = Math.min(cos - 1, Math.floor(cos / 4));
    let i = iniciBucle;
    while (seq.length < N - t) {
      seq.push(i);
      i = i + 1 >= cos ? iniciBucle : i + 1;
    }
    for (let j = B - t; j < B; j++) seq.push(j);
  }
  // Agrupa compassos contigus en trams
  const trams: TramMusica[] = [];
  let pos = 0;
  for (let i = 0; i < seq.length; ) {
    let j = i;
    while (j + 1 < seq.length && seq[j + 1] === seq[j] + 1) j++;
    const a = s0 + seq[i] * L;
    const b = s0 + (seq[j] + 1) * L;
    trams.push({ entrada: r3(a), sortida: r3(b), inici: r3(pos) });
    pos += b - a;
    i = j + 1;
  }
  let retallat = false;
  const total = N * L;
  if (total > x.objectiu + 0.05) {
    // Retalla l'últim tram al final del vídeo
    const ult = trams[trams.length - 1];
    const sobra = total - x.objectiu;
    if (ult.sortida - sobra > ult.entrada + 0.1) {
      ult.sortida = r3(ult.sortida - sobra);
      retallat = true;
    }
  }
  const durada = trams.reduce((s, tr) => s + tr.sortida - tr.entrada, 0);
  return { trams, compasS: L, compassos: N, durada: r3(durada), retallat };
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
