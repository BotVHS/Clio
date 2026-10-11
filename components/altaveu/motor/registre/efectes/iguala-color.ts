/**
 * B3 · «iguala-color» a la previsualització: guany i desplaçament per canal
 * (fnIguala de lib/altaveu/color/canals.ts).
 */

import { GLSL_IGUALA } from "@/lib/altaveu/color/canals";
import { num } from "@/lib/altaveu/color/comuns";
import type { EfecteGlslReg } from "../tipus";

export const igualaColor: EfecteGlslReg = {
  id: "iguala-color",
  glsl: `${GLSL_IGUALA}
uniform vec3 u_guany;
uniform vec3 u_desp;
vec4 efecte(vec2 uv) {
  vec4 c = mostra(uv);
  vec3 x = clamp(desp(c), 0.0, 1.0);
  return premul(vec3(fnIguala(x.r, u_guany.x, u_desp.x), fnIguala(x.g, u_guany.y, u_desp.y), fnIguala(x.b, u_guany.z, u_desp.z)), c.a);
}`,
  uniforms: (p) => ({ u_guany: [num(p, "guanyR", 1), num(p, "guanyG", 1), num(p, "guanyB", 1)], u_desp: [num(p, "despR", 0), num(p, "despG", 0), num(p, "despB", 0)] }),
  neutre: (p) => ["R", "G", "B"].every((k) => num(p, `guany${k}`, 1) === 1 && num(p, `desp${k}`, 0) === 0),
};
