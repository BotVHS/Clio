/**
 * Altaveu v3 (C14, P3) — shader de la VORA d'una capa a la previsualització:
 * cantonades arrodonides del contingut i marc de color, amb antialiàsing d'un
 * píxel del llenç. Una sola passada (el quad de la capa s'eixampla `gruix` a
 * cada costat). Equival al render (lib/altaveu/render/muntatge/vora.ts).
 */

export const VS_VORA = `#version 300 es
in vec2 a_pos;
uniform vec2 u_res;
uniform vec4 u_desti;
uniform float u_rot;
uniform vec4 u_origen;
uniform vec2 u_mirall;
uniform float u_gruix;
out vec2 v_uv;
out vec2 v_local;
void main() {
  vec2 mida = u_desti.zw + 2.0 * u_gruix;
  vec2 local = (a_pos - 0.5) * mida;
  v_local = local;
  float c = cos(u_rot), s = sin(u_rot);
  vec2 p = vec2(local.x * c - local.y * s, local.x * s + local.y * c) + u_desti.xy;
  gl_Position = vec4(p.x / u_res.x * 2.0 - 1.0, 1.0 - p.y / u_res.y * 2.0, 0.0, 1.0);
  vec2 a = local / max(u_desti.zw, vec2(1.0)) + 0.5;
  vec2 q = vec2(u_mirall.x > 0.5 ? 1.0 - a.x : a.x, u_mirall.y > 0.5 ? 1.0 - a.y : a.y);
  vec2 img = u_origen.xy + q * u_origen.zw;
  v_uv = vec2(img.x, 1.0 - img.y);
}`;

export const FS_VORA = `#version 300 es
precision highp float;
in vec2 v_uv;
in vec2 v_local;
out vec4 o_color;
uniform sampler2D u_tex;
uniform vec2 u_mida;
uniform float u_gruix;
uniform float u_radi;
uniform float u_opacitat;
uniform float u_aa;
uniform vec4 u_color;
float caixa(vec2 p, vec2 h, float r) {
  vec2 q = abs(p) - (h - r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
void main() {
  vec2 h = u_mida * 0.5;
  float r = min(u_radi, min(h.x, h.y));
  float aIn = clamp(0.5 - caixa(v_local, h, r) / u_aa, 0.0, 1.0);
  float rO = r > 0.0 ? r + u_gruix : 0.0;
  float aOut = u_gruix > 0.0 ? clamp(0.5 - caixa(v_local, h + u_gruix, rO) / u_aa, 0.0, 1.0) : 0.0;
  vec4 cont = texture(u_tex, v_uv) * aIn;
  vec4 marc = vec4(u_color.rgb * u_color.a, u_color.a) * aOut;
  o_color = (cont + marc * (1.0 - cont.a)) * u_opacitat;
}`;
