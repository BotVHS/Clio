/**
 * D2 · «eq-parametric»: passa-alts, 4 bandes (campana o prestatge a les
 * vores) i passa-baixos amb `highpass`/`equalizer`/`lowshelf`/`highshelf`/
 * `lowpass` (RBJ, com el BiquadFilterNode: lib/altaveu/audio/biquad.ts).
 */

import { bandesEq, filtreFfmpegBanda } from "../../../audio/biquad";
import type { ImplEfecteAudioRender } from "../tipus";

export const eqParametric: ImplEfecteAudioRender = {
  id: "eq-parametric",
  ffmpeg: (p, ctx) => {
    const fs = bandesEq(p).map(filtreFfmpegBanda);
    return `[${ctx.ent}]${fs.length ? fs.join(",") : "anull"}[${ctx.sort}]`;
  },
};
