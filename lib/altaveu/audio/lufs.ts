/**
 * Altaveu v3 · P4 (D3) — sonoritat segons ITU-R BS.1770-4 / EBU R128. PUR.
 *
 *   K-weighting (prestatge d'aguts + passa-alts RLB, coeficients per a
 *   qualsevol freqüència de mostreig) → mitjana quadràtica per blocs de 100 ms
 *   → momentani (400 ms), curt termini (3 s), integrat (blocs de 400 ms amb
 *   75 % de solapament, porta absoluta −70 LUFS i relativa −10 LU) i rang de
 *   sonoritat (EBU Tech 3342). Pic de mostra i pic real (sobremostreig ×4).
 *
 * El mesurador en directe de l'editor fa el filtratge dins d'un AudioWorklet
 * (components/altaveu/motor/audio/worklet-mesurador.ts, amb els coeficients
 * calculats aquí) i agrega els blocs amb `AgregadorLufs`. Els tests comparen
 * aquest càlcul amb el filtre `ebur128` d'ffmpeg.
 */

import type { Coeficients } from "./biquad";

/** Durada d'un bloc elemental (s) */
export const BLOC_S = 0.1;
/** Factor de sobremostreig del pic real */
export const SOBREMOSTREIG = 4;
const TAPS_FASE = 12;

/** Coeficients de les dues etapes del K-weighting a `sr` (derivació de libebur128) */
export function coeficientsKWeighting(sr: number): [Coeficients, Coeficients] {
  // Etapa 1: prestatge d'aguts (efecte acústic del cap)
  let f0 = 1681.974450955533;
  const G = 3.999843853973347;
  let Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / sr);
  const Vh = Math.pow(10, G / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const s1: Coeficients = {
    b0: (Vh + (Vb * K) / Q + K * K) / a0,
    b1: (2 * (K * K - Vh)) / a0,
    b2: (Vh - (Vb * K) / Q + K * K) / a0,
    a1: (2 * (K * K - 1)) / a0,
    a2: (1 - K / Q + K * K) / a0,
  };
  // Etapa 2: passa-alts RLB
  f0 = 38.13547087602444;
  Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / sr);
  a0 = 1 + K / Q + K * K;
  const s2: Coeficients = { b0: 1, b1: -2, b2: 1, a1: (2 * (K * K - 1)) / a0, a2: (1 - K / Q + K * K) / a0 };
  return [s1, s2];
}

/**
 * Filtre d'interpolació ×4 (sinc amb finestra de Hann, 48 coeficients) en
 * fases: `fases[p][k]` multiplica x[n − k] per obtenir la mostra intermèdia p.
 */
export function fasesSobremostreig(): number[][] {
  const L = SOBREMOSTREIG;
  const N = L * TAPS_FASE;
  const h: number[] = [];
  const c = (N - 1) / 2;
  for (let i = 0; i < N; i++) {
    const x = (i - c) / L;
    const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / N);
    h.push(sinc * w);
  }
  const fases: number[][] = [];
  for (let p = 0; p < L; p++) {
    const f: number[] = [];
    for (let k = 0; k < TAPS_FASE; k++) f.push(h[p + L * k]);
    const s = f.reduce((a, b) => a + b, 0);
    fases.push(f.map((v) => v / s));
  }
  return fases;
}

/** Bloc elemental de 100 ms */
export interface BlocMesura {
  /** Σ canals (G = 1) de la mitjana quadràtica K-ponderada */
  potencia: number;
  /** pic de mostra (lineal) */
  pic: number;
  /** pic real aproximat (lineal) */
  picReal: number;
}

/** Sonoritat (LUFS) d'una potència K-ponderada */
export function lufsDePotencia(p: number): number {
  return p > 0 ? -0.691 + 10 * Math.log10(p) : -Infinity;
}
function potenciaDeLufs(l: number): number {
  return Math.pow(10, (l + 0.691) / 10);
}

/**
 * Estat del filtratge per canal (equivalent exacte del que fa l'AudioWorklet):
 * acumula blocs de 100 ms.
 */
