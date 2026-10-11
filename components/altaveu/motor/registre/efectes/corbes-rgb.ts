/**
 * B1 · «corbes-rgb» a la previsualització: avalua la MATEIXA spline natural
 * que `curves` d'ffmpeg (coeficients de lib/altaveu/color/corbes.ts) per canal
 * i després la de lluminositat. Render: lib/altaveu/render/registre/efectes/corbes-rgb.ts.
 */

import { corbesDeParams, esIdentitat, GLSL_CORBES, uniformsCorbes } from "@/lib/altaveu/color/corbes";
import type { EfecteGlslReg } from "../tipus";

export const corbesRgb: EfecteGlslReg = {
  id: "corbes-rgb",
  glsl: `${GLSL_CORBES}
vec4 efecte(vec2 uv) {
  vec4 c = mostra(uv);
  vec3 x = clamp(desp(c), 0.0, 1.0);
  vec3 y = vec3(corba(0, x.r), corba(1, x.g), corba(2, x.b));
  return premul(vec3(corba(3, y.r), corba(3, y.g), corba(3, y.b)), c.a);
}`,
  uniforms: (p) => uniformsCorbes(corbesDeParams(p)),
  neutre: (p) => {
    const c = corbesDeParams(p);
    return esIdentitat(c.master) && esIdentitat(c.r) && esIdentitat(c.g) && esIdentitat(c.b);
  },
};
