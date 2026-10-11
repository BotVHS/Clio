/**
 * B12 · «nitidesa-avancada» a la previsualització: màscara de desenfocament de
 * caixa de mida `radi` (= unsharp lx×ly del render) amb 7×7 mostres
 * repartides (lleuger per a gràfiques integrades).
 */

import { paramsNitidesa } from "@/lib/altaveu/color/geometria";
import type { EfecteGlslReg } from "../tipus";

export const nitidesaAvancada: EfecteGlslReg = {
  id: "nitidesa-avancada",
  glsl: `
uniform float u_quantitat;
uniform float u_mida;
vec4 efecte(vec2 uv) {
  vec4 c = mostra(uv);
  float r = (u_mida * u_escala - 1.0) * 0.5;
  vec4 suma = vec4(0.0);
  for (int j = -3; j <= 3; j++) for (int i = -3; i <= 3; i++) suma += mostra(uv + vec2(float(i), float(j)) / 3.0 * r * u_texel);
  vec3 x = desp(c);
  vec3 blur = desp(suma / 49.0);
  float y = dot(x, vec3(0.2126, 0.7152, 0.0722));
  float yb = dot(blur, vec3(0.2126, 0.7152, 0.0722));
  return premul(x + vec3(u_quantitat * (y - yb)), c.a);
}`,
  uniforms: (p) => {
    const s = paramsNitidesa(p);
    return { u_quantitat: s.quantitat, u_mida: s.mida };
  },
  neutre: (p) => Math.abs(paramsNitidesa(p).quantitat) < 1e-4,
};