export class EstatMesura {
  private readonly c: [Coeficients, Coeficients];
  private readonly fases: number[][];
  private readonly midaBloc: number;
  /** per canal: x1, x2, y1, y2 (etapa 1) i v1, v2 (etapa 2; les seves entrades són y) */
  private z: Float64Array[] = [];
  /** historial circular per al pic real (per canal) */
  private hist: Float64Array[] = [];
  private posHist = 0;
  private suma: number[] = [];
  private n = 0;
  private pic = 0;
  private picReal = 0;

  constructor(readonly sr: number) {
    this.c = coeficientsKWeighting(sr);
    this.fases = fasesSobremostreig();
    this.midaBloc = Math.max(1, Math.round(sr * BLOC_S));
  }

  private canals(nc: number) {
    while (this.z.length < nc) {
      this.z.push(new Float64Array(6));
      this.hist.push(new Float64Array(TAPS_FASE));
      this.suma.push(0);
    }
  }

  /** Processa `n` mostres de cada canal (màxim 2); retorna els blocs completats */
  processa(canals: ArrayLike<number>[], n = canals[0]?.length ?? 0): BlocMesura[] {
    const out: BlocMesura[] = [];
    const nc = Math.min(2, canals.length);
    if (!nc) return out;
    this.canals(nc);
    const [s1, s2] = this.c;
    const F = this.fases;
    for (let i = 0; i < n; i++) {
      for (let ch = 0; ch < nc; ch++) {
        const x = canals[ch][i];
        const z = this.z[ch];
        const y = s1.b0 * x + s1.b1 * z[0] + s1.b2 * z[1] - s1.a1 * z[2] - s1.a2 * z[3];
        const v = s2.b0 * y + s2.b1 * z[2] + s2.b2 * z[3] - s2.a1 * z[4] - s2.a2 * z[5];
        z[1] = z[0];
        z[0] = x;
        z[3] = z[2];
        z[2] = y;
        z[5] = z[4];
        z[4] = v;
        this.suma[ch] += v * v;
        const ax = x < 0 ? -x : x;
        if (ax > this.pic) this.pic = ax;
        // Pic real: interpolació ×4 amb l'historial circular
        const h = this.hist[ch];
        h[this.posHist] = x;
        for (let p = 0; p < F.length; p++) {
          const f = F[p];
          let acc = 0;
          for (let k = 0; k < f.length; k++) acc += f[k] * h[(this.posHist - k + TAPS_FASE) % TAPS_FASE];
          const a = acc < 0 ? -acc : acc;
          if (a > this.picReal) this.picReal = a;
        }
      }
      this.posHist = (this.posHist + 1) % TAPS_FASE;
      this.n++;
      if (this.n >= this.midaBloc) {
        let p = 0;
        for (let ch = 0; ch < nc; ch++) {
          p += this.suma[ch] / this.n;
          this.suma[ch] = 0;
        }
        out.push({ potencia: p, pic: this.pic, picReal: Math.max(this.pic, this.picReal) });
        this.n = 0;
        this.pic = 0;
        this.picReal = 0;
      }
    }
    return out;
  }
}

/** Agrega blocs de 100 ms: momentani, curt termini, integrat, LRA i pics. */
export class AgregadorLufs {
  private blocs: number[] = [];
  /** potències dels blocs de 400 ms (porta) */
  private blocs400: number[] = [];
  /** sonoritats a curt termini (per a l'LRA) */
  private curts: number[] = [];
  private picMax = 0;
  private picRealMax = 0;
  private momMax = -Infinity;
  private curtMax = -Infinity;

  afegeix(b: BlocMesura): void {
    this.blocs.push(b.potencia);
    if (this.blocs.length > 30) this.blocs.shift();
    if (b.pic > this.picMax) this.picMax = b.pic;
    if (b.picReal > this.picRealMax) this.picRealMax = b.picReal;
    const n = this.blocs.length;
    if (n >= 4) {
      const p400 = (this.blocs[n - 1] + this.blocs[n - 2] + this.blocs[n - 3] + this.blocs[n - 4]) / 4;
      this.blocs400.push(p400);
      this.momMax = Math.max(this.momMax, lufsDePotencia(p400));
    }
    if (n >= 30) {
      const s = lufsDePotencia(this.blocs.reduce((a, x) => a + x, 0) / 30);
      this.curts.push(s);
      this.curtMax = Math.max(this.curtMax, s);
    }
  }

