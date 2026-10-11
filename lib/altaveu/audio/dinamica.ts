/**
 * Altaveu v3 · P4 (D2) — processadors de dinàmica i guany. PUR (client i servidor).
 *
 * Paritat ffmpeg ↔ WebAudio:
 *  - compressor: `acompressor` (detecció de pic, genoll de 6 dB, guany de
 *    compensació explícit) ↔ DynamicsCompressorNode + GainNode. El node de
 *    WebAudio aplica un guany de compensació AUTOMÀTIC (especificació:
 *    (1 / guany a 0 dBFS)^0.6); la previsualització el desfà (`compensacioWebAudioDb`)
 *    i hi posa el que demana l'usuari, com ffmpeg.
 *  - limitador: `alimiter` (sense nivell automàtic) ↔ DynamicsCompressor amb
 *    ràtio 20, genoll 0 i atac curt (aproximació d'un limitador amb anticipació).
 *  - de-esser: `deesser` (algorisme DeEss d'Airwindows) ↔ aproximació estàtica
 *    (campana negativa a la freqüència de les sibilants): WebAudio no té
 *    compressió per bandes amb cadena lateral.
 *  - porta de soroll: `agate` (només a l'exportació).
 *  - reducció de soroll: `afftdn` (només a l'exportació; la previsualització en
 *    fa una aproximació amb un prestatge d'aguts i un passa-alts).
 */

import type { ValorParam } from "../edicio";
import type { BandaEq } from "./biquad";

const num = (p: Record<string, ValorParam>, k: string, d: number) => (typeof p[k] === "number" && Number.isFinite(p[k]) ? (p[k] as number) : d);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export const dbALin = (db: number) => Math.pow(10, db / 20);
export const linADb = (v: number) => 20 * Math.log10(Math.max(1e-12, v));

const f6 = (v: number, d = 6) => {
  const r = Math.round(v * 10 ** d) / 10 ** d;
  return String(Object.is(r, -0) ? 0 : r);
};

// ─── Compressor ───────────────────────────────────────────────────────────────

export interface ParamsCompressor {
  /** dBFS */
  llindar: number;
  ratio: number;
  /** ms */
  atac: number;
  /** ms */
  alliberament: number;
  /** dB de compensació */
  guany: number;
  /** dB de genoll */
  genoll: number;
}

/** Genoll comú (acompressor accepta 1..8 dB) */
export const GENOLL_COMPRESSOR = 6;

export function paramsCompressor(p: Record<string, ValorParam>): ParamsCompressor {
  return {
    llindar: clamp(num(p, "llindar", -18), -60, 0),
    ratio: clamp(num(p, "ratio", 3), 1, 20),
    atac: clamp(num(p, "atac", 10), 0.1, 200),
    alliberament: clamp(num(p, "alliberament", 200), 10, 2000),
    guany: clamp(num(p, "guany", 2), 0, 24),
    genoll: GENOLL_COMPRESSOR,
  };
}

/**
 * Corba estàtica de compressió (dB → dB) amb genoll quadràtic centrat al
 * llindar (com acompressor): per sota de T − K/2 lineal, per sobre de T + K/2
 * amb pendent 1/ràtio.
 */
export function corbaCompressor(x: number, c: Pick<ParamsCompressor, "llindar" | "ratio" | "genoll">): number {
  const { llindar: T, ratio: R, genoll: K } = c;
  if (K > 0 && x > T - K / 2 && x < T + K / 2) {
    const d = x - T + K / 2;
    return x + ((1 / R - 1) * d * d) / (2 * K);
  }
  if (x <= T - K / 2) return x;
  return T + (x - T) / R;
}

/**
 * Corba del DynamicsCompressorNode (genoll que COMENÇA al llindar i acaba a
 * T + K): la fem servir només per estimar-ne la compensació automàtica.
 */
export function corbaWebAudio(x: number, c: Pick<ParamsCompressor, "llindar" | "ratio" | "genoll">): number {
  const { llindar: T, ratio: R, genoll: K } = c;
  if (x <= T) return x;
  if (K > 0 && x < T + K) {
    const d = x - T;
    return x + ((1 / R - 1) * d * d) / (2 * K);
  }
  const yK = T + K + ((1 / R - 1) * K) / 2;
  return yK + (x - T - K) / R;
}

