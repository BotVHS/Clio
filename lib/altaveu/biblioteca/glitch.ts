/**
 * Transició `glitch` del catàleg en GLSL (convenció gl-transitions), compartida
 * per la previsualització i pel render GL per CPU (P6). Mateixa funció que
 * l'expressió custom de TRANSICIONS.glitch (bandes de 24 px, 14 passos, hash
 * sin): amb el progrés de l'escena p, la banda passa a B quan hash < p.
 */
export const GLSL_GLITCH_PREVIEW = `
vec4 transition(vec2 uv) {
  vec2 px = vec2(uv.x, 1.0 - uv.y) * u_res;
  float f = floor(px.y / 24.0);
  float pas = floor(progress * 14.0);
  float r = sin(f * 12.9898 + pas * 78.233) * 43758.5453;
  r = r - floor(r);
  return r < progress ? getToColor(uv) : getFromColor(uv);
}`;
