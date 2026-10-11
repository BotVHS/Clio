/**
 * B1 · «hsl» (to, saturació i lluminositat per franja de color) al render:
 * `lut3d` generada al vol amb la funció pura (lib/altaveu/color/hsl.ts) i
 * desada a la memòria cau per contingut (lib/altaveu/color/lut-fitxer.ts).
 */

import { ajustosHsl, aplicaHsl, hslNeutre } from "../../../color/hsl";
import { fitxerLut3d } from "../../../color/lut-fitxer";
import { escapaCamiFiltre } from "../../efectes-ffmpeg";
import type { ImplEfecteVideoRender } from "../tipus";

export const hsl: ImplEfecteVideoRender = {
  id: "hsl",
  ffmpeg: (p, ctx) => {
    if (hslNeutre(p)) return `[${ctx.ent}]null[${ctx.sort}]`;
    const aj = ajustosHsl(p);
    const cami = fitxerLut3d(`hsl:${JSON.stringify(aj)}`, (c) => aplicaHsl(c, aj));
    return `[${ctx.ent}]lut3d=file=${escapaCamiFiltre(cami)}:interp=tetrahedral[${ctx.sort}]`;
  },
};
