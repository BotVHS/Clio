/**
 * Altaveu v3 (C14) — plantilles de PANTALLA DIVIDIDA de 2, 3 i 4 panells amb
 * separació i marge (purs). Les fa servir el reducer `aplicaPantallaDividida`
 * (lib/altaveu/accions/muntatge.ts) i el diàleg de l'editor. Les vores són
 * `ClipVisual.vora` (animables amb "vora:gruix" i "vora:radi").
 *
 * No toquen `DISPOSICIONS` (lib/altaveu/cataleg.ts, contracte): les
 * disposicions de 2 de la v2 continuen igual i aquestes són les noves.
 */

import { FORMATS, type FormatClip } from "../base";
import type { Caixa } from "../cataleg";

export interface PlantillaDividida {
  id: string;
  nom: string;
  panells: 2 | 3 | 4;
  /** formats on té sentit (la galeria els destaca, però totes funcionen a tots) */
  formats: FormatClip[];
  /** caixes normalitzades SENSE separació (cx, cy, w, h a [0, 1]) */
  caixes: Caixa[];
}

const c = (x0: number, y0: number, x1: number, y1: number): Caixa => ({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 });

export const PLANTILLES_DIVIDIDA: PlantillaDividida[] = [
  { id: "2-files", nom: "2 · dalt i baix", panells: 2, formats: ["9:16", "4:5", "1:1"], caixes: [c(0, 0, 1, 0.5), c(0, 0.5, 1, 1)] },
  { id: "2-columnes", nom: "2 · esquerra i dreta", panells: 2, formats: ["16:9", "1:1"], caixes: [c(0, 0, 0.5, 1), c(0.5, 0, 1, 1)] },
  { id: "3-files", nom: "3 · files", panells: 3, formats: ["9:16"], caixes: [c(0, 0, 1, 1 / 3), c(0, 1 / 3, 1, 2 / 3), c(0, 2 / 3, 1, 1)] },
  { id: "3-columnes", nom: "3 · columnes", panells: 3, formats: ["16:9"], caixes: [c(0, 0, 1 / 3, 1), c(1 / 3, 0, 2 / 3, 1), c(2 / 3, 0, 1, 1)] },
  { id: "3-gran-dalt", nom: "3 · un de gran a dalt", panells: 3, formats: ["9:16", "4:5", "1:1"], caixes: [c(0, 0, 1, 0.5), c(0, 0.5, 0.5, 1), c(0.5, 0.5, 1, 1)] },
  { id: "3-gran-esquerra", nom: "3 · un de gran a l'esquerra", panells: 3, formats: ["16:9", "1:1"], caixes: [c(0, 0, 0.5, 1), c(0.5, 0, 1, 0.5), c(0.5, 0.5, 1, 1)] },
  { id: "4-quadricula", nom: "4 · quadrícula", panells: 4, formats: ["16:9", "1:1", "4:5", "9:16"], caixes: [c(0, 0, 0.5, 0.5), c(0.5, 0, 1, 0.5), c(0, 0.5, 0.5, 1), c(0.5, 0.5, 1, 1)] },
  { id: "4-files", nom: "4 · files", panells: 4, formats: ["9:16"], caixes: [c(0, 0, 1, 0.25), c(0, 0.25, 1, 0.5), c(0, 0.5, 1, 0.75), c(0, 0.75, 1, 1)] },
];

export function plantillaDividida(id: string): PlantillaDividida | undefined {
  return PLANTILLES_DIVIDIDA.find((p) => p.id === id);
}

/**
 * Caixes amb la separació entre panells i el marge exterior (px de
 * referència). Cada vora interior s'encongeix `separacio / 2` i cada vora
 * exterior, `marge`.
 */
export function caixesAmbSeparacio(p: PlantillaDividida, format: FormatClip, separacio: number, marge = 0): Caixa[] {
  const { w: W, h: H } = FORMATS[format];
  const eps = 1e-6;
  return p.caixes.map((b) => {
    let x0 = (b.cx - b.w / 2) * W;
    let x1 = (b.cx + b.w / 2) * W;
    let y0 = (b.cy - b.h / 2) * H;
    let y1 = (b.cy + b.h / 2) * H;
    x0 += x0 <= eps ? marge : separacio / 2;
    x1 -= x1 >= W - eps ? marge : separacio / 2;
    y0 += y0 <= eps ? marge : separacio / 2;
    y1 -= y1 >= H - eps ? marge : separacio / 2;
    if (x1 - x0 < 8) x1 = x0 + 8;
    if (y1 - y0 < 8) y1 = y0 + 8;
    return { cx: (x0 + x1) / 2 / W, cy: (y0 + y1) / 2 / H, w: (x1 - x0) / W, h: (y1 - y0) / H };
  });
}
