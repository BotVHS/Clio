/**
 * Transicions de la pista principal en GLSL: PORTS de les funcions de
 * libavfilter/vf_xfade.c (i de l'expressió custom del catàleg per a «glitch»),
 * perquè la previsualització coincideixi amb el render (`xfade`).
 *
 * Convencions d'xfade que es respecten:
 *   - `P` (progress) va de 1 (inici de la transició, es veu A) a 0 (es veu B).
 *     L'escena (lib/altaveu/escena.ts) dona `progres` de 0 a 1: P = 1 − progres.
 *   - `mix(a, b, m)` d'xfade és a·m + b·(1 − m) (al revés que el de GLSL):
 *     aquí s'escriu `mix(b, a, m)`.
 *   - X, Y en píxels d'imatge (y avall): `px` = pImg · u_res.
 *
 * Cobertura verificada a __tests__/altaveu-cataleg.test.ts (TRANSICIONS_GLSL).
 */

import type { TransicioId } from "@/lib/altaveu/cataleg";
import { FS_CAP } from "./comuns";

export interface TransicioGlsl {
  /** cos GLSL amb `vec4 transicio(vec2 uv)`; té A(uv), B(uv), P, u_res, pImg(uv) */
  glsl: string;
}

const t = (glsl: string): TransicioGlsl => ({ glsl });

/** Implementacions BASE (v2). v3: les noves van al registre (components/altaveu/motor/registre/**). */
export const TRANSICIONS_GLSL: Partial<Record<TransicioId, TransicioGlsl>> = {
  fos: t(`vec4 transicio(vec2 uv) { return mix(B(uv), A(uv), P); }`),
  "fos-negre": t(`
vec4 transicio(vec2 uv) {
  const float fase = 0.2;
  vec4 fons = vec4(0.0, 0.0, 0.0, 1.0);
  vec4 x0 = mix(fons, A(uv), smoothstep(1.0 - fase, 1.0, P));
  vec4 x1 = mix(B(uv), fons, smoothstep(fase, 1.0, P));
  return mix(x1, x0, P);
}`),
  "fos-blanc": t(`
vec4 transicio(vec2 uv) {
  const float fase = 0.2;
  vec4 fons = vec4(1.0);
  vec4 x0 = mix(fons, A(uv), smoothstep(1.0 - fase, 1.0, P));
  vec4 x1 = mix(B(uv), fons, smoothstep(fase, 1.0, P));
  return mix(x1, x0, P);
}`),
  // slideleft: zx = x − P·W; zx ≥ 0 → B(zx); si no → A(zx + W)
  "llisca-e": t(`
vec4 transicio(vec2 uv) {
  float zx = uv.x - P;
  return zx >= 0.0 ? B(vec2(zx, uv.y)) : A(vec2(zx + 1.0, uv.y));
}`),
  // slideright: zx = x + P·W; zx < W → B(zx); si no → A(zx − W)
  "llisca-d": t(`
vec4 transicio(vec2 uv) {
  float zx = uv.x + P;
  return zx < 1.0 ? B(vec2(zx, uv.y)) : A(vec2(zx - 1.0, uv.y));
}`),
  // slideup (y d'imatge avall): zy = y − P·H
  "llisca-a": t(`
vec4 transicio(vec2 uv) {
  float zy = pImg(uv).y - P;
  return zy >= 0.0 ? B(vec2(uv.x, 1.0 - zy)) : A(vec2(uv.x, 1.0 - (zy + 1.0)));
}`),
  "llisca-b": t(`
vec4 transicio(vec2 uv) {
  float zy = pImg(uv).y + P;
  return zy < 1.0 ? B(vec2(uv.x, 1.0 - zy)) : A(vec2(uv.x, 1.0 - (zy - 1.0)));
}`),
  // wipeleft: x > W·P → B
  "cortina-e": t(`vec4 transicio(vec2 uv) { return uv.x > P ? B(uv) : A(uv); }`),
  // wiperight: x > W·(1 − P) → A
  "cortina-d": t(`vec4 transicio(vec2 uv) { return uv.x > 1.0 - P ? A(uv) : B(uv); }`),
  // wipeup: y > H·P → B
  "cortina-a": t(`vec4 transicio(vec2 uv) { return pImg(uv).y > P ? B(uv) : A(uv); }`),
  // wipedown: y > H·(1 − P) → A
  "cortina-b": t(`vec4 transicio(vec2 uv) { return pImg(uv).y > 1.0 - P ? A(uv) : B(uv); }`),
  // zoomin: A s'apropa al centre (zf = smoothstep(0.5, 1, P)) i es fon amb B
  zoom: t(`
vec4 transicio(vec2 uv) {
  float zf = smoothstep(0.5, 1.0, P);
  vec2 q = zf * (uv - 0.5) + 0.5;
  return mix(B(uv), A(q), smoothstep(0.0, 0.5, P));
}`),
  // circleopen: d/z + (P − 0,5)·3
  cercle: t(`
vec4 transicio(vec2 uv) {
  vec2 px = pImg(uv) * u_res;
  float z = length(u_res * 0.5);
  float p = (P - 0.5) * 3.0;
  float s = length(px - u_res * 0.5) / z + p;
  return mix(B(uv), A(uv), smoothstep(0.0, 1.0, s));
}`),
  // dissolve: frand(x, y)·2 − 1 + P·2 > 0,5 → A
  dissol: t(`
vec4 transicio(vec2 uv) {
  vec2 px = floor(pImg(uv) * u_res);
  float r = fract(sin(px.x * 12.9898 + px.y * 78.233) * 43758.545);
  return r * 2.0 - 1.0 + P * 2.0 > 0.5 ? A(uv) : B(uv);
}`),
  // hblur: mitjana horitzontal de mida 1 + (W/2)·prog cap a la dreta, barrejada amb P
  desenfoca: t(`
vec4 transicio(vec2 uv) {
  float prog = P <= 0.5 ? P * 2.0 : (1.0 - P) * 2.0;
  float mida = (1.0 + (u_res.x * 0.5) * prog) / u_res.x;
  vec4 s0 = vec4(0.0), s1 = vec4(0.0);
  float n = 0.0;
  for (int i = 0; i < 32; i++) {
    float x = uv.x + mida * (float(i) + 0.5) / 32.0;
    if (x > 1.0) break;
    s0 += A(vec2(x, uv.y));
    s1 += B(vec2(x, uv.y));
    n += 1.0;
  }
  n = max(n, 1.0);
  return mix(s1 / n, s0 / n, P);
}`),
  // pixelize: quadres de 2·dist·min(W,H)/20 px, dist = ceil(min(P, 1 − P)·50)/50
  pixelat: t(`
vec4 transicio(vec2 uv) {
  float d = min(P, 1.0 - P);
  float dist = ceil(d * 50.0) / 50.0;
  vec2 px = pImg(uv) * u_res;
  vec2 q = px;
  if (dist > 0.0) {
    float sq = 2.0 * dist * min(u_res.x, u_res.y) / 20.0;
    q = min((floor(px / sq) + 0.5) * sq, u_res - 1.0);
  }
  vec2 m = vec2(q.x / u_res.x, 1.0 - q.y / u_res.y);
  return mix(B(m), A(m), P);
}`),
  // custom (cataleg.ts: TRANSICIONS.glitch.expr), idèntica a l'expressió d'xfade
  glitch: t(`
vec4 transicio(vec2 uv) {
  vec2 px = pImg(uv) * u_res;
  float f = floor(px.y / 24.0);
  float pas = floor(P * 14.0);
  float r = sin(f * 12.9898 + pas * 78.233) * 43758.5453;
  r = r - floor(r);
  return r < P ? B(uv) : A(uv);
}`),
};

