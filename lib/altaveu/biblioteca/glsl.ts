/**
 * Altaveu v3 (P6) — DIALECTE GLSL COMÚ de la biblioteca (docs/altaveu/biblioteca-efectes.md §5.1).
 * Pur: el fan servir la previsualització (WebGL2, components/altaveu/motor/registre)
 * i el render per CPU (altaveu-gl, lib/altaveu/render/gl.ts), de manera que tots
 * dos executen EXACTAMENT el mateix cos.
 *
 * Preprocés del GLSL original (que es conserva literal a l'entrada):
 *   - `uniform float x;`                     → es manté (paràmetre numèric);
 *   - `uniform int x;` / `uniform bool x;`   → `uniform float _bib_x;` + `#define x int(_bib_x)` /
 *                                              `(_bib_x > 0.5)` (WebGL i altaveu-gl només posen floats);
 *   - `uniform vec3|vec4 x;` amb ParamDef color → es manté (s'hi passa el color);
 *   - qualsevol altre uniform sense paràmetre  → `const <tipus> x = <constants[x] | valor // = …>;`.
 * Tots els uniforms reben SEMPRE un valor (el per defecte si no n'hi ha): un
 * uniform a 0 pot fer caure llvmpipe (p. ex. una divisió entera per zero).
 */

import type { ParamDef } from "../cataleg";
import type { ValorParam } from "../edicio";
import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export interface DeclaracioUniform {
  tipus: string;
  nom: string;
  /** text sencer de la declaració (amb el comentari de valor per defecte de la mateixa línia) */
  text: string;
  /** valor per defecte escrit al comentari (`// = vec2(0.5)` o `/* = … *\/`) */
  defecte: string | null;
}

const RE_UNIFORM = /uniform\s+(?:(?:lowp|mediump|highp)\s+)?(\w+)\s+(\w+)\s*(\/\*([\s\S]*?)\*\/)?\s*;([^\n]*)/g;

/** Trams [inici, fi) del text que són comentaris */
function comentaris(s: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const re = /\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;
  for (const m of Array.from(s.matchAll(re))) out.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
  return out;
}

