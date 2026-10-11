/**
 * Altaveu v3 · P1 (A2) — detecció de silencis a partir de l'ona del recurs
 * (`ona.json`: pics 0-127 cada 1/hz s, temps del FITXER). Pur.
 */

export interface OpcionsSilencis {
  /** llindar en dBFS (pic): per sota, és silenci. −60..−10 */
  llindarDb: number;
  /** durada mínima d'un silenci per treure'l (s) */
  minDurada: number;
  /** marge que es conserva a cada costat del silenci (s) */
  marge: number;
}

export const SILENCIS_DEFECTE: OpcionsSilencis = { llindarDb: -38, minDurada: 0.6, marge: 0.12 };

/** dBFS d'un pic de l'ona (0-127) */
export function picADb(pic: number): number {
  return pic <= 0 ? -96 : 20 * Math.log10(pic / 127);
}

/**
 * Trams de silenci (temps del recurs = temps del fitxer + `fitxerOffset`) ja
 * escurçats pel marge. Només els de durada ≥ `minDurada` (abans del marge).
 */
export function detectaSilencis(ona: { hz: number; pics: number[] }, op: OpcionsSilencis, fitxerOffset = 0): Array<[number, number]> {
  const { hz, pics } = ona;
  if (!hz || !pics.length) return [];
  const out: Array<[number, number]> = [];
  let ini = -1;
  for (let i = 0; i <= pics.length; i++) {
    const silenci = i < pics.length && picADb(pics[i]) < op.llindarDb;
    if (silenci && ini < 0) ini = i;
    if (!silenci && ini >= 0) {
      const a = ini / hz;
      const b = i / hz;
      if (b - a >= op.minDurada) {
        const aa = a + (ini === 0 ? 0 : op.marge);
        const bb = b - (i === pics.length ? 0 : op.marge);
        if (bb - aa > 0.02) out.push([r3(aa + fitxerOffset), r3(bb + fitxerOffset)]);
      }
      ini = -1;
    }
  }
  return out;
}

/** Intersecció dels silencis amb el tram d'un clip [entrada, sortida] */
export function silencisDelTram(silencis: Array<[number, number]>, entrada: number, sortida: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const [a, b] of silencis) {
    const x = Math.max(a, entrada);
    const y = Math.min(b, sortida);
    if (y - x > 0.02) out.push([x, y]);
  }
  return out;
}

const r3 = (t: number) => Math.round(t * 1000) / 1000;
