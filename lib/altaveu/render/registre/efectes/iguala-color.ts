/**
 * B3 · «iguala-color» al render: `lutrgb` amb guany i desplaçament per canal
 * (lib/altaveu/color/canals.ts: fnIguala).
 */

import { exprIguala } from "../../../color/canals";
import { num } from "../../../color/comuns";
import type { ImplEfecteVideoRender } from "../tipus";

export const igualaColor: ImplEfecteVideoRender = {
  id: "iguala-color",
  ffmpeg: (p, ctx) => {
    const c = (["R", "G", "B"] as const).map((k) => ({ g: num(p, `guany${k}`, 1), d: num(p, `desp${k}`, 0) }));
    if (c.every((x) => Math.abs(x.g - 1) < 1e-6 && Math.abs(x.d) < 1e-6)) return `[${ctx.ent}]null[${ctx.sort}]`;
    return `[${ctx.ent}]lutrgb=r='${exprIguala(c[0].g, c[0].d)}':g='${exprIguala(c[1].g, c[1].d)}':b='${exprIguala(c[2].g, c[2].d)}'[${ctx.sort}]`;
  },
};