/** Fragment shader complet d'una transició */
export function fsDeTransicio(id: TransicioId): string {
  return fsTransicioAltaveu(TRANSICIONS_GLSL[id]?.glsl ?? TRANSICIONS_GLSL.fos!.glsl);
}

/** Fragment shader complet a partir d'un cos amb la convenció d'Altaveu (`vec4 transicio(vec2 uv)`, A, B, P) */
export function fsTransicioAltaveu(cos: string): string {
  return `${FS_CAP}
uniform sampler2D u_a;
uniform sampler2D u_b;
uniform float P;
uniform vec2 u_res;
vec4 A(vec2 uv) { return texture(u_a, uv); }
vec4 B(vec2 uv) { return texture(u_b, uv); }
vec2 pImg(vec2 uv) { return vec2(uv.x, 1.0 - uv.y); }
${cos}
void main() { o_color = transicio(v_uv); }`;
}

/**
 * v3: fragment shader d'una transició amb la convenció de gl-transitions
 * (`vec4 transition(vec2 uv)`, getFromColor, getToColor, progress 0→1, ratio).
 * Els uniforms de l'entrada es declaren al seu propi cos.
 */
export function fsTransicioGlTransitions(cos: string): string {
  return `${FS_CAP}
uniform sampler2D u_a;
uniform sampler2D u_b;
uniform float P;
uniform vec2 u_res;
vec4 getFromColor(vec2 uv) { return texture(u_a, uv); }
vec4 getToColor(vec2 uv) { return texture(u_b, uv); }
// v3 (P6): variables globals i no macros (hi ha transicions amb paràmetres que es diuen «progress»)
float progress;
float ratio;
${cos}
void main() {
  progress = 1.0 - P;
  ratio = u_res.x / u_res.y;
  o_color = transition(v_uv);
}`;
}
