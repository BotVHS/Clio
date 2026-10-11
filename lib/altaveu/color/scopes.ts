/**
 * B2 · Scopes calculats al navegador sobre una còpia reduïda del visor (RGBA
 * 8 bits, sense GPU compute): histograma RGB + luma, forma d'ona de luma per
 * columnes i vectorscopi (Cb, Cr BT.709). Pur (testejable).
 */

export interface Histograma {
  r: Uint32Array;
  g: Uint32Array;
  b: Uint32Array;
  y: Uint32Array;
}

const lumaByte = (r: number, g: number, b: number) => Math.min(255, Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b));

export function histograma(px: ArrayLike<number>): Histograma {
  const h: Histograma = { r: new Uint32Array(256), g: new Uint32Array(256), b: new Uint32Array(256), y: new Uint32Array(256) };
  for (let i = 0; i + 3 < px.length; i += 4) {
    h.r[px[i]]++;
    h.g[px[i + 1]]++;
    h.b[px[i + 2]]++;
    h.y[lumaByte(px[i], px[i + 1], px[i + 2])]++;
  }
  return h;
}

/** Densitat de luma per columna: cols × 256 (fila 0 = luma 0) */
export function formaOna(px: ArrayLike<number>, w: number, h: number, cols = w): Uint32Array {
  const out = new Uint32Array(cols * 256);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const c = Math.min(cols - 1, Math.floor((x * cols) / w));
      out[c * 256 + lumaByte(px[i], px[i + 1], px[i + 2])]++;
    }
  return out;
}

/** Vectorscopi n×n: Cb a l'eix x, Cr a l'eix y (amunt), BT.709, centre = gris */
export function vectorscopi(px: ArrayLike<number>, n = 128): Uint32Array {
  const out = new Uint32Array(n * n);
  for (let i = 0; i + 3 < px.length; i += 4) {
    const r = px[i] / 255;
    const g = px[i + 1] / 255;
    const b = px[i + 2] / 255;
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const cb = (b - y) / 1.8556;
    const cr = (r - y) / 1.5748;
    const x = Math.min(n - 1, Math.max(0, Math.round((cb + 0.5) * (n - 1))));
    const yy = Math.min(n - 1, Math.max(0, Math.round((0.5 - cr) * (n - 1))));
    out[yy * n + x]++;
  }
  return out;
}

/** Posició (0..1) d'un color de referència al vectorscopi (marques R, G, B, C, M, Y i to de pell) */
export function posVectorscopi(r: number, g: number, b: number): [number, number] {
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return [(b - y) / 1.8556 + 0.5, 0.5 - (r - y) / 1.5748];
}
