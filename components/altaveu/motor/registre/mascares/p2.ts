/**
 * B6/B8/B9 a la previsualització (P2): shaders i dades que el Compositor fa
 * servir a les seccions «màscares v3» i «fusió» (coordinades).
 *
 *   - FS_MASCARA_V3: barreja la capa (tot el quadre) amb la seva versió
 *     processada (efectes limitats, difuminat, pixelat, color) segons una
 *     màscara: textura R8 rasteritzada amb la MATEIXA funció que el render
 *     (lib/altaveu/color/mascares*.ts, 1/8 de la sortida, bilineal) o el
 *     qualificador HSL calculat al shader (lib/altaveu/color/hsl.ts).
 *   - FS_FUSIO: modes de fusió (lib/altaveu/color/fusio.ts).
 *   - `clipsPreviewP2`: fotogrames clau i extensions dels clips (els punts de
 *     les Bézier animades i l'expansió no són a CapaVisual); els sincronitza
 *     la capa de visor de l'editor de color.
 */

import { GLSL_HSL } from "@/lib/altaveu/color/comuns";
import { GLSL_FUSIO } from "@/lib/altaveu/color/fusio";
import { GLSL_QUALIFICADOR } from "@/lib/altaveu/color/hsl";
import { expansioDe, mascaraAvaluada } from "@/lib/altaveu/color/mascares";
import { rasteritzaMascara } from "@/lib/altaveu/color/mascares-forma";
import type { Keyframes, Mascara } from "@/lib/altaveu/edicio";
import { FS_CAP, GLSL_AUX } from "../../shaders/comuns";

/** = MASCARA_REDUCCIO del render */
export const REDUCCIO_MASCARA_PREVIEW = 8;

export const clipsPreviewP2 = new Map<string, { inici: number; keyframes?: Keyframes; ext?: Record<string, unknown> }>();

/** Dades de la textura d'una màscara geomètrica a l'instant `t` de la línia de temps (o null: qualificador) */
export function dadesMascaraPreview(clipId: string, m: Mascara, t: number, Wref: number, Href: number): { clau: string; w: number; h: number; dades: () => Uint8Array } | null {
  if (m.forma === "qualificador") return null;
  const info = clipsPreviewP2.get(clipId);
  const mm = info?.keyframes && m.forma === "bezier" ? mascaraAvaluada(m, info.keyframes, t - info.inici) : m;
  const exp = expansioDe(info?.ext, m.id);
  const w = Math.max(2, Math.ceil(Wref / REDUCCIO_MASCARA_PREVIEW / 2) * 2);
  const h = Math.max(2, Math.ceil(Href / REDUCCIO_MASCARA_PREVIEW / 2) * 2);
  const clau = JSON.stringify([mm.forma, mm.cx, mm.cy, mm.w, mm.h, mm.rotacio, mm.ploma, mm.invertida, mm.punts, exp, w, h]);
  // La rasterització (CPU, 1/8 de la sortida) només es fa quan la clau canvia
  return { clau, w, h, dades: () => rasteritzaMascara(mm, w, h, Wref, Href, exp) ?? new Uint8Array(w * h) };
}

/** Mode del shader: 0 processat (limita, difuminat) · 1 pixelat · 2 negre · 3 color · 4 alfa */
export function modeMascaraV3(m: Mascara): number {
  return m.efecte === "alfa" ? 4 : m.efecte === "pixelat" ? 1 : m.efecte === "negre" ? 2 : m.efecte === "color" ? 3 : 0;
}

export function uniformsQualificador(m: Mascara): Record<string, number | number[]> {
  const q = m.qualificador ?? { to: [0, 1], saturacio: [0, 1], lluminositat: [0, 1], suavitat: 0.1 };
  return { u_qual: m.forma === "qualificador" ? 1 : 0, u_qTo: q.to, u_qSat: q.saturacio, u_qLlum: q.lluminositat, u_qSuau: q.suavitat };
}

export const FS_MASCARA_V3 = `${FS_CAP}${GLSL_AUX}${GLSL_HSL}${GLSL_QUALIFICADOR}
uniform sampler2D u_proc;
uniform sampler2D u_mascara;
uniform vec2 u_res;
uniform float u_qual;
uniform float u_invertida;
uniform float u_mode;
uniform float u_intensitat;
uniform vec3 u_colorM;
void main() {
  vec4 orig = mostra(v_uv);
  float a;
  if (u_qual > 0.5) {
    a = qualificador(clamp(desp(orig), 0.0, 1.0));
    if (u_invertida > 0.5) a = 1.0 - a;
  } else a = texture(u_mascara, vec2(v_uv.x, 1.0 - v_uv.y)).r;
  if (u_mode > 3.5) { o_color = orig * a; return; }
  vec4 proc;
  if (u_mode < 0.5) proc = texture(u_proc, v_uv);
  else if (u_mode < 1.5) {
    vec2 bloc = vec2(max(2.0, u_intensitat)) / u_res;
    vec2 img = vec2(v_uv.x, 1.0 - v_uv.y);
    vec2 cel = (floor(img / bloc) + 0.5) * bloc;
    proc = texture(u_tex, vec2(cel.x, 1.0 - cel.y));
  } else if (u_mode < 2.5) proc = vec4(0.0, 0.0, 0.0, orig.a);
  else proc = vec4(u_colorM * orig.a, orig.a);
  o_color = mix(orig, proc, a);
}`;

export const FS_FUSIO = `${FS_CAP}${GLSL_AUX}${GLSL_FUSIO}
uniform sampler2D u_base;
uniform float u_mode;
void main() {
  vec4 a = mostra(v_uv);
  vec4 b = texture(u_base, v_uv);
  vec3 f = fusio(u_mode, desp(a), desp(b));
  vec3 rgb = desp(b) * (1.0 - a.a) + f * a.a;
  float alfa = a.a + b.a * (1.0 - a.a);
  o_color = vec4(clamp(rgb, 0.0, 1.0) * alfa, alfa);
}`;
