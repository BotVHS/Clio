/**
 * Altaveu v3 · P4 — peces WebAudio compartides pels efectes d'àudio del
 * registre del motor (EQ amb BiquadFilterNode, dinàmica amb
 * DynamicsCompressorNode). Les fórmules són a lib/altaveu/audio/** (les
 * mateixes que fa servir el render amb ffmpeg).
 */

import { qWebAudio, tipusWebAudio, type BandaEq } from "@/lib/altaveu/audio/biquad";
import { dbALin } from "@/lib/altaveu/audio/dinamica";
import type { NodeEfecteAudio } from "../audio-base";

const NEUTRA: BandaEq = { tipus: "campana", f: 1000, g: 0, q: 1 };

/** Configura un BiquadFilterNode amb una banda (equivalència amb el filtre d'ffmpeg) */
export function configuraBiquad(ctx: BaseAudioContext, n: BiquadFilterNode, b: BandaEq, suau = true): void {
  n.type = tipusWebAudio(b.tipus);
  const nyq = ctx.sampleRate / 2 - 1;
  const posa = (p: AudioParam, v: number) => (suau ? p.setTargetAtTime(v, ctx.currentTime, 0.015) : (p.value = v));
  posa(n.frequency, Math.min(nyq, Math.max(10, b.f)));
  posa(n.Q, qWebAudio(b.tipus, b.q));
  posa(n.gain, b.g);
}

/**
 * Cadena de `mida` biquads fixos; `bandes(p)` en dona fins a `mida` (les que
 * falten queden neutres: campana de 0 dB, identitat exacta).
 */
export function cadenaBiquads(ctx: BaseAudioContext, mida: number, bandes: (p: Record<string, unknown>) => BandaEq[], p: Record<string, unknown>): NodeEfecteAudio {
  const nodes = Array.from({ length: mida }, () => ctx.createBiquadFilter());
  for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
  const aplica = (q: Record<string, unknown>, suau: boolean) => {
    const bs = bandes(q);
    nodes.forEach((n, i) => configuraBiquad(ctx, n, bs[i] ?? NEUTRA, suau));
  };
  aplica(p, false);
  return {
    entrada: nodes[0],
    sortida: nodes[nodes.length - 1],
    actualitza: (q) => aplica(q, true),
    desconnecta: () => nodes.forEach((n) => n.disconnect()),
  };
}

export interface ConfigDinamica {
  threshold: number;
  knee: number;
  ratio: number;
  attack: number;
  release: number;
  /** dB de correcció després del compressor (compensació) */
  correccioDb: number;
}

/** DynamicsCompressorNode + GainNode de correcció */
export function nodeDinamica(ctx: BaseAudioContext, cfg: ConfigDinamica, prefiltre?: BiquadFilterNode): NodeEfecteAudio & { aplica: (c: ConfigDinamica) => void } {
  const comp = ctx.createDynamicsCompressor();
  const g = ctx.createGain();
  if (prefiltre) prefiltre.connect(comp);
  comp.connect(g);
  const aplica = (c: ConfigDinamica, suau = true) => {
    const posa = (p: AudioParam, v: number) => (suau ? p.setTargetAtTime(v, ctx.currentTime, 0.02) : (p.value = v));
    posa(comp.threshold, Math.max(-100, Math.min(0, c.threshold)));
    posa(comp.knee, Math.max(0, Math.min(40, c.knee)));
    posa(comp.ratio, Math.max(1, Math.min(20, c.ratio)));
    posa(comp.attack, Math.max(0, Math.min(1, c.attack)));
    posa(comp.release, Math.max(0, Math.min(1, c.release)));
    posa(g.gain, dbALin(c.correccioDb));
  };
  aplica(cfg, false);
  return {
    entrada: prefiltre ?? comp,
    sortida: g,
    aplica,
    actualitza: () => undefined,
    desconnecta: () => {
      prefiltre?.disconnect();
      comp.disconnect();
      g.disconnect();
    },
  };
}
