/**
 * Resolució de les transicions de la BIBLIOTECA (`bib:<id>`, contracte v3) al
 * render: si l'entrada porta `xfadeExpr` (port a expressió d'xfade custom, amb
 * el progrés de l'escena P de 0 a 1), es fa servir `xfade=transition=custom`.
 * Si només té el camí «pixel», aquí no es resol (pendent: P6, render/pixel.ts).
 */

import { defTransicio } from "../../../cataleg";
import { n } from "../../expressions";
import { exprXfade } from "../../transicions-ffmpeg";
import type { ImplTransicioRender } from "../tipus";

export function resolTransicioBiblioteca(ref: string): ImplTransicioRender | null {
  const def = defTransicio(ref);
  const b = def?.biblioteca;
  if (!b || !b.xfadeExpr || !b.render.includes("xfade-custom")) return null;
  const expr = exprXfade(b.xfadeExpr);
  if (/['\n;[\]]/.test(expr)) return null;
  return {
    id: ref,
    cami: "xfade",
    filtre: (durada, offset) => `xfade=transition=custom:expr='${expr}':duration=${n(durada, 3)}:offset=${n(offset, 3)}`,
  };
}
