/**
 * B12 · «redueix-soroll-imatge» a la previsualització: part ESPACIAL d'hqdn3d
 * aproximada amb un filtre bilateral 5×5 lleuger (la temporal només a l'exportació).
 */

import { paramsSoroll } from "@/lib/altaveu/color/geometria";
import type { EfecteGlslReg } from "../tipus";

export const redueixSorollImatge: EfecteGlslReg = {
  id: "redueix-soroll-imatge",
  glsl: `
uniform float u_espacial;
vec4 efecte(vec2 uv) {
  vec4 c = mostra(uv);
  vec3 x = desp(c);
  float sr = 0.02 + u_espacial * 0.012;
  vec3 suma = vec3(0.0);
  float pes = 0.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec3 y = desp(mostra(uv + vec2(float(i), float(j)) * u_texel * max(1.0, u_escala)));
    vec3 d = y - x;
    float w = exp(-dot(d, d) / (2.0 * sr * sr) - float(i * i + j * j) / (2.0 * 1.5 * 1.5));
    suma += y * w;
    pes += w;
  }
  return premul(suma / pes, c.a);
}`,
  uniforms: (p) => ({ u_espacial: paramsSoroll(p).ls }),
  neutre: (p) => paramsSoroll(p).ls <= 0,
};
