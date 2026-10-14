/**
 * Filtre «Desenfocament de caixa» (F3.7): mitjana en un quadrat de costat 2r+1,
 * separable (dues passades), amb alfa premultiplicada per no tacar les vores
 * transparents i vora repetida. Exemple real del registre de filtres (GLSL + CPU + paritat).
 */
import type { FiltreDef, ImatgeF32, Params } from "../registre/tipus";
import { imatgeF32 } from "../registre/tipus";

const RADI_MAX = 64;

/** Una passada (horitzontal o vertical) en premultiplicat */
function passada(src: Float32Array, w: number, h: number, r: number, horitzontal: boolean): Float32Array {
  const out = new Float32Array(src.length);
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let pr = 0, pg = 0, pb = 0, pa = 0;
      for (let k = -r; k <= r; k++) {
        const xx = horitzontal ? Math.min(w - 1, Math.max(0, x + k)) : x;
        const yy = horitzontal ? y : Math.min(h - 1, Math.max(0, y + k));
        const i = (yy * w + xx) * 4;
        pr += src[i]; pg += src[i + 1]; pb += src[i + 2]; pa += src[i + 3];
      }
      const o = (y * w + x) * 4;
      out[o] = pr / n; out[o + 1] = pg / n; out[o + 2] = pb / n; out[o + 3] = pa / n;
    }
  }
  return out;
}

function radiDe(p: Params, escala: number): number {
  return Math.min(RADI_MAX, Math.max(0, Math.round(Number(p.radi ?? 0) * escala)));
}

export function desenfocaCaixaCpu(e: ImatgeF32, p: Params, ctx: { escala: number }): ImatgeF32 {
  const r = radiDe(p, ctx.escala);
  const { amplada: w, alcada: h } = e;
  if (r === 0) return imatgeF32(w, h, e.dades.slice());
  const pm = new Float32Array(e.dades.length);
  for (let i = 0; i < pm.length; i += 4) {
    const a = e.dades[i + 3];
    pm[i] = e.dades[i] * a; pm[i + 1] = e.dades[i + 1] * a; pm[i + 2] = e.dades[i + 2] * a; pm[i + 3] = a;
  }
  const v = passada(passada(pm, w, h, r, true), w, h, r, false);
  for (let i = 0; i < v.length; i += 4) {
    const a = v[i + 3];
    if (a > 0) { v[i] /= a; v[i + 1] /= a; v[i + 2] /= a; } else { v[i] = 0; v[i + 1] = 0; v[i + 2] = 0; }
  }
  return imatgeF32(w, h, v);
}

// Les dues passades GLSL treballen en premultiplicat: la primera premultiplica en llegir
// i escriu premultiplicat; la segona desfà la premultiplicació en escriure.
const GLSL_H = `
  int r = int(u_radi_px);
  vec4 acc = vec4(0.0);
  for (int k = -${RADI_MAX}; k <= ${RADI_MAX}; k++) {
    if (k < -r || k > r) continue;
    vec4 c = mostra(p + vec2(float(k), 0.0));
    acc += vec4(c.rgb * c.a, c.a);
  }
  return acc / float(2 * r + 1);`;
const GLSL_V = `
  int r = int(u_radi_px);
  vec4 acc = vec4(0.0);
  for (int k = -${RADI_MAX}; k <= ${RADI_MAX}; k++) {
    if (k < -r || k > r) continue;
    acc += texture(u_font, (p + vec2(0.0, float(k))) / u_mida);
  }
  acc /= float(2 * r + 1);
  return acc.a > 0.0 ? vec4(acc.rgb / acc.a, acc.a) : vec4(0.0);`;

export const FILTRE_DESENFOCA_CAIXA: FiltreDef = {
  id: "desenfoca-caixa",
  nom: "Desenfocament de caixa",
  categoria: "desenfocament",
  params: [{ id: "radi", nom: "Radi", tipus: "numero", min: 0, max: RADI_MAX, pas: 1, defecte: 4, unitat: "px" }],
  glsl: [GLSL_H, GLSL_V],
  uniforms: (p) => ({ u_radi_px: Math.min(RADI_MAX, Math.max(0, Math.round(Number(p.radi ?? 0)))) }),
  cpu: (e, p, ctx) => desenfocaCaixaCpu(e, p, ctx),
  marge: (p, escala) => radiDe(p, escala),
  neutre: (p) => Math.round(Number(p.radi ?? 0)) === 0,
  mostres: [
    {
      nom: "radi 1 sobre una línia (vora repetida)",
      entrada: imatgeF32(3, 1, new Float32Array([0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 1])),
      params: { radi: 1 },
      esperat: imatgeF32(3, 1, new Float32Array([1 / 3, 1 / 3, 1 / 3, 1, 1 / 3, 1 / 3, 1 / 3, 1, 1 / 3, 1 / 3, 1 / 3, 1])),
    },
    {
      nom: "la transparència no taca de negre",
      entrada: imatgeF32(2, 1, new Float32Array([1, 0, 0, 1, 0, 0, 0, 0])),
      params: { radi: 1 },
      esperat: imatgeF32(2, 1, new Float32Array([1, 0, 0, 2 / 3, 1, 0, 0, 1 / 3])),
    },
  ],
};
