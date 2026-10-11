/**
 * Altaveu v3 (P6) — ANÀLISI DE FLAIXOS (fotosensibilitat; docs/altaveu/biblioteca-efectes.md §9.3).
 * Pur (sense dependències): s'executa sobre fotogrames RGBA ja renderitzats
 * (scripts/altaveu/importa-gl-transitions.ts amb altaveu-gl, o un proxy d'un
 * vídeo exportat).
 *
 * Criteri (aproximació de WCAG 2.3.1): un flaix és un parell de canvis oposats
 * de luminància relativa ≥ 0,1 on el to més fosc és < 0,8. El quadre es divideix
 * en 6×6 cel·les (cadascuna ≈ el llindar d'àrea); es compten els flaixos de cada
 * cel·la en qualsevol finestra d'1 s.
 *   - risc «alt»: > 3 flaixos en 1 s en alguna cel·la, o ≥ 3 amb ≥ 25 % del quadre;
 *   - risc «baix»: almenys un flaix que afecta ≥ 25 % del quadre;
 *   - «cap»: la resta.
 */

export const VERSIO_ANALISI = "clio-flaixos-1";

export interface ResultatFlaixos {
  /** màxim de flaixos d'una cel·la en una finestra d'1 s */
  flaixosPerSegon: number;
  /** fracció màxima del quadre (cel·les) amb algun flaix dins la mateixa finestra d'1 s */
  areaMax: number;
  versio: string;
  risc: "cap" | "baix" | "alt";
}

function lineal(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}
const LIN = Array.from({ length: 256 }, (_, i) => lineal(i));

/** Luminància relativa mitjana de cada cel·la (n×n) d'un fotograma RGBA */
export function luminanciaCelles(dades: Uint8Array | Uint8ClampedArray, w: number, h: number, n = 6): number[] {
  const out = new Array<number>(n * n).fill(0);
  const comptes = new Array<number>(n * n).fill(0);
  const pas = Math.max(1, Math.floor(Math.min(w, h) / 96));
  for (let y = 0; y < h; y += pas) {
    const cy = Math.min(n - 1, Math.floor((y * n) / h));
    for (let x = 0; x < w; x += pas) {
      const cx = Math.min(n - 1, Math.floor((x * n) / w));
      const i = (y * w + x) * 4;
      out[cy * n + cx] += 0.2126 * LIN[dades[i]] + 0.7152 * LIN[dades[i + 1]] + 0.0722 * LIN[dades[i + 2]];
      comptes[cy * n + cx]++;
    }
  }
  return out.map((v, i) => (comptes[i] ? v / comptes[i] : 0));
}

/** Instants (índex de fotograma) en què es completa un flaix (dos canvis oposats) en una sèrie de luminància */
export function flaixosSerie(serie: number[]): number[] {
  const out: number[] = [];
  if (!serie.length) return out;
  let ext = serie[0];
  let dir = 0;
  let canvis = 0;
  for (let i = 1; i < serie.length; i++) {
    const v = serie[i];
    if (dir > 0 && v > ext) ext = v;
    else if (dir < 0 && v < ext) ext = v;
    else if (Math.abs(v - ext) >= 0.1) {
      // Canvi en sentit contrari (o el primer): compta si el to fosc és < 0,8
      if (Math.min(v, ext) < 0.8) {
        canvis++;
        if (canvis % 2 === 0) out.push(i);
      }
      dir = v > ext ? 1 : -1;
      ext = v;
    }
  }
  return out;
}

/**
 * Analitza una seqüència de fotogrames (cada un, luminàncies per cel·la de
 * `luminanciaCelles`) a `fps`.
 */
export function analitzaFlaixos(celles: number[][], fps: number): ResultatFlaixos {
  const n = celles[0]?.length ?? 0;
  const finestra = Math.max(1, Math.round(fps));
  const perCella: number[][] = [];
  for (let c = 0; c < n; c++) perCella.push(flaixosSerie(celles.map((f) => f[c])));
  let maxF = 0;
  let maxArea = 0;
  const T = celles.length;
  for (let t0 = 0; t0 < Math.max(1, T - finestra + 1); t0++) {
    let area = 0;
    for (const f of perCella) {
      const k = f.filter((i) => i >= t0 && i < t0 + finestra).length;
      if (k > maxF) maxF = k;
      if (k > 0) area++;
    }
    if (n && area / n > maxArea) maxArea = area / n;
  }
  const risc = maxF > 3 || (maxF >= 3 && maxArea >= 0.25) ? "alt" : maxF >= 1 && maxArea >= 0.25 ? "baix" : "cap";
  return { flaixosPerSegon: maxF, areaMax: Math.round(maxArea * 100) / 100, versio: VERSIO_ANALISI, risc };
}
