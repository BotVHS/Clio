/**
 * Implementacions GLSL (WebGL2) dels efectes visuals del catàleg
 * (lib/altaveu/cataleg.ts: EFECTES). Són PORTS de les fórmules dels filtres
 * d'ffmpeg que fa servir el render (docs/altaveu/v2-pla.md §6.1, §10.3):
 *   ajustos → vf_eq · temperatura → vf_colortemperature · lut → lut3d + blend ·
 *   bn → mescla amb la luma BT.709 · sepia → colorchannelmixer · desenfocament →
 *   gblur · vinyeta → vf_vignette · nitidesa → unsharp 5×5 · soroll → noise
 *   (hash per fotograma; no idèntic píxel a píxel) · rgbshift → rgbashift.
 *
 * Cobertura verificada a __tests__/altaveu-cataleg.test.ts (EFECTES_GLSL).
 * Els efectes `nomesRender` (estabilitza) i els de fase 2 (corbes, croma) també
 * en tenen una aproximació perquè la UI no quedi buida.
 */

import type { EfecteId } from "@/lib/altaveu/cataleg";
import type { ValorParam } from "@/lib/altaveu/edicio";
import { fsEfecte } from "./comuns";

export interface ContextEfecte {
  /** px del buffer per px de sortida */
  escala: number;
  /** mida del buffer (px) */
  w: number;
  h: number;
  /** índex de fotograma (soroll temporal) */
  fotograma: number;
}

export type ValorUniform = number | number[];

export interface EfecteGlsl {
  /** cos GLSL amb `vec4 efecte(vec2 uv)` (vegeu comuns.ts: GLSL_AUX) */
  glsl: string;
  /** uniforms a partir dels paràmetres (ja amb fotogrames clau avaluats) */
  uniforms: (p: Record<string, ValorParam>, ctx: ContextEfecte) => Record<string, ValorUniform>;
  /** passades successives amb uniforms extra (desenfocament separable) */
  passades?: Array<Record<string, ValorUniform>>;
  /** necessita la textura 3D de la LUT (`u_lut`) */
  lut?: boolean;
  /** l'efecte no fa res amb aquests paràmetres (s'estalvia la passada) */
  neutre?: (p: Record<string, ValorParam>) => boolean;
}

const n = (p: Record<string, ValorParam>, k: string, d: number): number => (typeof p[k] === "number" && Number.isFinite(p[k]) ? (p[k] as number) : d);

/** Port de kelvin2rgb (libavfilter/vf_colortemperature.c) */
export function kelvinARgb(k: number): [number, number, number] {
  const kelvin = k / 100;
  let r: number;
  let g: number;
  let b: number;
  if (kelvin <= 66) {
    r = 1;
    g = 0.3900815787690196 * Math.log(kelvin) - 0.6318414437886275;
  } else {
    const t = Math.max(kelvin - 60, 0);
    r = 1.292936186062745 * Math.pow(t, -0.1332047592);
    g = 1.129890860895294 * Math.pow(t, -0.0755148492);
  }
  if (kelvin >= 66) b = 1;
  else if (kelvin <= 19) b = 0;
  else b = 0.5432067891101961 * Math.log(kelvin - 10) - 1.19625408914;
  const c = (v: number) => Math.min(1, Math.max(0, v));
  return [c(r), c(g), c(b)];
}

