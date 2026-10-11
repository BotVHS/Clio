/**
 * Altaveu v3 · P4 (D5) — detecció de ritme sobre l'àudio descodificat. PUR
 * (s'executa al navegador sobre un AudioBuffer; sense dependències).
 *
 *   mono, ~22 kHz → STFT (Hann 1024, salt 256) → flux espectral (log-magnitud,
 *   rectificat) → envolupant d'onsets → tempo per autocorrelació ponderada
 *   (log-gaussiana centrada a 120 BPM) → seguiment de beats per programació
 *   dinàmica (Ellis 2007) → primers temps de compàs (fase amb més energia).
 */

export interface ResultatRitme {
  bpm: number;
  /** temps (s) dels beats */
  beats: number[];
  /** temps (s) dels onsets detectats */
  onsets: number[];
  /** temps (s) dels primers temps de compàs */
  compassos: number[];
  /** temps per compàs suposat */
  compas: number;
  /** 0..1: força de la periodicitat */
  confianca: number;
}

export interface OpcionsRitme {
  /** temps per compàs (defecte 4) */
  compas?: number;
  bpmMin?: number;
  bpmMax?: number;
  /** tempo preferit (centre del pes) */
  bpmPreferit?: number;
}

const N_FFT = 1024;
const SALT = 256;
export const SR_RITME = 22050;
/**
 * El flux espectral d'un atac és màxim quan l'atac ENTRA a la finestra
 * (≈ N − SALT/2 mostres després de l'inici del quadre): es compensa.
 */
const LATENCIA_S = (N_FFT - SALT / 2) / SR_RITME;

/** FFT radix-2 in situ (re, im de longitud potència de 2) */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

/** Remostreig lineal simple a `SR_RITME` (n'hi ha prou per a l'envolupant d'onsets) */
export function remostreja(x: ArrayLike<number>, sr: number, srOut = SR_RITME): Float32Array {
  if (Math.abs(sr - srOut) < 1) return Float32Array.from(x as ArrayLike<number>);
  const r = sr / srOut;
  const n = Math.floor(x.length / r);
  const out = new Float32Array(n);
  // filtre antialiàsing barat: mitjana mòbil de ⌈r⌉ mostres
  const w = Math.max(1, Math.round(r));
  for (let i = 0; i < n; i++) {
    const c = i * r;
    const a = Math.floor(c);
    let s = 0;
    let k = 0;
    for (let j = a; j < a + w && j < x.length; j++, k++) s += x[j];
    out[i] = k ? s / k : 0;
  }
  return out;
}

/** Envolupant d'onsets (flux espectral) a SR/SALT punts per segon */
export function envolupantOnsets(x: ArrayLike<number>, sr = SR_RITME): { env: Float64Array; fps: number } {
  const nFrames = Math.max(0, Math.floor((x.length - N_FFT) / SALT) + 1);
  const env = new Float64Array(nFrames);
  const finestra = new Float64Array(N_FFT);
  for (let i = 0; i < N_FFT; i++) finestra[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N_FFT);
  const re = new Float64Array(N_FFT);
  const im = new Float64Array(N_FFT);
  const nb = N_FFT / 2;
  let ant = new Float64Array(nb);
  let act = new Float64Array(nb);
  for (let f = 0; f < nFrames; f++) {
    const o = f * SALT;
    for (let i = 0; i < N_FFT; i++) {
      re[i] = x[o + i] * finestra[i];
      im[i] = 0;
    }
    fft(re, im);
    let flux = 0;
    for (let k = 1; k < nb; k++) {
      const m = Math.log1p(100 * Math.sqrt(re[k] * re[k] + im[k] * im[k]));
      act[k] = m;
      const d = m - ant[k];
      if (d > 0 && f > 0) flux += d;
    }
    env[f] = flux;
    const t = ant;
    ant = act;
    act = t;
  }
  // Treu la tendència local (mitjana de ~0,5 s) i normalitza
  const fps = sr / SALT;
  const w = Math.max(1, Math.round(fps * 0.25));
  const out = new Float64Array(nFrames);
  let suma = 0;
  const pref = new Float64Array(nFrames + 1);
  for (let i = 0; i < nFrames; i++) pref[i + 1] = pref[i] + env[i];
  let max = 0;
  for (let i = 0; i < nFrames; i++) {
    const a = Math.max(0, i - w);
    const b = Math.min(nFrames, i + w + 1);
    const m = (pref[b] - pref[a]) / (b - a);
    out[i] = Math.max(0, env[i] - m);
    suma += out[i];
    if (out[i] > max) max = out[i];
  }
  if (max > 0) for (let i = 0; i < nFrames; i++) out[i] /= max;
  void suma;
  return { env: out, fps };
}

