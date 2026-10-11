/**
 * B1 · «rodes-color» (lift/gamma/gain/offset) a la previsualització:
 * fnRoda de lib/altaveu/color/canals.ts (mateixa fórmula que el lutrgb del render).
 */

import { canalsRodes, GLSL_RODES, rodesNeutres } from "@/lib/altaveu/color/canals";
import type { EfecteGlslReg } from "../tipus";

export const rodesColor: EfecteGlslReg = {
  id: "rodes-color",
  glsl: `${GLSL_RODES}
uniform vec4 u_rR;
uniform vec4 u_rG;
uniform vec4 u_rB;
vec4 efecte(vec2 uv) {
  vec4 c = mostra(uv);
  vec3 x = clamp(desp(c), 0.0, 1.0);
  return premul(vec3(fnRoda(x.r, u_rR.x, u_rR.y, u_rR.z, u_rR.w), fnRoda(x.g, u_rG.x, u_rG.y, u_rG.z, u_rG.w), fnRoda(x.b, u_rB.x, u_rB.y, u_rB.z, u_rB.w)), c.a);
}`,
  uniforms: (p) => {
    const [r, g, b] = canalsRodes(p);
    return { u_rR: [r.L, r.Gm, r.G, r.O], u_rG: [g.L, g.Gm, g.G, g.O], u_rB: [b.L, b.Gm, b.G, b.O] };
  },
  neutre: (p) => rodesNeutres(p),
};
