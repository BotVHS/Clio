/**
 * B12 · «gra» a la previsualització: soroll uniforme ±força/255 per cel·la de
 * `mida` px de sortida, nou a cada fotograma, monocrom o en color (el mateix
 * model que noise + grainmerge del render; no idèntic píxel a píxel).
 */

import { paramsGra } from "@/lib/altaveu/color/geometria";
import type { EfecteGlslReg } from "../tipus";

export const gra: EfecteGlslReg = {
  id: "gra",
  glsl: `
uniform float u_forca;
uniform float u_mida;
uniform float u_color;
vec4 efecte(vec2 uv) {
  vec4 c = mostra(uv);
  vec2 cel = floor(uv / u_texel / max(1.0, u_mida * u_escala));
  vec2 f = vec2(u_fotograma * 7.13, u_fotograma * 3.71);
  float r = hash12(cel + f) * 2.0 - 1.0;
  vec3 n = u_color > 0.5 ? vec3(r, hash12(cel + f + 17.0) * 2.0 - 1.0, hash12(cel + f + 31.0) * 2.0 - 1.0) : vec3(r);
  return premul(desp(c) + n * u_forca / 255.0, c.a);
}`,
  uniforms: (p) => {
    const g = paramsGra(p);
    return { u_forca: g.forca, u_mida: g.mida, u_color: g.color ? 1 : 0 };
  },
  neutre: (p) => paramsGra(p).forca <= 0,
};
