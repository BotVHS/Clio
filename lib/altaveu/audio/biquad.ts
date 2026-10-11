/**
 * Altaveu v3 · P4 (D2) — filtres biquad i EQ paramètric. PUR (client i servidor).
 *
 * Les mateixes fórmules (RBJ Audio EQ Cookbook) que fan servir ffmpeg
 * (`equalizer`, `highpass`, `lowpass`, `lowshelf`, `highshelf` amb `t=q`) i el
 * BiquadFilterNode de WebAudio (especificació W3C). Així la previsualització i
 * l'exportació tenen la MATEIXA resposta en freqüència:
 *
 *   ffmpeg                                   WebAudio
 *   equalizer=f=F:t=q:w=Q:g=G                peaking   (Q lineal)
 *   highpass=f=F:t=q:w=Q / lowpass=…         highpass / lowpass (Q en dB! → qWebAudio)
 *   lowshelf=f=F:t=q:w=0.7071:g=G            lowshelf  (pendent S = 1 ≡ Q = 1/√2)
 *
 * La UI de l'EQ gràfic dibuixa `respostaDb` d'aquestes mateixes bandes.
 */

import type { ValorParam } from "../edicio";

export type TipusBiquad = "campana" | "passa-alts" | "passa-baixos" | "prestatge-greus" | "prestatge-aguts";

export interface BandaEq {
  tipus: TipusBiquad;
  /** Hz */
  f: number;
  /** dB (campana i prestatges) */
  g: number;
  /** factor de qualitat LINEAL (campana, passa-alts/baixos) */
  q: number;
}

