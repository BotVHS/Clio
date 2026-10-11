/** D2 · «compressor»: acompressor (detecció de pic, genoll de 6 dB, compensació explícita). */

import { filtreAcompressor, paramsCompressor } from "../../../audio/dinamica";
import type { ImplEfecteAudioRender } from "../tipus";

export const compressor: ImplEfecteAudioRender = {
  id: "compressor",
  ffmpeg: (p, ctx) => `[${ctx.ent}]${filtreAcompressor(paramsCompressor(p))}[${ctx.sort}]`,
};