  /** Sonoritat momentània (400 ms) */
  momentani(): number {
    const n = this.blocs.length;
    if (!n) return -Infinity;
    const k = Math.min(4, n);
    let s = 0;
    for (let i = n - k; i < n; i++) s += this.blocs[i];
    return lufsDePotencia(s / 4);
  }

  /** Sonoritat a curt termini (3 s) */
  curt(): number {
    const n = this.blocs.length;
    if (!n) return -Infinity;
    return lufsDePotencia(this.blocs.reduce((a, x) => a + x, 0) / 30);
  }

  /** Sonoritat integrada amb porta (BS.1770-4) */
  integrat(): number {
    return integratAmbPorta(this.blocs400);
  }

  /** Rang de sonoritat (EBU Tech 3342), LU */
  lra(): number {
    return rangSonoritat(this.curts);
  }

  pics(): { pic: number; picReal: number; picDb: number; picRealDb: number } {
    return { pic: this.picMax, picReal: this.picRealMax, picDb: 20 * Math.log10(Math.max(1e-12, this.picMax)), picRealDb: 20 * Math.log10(Math.max(1e-12, this.picRealMax)) };
  }

  maxims(): { momentani: number; curt: number } {
    return { momentani: this.momMax, curt: this.curtMax };
  }

  reinicia(): void {
    this.blocs = [];
    this.blocs400 = [];
    this.curts = [];
    this.picMax = 0;
    this.picRealMax = 0;
    this.momMax = -Infinity;
    this.curtMax = -Infinity;
  }
}

/** Integrat amb porta absoluta (−70 LUFS) i relativa (−10 LU) sobre blocs de 400 ms */
export function integratAmbPorta(blocs400: number[]): number {
  const pAbs = potenciaDeLufs(-70);
  const sobreAbs = blocs400.filter((p) => p > pAbs);
  if (!sobreAbs.length) return -Infinity;
  const mitjana = sobreAbs.reduce((a, x) => a + x, 0) / sobreAbs.length;
  const pRel = potenciaDeLufs(lufsDePotencia(mitjana) - 10);
  const finals = sobreAbs.filter((p) => p > pRel);
  if (!finals.length) return -Infinity;
  return lufsDePotencia(finals.reduce((a, x) => a + x, 0) / finals.length);
}

/** LRA (EBU Tech 3342): percentils 10 i 95 de les sonoritats a curt termini amb porta −70 / −20 LU */
export function rangSonoritat(curts: number[]): number {
  const abs = curts.filter((l) => l > -70);
  if (abs.length < 2) return 0;
  const mitjana = lufsDePotencia(abs.reduce((a, l) => a + potenciaDeLufs(l), 0) / abs.length);
  const v = abs.filter((l) => l > mitjana - 20).sort((a, b) => a - b);
  if (v.length < 2) return 0;
  const pct = (q: number) => v[Math.min(v.length - 1, Math.max(0, Math.round(q * (v.length - 1))))];
  return pct(0.95) - pct(0.1);
}

export interface ResultatSonoritat {
  integrat: number;
  momentaniMax: number;
  curtMax: number;
  lra: number;
  picDb: number;
  picRealDb: number;
}

/** Mesura completa d'un senyal (canals de −1..1 a `sr`). */
export function mesuraSonoritat(canals: ArrayLike<number>[], sr: number): ResultatSonoritat {
  const e = new EstatMesura(sr);
  const a = new AgregadorLufs();
  const tros = 4096;
  const n = canals[0]?.length ?? 0;
  for (let i = 0; i < n; i += tros) {
    const m = Math.min(tros, n - i);
    const parts = canals.map((c) => (Array.isArray(c) ? (c as number[]).slice(i, i + m) : (c as unknown as Float32Array).subarray(i, i + m)));
    for (const b of e.processa(parts, m)) a.afegeix(b);
  }
  const p = a.pics();
  const mx = a.maxims();
  return { integrat: a.integrat(), momentaniMax: mx.momentani, curtMax: mx.curt, lra: a.lra(), picDb: p.picDb, picRealDb: p.picRealDb };
}

/** Text d'una sonoritat («−14,2» o «−∞») */
export function textLufs(l: number, decimals = 1): string {
  if (!Number.isFinite(l)) return "−∞";
  return l.toFixed(decimals).replace("-", "−").replace(".", ",");
}
