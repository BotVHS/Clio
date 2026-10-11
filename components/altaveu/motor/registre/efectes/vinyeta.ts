/**
 * Efecte «vinyeta» a la previsualització (exemple migrat al registre del
 * motor, v3). Port de vf_vignette (mode forward): factor = cos⁴(angle · d/dmax),
 * 0 fora del radi. Render: lib/altaveu/render/registre/efectes/vinyeta.ts.
 */

import type { ValorParam } from "@/lib/altaveu/edicio";
import type { EfecteGlslReg } from "../tipus";

const n = (p: Record<string, ValorParam>, k: string, d: number): number => (typeof p[k] === "number" && Number.isFinite(p[k]) ? (p[k] as number) : d);

export const vinyeta: EfecteGlslReg = {
  id: "vinyeta",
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
};
