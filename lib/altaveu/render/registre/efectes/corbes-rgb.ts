/**
 * B1 · «corbes-rgb» al render: filtre `curves` d'ffmpeg (spline natural, la
 * mateixa que lib/altaveu/color/corbes.ts reprodueix i el GLSL avalua).
 * Previsualització: components/altaveu/motor/registre/efectes/corbes-rgb.ts.
 */

import { corbesDeParams, esIdentitat, puntsFfmpeg } from "../../../color/corbes";
import type { ImplEfecteVideoRender } from "../tipus";

export const corbesRgb: ImplEfecteVideoRender = {
  id: "corbes-rgb",
  ffmpeg: (p, ctx) => {
    const c = corbesDeParams(p);
    const parts: string[] = [];
    for (const k of ["master", "r", "g", "b"] as const) if (!esIdentitat(c[k])) parts.push(`${k === "master" ? "m" : k}='${puntsFfmpeg(c[k])}'`);
    return `[${ctx.ent}]${parts.length ? `curves=${parts.join(":")}` : "null"}[${ctx.sort}]`;
  },
};
