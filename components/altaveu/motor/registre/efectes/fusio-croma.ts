/**
 * B6 · «fusio-croma» a la previsualització: chromakey (distància UV CCIR) i
 * despill amb les fórmules de lib/altaveu/color/croma.ts.
 */

import { GLSL_CROMA, paramsCroma, uniformsCroma } from "@/lib/altaveu/color/croma";
import type { EfecteGlslReg } from "../tipus";

export const fusioCroma: EfecteGlslReg = {
  id: "fusio-croma",
  glsl: `${GLSL_CROMA}
vec4 efecte(vec2 uv) {
  vec4 c = mostra(uv);
  vec3 rgb = clamp(desp(c), 0.0, 1.0);
  float a = alfaCroma(rgb);
  return premul(despill(rgb), c.a * a);
}`,
  uniforms: (p) => uniformsCroma(paramsCroma(p)),
};
