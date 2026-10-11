/**
 * B1 · «hsl» per franges a la previsualització: aplicaHsl de
 * lib/altaveu/color/hsl.ts portada al GLSL (el render en fa una lut3d).
 */

import { GLSL_HSL } from "@/lib/altaveu/color/comuns";
import { ajustosHsl, GLSL_HSL_FRANGES, hslNeutre, uniformsHsl } from "@/lib/altaveu/color/hsl";
import type { EfecteGlslReg } from "../tipus";

export const hsl: EfecteGlslReg = {
  id: "hsl",
  glsl: `${GLSL_HSL}${GLSL_HSL_FRANGES}
vec4 efecte(vec2 uv) {
  vec4 c = mostra(uv);
  return premul(aplicaHsl(clamp(desp(c), 0.0, 1.0)), c.a);
}`,
  uniforms: (p) => uniformsHsl(ajustosHsl(p)),
  neutre: (p) => hslNeutre(p),
};
