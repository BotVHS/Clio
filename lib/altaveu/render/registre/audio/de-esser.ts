/** D2 · «de-esser»: filtre `deesser` d'ffmpeg (previsualització: campana negativa estàtica). */

import { filtreDeesser, paramsDeesser } from "../../../audio/dinamica";
import type { ImplEfecteAudioRender } from "../tipus";

export const deEsser: ImplEfecteAudioRender = {
  id: "de-esser",
  ffmpeg: (p, ctx) => `[${ctx.ent}]${filtreDeesser(paramsDeesser(p))}[${ctx.sort}]`,
};
