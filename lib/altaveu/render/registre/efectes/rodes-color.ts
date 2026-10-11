/**
 * B1 · «rodes-color» (lift/gamma/gain/offset) al render: `lutrgb` amb
 * l'expressió exacta de lib/altaveu/color/canals.ts (fnRoda) per canal.
 */

import { canalsRodes, exprRoda, rodesNeutres } from "../../../color/canals";
import type { ImplEfecteVideoRender } from "../tipus";

export const rodesColor: ImplEfecteVideoRender = {
  id: "rodes-color",
  ffmpeg: (p, ctx) => {
    if (rodesNeutres(p)) return `[${ctx.ent}]null[${ctx.sort}]`;
    const [r, g, b] = canalsRodes(p);
    return `[${ctx.ent}]lutrgb=r='${exprRoda(r)}':g='${exprRoda(g)}':b='${exprRoda(b)}'[${ctx.sort}]`;
  },
};
