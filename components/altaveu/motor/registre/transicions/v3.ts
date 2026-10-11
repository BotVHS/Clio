/**
 * Transicions v3 del catàleg (lib/altaveu/cataleg/transicions.ts) a la
 * previsualització: ports de libavfilter/vf_xfade.c (ffmpeg 6.1-8.0), amb la
 * convenció d'Altaveu (A = sortint, B = entrant, P = progrés d'xfade 1→0,
 * coordenades d'imatge `pImg(uv) · u_res` amb y avall). El render és `xfade`
 * natiu (transicions-ffmpeg.ts). `mix(a, b, m)` d'xfade = a·m + b·(1 − m):
 * aquí `mix(b, a, m)`.
 */

import type { TransicioGlslReg } from "../tipus";

const t = (id: string, glsl: string): TransicioGlslReg => ({ id, glsl, convencio: "altaveu" });

export const TRANSICIONS_V3_GLSL: TransicioGlslReg[] = [
  // radial: atan2(x − w/2, y − h/2) − (P − 0,5)·2,5π
  t("radial", `
vec4 transicio(vec2 uv) {
  vec2 px = pImg(uv) * u_res;
  float s = atan(px.x - u_res.x * 0.5, px.y - u_res.y * 0.5) - (P - 0.5) * (3.14159265 * 2.5);
  return mix(A(uv), B(uv), smoothstep(0.0, 1.0, s));
}`),
  // circleclose: d/z + (1 − P − 0,5)·3
  t("cercle-tanca", `
vec4 transicio(vec2 uv) {
  vec2 px = pImg(uv) * u_res;
  float z = length(u_res * 0.5);
  float s = length(px - u_res * 0.5) / z + (0.5 - P) * 3.0;
  return mix(A(uv), B(uv), smoothstep(0.0, 1.0, s));
}`),
  // vertopen: 2 − |x − w/2|/(w/2) − 2P
  t("obre-v", `
vec4 transicio(vec2 uv) {
  float w2 = u_res.x * 0.5;
  float s = 2.0 - abs((pImg(uv).x * u_res.x - w2) / w2) - P * 2.0;
  return mix(A(uv), B(uv), smoothstep(0.0, 1.0, s));
}`),
  // horzopen: 2 − |y − h/2|/(h/2) − 2P
  t("obre-h", `
vec4 transicio(vec2 uv) {
  float h2 = u_res.y * 0.5;
  float s = 2.0 - abs((pImg(uv).y * u_res.y - h2) / h2) - P * 2.0;
  return mix(A(uv), B(uv), smoothstep(0.0, 1.0, s));
}`),
  // diagtl: 1 + (x/w)·(y/h) − 2P
  t("diagonal", `
vec4 transicio(vec2 uv) {
  vec2 q = pImg(uv);
  float s = 1.0 + q.x * q.y - P * 2.0;
  return mix(A(uv), B(uv), smoothstep(0.0, 1.0, s));
}`),
  // hlslice: smoothstep(−0,5, 0, x/w − 1,5P) ≤ fract(10·x/w) → A
  t("persiana", `
vec4 transicio(vec2 uv) {
  float x = pImg(uv).x;
  float s = smoothstep(-0.5, 0.0, x - P * 1.5);
  return s <= fract(10.0 * x) ? A(uv) : B(uv);
}`),
  // squeezeh: z = 0,5 + (y/h − 0,5)/P; fora de [0,1] → B; si no, A a la fila z
  t("estreny", `
vec4 transicio(vec2 uv) {
  float z = 0.5 + (pImg(uv).y - 0.5) / max(P, 1e-6);
  if (z < 0.0 || z > 1.0) return B(uv);
  return A(vec2(uv.x, 1.0 - z));
}`),
  // smoothleft: 1 + x/w − 2P
  t("suau-e", `
vec4 transicio(vec2 uv) {
  float s = 1.0 + pImg(uv).x - P * 2.0;
  return mix(A(uv), B(uv), smoothstep(0.0, 1.0, s));
}`),
  // fadegrays (fase 0,2): A → gris(A) → gris(B) → B (gris = luma BT.709)
  t("grisos", `
vec4 transicio(vec2 uv) {
  const float fase = 0.2;
  vec4 a = A(uv);
  vec4 b = B(uv);
  vec4 ga = vec4(vec3(dot(a.rgb, vec3(0.2126, 0.7152, 0.0722))), a.a);
  vec4 gb = vec4(vec3(dot(b.rgb, vec3(0.2126, 0.7152, 0.0722))), b.a);
  vec4 x0 = mix(ga, a, smoothstep(1.0 - fase, 1.0, P));
  vec4 x1 = mix(b, gb, smoothstep(fase, 1.0, P));
  return mix(x1, x0, P);
}`),
  // distance: |A − B| (YUV) ≤ P → A; després es fon amb B
  t("distancia", `
vec3 yuvT(vec3 c) {
  float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return vec3(y, (c.b - y) / 1.8556, (c.r - y) / 1.5748);
}
vec4 transicio(vec2 uv) {
  vec4 a = A(uv);
  vec4 b = B(uv);
  float d = length(yuvT(a.rgb) - yuvT(b.rgb)) <= P ? 1.0 : 0.0;
  return mix(b, mix(b, a, d), P);
}`),
];
