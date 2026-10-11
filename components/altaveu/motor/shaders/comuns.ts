/**
 * Peces GLSL compartides del Compositor (WebGL2, GLSL ES 3.00).
 *
 * Convencions:
 *   - Totes les textures es pugen amb UNPACK_FLIP_Y_WEBGL i alfa premultiplicat:
 *     uv.y = 0 és la part de BAIX de la imatge (convenció GL). Les fórmules
 *     portades d'ffmpeg (coordenades d'imatge, y avall) fan servir `pImg`.
 *   - Els buffers intermedis tenen la mateixa convenció, així no cal girar res.
 *   - `u_escala` = px del buffer per px de sortida (1080×1920…): els paràmetres
 *     en px (sigma, desplaçament RGB) s'hi multipliquen perquè la previsualització
 *     a mida reduïda s'assembli al render a mida completa.
 */

/** Quad de pantalla completa: a_pos ∈ [0,1]² */
export const VS_PLE = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos;
  gl_Position = vec4(a_pos * 2.0 - 1.0, 0.0, 1.0);
}`;

/**
 * Quad d'una capa transformada. a_pos ∈ [0,1]² amb y avall (coordenades
 * d'imatge); el destí i el retall d'origen són en px de sortida i de font.
 */
export const VS_CAPA = `#version 300 es
in vec2 a_pos;
uniform vec2 u_res;      // mida de sortida (px)
uniform vec4 u_desti;    // cx, cy, w, h (px de sortida, y avall)
uniform float u_rot;     // radians (sentit horari a la imatge)
uniform vec4 u_origen;   // x, y, w, h normalitzats a la font (y avall)
uniform vec2 u_mirall;   // 1 = mirall horitzontal / vertical
out vec2 v_uv;
void main() {
  vec2 local = (a_pos - 0.5) * u_desti.zw;
  float c = cos(u_rot), s = sin(u_rot);
  vec2 p = vec2(local.x * c - local.y * s, local.x * s + local.y * c) + u_desti.xy;
  gl_Position = vec4(p.x / u_res.x * 2.0 - 1.0, 1.0 - p.y / u_res.y * 2.0, 0.0, 1.0);
  vec2 q = vec2(u_mirall.x > 0.5 ? 1.0 - a_pos.x : a_pos.x, u_mirall.y > 0.5 ? 1.0 - a_pos.y : a_pos.y);
  vec2 img = u_origen.xy + q * u_origen.zw;
  v_uv = vec2(img.x, 1.0 - img.y);
}`;

/** Capçalera dels fragment shaders */
export const FS_CAP = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 o_color;
`;

/** Dibuixa una textura (premultiplicada) amb opacitat */
export const FS_TEXTURA = `${FS_CAP}
uniform sampler2D u_tex;
uniform float u_opacitat;
void main() {
  o_color = texture(u_tex, v_uv) * u_opacitat;
}`;

/** Color sòlid o degradat vertical (color → color2 de dalt a baix), premultiplicat */
export const FS_COLOR = `${FS_CAP}
uniform vec4 u_color;
uniform vec4 u_color2;
uniform float u_degradat;
uniform float u_opacitat;
void main() {
  // v_uv.y = 1 a dalt (convenció GL)
  vec4 c = u_degradat > 0.5 ? mix(u_color2, u_color, v_uv.y) : u_color;
  o_color = vec4(c.rgb * c.a, c.a) * u_opacitat;
}`;

/** Funcions auxiliars per als efectes (despremultiplicar, espai de color) */
export const GLSL_AUX = `
uniform sampler2D u_tex;
uniform vec2 u_texel;     // 1 / mida del buffer
uniform float u_escala;   // px del buffer per px de sortida
uniform float u_fotograma;
vec4 mostra(vec2 uv) { return texture(u_tex, uv); }
vec3 desp(vec4 c) { return c.a > 0.0001 ? c.rgb / c.a : vec3(0.0); }
vec4 premul(vec3 rgb, float a) { return vec4(clamp(rgb, 0.0, 1.0) * a, a); }
float luma709(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// RGB ↔ YUV BT.709 (rang complet, crominància centrada a 0)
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

/** Construeix un fragment shader d'efecte a partir del cos (`vec4 efecte(vec2 uv)`) */
export function fsEfecte(cos: string): string {
  return `${FS_CAP}${GLSL_AUX}