/**
 * Guany de compensació automàtic del DynamicsCompressorNode (dB), segons
 * l'especificació: makeup = (1 / fullRangeGain)^0.6, on fullRangeGain és la
 * corba aplicada a 1.0 (0 dBFS).
 */
export function compensacioWebAudioDb(c: Pick<ParamsCompressor, "llindar" | "ratio" | "genoll">): number {
  const fullRangeDb = corbaWebAudio(0, c);
  return -fullRangeDb * 0.6;
}

/** Paràmetres del DynamicsCompressorNode + guany de correcció (dB) que cal posar després */
export function compressorWebAudio(c: ParamsCompressor): { threshold: number; knee: number; ratio: number; attack: number; release: number; correccioDb: number } {
  // El genoll del node comença al llindar: el desplacem K/2 perquè quedi
  // centrat com el d'acompressor (les dues corbes coincideixen fora del genoll).
  const wa = { llindar: c.llindar - c.genoll / 2, ratio: c.ratio, genoll: c.genoll };
  return {
    threshold: wa.llindar,
    knee: c.genoll,
    ratio: c.ratio,
    attack: clamp(c.atac / 1000, 0, 1),
    release: clamp(c.alliberament / 1000, 0, 1),
    correccioDb: c.guany - compensacioWebAudioDb(wa),
  };
}

export function filtreAcompressor(c: ParamsCompressor): string {
  const llindar = clamp(dbALin(c.llindar), 0.000976563, 1);
  const makeup = clamp(dbALin(c.guany), 1, 64);
  return `acompressor=threshold=${f6(llindar)}:ratio=${f6(c.ratio, 3)}:attack=${f6(c.atac, 3)}:release=${f6(c.alliberament, 3)}:makeup=${f6(makeup)}:knee=${f6(dbALin(c.genoll), 4)}:detection=peak:link=maximum`;
}

// ─── Limitador ────────────────────────────────────────────────────────────────

export function sostreLimitador(p: Record<string, ValorParam>): number {
  return clamp(num(p, "sostre", -1), -12, 0);
}

/** alimiter: `limit` lineal (0.0625..1), atac 5 ms, alliberament 50 ms, sense nivell automàtic */
export function filtreAlimiter(sostreDb: number): string {
  return `alimiter=limit=${f6(clamp(dbALin(sostreDb), 0.0625, 1))}:attack=5:release=50:level=disabled`;
}

/** Equivalent WebAudio del limitador */
export function limitadorWebAudio(sostreDb: number): { threshold: number; knee: number; ratio: number; attack: number; release: number; correccioDb: number } {
  const c = { llindar: sostreDb, ratio: 20, genoll: 0 };
  return { threshold: sostreDb, knee: 0, ratio: 20, attack: 0.003, release: 0.05, correccioDb: -compensacioWebAudioDb(c) };
}

// ─── De-esser ─────────────────────────────────────────────────────────────────

export interface ParamsDeesser {
  intensitat: number;
  /** Hz */
  f: number;
}

export function paramsDeesser(p: Record<string, ValorParam>): ParamsDeesser {
  return { intensitat: clamp(num(p, "intensitat", 0.5), 0, 1), f: clamp(num(p, "f", 6000), 3000, 10000) };
}

/**
 * `deesser`: i = intensitat, m = reducció màxima, f = «freqüència» normalitzada
 * de l'algorisme DeEss (0..1). La relacionem linealment amb 3..10 kHz.
 */
export function filtreDeesser(d: ParamsDeesser): string {
  const fNorm = clamp((d.f - 3000) / 7000, 0, 1);
  return `deesser=i=${f6(d.intensitat, 3)}:m=${f6(0.3 + 0.5 * d.intensitat, 3)}:f=${f6(fNorm, 3)}:s=o`;
}

/** Aproximació estàtica de la previsualització: campana negativa a f */
export function bandaDeesserPrevisualitzacio(d: ParamsDeesser): BandaEq {
  return { tipus: "campana", f: d.f, g: -6 * d.intensitat, q: 2 };
}

// ─── Porta de soroll ──────────────────────────────────────────────────────────