/** Declaracions d'uniforms del GLSL (ordre d'aparició; les de dins de comentaris no compten). */
export function declaracionsUniforms(glsl: string): DeclaracioUniform[] {
  const out: DeclaracioUniform[] = [];
  const com = comentaris(glsl);
  for (const m of Array.from(glsl.matchAll(RE_UNIFORM))) {
    const pos = m.index ?? 0;
    if (com.some(([a, b]) => pos >= a && pos < b)) continue;
    const comentari = ((m[4] ?? "") + " " + (m[5] ?? "")).replace(/\/\//g, " ");
    const d = /=\s*([^;]+?)\s*(?:;|$)/.exec(comentari);
    out.push({ tipus: m[1], nom: m[2], text: m[0], defecte: d ? d[1].trim() : null });
  }
  return out;
}

/** Nom de l'uniform d'un paràmetre segons la convenció (gl-transitions: el nom; Altaveu: `u_<id>`). */
export function nomUniform(e: Pick<EntradaBiblioteca, "convencio">, id: string): string {
  return e.convencio === "gl-transitions" ? id : `u_${id}`;
}

const cache = new WeakMap<EntradaBiblioteca, { cos: string; tipus: Map<string, string> }>();

function prepara(e: EntradaBiblioteca): { cos: string; tipus: Map<string, string> } {
  const ja = cache.get(e);
  if (ja) return ja;
  const params = new Map(e.uniforms.map((p) => [nomUniform(e, p.id), p]));
  const tipus = new Map<string, string>();
  let cos = e.glsl;
  for (const d of declaracionsUniforms(e.glsl)) {
    tipus.set(d.nom, d.tipus);
    const p = params.get(d.nom);
    let nou: string;
    if (p && (d.tipus === "float" || ((d.tipus === "vec3" || d.tipus === "vec4") && p.tipus === "color"))) nou = `uniform ${d.tipus} ${d.nom};`;
    else if (p && d.tipus === "int") nou = `uniform float _bib_${d.nom};\n#define ${d.nom} int(_bib_${d.nom})`;
    else if (p && d.tipus === "bool") nou = `uniform float _bib_${d.nom};\n#define ${d.nom} (_bib_${d.nom} > 0.5)`;
    else if (d.tipus === "sampler2D") nou = d.text;
    else {
      const lit = e.constants?.[d.nom] ?? d.defecte;
      nou = `const ${d.tipus} ${d.nom} = ${lit ? literalGlsl(d.tipus, lit) : zero(d.tipus)};`;
    }
    cos = cos.replace(d.text, nou);
  }
  const r = { cos, tipus };
  cache.set(e, r);
  return r;
}

function zero(tipus: string): string {
  if (tipus === "float") return "0.0";
  if (tipus === "int") return "0";
  if (tipus === "bool") return "false";
  return `${tipus}(0)`;
}

/** Literal GLSL d'un valor per defecte: «1» per a float → «1.0», «4» per a ivec2 → «ivec2(4)» */
export function literalGlsl(tipus: string, lit: string): string {
  const s = lit.trim();
  if (/^-?\d+(\.\d*)?(e-?\d+)?$/i.test(s)) {
    if (tipus === "float") return s.includes(".") || /e/i.test(s) ? s : `${s}.0`;
    if (tipus === "int") return String(Math.round(Number(s)));
    if (tipus === "bool") return Number(s) ? "true" : "false";
    return `${tipus}(${s.includes(".") || tipus.startsWith("i") ? s : `${s}.0`})`;
  }
  return s;
}

/** Cos GLSL preprocessat (el que es compila a la previsualització i al render). */
export function preparaCos(e: EntradaBiblioteca): string {
  return prepara(e).cos;
}

/** Tipus GLSL declarat de cada uniform de l'entrada */
export function tipusUniforms(e: EntradaBiblioteca): Map<string, string> {
  return prepara(e).tipus;
}

export function hexARgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [0, 0, 0];
  const v = parseInt(m[1], 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

/** Valor d'un paràmetre amb el per defecte i el rang aplicats */
export function valorParam(p: ParamDef, v: ValorParam | undefined): ValorParam {
  const x = v === undefined || v === null ? p.defecte : v;
  if (p.tipus === "numero") {
    const n = typeof x === "number" && Number.isFinite(x) ? x : (p.defecte as number);
    return Math.min(p.max ?? Infinity, Math.max(p.min ?? -Infinity, n));
  }
  if (p.tipus === "booleà") return typeof x === "boolean" ? x : !!p.defecte;
  return x;
}

/**
 * Uniforms (nom GLSL → valor) d'una entrada per a uns paràmetres. Sempre hi
 * són tots, amb el valor per defecte si cal.
 */
export function valorsUniforms(e: EntradaBiblioteca, params: Record<string, ValorParam> = {}): Record<string, number | number[]> {
  const { tipus } = prepara(e);
  const out: Record<string, number | number[]> = {};
  for (const p of e.uniforms) {
    const nom = nomUniform(e, p.id);
    const t = tipus.get(nom);
    const v = valorParam(p, params[p.id]);
    if (t === "int") out[`_bib_${nom}`] = Math.round(Number(v));
    else if (t === "bool") out[`_bib_${nom}`] = v === true || v === 1 ? 1 : 0;
    else if (p.tipus === "color") {
      const rgb = hexARgb(String(v));
      out[nom] = t === "vec4" ? [...rgb, 1] : rgb;
    } else if (typeof v === "number") out[nom] = v;
    else if (typeof v === "boolean") out[nom] = v ? 1 : 0;
  }
  return out;
}

// ─── Fragment shaders per al render (altaveu-gl) ──────────────────────────────

/**
 * Funcions auxiliars de la convenció «altaveu-efecte» (mateixos noms i càlculs
 * que components/altaveu/motor/shaders/comuns.ts: GLSL_AUX). Al render la
 * textura té la fila 0 a dalt: `mostra` gira la coordenada vertical.
 */
const AUX_EFECTE = `
uniform sampler2D u_tex;
uniform vec2 u_texel;
uniform float u_escala;
uniform float u_fotograma;
uniform float u_temps;
uniform vec2 u_res;
vec4 mostra(vec2 uv) { return texture(u_tex, vec2(uv.x, 1.0 - uv.y)); }
vec3 desp(vec4 c) { return c.a > 0.0001 ? c.rgb / c.a : vec3(0.0); }
vec4 premul(vec3 rgb, float a) { return vec4(clamp(rgb, 0.0, 1.0) * a, a); }
float luma709(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 aYuv(vec3 c) {
  float y = luma709(c);
  return vec3(y, (c.b - y) / 1.8556, (c.r - y) / 1.5748);
}
vec3 deYuv(vec3 v) {
  float r = v.x + 1.5748 * v.z;
  float b = v.x + 1.8556 * v.y;
  float g = (v.x - 0.2126 * r - 0.0722 * b) / 0.7152;
  return vec3(r, g, b);
}
float hash12(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}
`;

const CAP_RENDER = `#version 300 es
precision highp float;
precision highp int;
out vec4 _o;
`;
/** uv amb y amunt (com la previsualització) a partir del píxel de sortida (fila 0 = dalt) */
const UV_RENDER = "vec2(gl_FragCoord.x / u_res.x, 1.0 - gl_FragCoord.y / u_res.y)";

/** Fragment shader complet d'una transició per a altaveu-gl (`progress` 0→1 el posa el binari). */
export function fsRenderTransicio(cos: string, convencio: "gl-transitions" | "altaveu-transicio"): string {
  const comu = `${CAP_RENDER}uniform sampler2D u_a;
uniform sampler2D u_b;
uniform float progress;
uniform vec2 u_res;
`;
  if (convencio === "gl-transitions")
    return `${comu}vec4 getFromColor(vec2 uv) { return texture(u_a, vec2(uv.x, 1.0 - uv.y)); }
vec4 getToColor(vec2 uv) { return texture(u_b, vec2(uv.x, 1.0 - uv.y)); }
#define ratio (u_res.x / u_res.y)
${cos}
void main() { _o = transition(${UV_RENDER}); }
`;
  return `${comu}#define P (1.0 - progress)
vec4 A(vec2 uv) { return texture(u_a, vec2(uv.x, 1.0 - uv.y)); }
vec4 B(vec2 uv) { return texture(u_b, vec2(uv.x, 1.0 - uv.y)); }
vec2 pImg(vec2 uv) { return vec2(uv.x, 1.0 - uv.y); }
${cos}
void main() { _o = transicio(${UV_RENDER}); }
`;
}

/** Fragment shader complet d'un efecte («altaveu-efecte») per a altaveu-gl. */
export function fsRenderEfecte(cos: string): string {
  return `${CAP_RENDER}${AUX_EFECTE}
${cos}
void main() { vec4 c = efecte(${UV_RENDER}); _o = vec4(c.a > 0.0001 ? c.rgb / c.a : vec3(0.0), 1.0); }
`;
}

/** Fragment shader de render d'una entrada de la biblioteca. */
export function fsRenderEntrada(e: EntradaBiblioteca): string {
  const cos = preparaCos(e);
  if (e.tipus === "efecte") return fsRenderEfecte(cos);
  return fsRenderTransicio(cos, e.convencio === "gl-transitions" ? "gl-transitions" : "altaveu-transicio");
}

/**
 * Adapta un cos de gl-transitions a la convenció d'Altaveu de la previsualització
 * (A, B, P, u_res) SENSE macros: `progress` i `ratio` són variables globals que
 * s'assignen abans de cridar `transition` (algunes transicions tenen funcions amb
 * un paràmetre que es diu `progress`, i un `#define` les trencaria).
 */
export function adaptaGlTransitions(cos: string): string {
  return `float progress;
float ratio;
vec4 getFromColor(vec2 uv) { return A(uv); }
vec4 getToColor(vec2 uv) { return B(uv); }
${cos}
vec4 transicio(vec2 uv) {
  progress = 1.0 - P;
  ratio = u_res.x / u_res.y;
  return transition(uv);
}`;
}
