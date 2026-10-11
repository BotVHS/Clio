/**
 * B11 · «perspectiva» al render: `perspective` d'ffmpeg (sense=source: les 4
 * cantonades de la font que van a les cantonades del quadre). Mateixa
 * homografia que lib/altaveu/color/geometria.ts (GLSL de la previsualització).
 */

import { cantonades, perspectivaNeutra } from "../../../color/geometria";
import { n } from "../../expressions";
import type { ImplEfecteVideoRender } from "../tipus";

export const perspectiva: ImplEfecteVideoRender = {
  id: "perspectiva",
  ffmpeg: (p, ctx) => {
    if (perspectivaNeutra(p)) return `[${ctx.ent}]null[${ctx.sort}]`;
    const q = cantonades(p);
    const v = q.flatMap(([x, y], i) => [`x${i}=W*${n(x)}`, `y${i}=H*${n(y)}`]);
    return `[${ctx.ent}]perspective=${v.join(":")}:interpolation=linear:sense=source[${ctx.sort}]`;
  },
};
