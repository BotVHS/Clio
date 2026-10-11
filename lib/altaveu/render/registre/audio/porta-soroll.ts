/** D2 · «porta-soroll»: agate (només a l'exportació). */

import { filtreAgate } from "../../../audio/dinamica";
import type { ImplEfecteAudioRender } from "../tipus";

export const portaSoroll: ImplEfecteAudioRender = {
  id: "porta-soroll",
  ffmpeg: (p, ctx) => `[${ctx.ent}]${filtreAgate(p)}[${ctx.sort}]`,
};
