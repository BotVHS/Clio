/**
 * Previsualització de les capes P5 a partir dels pintors compartits
 * (lib/altaveu/capes/pintura): el Compositor les puja com a textura. El render
 * fa servir exactament els mateixos pintors (render/registre/clips/capa-canvas.ts).
 */

import { pintorCapa } from "@/lib/altaveu/capes/pintura";
import type { CapaPreviewReg } from "../tipus";
import { ENTORN_NAVEGADOR } from "./entorn";

export function previewDePintor(capa: string): CapaPreviewReg {
  const p = pintorCapa(capa);
  if (!p) throw new Error(`Capa sense pintor: ${capa}`);
  return {
    capa,
    pinta: (ctx, clip, o) => {
      p.pinta(ctx, clip, { tRel: o.tRel, w: o.w, h: o.h, escala: o.escala, durada: clip.durada }, ENTORN_NAVEGADOR);
    },
    dinamica: (clip) => p.estableA(clip) !== 0,
  };
}