${cos}
void main() { o_color = efecte(v_uv); }`;
}

/**
 * Passada de màscara (censura): barreja la capa original amb la seva versió
 * processada (difuminada) o amb un color/pixelat dins d'una forma amb vora suau.
 * Coordenades de la màscara normalitzades a la SORTIDA (y avall).
 */
export const FS_MASCARA = `${FS_CAP}${GLSL_AUX}
uniform sampler2D u_difuminat;
uniform vec2 u_res;          // px de sortida
uniform vec4 u_caixa;        // cx, cy, w, h (normalitzats, y avall)
uniform float u_rot;         // radians
uniform float u_ploma;       // px de sortida
uniform float u_elipse;
uniform float u_mode;        // 0 difuminat · 1 pixelat · 2 negre · 3 color
uniform float u_intensitat;  // mida del bloc del pixelat (px de sortida)
uniform vec3 u_colorM;
uniform float u_invertida;
float alfaMascara(vec2 uv) {
  vec2 p = vec2(uv.x, 1.0 - uv.y) * u_res;            // px de sortida, y avall
  vec2 c = u_caixa.xy * u_res;
  vec2 d = p - c;
  float co = cos(-u_rot), si = sin(-u_rot);
  d = vec2(d.x * co - d.y * si, d.x * si + d.y * co);
  vec2 mitja = 0.5 * u_caixa.zw * u_res;
  float ploma = max(u_ploma, 0.5);
  float a;
  if (u_elipse > 0.5) {
    float r = length(d / max(mitja, vec2(1.0)));
    float marge = ploma / max(min(mitja.x, mitja.y), 1.0);
    a = 1.0 - smoothstep(1.0 - marge, 1.0 + marge, r);
  } else {
    vec2 q = abs(d) - mitja;
    float dist = max(q.x, q.y);
    a = 1.0 - smoothstep(-ploma, ploma, dist);
  }
  return u_invertida > 0.5 ? 1.0 - a : a;
}
void main() {
  vec4 orig = mostra(v_uv);
  float a = alfaMascara(v_uv);
  vec4 proc;
  if (u_mode < 0.5) proc = texture(u_difuminat, v_uv);
  else if (u_mode < 1.5) {
    vec2 bloc = vec2(max(2.0, u_intensitat)) / u_res;
    vec2 img = vec2(v_uv.x, 1.0 - v_uv.y);
    vec2 cel = (floor(img / bloc) + 0.5) * bloc;
    proc = texture(u_tex, vec2(cel.x, 1.0 - cel.y));
  } else if (u_mode < 2.5) proc = vec4(0.0, 0.0, 0.0, orig.a);
  else proc = vec4(u_colorM * orig.a, orig.a);
  o_color = mix(orig, proc, a);
}`;

/** Desenfocament gaussià separable (una direcció per passada; sigma en px del buffer) */
export const FS_GAUSS = `${FS_CAP}${GLSL_AUX}
uniform vec2 u_dir;
uniform float u_sigma;
void main() {
  if (u_sigma < 0.3) { o_color = mostra(v_uv); return; }
  float radi = ceil(u_sigma * 3.0);
  float pas = max(1.0, radi / 24.0);
  vec4 suma = vec4(0.0);
  float pes = 0.0;
  for (int i = -24; i <= 24; i++) {
    float x = float(i) * pas;
    if (abs(x) > radi) continue;
    float w = exp(-(x * x) / (2.0 * u_sigma * u_sigma));
    suma += mostra(v_uv + u_dir * u_texel * x) * w;
    pes += w;
  }
  o_color = suma / pes;
}`;
