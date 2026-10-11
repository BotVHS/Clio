/**
 * Altaveu v3 · P1 (A3) — crosses (paraules de farciment) per idioma i
 * detecció sobre les paraules d'un clip. Pur.
 *
 * La llista és editable per projecte (`Edicio.ext["p1.crosses"]`, vegeu
 * lib/altaveu/extensions/p1.ts); si no n'hi ha, s'usa la de l'idioma.
 */

import { normalitzaParaula } from "./paraules";

export const CROSSES: Record<"ca" | "es", string[]> = {
  ca: ["eh", "ehm", "em", "emm", "mm", "mmm", "hmm", "uh", "um", "doncs", "o sigui", "bueno", "bé", "vull dir", "és a dir", "a veure", "diguéssim", "saps", "vale", "tipo", "llavors", "aleshores", "clar"],
  es: ["eh", "em", "mm", "este", "pues", "o sea", "bueno", "vale", "digamos", "a ver", "sabes", "tipo"],
};

/** Crosses per defecte (català): les més segures, sense paraules amb sentit freqüent */
export const CROSSES_DEFECTE: string[] = ["eh", "ehm", "em", "emm", "mm", "mmm", "hmm", "uh", "um", "doncs", "o sigui", "bueno", "vull dir", "diguéssim", "a veure", "saps", "vale"];

export const CLAU_CROSSES = "p1.crosses";

/** Llista vigent (la del projecte o la de per defecte), normalitzada i sense repeticions */
export function llistaCrosses(ext: Record<string, unknown> | undefined): string[] {
  const propia = ext?.[CLAU_CROSSES];
  const base = Array.isArray(propia) ? (propia as unknown[]).filter((x): x is string => typeof x === "string") : CROSSES_DEFECTE;
  const out: string[] = [];
  for (const c of base) {
    const n = c.split(/\s+/).map(normalitzaParaula).filter(Boolean).join(" ");
    if (n && !out.includes(n)) out.push(n);
  }
  return out;
}

export interface Crossa {
  /** índexs de la primera i l'última paraula (inclusiu) */
  a: number;
  b: number;
  text: string;
}

/**
 * Ocurrències de crosses (d'una o més paraules) en una seqüència de paraules.
 * Les de més paraules tenen prioritat i no se solapen. Una crossa d'una sola
 * paraula amb sentit possible («doncs», «bé», «clar»…) només compta si va
 * aïllada per pauses o comes, o repetida; les interjeccions («eh», «em»…)
 * compten sempre.
 */
export function detectaCrosses(paraules: Array<{ t: string; inici: number; fi: number }>, llista: string[]): Crossa[] {
  const norm = paraules.map((w) => normalitzaParaula(w.t));
  const frases = llista.map((c) => c.split(" ")).sort((x, y) => y.length - x.length);
  const out: Crossa[] = [];
  let i = 0;
  while (i < paraules.length) {
    let trobada: string[] | null = null;
    for (const f of frases) {
      if (i + f.length > paraules.length) continue;
      if (f.every((w, k) => norm[i + k] === w)) {
        trobada = f;
        break;
      }
    }
    if (!trobada) {
      i++;
      continue;
    }
    const b = i + trobada.length - 1;
    if (trobada.length > 1 || INTERJECCIONS.has(trobada[0]) || aillada(paraules, i, b)) out.push({ a: i, b, text: paraules.slice(i, b + 1).map((w) => w.t).join(" ") });
    i = b + 1;
  }
  return out;
}

const INTERJECCIONS = new Set(["eh", "ehm", "em", "emm", "mm", "mmm", "hmm", "uh", "um", "este"]);

function aillada(ws: Array<{ t: string; inici: number; fi: number }>, a: number, b: number): boolean {
  const ant = ws[a - 1];
  const seg = ws[b + 1];
  const pausaAbans = !ant || ws[a].inici - ant.fi > 0.25 || /[,.;:?!…]$/.test(ant.t);
  const pausaDespres = !seg || seg.inici - ws[b].fi > 0.25 || /[,;:]$/.test(ws[b].t);
  const repetida = !!seg && normalitzaParaula(seg.t) === normalitzaParaula(ws[b].t);
  return (pausaAbans && pausaDespres) || repetida;
}