/** Onsets: màxims locals per sobre d'un llindar adaptatiu */
export function detectaOnsets(env: Float64Array, fps: number): number[] {
  const out: number[] = [];
  const w = Math.max(1, Math.round(fps * 0.05));
  const wm = Math.max(1, Math.round(fps * 0.3));
  let ultim = -Infinity;
  for (let i = 0; i < env.length; i++) {
    let esMax = true;
    for (let j = Math.max(0, i - w); j <= Math.min(env.length - 1, i + w); j++) if (env[j] > env[i]) esMax = false;
    if (!esMax) continue;
    let s = 0;
    let k = 0;
    for (let j = Math.max(0, i - wm); j <= Math.min(env.length - 1, i + wm); j++, k++) s += env[j];
    const llindar = (k ? s / k : 0) + 0.08;
    if (env[i] > llindar && i - ultim > fps * 0.05) {
      out.push(i / fps);
      ultim = i;
    }
  }
  return out;
}

/** Tempo (BPM) per autocorrelació de l'envolupant amb pes log-gaussià */
export function estimaTempo(env: Float64Array, fps: number, op: OpcionsRitme = {}): { bpm: number; confianca: number } {
  const bpmMin = op.bpmMin ?? 60;
  const bpmMax = op.bpmMax ?? 200;
  const pref = op.bpmPreferit ?? 120;
  const lagMin = Math.max(1, Math.floor((60 * fps) / bpmMax));
  const lagMax = Math.min(env.length - 1, Math.ceil((60 * fps) / bpmMin));
  if (lagMax <= lagMin + 1) return { bpm: pref, confianca: 0 };
  const n = env.length;
  let e0 = 0;
  for (let i = 0; i < n; i++) e0 += env[i] * env[i];
  const ac = new Float64Array(lagMax + 2);
  for (let lag = lagMin - 1; lag <= lagMax + 1; lag++) {
    let s = 0;
    for (let i = lag; i < n; i++) s += env[i] * env[i - lag];
    ac[lag] = s / (n - lag);
  }
  let millor = lagMin;
  let millorV = -Infinity;
  for (let lag = lagMin; lag <= lagMax; lag++) {
    const bpm = (60 * fps) / lag;
    const pes = Math.exp(-0.5 * Math.pow(Math.log2(bpm / pref) / 0.9, 2));
    // Reforç amb el doble del període (els beats també es repeteixen al compàs)
    const doble = 2 * lag <= lagMax + 1 ? ac[Math.min(ac.length - 1, 2 * lag)] ?? 0 : 0;
    const v = pes * (ac[lag] + 0.5 * doble);
    if (v > millorV) {
      millorV = v;
      millor = lag;
    }
  }
  // Interpolació parabòlica del màxim
  const y0 = ac[millor - 1] ?? ac[millor];
  const y1 = ac[millor];
  const y2 = ac[millor + 1] ?? ac[millor];
  const den = y0 - 2 * y1 + y2;
  const delta = den !== 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (y0 - y2)) / den)) : 0;
  const lag = millor + delta;
  const confianca = e0 > 0 ? Math.max(0, Math.min(1, ac[millor] / (e0 / n))) : 0;
  return { bpm: (60 * fps) / lag, confianca };
}

