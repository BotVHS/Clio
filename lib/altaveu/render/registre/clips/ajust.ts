/**
 * Capa d'ajust (B7) al render: exemple del registre de clips en mode
 * «composicio». Aplica els efectes del clip a TOTA la composició de sota
 * mentre dura (overlay amb `enable`), barrejats amb `opacitat`.
 * Propietari d'aquí endavant: P2 (màscares de la capa d'ajust, opacitat animada).
 */

import type { ClipAjust } from "../../../edicio";
import { n, t3 } from "../../expressions";
import type { ImplClipRender } from "../tipus";

export const clipAjust: ImplClipRender = {
  id: "ajust",
  tipus: "ajust",
  mode: "composicio",
  composa: (c, ctx) => {
    const clip = c as ClipAjust;
    const { g, base, capa } = ctx;
    const actius = clip.efectes.filter((x) => x.actiu);
    if (!actius.length || clip.opacitat <= 0.001) return base;
    const o = g.etiqueta("ao");
    const e = g.etiqueta("ae");
    g.afegeix(`[${base}]split=2[${o}][${e}]`);
    let fx = ctx.efectes(e, actius, clip.keyframes);
    if (clip.opacitat < 0.999) {
      const op = g.etiqueta("aa");
      g.afegeix(`[${fx}]format=yuva420p,colorchannelmixer=aa=${n(clip.opacitat, 4)}[${op}]`);
      fx = op;
    }
    const sort = g.etiqueta("aj");
    const a = capa.sortidaInici;
    const b = capa.sortidaInici + capa.sortidaDurada;
    g.afegeix(`[${o}][${fx}]overlay=x=0:y=0:enable='between(t,${t3(a)},${t3(b)})':format=auto,format=yuv420p[${sort}]`);
    return sort;
  },
  cost: (c) => (c as ClipAjust).efectes.filter((x) => x.actiu).length * 2,
};
