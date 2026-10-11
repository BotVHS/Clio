/**
 * Capa «forma» (E6) a la previsualització (exemple del registre de capes del
 * motor, v3): Canvas 2D, el Compositor la puja com a textura. Ha de coincidir
 * amb lib/altaveu/render/registre/clips/forma.ts.
 */

import type { PropsForma } from "@/lib/altaveu/capes/forma";
import type { CapaPreviewReg } from "../tipus";

export const formaPreview: CapaPreviewReg = {
  capa: "forma",
  pinta: (ctx, clip, o) => {
    const p = clip.props as PropsForma;
    const g = p.gruix * o.escala;
    ctx.clearRect(0, 0, o.w, o.h);
    ctx.beginPath();
    if (p.forma === "el·lipse") ctx.ellipse(o.w / 2, o.h / 2, o.w / 2, o.h / 2, 0, 0, Math.PI * 2);
    else ctx.roundRect(0, 0, o.w, o.h, Math.min(p.radi * o.escala, o.w / 2, o.h / 2));
    if (p.farciment) {
      ctx.globalAlpha = p.opacitatFarciment;
      ctx.fillStyle = p.farciment;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (p.contorn && g > 0) {
      // Contorn cap a dins (com el render: la zona d < gruix)
      ctx.save();
      ctx.clip();
      ctx.lineWidth = g * 2;
      ctx.strokeStyle = p.contorn;
      ctx.stroke();
      ctx.restore();
    }
  },
};
