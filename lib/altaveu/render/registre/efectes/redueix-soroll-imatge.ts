/**
 * B12 · «redueix-soroll-imatge» al render: `hqdn3d` (espacial + temporal,
 * CPU, lleuger). La previsualització en fa només la part espacial.
 */

import { paramsSoroll } from "../../../color/geometria";
import { n } from "../../expressions";
import type { ImplEfecteVideoRender } from "../tipus";

export const redueixSorollImatge: ImplEfecteVideoRender = {
  id: "redueix-soroll-imatge",
  ffmpeg: (p, ctx) => {
    const s = paramsSoroll(p);
    if (s.ls <= 0 && s.lt <= 0) return `[${ctx.ent}]null[${ctx.sort}]`;
    return `[${ctx.ent}]hqdn3d=luma_spatial=${n(s.ls, 3)}:chroma_spatial=${n(s.cs, 3)}:luma_tmp=${n(s.lt, 3)}:chroma_tmp=${n(s.ct, 3)}[${ctx.sort}]`;
  },
};