export const EFECTES_GLSL: Record<EfecteId, EfecteGlsl> = {
  // vf_eq: Y' = contrast·(Y − 0,5) + 0,5 + brightness; Y'' = Y'^(1/gamma); crominància × saturation
  ajustos: {
    glsl: `
uniform float u_brillantor, u_contrast, u_saturacio, u_gamma;
vec4 efecte(vec2 uv) {
  vec4 c = mostra(uv);
  vec3 yuv = aYuv(desp(c));
  float y = u_contrast * (yuv.x - 0.5) + 0.5 + u_brillantor;
  y = y <= 0.0 ? 0.0 : pow(y, 1.0 / max(u_gamma, 0.01));
  vec3 rgb = deYuv(vec3(y, yuv.yz * u_saturacio));
  return premul(rgb, c.a);
}`,
    uniforms: (p) => ({ u_brillantor: n(p, "brillantor", 0), u_contrast: n(p, "contrast", 1), u_saturacio: n(p, "saturacio", 1), u_gamma: n(p, "gamma", 1) }),
    neutre: (p) => n(p, "brillantor", 0) === 0 && n(p, "contrast", 1) === 1 && n(p, "saturacio", 1) === 1 && n(p, "gamma", 1) === 1,
  },
  // vf_colortemperature: rgb × color(K), barrejat amb `mix`
  temperatura: {
    glsl: `
uniform vec3 u_colorK;
uniform float u_barreja;
vec4 efecte(vec2 uv) {
  vec4 c = mostra(uv);
  vec3 rgb = desp(c);
  return premul(mix(rgb, rgb * u_colorK, u_barreja), c.a);
}`,
    uniforms: (p) => ({ u_colorK: kelvinARgb(n(p, "kelvin", 6500)), u_barreja: n(p, "barreja", 1) }),
  },
  // lut3d (interp. trilineal per maquinari) + blend normal amb opacitat = intensitat
  lut: {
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
    uniforms: (p) => ({ u_intensitat: n(p, "intensitat", 1) }),
    lut: true,
  },
  bn: {
    glsl: `
uniform float u_intensitat;
vec4 efecte(vec2 uv) {
  vec4 c = mostra(uv);
  vec3 rgb = desp(c);
  return premul(mix(rgb, vec3(luma709(rgb)), u_intensitat), c.a);
}`,
    uniforms: (p) => ({ u_intensitat: n(p, "intensitat", 1) }),
  },
  // colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131 + barreja
  sepia: {
    glsl: `
uniform float u_intensitat;
vec4 efecte(vec2 uv) {
  vec4 c = mostra(uv);
  vec3 rgb = desp(c);
  vec3 s = vec3(dot(rgb, vec3(0.393, 0.769, 0.189)), dot(rgb, vec3(0.349, 0.686, 0.168)), dot(rgb, vec3(0.272, 0.534, 0.131)));
  return premul(mix(rgb, s, u_intensitat), c.a);
}`,
    uniforms: (p) => ({ u_intensitat: n(p, "intensitat", 1) }),
  },
  // gblur=sigma=S (separable; sigma en px de sortida → px del buffer)
  desenfocament: {
    glsl: `
uniform vec2 u_dir;
uniform float u_sigma;
vec4 efecte(vec2 uv) {
  if (u_sigma < 0.3) return mostra(uv);
  float radi = ceil(u_sigma * 3.0);
  float pas = max(1.0, radi / 24.0);
  vec4 suma = vec4(0.0);
  float pes = 0.0;
  for (int i = -24; i <= 24; i++) {
    float x = float(i) * pas;
    if (abs(x) > radi) continue;
    float w = exp(-(x * x) / (2.0 * u_sigma * u_sigma));
    suma += mostra(uv + u_dir * u_texel * x) * w;
    pes += w;
  }
  return suma / pes;
}`,
    uniforms: (p, ctx) => ({ u_sigma: n(p, "sigma", 8) * ctx.escala }),
    passades: [{ u_dir: [1, 0] }, { u_dir: [0, 1] }],
    neutre: (p) => n(p, "sigma", 8) <= 0.01,
  },
  // vf_vignette (mode forward): factor = cos⁴(angle · d/dmax), 0 fora del radi
  vinyeta: {
    glsl: `
uniform float u_angle;
uniform vec2 u_centre;
vec4 efecte(vec2 uv) {
  vec4 c = mostra(uv);
  vec2 mida = 1.0 / u_texel;
  vec2 p = vec2(uv.x, 1.0 - uv.y) * mida;
  vec2 c0 = u_centre * mida;
  float dmax = length(mida * 0.5);
  float d = length(p - c0) / dmax;
  float f = 0.0;
  if (d <= 1.0) { float k = cos(u_angle * d); f = (k * k) * (k * k); }
  return premul(desp(c) * f, c.a);
}`,
    uniforms: (p) => ({ u_angle: n(p, "angle", Math.PI / 5), u_centre: [n(p, "x0", 0.5), n(p, "y0", 0.5)] }),
  },
  // unsharp=5:5:Q → in + Q·(in − mitjana 5×5)
  nitidesa: {
    glsl: `
uniform float u_quantitat;
vec4 efecte(vec2 uv) {
  vec4 c = mostra(uv);
  vec4 suma = vec4(0.0);
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) suma += mostra(uv + vec2(float(x), float(y)) * u_texel);
  vec3 rgb = desp(c);
  vec3 blur = desp(suma / 25.0);
  return premul(rgb + u_quantitat * (rgb - blur), c.a);
}`,
    uniforms: (p) => ({ u_quantitat: n(p, "quantitat", 1) }),
    neutre: (p) => n(p, "quantitat", 1) === 0,
  },
  // noise=alls=Q:allf=t → soroll uniforme ±Q/255 que canvia a cada fotograma
  soroll: {
    glsl: `
uniform float u_quantitat;
vec4 efecte(vec2 uv) {
  vec4 c = mostra(uv);
  float r = hash12(floor(uv / u_texel) + vec2(u_fotograma * 7.13, u_fotograma * 3.71)) * 2.0 - 1.0;
  return premul(desp(c) + vec3(r * u_quantitat / 255.0), c.a);
}`,
    uniforms: (p, ctx) => ({ u_quantitat: n(p, "quantitat", 12), u_fotograma: ctx.fotograma % 1000 }),
    neutre: (p) => n(p, "quantitat", 12) === 0,
  },
  // rgbashift=rh=P:bh=-P
  rgbshift: {
    glsl: `
uniform float u_px;
vec4 efecte(vec2 uv) {
  vec4 c = mostra(uv);
  vec2 d = vec2(u_px * u_texel.x, 0.0);
  vec4 r = mostra(uv - d);
  vec4 b = mostra(uv + d);
  vec3 rgb = vec3(desp(r).r, desp(c).g, desp(b).b);
  return premul(rgb, max(c.a, max(r.a, b.a)));
}`,
    uniforms: (p, ctx) => ({ u_px: n(p, "px", 6) * ctx.escala }),
    neutre: (p) => n(p, "px", 6) === 0,
  },
  // Només render (vidstab): la previsualització mostra el clip tal qual
  estabilitza: {
    glsl: `vec4 efecte(vec2 uv) { return mostra(uv); }`,
    uniforms: () => ({}),
    neutre: () => true,
  },
  // Fase 2: corbes predefinides aproximades amb una corba de tons
  corbes: {
    glsl: `
uniform float u_preset;
float corba(float x) {
  if (u_preset < 0.5) return mix(x, smoothstep(0.0, 1.0, x), 0.5);
  if (u_preset < 1.5) return smoothstep(0.0, 1.0, x);
  if (u_preset < 2.5) return 0.08 + x * 0.84;
  if (u_preset < 3.5) return pow(x, 0.8);
  return pow(x, 1.25);
}
vec4 efecte(vec2 uv) {
  vec4 c = mostra(uv);
  vec3 rgb = desp(c);
  return premul(vec3(corba(rgb.r), corba(rgb.g), corba(rgb.b)), c.a);
}`,
    uniforms: (p) => ({ u_preset: ["contrast-suau", "contrast-fort", "esvaeix", "aclareix", "enfosqueix"].indexOf(String(p.preset ?? "contrast-suau")) }),
  },
  // Fase 2: clau de color (distància al color en YUV, com chromakey)
  croma: {
    glsl: `
uniform vec3 u_clau;
uniform float u_similitud, u_suavitat;
vec4 efecte(vec2 uv) {
  vec4 c = mostra(uv);
  vec3 rgb = desp(c);
  float d = distance(aYuv(rgb).yz, aYuv(u_clau).yz);
  float a = u_suavitat > 0.0001 ? clamp((d - u_similitud) / u_suavitat, 0.0, 1.0) : step(u_similitud, d);
  return premul(rgb, c.a * a);
}`,
    uniforms: (p) => {
      const hex = String(p.color ?? "#00FF00").replace("#", "");
      const v = parseInt(hex.padEnd(6, "0").slice(0, 6), 16) || 0;
      return { u_clau: [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255], u_similitud: n(p, "similitud", 0.1) * 0.5, u_suavitat: n(p, "suavitat", 0.08) * 0.5 };
    },
  },
  // Efectes d'àudio: sense passada visual (els implementa MotorAudio)
  "passa-alts": { glsl: `vec4 efecte(vec2 uv) { return mostra(uv); }`, uniforms: () => ({}), neutre: () => true },
  "veu-clara": { glsl: `vec4 efecte(vec2 uv) { return mostra(uv); }`, uniforms: () => ({}), neutre: () => true },
  "redueix-soroll": { glsl: `vec4 efecte(vec2 uv) { return mostra(uv); }`, uniforms: () => ({}), neutre: () => true },
};

/** Fragment shader complet d'un efecte */
export function fsDeEfecte(id: EfecteId): string {
  return fsEfecte(EFECTES_GLSL[id].glsl);
}
