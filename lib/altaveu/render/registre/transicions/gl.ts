/**
 * Transicions amb el camí GL per CPU (altaveu-gl): totes les `bib:*` amb
 * `render: ["gl"]` i la transició `glitch` del catàleg (abans `xfade=custom`,
 * ~1,75 s per fotograma a 1080×1920; ara ~50 ms amb llvmpipe).
 * `cami: "prerender"`: el graf rep la finestra ja renderitzada
 * (../../finestres-gl.ts → ../../transicions-gl.ts).
 */

import { entradaBiblioteca, esRenderGl } from "../../../cataleg/biblioteca";
import { fsRenderEntrada, fsRenderTransicio, valorsUniforms } from "../../../biblioteca/glsl";
import { GLSL_GLITCH_PREVIEW } from "../../../biblioteca/glitch";
import { prerenderTransicioGl } from "../../prerender-gl";
import type { ImplTransicioRender } from "../tipus";

export function resolTransicioGl(ref: string): ImplTransicioRender | null {
  const e = entradaBiblioteca(ref);
  if (!e || e.tipus !== "transicio" || !esRenderGl(e)) return null;
  return { id: ref, cami: "prerender", prerender: (ctx) => prerenderTransicioGl({ ref, frag: fsRenderEntrada(e), uniforms: valorsUniforms(e, ctx.params), ctx }) };
}

/** Glitch: el mateix GLSL que la previsualització (lib/altaveu/biblioteca/glitch.ts) */
export const GLSL_GLITCH = GLSL_GLITCH_PREVIEW;

export const transicioGlitchGl: ImplTransicioRender = {
  id: "glitch",
  cami: "prerender",
  prerender: (ctx) => prerenderTransicioGl({ ref: "glitch", frag: fsRenderTransicio(GLSL_GLITCH, "gl-transitions"), uniforms: {}, ctx }),
};
