/** D2 · «limitador»: alimiter amb sostre (dBFS), sense nivell automàtic. */

import { filtreAlimiter, sostreLimitador } from "../../../audio/dinamica";
import type { ImplEfecteAudioRender } from "../tipus";

export const limitador: ImplEfecteAudioRender = {
  id: "limitador",
  ffmpeg: (p, ctx) => `[${ctx.ent}]${filtreAlimiter(sostreLimitador(p))}[${ctx.sort}]`,
};
