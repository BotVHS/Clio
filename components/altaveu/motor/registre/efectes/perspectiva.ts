/**
 * B11 · «perspectiva» a la previsualització: homografia de 4 cantonades
 * (lib/altaveu/color/geometria.ts, = `perspective` d'ffmpeg amb sense=source).
 */

import { cantonades, GLSL_PERSPECTIVA, homografia, perspectivaNeutra } from "@/lib/altaveu/color/geometria";
import type { EfecteGlslReg } from "../tipus";

export const perspectiva: EfecteGlslReg = {
  id: "perspectiva",
  glsl: `${GLSL_PERSPECTIVA}
vec4 efecte(vec2 uv) {
  vec2 img = vec2(uv.x, 1.0 - uv.y);
  vec2 src = clamp(mapaPerspectiva(img), vec2(0.0), vec2(1.0));
  return mostra(vec2(src.x, 1.0 - src.y));
}`,
  uniforms: (p) => {
    const H = homografia(cantonades(p));
    return { u_h0: [H[0], H[1], H[2]], u_h1: [H[3], H[4], H[5]], u_h2: [H[6], H[7], H[8]] };
  },
  neutre: (p) => perspectivaNeutra(p),
};
