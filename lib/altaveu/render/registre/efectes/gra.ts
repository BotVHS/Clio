/**
 * B12 · «gra» al render: capa de soroll uniforme temporal (`noise`) sobre gris
 * mitjà, a 1/mida de la resolució (gra més gros) i fusionada amb `grainmerge`
 * (A + B − ½): el mateix model que el GLSL (soroll ±força/255 per cel·la).
 */

import { paramsGra } from "../../../color/geometria";
import type { ImplEfecteVideoRender } from "../tipus";

export const gra: ImplEfecteVideoRender = {
  id: "gra",
  ffmpeg: (p, ctx) => {
    const g = paramsGra(p);
    if (g.forca <= 0) return `[${ctx.ent}]null[${ctx.sort}]`;
    const mida = Math.max(1, g.mida * ctx.k);
    const w = Math.max(2, Math.round(ctx.w / mida / 2) * 2);
    const h = Math.max(2, Math.round(ctx.h / mida / 2) * 2);
    const a = `${ctx.id}ga`;
    const b = `${ctx.id}gb`;
    const s = `${ctx.id}gs`;
    const soroll = g.color ? `noise=alls=${g.forca}:allf=t+u` : `noise=c0s=${g.forca}:c0f=t+u`;
    const reduida = mida > 1.01 ? `scale=${w}:${h}:flags=area,` : "";
    const torna = mida > 1.01 ? `,scale=${ctx.w}:${ctx.h}:flags=neighbor` : "";
    return `[${ctx.ent}]split=2[${a}][${b}];[${b}]${reduida}format=yuv420p,lutyuv=y=128:u=128:v=128,${soroll}${torna}[${s}];[${a}][${s}]blend=all_mode=grainmerge:shortest=1[${ctx.sort}]`;
  },
};
