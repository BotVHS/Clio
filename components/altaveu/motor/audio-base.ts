/**
 * Implementacions WebAudio BASE (v2) dels efectes d'àudio del catàleg.
 * v3: les noves van al registre (components/altaveu/motor/registre/audio/**);
 * el MotorAudio les busca amb `nodeAudio(id)`, que també cerca en aquest mapa.
 */

import type { EfecteId } from "@/lib/altaveu/cataleg";
import type { ValorParam } from "@/lib/altaveu/edicio";

export interface NodeEfecteAudio {
  entrada: AudioNode;
  sortida: AudioNode;
  actualitza: (p: Record<string, ValorParam>) => void;
  desconnecta: () => void;
}

export type ConstructorEfecteAudio = (ctx: BaseAudioContext, p: Record<string, ValorParam>) => NodeEfecteAudio;

const num = (p: Record<string, ValorParam>, k: string, d: number) => (typeof p[k] === "number" ? (p[k] as number) : d);

/**
 * Implementacions WebAudio dels efectes d'àudio previsualitzables del catàleg.
 * Cobertura verificada a __tests__/altaveu-cataleg.test.ts.
 */
export const EFECTES_WEBAUDIO: Partial<Record<EfecteId, ConstructorEfecteAudio>> = {
  // passa-alts: migrat al registre (components/altaveu/motor/registre/audio/passa-alts.ts)
  // highpass=80, equalizer=f=3000:t=q:w=1:g=3, acompressor=threshold=-20dB:ratio=3 (aproximat)
  "veu-clara": (ctx) => {
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 80;
    const eq = ctx.createBiquadFilter();
    eq.type = "peaking";
    eq.frequency.value = 3000;
    eq.Q.value = 1;
    eq.gain.value = 3;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20;
    comp.ratio.value = 3;
    comp.attack.value = 0.02;
    comp.release.value = 0.25;
    comp.knee.value = 6;
    hp.connect(eq);
    eq.connect(comp);
    return {
      entrada: hp,
      sortida: comp,
      actualitza: () => undefined,
      desconnecta: () => {
        hp.disconnect();
        eq.disconnect();
        comp.disconnect();
      },
    };
  },
};
