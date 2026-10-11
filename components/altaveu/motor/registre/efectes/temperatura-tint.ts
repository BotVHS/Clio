/**
 * B1 · «temperatura-tint» a la previsualització: dues etapes de guanys per
 * canal retallades (= colorchannelmixer ×2 del render; lib/altaveu/color/canals.ts).
 */

import { GLSL_TEMPERATURA, guanysTemperatura } from "@/lib/altaveu/color/canals";
import { num } from "@/lib/altaveu/color/comuns";
import type { EfecteGlslReg } from "../tipus";

export const temperaturaTint: EfecteGlslReg = {
  id: "temperatura-tint",
  glsl: `${GLSL_TEMPERATURA}
uniform vec3 u_gt;
uniform vec3 u_gi;
vec4 efecte(vec2 uv) {
  vec4 c = mostra(uv);
  vec3 x = clamp(desp(c), 0.0, 1.0);
  return premul(vec3(fnTemp(x.r, u_gt.x, u_gi.x), fnTemp(x.g, u_gt.y, u_gi.y), fnTemp(x.b, u_gt.z, u_gi.z)), c.a);
}`,
  uniforms: (p) => {
    const g = guanysTemperatura(num(p, "temperatura", 0), num(p, "tint", 0));
    return { u_gt: g.t, u_gi: g.i };
  },
  neutre: (p) => num(p, "temperatura", 0) === 0 && num(p, "tint", 0) === 0,
};
