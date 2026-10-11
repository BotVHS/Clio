/**
 * B4 · «lut-propia» a la previsualització: textura 3D del .cube pujat
 * (el Compositor la carrega des de `lutFont`, /api/altaveu/actius/<id>/fitxer)
 * barrejada amb la intensitat, com la LUT base.
 */

import { urlFitxerActiu, ID_ACTIU } from "@/lib/altaveu/color/actius";
import { num } from "@/lib/altaveu/color/comuns";
import type { EfecteGlslReg } from "../tipus";

export const lutPropia: EfecteGlslReg = {
  id: "lut-propia",
  glsl: `
uniform highp sampler3D u_lut;
uniform float u_midaLut;
uniform float u_intensitat;
vec4 efecte(vec2 uv) {
  vec4 c = mostra(uv);
  vec3 rgb = clamp(desp(c), 0.0, 1.0);
  vec3 coord = rgb * ((u_midaLut - 1.0) / u_midaLut) + 0.5 / u_midaLut;
  vec3 l = texture(u_lut, coord).rgb;
  return premul(mix(rgb, l, u_intensitat), c.a);
}`,
  uniforms: (p) => ({ u_intensitat: num(p, "intensitat", 1) }),
  lut: true,
  lutFont: (p) => (typeof p.actiu === "string" && ID_ACTIU.test(p.actiu) ? urlFitxerActiu(p.actiu) : null),
  neutre: (p) => !(typeof p.actiu === "string" && p.actiu) || num(p, "intensitat", 1) <= 0.001,
};
