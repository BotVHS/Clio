/**
 * D1 · «redueix-soroll-fft»: afftdn amb nivell de reducció i de soroll; perfil
 * automàtic (tn=1) o après d'un tram de silenci (asendcmd sample_noise).
 * Previsualització aproximada: components/altaveu/motor/registre/audio/redueix-soroll-fft.ts.
 */

import { filtreAfftdn, paramsSoroll } from "../../../audio/dinamica";
import type { ImplEfecteAudioRender } from "../tipus";

export const redueixSorollFft: ImplEfecteAudioRender = {
  id: "redueix-soroll-fft",
  ffmpeg: (p, ctx) => `[${ctx.ent}]${filtreAfftdn(paramsSoroll(p), ctx.id)}[${ctx.sort}]`,
};

/** Efecte base v2 «redueix-soroll» (fase 2): el mateix afftdn amb perfil automàtic */
export const redueixSoroll: ImplEfecteAudioRender = {
  id: "redueix-soroll",
  ffmpeg: (p, ctx) => `[${ctx.ent}]${filtreAfftdn(paramsSoroll({ nr: p.nr ?? 12, perfil: "auto" }), ctx.id)}[${ctx.sort}]`,
};
