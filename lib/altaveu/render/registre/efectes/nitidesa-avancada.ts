/**
 * B12 · «nitidesa-avancada» al render: `unsharp` amb la mida de matriu (radi)
 * a la luma; el GLSL fa la mateixa màscara de desenfocament de caixa.
 */

import { paramsNitidesa } from "../../../color/geometria";
import { n } from "../../expressions";
import type { ImplEfecteVideoRender } from "../tipus";

export const nitidesaAvancada: ImplEfecteVideoRender = {
  id: "nitidesa-avancada",
  ffmpeg: (p, ctx) => {
    const s = paramsNitidesa(p);
    // La mida és en px de sortida: a la previsualització reduïda (k < 1) la matriu s'escala
    const m = Math.max(3, Math.min(23, Math.round(s.mida * ctx.k) | 1));
    if (Math.abs(s.quantitat) < 1e-4) return `[${ctx.ent}]null[${ctx.sort}]`;
    return `[${ctx.ent}]unsharp=lx=${m}:ly=${m}:la=${n(s.quantitat, 3)}:cx=3:cy=3:ca=0[${ctx.sort}]`;
  },
};