/** Seguiment de beats per programació dinàmica (Ellis 2007) */
export function seguixBeats(env: Float64Array, fps: number, bpm: number, estrenyiment = 100): number[] {
  const n = env.length;
  if (!n) return [];
  const periode = (60 * fps) / bpm;
  const puntuacio = new Float64Array(n);
  const anterior = new Int32Array(n).fill(-1);
  const pMin = Math.round(periode / 2);
  const pMax = Math.round(periode * 2);
  for (let t = 0; t < n; t++) {
    let millor = 0;
    let arg = -1;
    for (let tau = t - pMax; tau <= t - pMin; tau++) {
      if (tau < 0) continue;
      const d = Math.log((t - tau) / periode);
      const v = puntuacio[tau] - estrenyiment * d * d;
      if (arg < 0 || v > millor) {
        millor = v;
        arg = tau;
      }
    }
    puntuacio[t] = env[t] + (arg >= 0 ? Math.max(0, millor) : 0);
    anterior[t] = arg >= 0 && millor > 0 ? arg : -1;
  }
  // Final: el màxim dins l'últim període
  let fi = n - 1;
  let mx = -Infinity;
  for (let t = Math.max(0, n - Math.round(periode)); t < n; t++)
    if (puntuacio[t] > mx) {
      mx = puntuacio[t];
      fi = t;
    }
  const beats: number[] = [];
  for (let t = fi; t >= 0; t = anterior[t]) {
    beats.push(t);
    if (anterior[t] < 0) break;
  }
  beats.reverse();
  // Completa cap enrere fins al principi amb el període
  let primer = beats[0];
  while (primer - periode >= 0) {
    primer -= periode;
    beats.unshift(Math.round(primer));
  }
  return beats.map((f) => f / fps);
}

/** Fase del compàs: el desplaçament (0..compas−1) amb més energia d'onsets als primers temps */
export function primersTemps(beats: number[], env: Float64Array, fps: number, compas: number): number[] {
  if (beats.length < compas) return beats.slice(0, 1);
  let millor = 0;
  let millorV = -Infinity;
  for (let fase = 0; fase < compas; fase++) {
    let s = 0;
    let k = 0;
    for (let i = fase; i < beats.length; i += compas, k++) s += env[Math.min(env.length - 1, Math.round(beats[i] * fps))] ?? 0;
    const v = k ? s / k : 0;
    if (v > millorV) {
      millorV = v;
      millor = fase;
    }
  }
  const out: number[] = [];
  for (let i = millor; i < beats.length; i += compas) out.push(beats[i]);
  return out;
}

/** Anàlisi completa d'un senyal mono a `sr` */
export function analitzaRitme(mono: ArrayLike<number>, sr: number, op: OpcionsRitme = {}): ResultatRitme {
  const compas = op.compas ?? 4;
  const x = remostreja(mono, sr);
  const { env, fps } = envolupantOnsets(x);
  if (env.length < fps * 2) return { bpm: 0, beats: [], onsets: [], compassos: [], compas, confianca: 0 };
  const onsets = detectaOnsets(env, fps);
  const { bpm, confianca } = estimaTempo(env, fps, op);
  const quadres = seguixBeats(env, fps, bpm);
  const compassos = primersTemps(quadres, env, fps, compas);
  const temps = (ts: number[]) => ts.map((t) => Math.round((t + LATENCIA_S) * 1000) / 1000);
  return { bpm: Math.round(bpm * 100) / 100, beats: temps(quadres), onsets: temps(onsets), compassos: temps(compassos), compas, confianca };
}

/** Barreja canals a mono */
export function aMono(canals: ArrayLike<number>[]): Float32Array {
  const n = canals[0]?.length ?? 0;
  const out = new Float32Array(n);
  for (const c of canals) for (let i = 0; i < n; i++) out[i] += c[i] / canals.length;
  return out;
}