/** Coeficients normalitzats (a0 = 1): y = b0·x + b1·x₁ + b2·x₂ − a1·y₁ − a2·y₂ */
export interface Coeficients {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

/** Q dels prestatges (pendent S = 1, com el BiquadFilterNode) */
export const Q_PRESTATGE = Math.SQRT1_2;

/** Coeficients RBJ d'una banda a la freqüència de mostreig `sr`. */
export function coeficientsBiquad(b: BandaEq, sr: number): Coeficients {
  const f = Math.min(sr / 2 - 1, Math.max(1, b.f));
  const w0 = (2 * Math.PI * f) / sr;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  const q = b.tipus === "prestatge-greus" || b.tipus === "prestatge-aguts" ? Q_PRESTATGE : Math.max(0.01, b.q);
  const alpha = sin / (2 * q);
  const A = Math.pow(10, b.g / 40);
  let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
  switch (b.tipus) {
    case "passa-alts":
      b0 = (1 + cos) / 2;
      b1 = -(1 + cos);
      b2 = (1 + cos) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    case "passa-baixos":
      b0 = (1 - cos) / 2;
      b1 = 1 - cos;
      b2 = (1 - cos) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    case "prestatge-greus": {
      const s = 2 * Math.sqrt(A) * alpha;
      b0 = A * (A + 1 - (A - 1) * cos + s);
      b1 = 2 * A * (A - 1 - (A + 1) * cos);
      b2 = A * (A + 1 - (A - 1) * cos - s);
      a0 = A + 1 + (A - 1) * cos + s;
      a1 = -2 * (A - 1 + (A + 1) * cos);
      a2 = A + 1 + (A - 1) * cos - s;
      break;
    }
    case "prestatge-aguts": {
      const s = 2 * Math.sqrt(A) * alpha;
      b0 = A * (A + 1 + (A - 1) * cos + s);
      b1 = -2 * A * (A - 1 + (A + 1) * cos);
      b2 = A * (A + 1 + (A - 1) * cos - s);
      a0 = A + 1 - (A - 1) * cos + s;
      a1 = 2 * (A - 1 - (A + 1) * cos);
      a2 = A + 1 - (A - 1) * cos - s;
      break;
    }
    default:
      b0 = 1 + alpha * A;
      b1 = -2 * cos;
      b2 = 1 - alpha * A;
      a0 = 1 + alpha / A;
      a1 = -2 * cos;
      a2 = 1 - alpha / A;
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

/** Magnitud (dB) d'un biquad a la freqüència f. */
export function magnitudDb(c: Coeficients, f: number, sr: number): number {
  const w = (2 * Math.PI * f) / sr;
  // H(e^jw) = (b0 + b1 e^-jw + b2 e^-2jw) / (1 + a1 e^-jw + a2 e^-2jw)
  const c1 = Math.cos(w);
  const s1 = Math.sin(w);
  const c2 = Math.cos(2 * w);
  const s2 = Math.sin(2 * w);
  const nr = c.b0 + c.b1 * c1 + c.b2 * c2;
  const ni = -(c.b1 * s1 + c.b2 * s2);
  const dr = 1 + c.a1 * c1 + c.a2 * c2;
  const di = -(c.a1 * s1 + c.a2 * s2);
  const m = Math.sqrt((nr * nr + ni * ni) / Math.max(1e-30, dr * dr + di * di));
  return 20 * Math.log10(Math.max(1e-12, m));
}

/** Resposta (dB) d'una cadena de bandes a cada freqüència de `fs`. */
export function respostaDb(bandes: BandaEq[], fs: number[], sr = 48000): number[] {
  const cs = bandes.map((b) => coeficientsBiquad(b, sr));
  return fs.map((f) => cs.reduce((s, c) => s + magnitudDb(c, f, sr), 0));
}

/** Freqüències logarítmiques (per dibuixar la corba de l'EQ) */
export function freqsLog(n = 128, de = 20, a = 20000): number[] {
  const out: number[] = [];
  const la = Math.log10(de);
  const lb = Math.log10(a);
  for (let i = 0; i < n; i++) out.push(Math.pow(10, la + ((lb - la) * i) / (n - 1)));
  return out;
}

// ─── Equivalències ffmpeg ↔ WebAudio ──────────────────────────────────────────

/** Tipus del BiquadFilterNode */
export function tipusWebAudio(t: TipusBiquad): BiquadFilterType {
  return ({ campana: "peaking", "passa-alts": "highpass", "passa-baixos": "lowpass", "prestatge-greus": "lowshelf", "prestatge-aguts": "highshelf" } as const)[t];
}

/**
 * Valor de `Q` del BiquadFilterNode per a una Q lineal: als passa-alts i
 * passa-baixos l'especificació el defineix en dB (alpha = sin w0 / (2·10^(Q/20))).
 */
export function qWebAudio(t: TipusBiquad, q: number): number {
  if (t === "passa-alts" || t === "passa-baixos") return 20 * Math.log10(Math.max(0.01, q));
  return q;
}

const fmt = (v: number, d = 4) => {
  const r = Math.round(v * 10 ** d) / 10 ** d;
  return String(Object.is(r, -0) ? 0 : r);
};

/** Filtre ffmpeg equivalent d'una banda (sense etiquetes) */
export function filtreFfmpegBanda(b: BandaEq): string {
  const f = fmt(b.f, 2);
  switch (b.tipus) {
    case "passa-alts":
      return `highpass=f=${f}:t=q:w=${fmt(b.q)}`;
    case "passa-baixos":
      return `lowpass=f=${f}:t=q:w=${fmt(b.q)}`;
    case "prestatge-greus":
      return `lowshelf=f=${f}:t=q:w=${fmt(Q_PRESTATGE)}:g=${fmt(b.g, 2)}`;
    case "prestatge-aguts":
      return `highshelf=f=${f}:t=q:w=${fmt(Q_PRESTATGE)}:g=${fmt(b.g, 2)}`;
    default:
      return `equalizer=f=${f}:t=q:w=${fmt(b.q)}:g=${fmt(b.g, 2)}`;
  }
}

// ─── Paràmetres de l'efecte «eq-parametric» (cataleg/audio.ts) ────────────────

const num = (p: Record<string, ValorParam>, k: string, d: number) => (typeof p[k] === "number" && Number.isFinite(p[k]) ? (p[k] as number) : d);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Llindars sota/sobre els quals el passa-alts/passa-baixos es considera desactivat */
export const EQ_PASSA_ALTS_OFF = 20;
export const EQ_PASSA_BAIXOS_OFF = 20000;
export const EQ_BANDES = 4;
export const EQ_FREQS_DEFECTE = [120, 800, 3000, 9000];

/**
 * Bandes actives de l'efecte «eq-parametric»: passa-alts (si > 20 Hz),
 * 4 bandes (la 1 pot ser prestatge de greus i la 4 d'aguts; les de 0 dB no
 * s'apliquen) i passa-baixos (si < 20 kHz). `totes` inclou també les neutres.
 */
export function bandesEq(p: Record<string, ValorParam>, totes = false): BandaEq[] {
  const out: BandaEq[] = [];
  const hp = clamp(num(p, "passaAlts", EQ_PASSA_ALTS_OFF), 20, 400);
  if (totes || hp > EQ_PASSA_ALTS_OFF + 0.5) out.push({ tipus: "passa-alts", f: hp, g: 0, q: Math.SQRT1_2 });
  for (let i = 1; i <= EQ_BANDES; i++) {
    const g = clamp(num(p, `g${i}`, 0), -24, 24);
    const t = p[`t${i}`];
    const tipus: TipusBiquad = i === 1 && t === "prestatge" ? "prestatge-greus" : i === EQ_BANDES && t === "prestatge" ? "prestatge-aguts" : "campana";
    if (!totes && Math.abs(g) < 0.05) continue;
    out.push({ tipus, f: clamp(num(p, `f${i}`, EQ_FREQS_DEFECTE[i - 1]), 20, 20000), g, q: clamp(num(p, `q${i}`, 1), 0.1, 10) });
  }
  const lp = clamp(num(p, "passaBaixos", EQ_PASSA_BAIXOS_OFF), 1000, 20000);
  if (totes || lp < EQ_PASSA_BAIXOS_OFF - 0.5) out.push({ tipus: "passa-baixos", f: lp, g: 0, q: Math.SQRT1_2 });
  return out;
}
