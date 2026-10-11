/**
 * Transicions amb el camí GL per CPU (altaveu-gl): totes les `bib:*` amb
 * `render: ["gl"]` i la transició `glitch` del catàleg (abans `xfade=custom`,
 * ~1,75 s per fotograma a 1080×1920; ara ~50 ms amb llvmpipe).
 * `cami: "prerender"`: el graf rep la finestra ja renderitzada
 * (../../finestres-gl.ts → ../../transicions-gl.ts).
 */

import { entradaBiblioteca, esRenderGl } from "../../../cataleg/biblioteca";
import { fsRenderEntrada, fsRenderTransicio, valorsUniforms } from "../../../biblioteca/glsl";
import { prerenderTransicioGl } from "../../prerender-gl";
import type { ImplTransicioRender } from "../tipus";

export function resolTransicioGl(ref: string): ImplTransicioRender | null {
  const e = entradaBiblioteca(ref);
  if (!e || e.tipus !== "transicio" || !esRenderGl(e)) return null;
  return { id: ref, cami: "prerender", prerender: (ctx) => prerenderTransicioGl({ ref, frag: fsRenderEntrada(e), uniforms: valorsUniforms(e, ctx.params), ctx }) };
}

/**
 * Glitch: la mateixa funció que l'expressió custom del catàleg
 * (TRANSICIONS.glitch.expr, amb el progrés de l'escena) en convenció
 * gl-transitions. També és el shader de la previsualització
 * (components/altaveu/motor/registre/transicions/glitch.ts).
 */
export const GLSL_GLITCH = `
vec4 transition(vec2 uv) {
  vec2 px = vec2(uv.x, 1.0 - uv.y) * u_res;
  float f = floor(px.y / 24.0);
  float pas = floor(progress * 14.0);
  float r = sin(f * 12.9898 + pas * 78.233) * 43758.5453;
  r = r - floor(r);
  return r < progress ? getToColor(uv) : getFromColor(uv);
}`;

export const transicioGlitchGl: ImplTransicioRender = {
  id: "glitch",
  cami: "prerender",
  prerender: (ctx) => prerenderTransicioGl({ ref: "glitch", frag: fsRenderTransicio(GLSL_GLITCH, "gl-transitions"), uniforms: {}, ctx }),
};
