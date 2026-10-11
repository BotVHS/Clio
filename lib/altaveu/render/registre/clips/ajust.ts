/**
 * Capa d'ajust (B7) al render: exemple del registre de clips en mode
 * «composicio». Aplica els efectes del clip a TOTA la composició de sota
 * mentre dura (overlay amb `enable`), barrejats amb `opacitat`.
 * Propietari: P2. Màscares (B8/B9): els efectes amb `mascaraId` només
 * s'apliquen dins de la seva màscara, i les màscares «alfa» limiten tot
 * l'ajust a la seva àrea (registre de màscares, coordenades de sortida).
 */

import type { ClipAjust } from "../../../edicio";
import { exprMascara } from "../../filtres";
import { n, t3, varTemps } from "../../expressions";
import { aplicaMascaraV3, efecteLimitat, type ApiMascares } from "../mascares";
import type { ImplClipRender } from "../tipus";

export const clipAjust: ImplClipRender = {
  id: "ajust",
  tipus: "ajust",
  mode: "composicio",
  composa: (c, ctx) => {
    const clip = c as ClipAjust;
    const { g, base, capa, gr } = ctx;
    const mascares = clip.mascares ?? [];
    const actius = clip.efectes.filter((x) => x.actiu);
    const globals = actius.filter((x) => !efecteLimitat(x, mascares));
    const limitats = actius.filter((x) => !globals.includes(x));
    if ((!globals.length && !limitats.length) || clip.opacitat <= 0.001) return base;
    const o = g.etiqueta("ao");
    const e = g.etiqueta("ae");
    g.afegeix(`[${base}]split=2[${o}][${e}]`);
    let fx = globals.length ? ctx.efectes(e, globals, clip.keyframes) : e;
    if (mascares.length) {
      const off = gr.T0 - capa.inici;
      const api: ApiMascares = {
        g,
        W: gr.W,
        H: gr.H,
        Wref: gr.Wref,
        Href: gr.Href,
        fps: gr.fps,
        durada: gr.durada,
        tRelDe: (tau) => tau + off,
        tVarT: varTemps("T", off),
        keyframes: clip.keyframes,
        ext: clip.ext,
        dirTmp: ctx.entorn.dirTmp,
        exprMascara,
      };
      for (const m of mascares) {
        if (m.efecte === "alfa") {
          // L'ajust només dins de la màscara: barreja l'original (fora) i l'ajustat (dins)
          const [a, b] = [g.etiqueta("aq"), g.etiqueta("ar")];
          g.afegeix(`[${fx}]format=yuva420p[${a}]`);
          const ret = aplicaMascaraV3(api, a, m, { alfa: true, fons: "#000000", k: gr.k, efectes: (x) => x });
          g.afegeix(`[${ret}]null[${b}]`);
          fx = b;
          continue;
        }
        // Com a la previsualització: només màscares «alfa» i les que limiten correccions
        const efs = limitats.filter((x) => x.mascaraId === m.id);
        if (!efs.length) continue;
        fx = aplicaMascaraV3(api, fx, m, { alfa: false, fons: "#000000", k: gr.k, efectes: (ent) => ctx.efectes(ent, efs, clip.keyframes) });
      }
    }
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
  cost: (c) => (c as ClipAjust).efectes.filter((x) => x.actiu).length * 2 + ((c as ClipAjust).mascares?.length ?? 0),
};