export function filtreAgate(p: Record<string, ValorParam>): string {
  const llindar = clamp(num(p, "llindar", -45), -80, -10);
  const alli = clamp(num(p, "alliberament", 150), 10, 1000);
  return `agate=threshold=${f6(dbALin(llindar))}:ratio=4:range=0.0625:attack=5:release=${f6(alli, 3)}:detection=peak`;
}

// ─── Reducció de soroll (D1) ──────────────────────────────────────────────────

export interface ParamsSoroll {
  /** dB de reducció (afftdn nr, 0.01..97) */
  nr: number;
  /** dB del nivell de soroll (afftdn nf, −80..−20) */
  nf: number;
  perfil: "auto" | "tram";
  /** tram de silenci (s, temps relatiu al clip) */
  tramInici: number;
  tramFi: number;
}

export function paramsSoroll(p: Record<string, ValorParam>): ParamsSoroll {
  const a = Math.max(0, num(p, "tramInici", 0));
  const b = Math.max(a, num(p, "tramFi", 0.5));
  return { nr: clamp(num(p, "nr", 12), 0.01, 40), nf: clamp(num(p, "nf", -50), -80, -20), perfil: p.perfil === "tram" ? "tram" : "auto", tramInici: a, tramFi: b };
}

/**
 * afftdn amb nivell. Perfil «auto»: soroll blanc al nivell indicat (`nf`; el
 * seguiment automàtic `tn=1` d'ffmpeg 6 no redueix el soroll estacionari, ho
 * comprova el test). Perfil «tram»: aprèn l'espectre del soroll del tram
 * indicat amb `asendcmd` (sample_noise start/stop). En tots dos casos `nf` ha
 * de ser a prop del nivell real del soroll (≈ RMS del tram de silenci en dBFS;
 * l'editor el mesura): si queda molt per sota, afftdn gairebé no redueix res.
 */
export function filtreAfftdn(s: ParamsSoroll, instancia: string): string {
  const base = `afftdn@${instancia}=nr=${f6(s.nr, 2)}:nf=${f6(s.nf, 2)}`;
  if (s.perfil !== "tram" || s.tramFi - s.tramInici < 0.05) return base;
  return `asendcmd=c='${f6(s.tramInici, 3)} afftdn@${instancia} sample_noise start;${f6(s.tramFi, 3)} afftdn@${instancia} sample_noise stop',${base}`;
}

/** Aproximació de la previsualització: passa-alts suau i prestatge d'aguts proporcional a la reducció */
export function bandesSorollPrevisualitzacio(s: ParamsSoroll): BandaEq[] {
  return [
    { tipus: "passa-alts", f: 70, g: 0, q: Math.SQRT1_2 },
    { tipus: "prestatge-aguts", f: 5000, g: -Math.min(12, s.nr / 3), q: Math.SQRT1_2 },
  ];
}

// ─── Panoràmica (D6) ──────────────────────────────────────────────────────────

/**
 * Matriu 2×2 del StereoPannerNode sobre una entrada estèreo (especificació
 * W3C, «stereo panning»): [[LL, LR], [RL, RR]] tal que
 * outL = LL·inL + LR·inR i outR = RL·inL + RR·inR.
 */
export function matriuPan(pan: number): [[number, number], [number, number]] {
  const p = clamp(pan, -1, 1);
  if (p <= 0) {
    const x = p + 1;
    const gL = Math.cos((x * Math.PI) / 2);
    const gR = Math.sin((x * Math.PI) / 2);
    return [
      [1, gL],
      [0, gR],
    ];
  }
  const gL = Math.cos((p * Math.PI) / 2);
  const gR = Math.sin((p * Math.PI) / 2);
  return [
    [gL, 0],
    [gR, 1],
  ];
}

/** Filtre `pan` d'ffmpeg equivalent (null si la panoràmica és central) */
export function filtrePan(pan: number | undefined | null): string | null {
  if (pan == null || Math.abs(pan) < 0.005) return null;
  const [[ll, lr], [rl, rr]] = matriuPan(pan);
  const terme = (a: number, b: number) => [a ? `${f6(a)}*c0` : "", b ? `${f6(b)}*c1` : ""].filter(Boolean).join("+") || "0*c0";
  return `pan=stereo|c0=${terme(ll, lr)}|c1=${terme(rl, rr)}`;
}
