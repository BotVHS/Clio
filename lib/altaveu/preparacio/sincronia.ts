/**
 * Altaveu v3 · P1 (D4) — sincronització de dues fonts per correlació d'àudio.
 * Pur (TS, CPU; sense dependències): s'importa al servidor (API
 * `recursos/sincronitza`) i als tests.
 *
 * Mètode: de l'ona de cada recurs (pics 0-127 a `hz`, `ona.json`) es treu una
 * ENVOLUPANT de baixa freqüència (log-energia → derivada positiva, «onsets»,
 * sense la mitjana i normalitzada), es fa la correlació creuada amb FFT
 * (radix 2, zero-padding a ≥ 2N) i el pic dona el desfasament, refinat amb
 * una paràbola. La confiança combina la correlació normalitzada al pic i la
 * distància respecte del segon pic.
 */

// ─── FFT ──────────────────────────────────────────────────────────────────────

/** FFT complexa in situ (radix 2, iterativa). `invers` aplica la conjugada i divideix per n. */
export function fft(re: Float64Array, im: Float64Array, invers = false): void {
  const n = re.length;
  if (n & (n - 1)) throw new Error("La mida de la FFT ha de ser una potència de 2");
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i];
      re[i] = re[j];
      re[j] = t;
      t = im[i];
      im[i] = im[j];
      im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((invers ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    const meitat = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < meitat; k++) {
        const a = i + k;
        const b = a + meitat;
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
  if (invers) {
    for (let i = 0; i < n; i++) {
      re[i] /= n;
      im[i] /= n;
    }
  }
}

function potencia2(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

/**
 * Correlació creuada c[L] = Σ a[t + L] · b[t] per a L ∈ [−(nb−1), na−1], amb FFT.
 * Retorna l'array i l'índex del lag 0 (c[zero] ↔ L = 0).
 */
export function correlacioCreuada(a: Float64Array, b: Float64Array): { c: Float64Array; zero: number } {
  const n = potencia2(a.length + b.length);
  const ar = new Float64Array(n);
  const ai = new Float64Array(n);
  const br = new Float64Array(n);
  const bi = new Float64Array(n);
  ar.set(a);
  br.set(b);
  fft(ar, ai);
  fft(br, bi);
  // A · conj(B)
  for (let i = 0; i < n; i++) {
    const r = ar[i] * br[i] + ai[i] * bi[i];
    const im = ai[i] * br[i] - ar[i] * bi[i];
    ar[i] = r;
    ai[i] = im;
  }
  fft(ar, ai, true);
  // lags positius a [0, na), negatius al final
  const c = new Float64Array(a.length + b.length - 1);
  const zero = b.length - 1;
  for (let L = -(b.length - 1); L < a.length; L++) c[zero + L] = ar[(L + n) % n];
  return { c, zero };
}

// ─── Envolupant ───────────────────────────────────────────────────────────────

/**
 * Envolupant per correlar: log-energia dels pics, suavitzada, derivada positiva
 * (onsets) i normalitzada (mitjana 0, desviació 1). Robusta a diferències de
 * guany i de micròfon entre càmeres.
 */
export function envolupant(pics: ArrayLike<number>): Float64Array {
  const n = pics.length;
  const lg = new Float64Array(n);
  for (let i = 0; i < n; i++) lg[i] = Math.log10(1 + Math.max(0, pics[i]));
  // suavitzat (finestra de 3)
  const s = new Float64Array(n);
  for (let i = 0; i < n; i++) s[i] = (lg[Math.max(0, i - 1)] + lg[i] + lg[Math.min(n - 1, i + 1)]) / 3;
  const d = new Float64Array(n);
  for (let i = 1; i < n; i++) d[i] = Math.max(0, s[i] - s[i - 1]);
  // barreja: onsets + una mica de la forma (perquè els trams amb veu contínua també pesin)
  const out = new Float64Array(n);
  let mitjana = 0;
  for (let i = 0; i < n; i++) {
    out[i] = d[i] + 0.25 * s[i];
    mitjana += out[i];
  }
  mitjana /= Math.max(1, n);
  let v = 0;
  for (let i = 0; i < n; i++) {
    out[i] -= mitjana;
    v += out[i] * out[i];
  }
  const sd = Math.sqrt(v / Math.max(1, n)) || 1;
  for (let i = 0; i < n; i++) out[i] /= sd;
  return out;
}

// ─── Sincronització ───────────────────────────────────────────────────────────

export interface ResultatSincronia {
  /**
   * Desfasament (s, temps del FITXER): el fitxer B a l'instant u correspon al
   * fitxer A a l'instant u + desfasament.
   */
  desfasament: number;
  /** 0..1 */
  confianca: number;
}

/** Pearson entre a[t + L] i b[t] a la zona on se solapen */
function pearsonAlLag(a: Float64Array, b: Float64Array, L: number): number {
  const i0 = Math.max(0, -L);
  const i1 = Math.min(b.length, a.length - L);
  const n = i1 - i0;
  if (n < 8) return 0;
  let sa = 0;
  let sb = 0;
  for (let t = i0; t < i1; t++) {
    sa += a[t + L];
    sb += b[t];
  }
  const ma = sa / n;
  const mb = sb / n;
  let num = 0;
  let va = 0;
  let vb = 0;
  for (let t = i0; t < i1; t++) {
    const x = a[t + L] - ma;
    const y = b[t] - mb;
    num += x * y;
    va += x * x;
    vb += y * y;
  }
  return va > 0 && vb > 0 ? num / Math.sqrt(va * vb) : 0;
}

/**
 * Troba el desfasament entre dues ones (pics a `hz`). `maxDesplacament` (s)
 * limita la cerca. Mínim de solapament: 3 s.
 */
export function sincronitzaOnes(a: { hz: number; pics: ArrayLike<number> }, b: { hz: number; pics: ArrayLike<number> }, opcions: { maxDesplacament?: number } = {}): ResultatSincronia | null {
  if (a.hz !== b.hz || !a.hz) return null;
  const hz = a.hz;
  if (a.pics.length < hz * 2 || b.pics.length < hz * 2) return null;
  const ea = envolupant(a.pics);
  const eb = envolupant(b.pics);
  const { c, zero } = correlacioCreuada(ea, eb);
  const max = opcions.maxDesplacament != null ? Math.round(opcions.maxDesplacament * hz) : Infinity;
  const minSolap = Math.min(3 * hz, Math.floor(Math.min(ea.length, eb.length) * 0.5));
  // normalització pel solapament (lags amb poc solapament no guanyen per soroll)
  let millor = -Infinity;
  let lagMillor = 0;
  const valors = new Float64Array(c.length);
  for (let k = 0; k < c.length; k++) {
    const L = k - zero;
    if (Math.abs(L) > max) {
      valors[k] = -Infinity;
      continue;
    }
    const solap = Math.min(eb.length, ea.length - L) - Math.max(0, -L);
    if (solap < minSolap) {
      valors[k] = -Infinity;
      continue;
    }
    const v = c[k] / solap;
    valors[k] = v;
    if (v > millor) {
      millor = v;
      lagMillor = L;
    }
  }
  if (!Number.isFinite(millor)) return null;
  // refinament parabòlic
  const k = lagMillor + zero;
  let frac = 0;
  if (k > 0 && k < valors.length - 1 && Number.isFinite(valors[k - 1]) && Number.isFinite(valors[k + 1])) {
    const y0 = valors[k - 1];
    const y1 = valors[k];
    const y2 = valors[k + 1];
    const den = y0 - 2 * y1 + y2;
    if (den < 0) frac = Math.max(-0.5, Math.min(0.5, (0.5 * (y0 - y2)) / den));
  }
  // segon pic (fora de ±0,5 s del primer)
  const excl = Math.max(2, Math.round(hz * 0.5));
  let segon = -Infinity;
  for (let j = 0; j < valors.length; j++) if (Math.abs(j - k) > excl && valors[j] > segon) segon = valors[j];
  const r = pearsonAlLag(ea, eb, lagMillor);
  const distincio = Number.isFinite(segon) && millor > 0 ? Math.max(0, Math.min(1, 1 - segon / millor)) : 1;
  const confianca = Math.max(0, Math.min(1, Math.max(0, r) * 0.6 + distincio * 0.4));
  return { desfasament: Math.round(((lagMillor + frac) / hz) * 1000) / 1000, confianca: Math.round(confianca * 100) / 100 };
}

/**
 * Offset en temps del RECURS (`SincronitzaResponse.offset`): tRef = tRecurs + offset.
 * `desfasament` és el de `sincronitzaOnes(onaRef, onaRecurs)`.
 */
export function offsetRecurs(desfasament: number, fitxerOffsetRef: number, fitxerOffsetRecurs: number): number {
  return Math.round((desfasament + fitxerOffsetRef - fitxerOffsetRecurs) * 1000) / 1000;
}
