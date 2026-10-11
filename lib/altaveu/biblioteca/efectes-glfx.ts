/**
 * Biblioteca d'Altaveu — EFECTES estilitzats portats de glfx.js (MIT, © 2011
 * Evan Wallace, https://github.com/evanw/glfx.js, paquet npm glfx@0.0.4) i obra
 * pròpia de Clio (MIT). Convenció «altaveu-efecte» (`vec4 efecte(vec2 uv)` amb
 * mostra/desp/premul, uniforms `u_<param>`; components/altaveu/motor/shaders/comuns.ts).
 *
 * Modificacions respecte de glfx.js: adaptació a la convenció d'Altaveu (textures
 * premultiplicades, coordenades d'imatge amb y avall, mides en px de sortida ×
 * u_escala), paràmetres en graus i fraccions, divisió per zero protegida a
 * colorHalftone, i soroll animat amb u_fotograma.
 * Render: «gl» (altaveu-gl: pre-render del clip, cost 3) o «ffmpeg» si hi ha
 * un filtre equivalent (sèpia: colorchannelmixer amb els mateixos coeficients).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

const GLFX = {
  llicencia: { spdx: "MIT", url: "https://github.com/evanw/glfx.js/blob/master/LICENSE" },
  autoria: { autor: "Evan Wallace", url: "https://github.com/evanw/glfx.js", copyright: "Copyright (C) 2011 by Evan Wallace", modificacions: "Adaptat a la convenció d'efectes d'Altaveu (vegeu la capçalera del fitxer)." },
} as const;

const base = (x: Omit<EntradaBiblioteca, "origen" | "tipus" | "convencio" | "fase" | "llicencia" | "autoria"> & Partial<Pick<EntradaBiblioteca, "llicencia" | "autoria">>): EntradaBiblioteca => ({
  origen: "biblioteca",
  tipus: "efecte",
  convencio: "altaveu-efecte",
  fase: "mvp",
  llicencia: { ...GLFX.llicencia },
  autoria: { ...GLFX.autoria, font: x.autoria?.font ?? "glfx@0.0.4/glfx.js" },
  ...x,
});

export const efecteSemitoColor = base({
  id: "semito-color",
  nom: "Semitò de color",
  descripcio: "Simula la impressió en quadricromia amb punts de colors.",
  categoria: "estil",
  etiquetes: ["semitò", "halftone", "impressió", "còmic", "punts", "diari", "quadricromia"],
  glsl: `
uniform float u_angle;
uniform float u_mida;
float patroSemito(vec2 tex, float angle) {
  float s = sin(angle), c = cos(angle);
  vec2 point = vec2(c * tex.x - s * tex.y, s * tex.x + c * tex.y) * (3.14159265 / max(u_mida * u_escala, 1.0));
  return (sin(point.x) * sin(point.y)) * 4.0;
}
vec4 efecte(vec2 uv) {
  vec4 c0 = mostra(uv);
  vec3 rgb = desp(c0);
  vec2 tex = (vec2(uv.x, 1.0 - uv.y) - 0.5) / u_texel;
  float a = radians(u_angle);
  vec3 cmy = 1.0 - rgb;
  float k = min(cmy.x, min(cmy.y, cmy.z));
  cmy = (cmy - k) / max(1.0 - k, 0.0001);
  cmy = clamp(cmy * 10.0 - 3.0 + vec3(patroSemito(tex, a + 0.26179), patroSemito(tex, a + 1.30899), patroSemito(tex, a)), 0.0, 1.0);
  k = clamp(k * 10.0 - 5.0 + patroSemito(tex, a + 0.78539), 0.0, 1.0);
  return premul(1.0 - cmy - k, c0.a);
}`,
  uniforms: [
    { id: "angle", nom: "Angle", tipus: "numero", min: 0, max: 90, pas: 1, defecte: 25, unitat: "°" },
    { id: "mida", nom: "Mida del punt", tipus: "numero", min: 2, max: 30, pas: 0.5, defecte: 5, unitat: "px" },
  ],
  render: ["gl"],
  fotosensibilitat: { risc: "cap" },
  fidelitat: "exacta",
  cost: 3,
});

export const efecteTramaPunts = base({
  id: "trama-punts",
  nom: "Trama de punts",
  descripcio: "Imatge en blanc i negre feta de punts, com un gravat.",
  categoria: "estil",
  etiquetes: ["punts", "trama", "gravat", "blanc i negre", "semitò"],
  glsl: `
uniform float u_angle;
uniform float u_mida;
vec4 efecte(vec2 uv) {
  vec4 c0 = mostra(uv);
  vec3 rgb = desp(c0);
  float s = sin(radians(u_angle)), c = cos(radians(u_angle));
  vec2 tex = (vec2(uv.x, 1.0 - uv.y) - 0.5) / u_texel;
  vec2 point = vec2(c * tex.x - s * tex.y, s * tex.x + c * tex.y) * (3.14159265 / max(u_mida * u_escala, 1.0));
  float patro = (sin(point.x) * sin(point.y)) * 4.0;
  float mitjana = (rgb.r + rgb.g + rgb.b) / 3.0;
  return premul(vec3(mitjana * 10.0 - 5.0 + patro), c0.a);
}`,
  uniforms: [
    { id: "angle", nom: "Angle", tipus: "numero", min: 0, max: 90, pas: 1, defecte: 25, unitat: "°" },
    { id: "mida", nom: "Mida del punt", tipus: "numero", min: 2, max: 30, pas: 0.5, defecte: 4, unitat: "px" },
  ],
  render: ["gl"],
  fotosensibilitat: { risc: "cap" },
  fidelitat: "exacta",
  cost: 3,
});

export const efecteHexagons = base({
  id: "pixelat-hexagonal",
  nom: "Pixelat hexagonal",
  descripcio: "Divideix la imatge en cel·les hexagonals d'un sol color.",
  categoria: "estil",
  etiquetes: ["hexàgon", "rusc", "píxel", "mosaic", "pixelat"],
  glsl: `
uniform float u_mida;
vec4 efecte(vec2 uv) {
  vec2 texSize = 1.0 / u_texel;
  vec2 center = texSize * 0.5;
  float scale = max(u_mida * u_escala, 1.0);
  vec2 tex = (vec2(uv.x, 1.0 - uv.y) * texSize - center) / scale;
  tex.y /= 0.866025404;
  tex.x -= tex.y * 0.5;
  vec2 a;
  if (tex.x + tex.y - floor(tex.x) - floor(tex.y) < 1.0) a = vec2(floor(tex.x), floor(tex.y));
  else a = vec2(ceil(tex.x), ceil(tex.y));
  vec2 b = vec2(ceil(tex.x), floor(tex.y));
  vec2 c = vec2(floor(tex.x), ceil(tex.y));
  vec3 TEX = vec3(tex.x, tex.y, 1.0 - tex.x - tex.y);
  vec3 A = vec3(a.x, a.y, 1.0 - a.x - a.y);
  vec3 B = vec3(b.x, b.y, 1.0 - b.x - b.y);
  vec3 C = vec3(c.x, c.y, 1.0 - c.x - c.y);
  float alen = length(TEX - A);
  float blen = length(TEX - B);
  float clen = length(TEX - C);
  vec2 choice;
  if (alen < blen) { if (alen < clen) choice = a; else choice = c; }
  else { if (blen < clen) choice = b; else choice = c; }
  choice.x += choice.y * 0.5;
  choice.y *= 0.866025404;
  choice *= scale / texSize;
  vec2 p = choice + center / texSize;
  return mostra(vec2(p.x, 1.0 - p.y));
}`,
  uniforms: [{ id: "mida", nom: "Mida", tipus: "numero", min: 4, max: 80, pas: 1, defecte: 20, unitat: "px" }],
  render: ["gl"],
  fotosensibilitat: { risc: "cap" },
  fidelitat: "exacta",
  cost: 3,
});

export const efecteTinta = base({
  id: "tinta",
  nom: "Tinta",
  descripcio: "Remarca les vores com un dibuix a tinta.",
  categoria: "estil",
  etiquetes: ["tinta", "dibuix", "vores", "còmic", "contorn"],
  glsl: `
uniform float u_intensitat;
vec4 efecte(vec2 uv) {
  vec2 dx = vec2(u_texel.x, 0.0);
  vec2 dy = vec2(0.0, u_texel.y);
  vec4 color = mostra(uv);
  float bigTotal = 0.0;
  float smallTotal = 0.0;
  vec3 bigAverage = vec3(0.0);
  vec3 smallAverage = vec3(0.0);
  for (float x = -2.0; x <= 2.0; x += 1.0) {
    for (float y = -2.0; y <= 2.0; y += 1.0) {
      vec3 s = desp(mostra(uv + dx * x + dy * y));
      bigAverage += s;
      bigTotal += 1.0;
      if (abs(x) + abs(y) < 2.0) { smallAverage += s; smallTotal += 1.0; }
    }
  }
  vec3 edge = max(vec3(0.0), bigAverage / bigTotal - smallAverage / smallTotal);
  float k = pow(u_intensitat, 5.0) * 100000.0;
  return premul(desp(color) - dot(edge, edge) * k, color.a);
}`,
  uniforms: [{ id: "intensitat", nom: "Intensitat", tipus: "numero", min: 0, max: 1, pas: 0.01, defecte: 0.25 }],
  render: ["gl"],
  fotosensibilitat: { risc: "cap" },
  fidelitat: "exacta",
  cost: 3,
});

export const efecteRemoli = base({
  id: "efecte-remoli",
  nom: "Remolí",
  descripcio: "Fa girar la imatge en espiral al voltant del centre.",
  categoria: "estil",
  etiquetes: ["remolí", "espiral", "gir", "vòrtex", "deforma"],
  glsl: `
uniform float u_radi;
uniform float u_angle;
vec4 efecte(vec2 uv) {
  vec2 texSize = 1.0 / u_texel;
  vec2 center = texSize * 0.5;
  float radius = u_radi * min(texSize.x, texSize.y);
  vec2 coord = vec2(uv.x, 1.0 - uv.y) * texSize - center;
  float dist = length(coord);
  if (dist < radius) {
    float percent = (radius - dist) / radius;
    float theta = percent * percent * radians(u_angle);
    float s = sin(theta);
    float c = cos(theta);
    coord = vec2(coord.x * c - coord.y * s, coord.x * s + coord.y * c);
  }
  vec2 p = (coord + center) / texSize;
  return mostra(vec2(p.x, 1.0 - p.y));
}`,
  uniforms: [
    { id: "radi", nom: "Radi", tipus: "numero", min: 0.05, max: 1, pas: 0.01, defecte: 0.45, animable: true },
    { id: "angle", nom: "Gir", tipus: "numero", min: -720, max: 720, pas: 1, defecte: 180, unitat: "°", animable: true },
  ],
  render: ["gl"],
  fotosensibilitat: { risc: "cap" },
  fidelitat: "exacta",
  cost: 3,
});

export const efecteBombolla = base({
  id: "bombolla",
  nom: "Bombolla",
  descripcio: "Infla (o encongeix) el centre de la imatge com una lent.",
  categoria: "estil",
  etiquetes: ["bombolla", "lent", "infla", "ull de peix", "pessiga"],
  glsl: `
uniform float u_radi;
uniform float u_intensitat;
vec4 efecte(vec2 uv) {
  vec2 texSize = 1.0 / u_texel;
  vec2 center = texSize * 0.5;
  float radius = u_radi * min(texSize.x, texSize.y);
  float strength = clamp(u_intensitat, -1.0, 1.0);
  vec2 coord = vec2(uv.x, 1.0 - uv.y) * texSize - center;
  float dist = length(coord);
  if (dist < radius && dist > 0.0) {
    float percent = dist / radius;
    if (strength > 0.0) coord *= mix(1.0, smoothstep(0.0, radius / dist, percent), strength * 0.75);
    else coord *= mix(1.0, pow(percent, 1.0 + strength * 0.75) * radius / dist, 1.0 - percent);
  }
  vec2 p = (coord + center) / texSize;
  return mostra(vec2(p.x, 1.0 - p.y));
}`,
  uniforms: [
    { id: "radi", nom: "Radi", tipus: "numero", min: 0.05, max: 1, pas: 0.01, defecte: 0.4, animable: true },
    { id: "intensitat", nom: "Intensitat", tipus: "numero", min: -1, max: 1, pas: 0.01, defecte: 0.5, animable: true },
  ],
  render: ["gl"],
  fotosensibilitat: { risc: "cap" },
  fidelitat: "exacta",
  cost: 3,
});

export const efecteSepia = base({
  id: "sepia",
  nom: "Sèpia",
  descripcio: "To marró de fotografia antiga.",
  categoria: "color",
  etiquetes: ["sèpia", "antic", "vell", "marró", "retro", "foto antiga"],
  glsl: `
uniform float u_quantitat;
vec4 efecte(vec2 uv) {
  vec4 c0 = mostra(uv);
  vec3 c = desp(c0);
  float a = u_quantitat;
  vec3 o = vec3(
    min(1.0, c.r * (1.0 - 0.607 * a) + c.g * (0.769 * a) + c.b * (0.189 * a)),
    min(1.0, c.r * 0.349 * a + c.g * (1.0 - 0.314 * a) + c.b * 0.168 * a),
    min(1.0, c.r * 0.272 * a + c.g * 0.534 * a + c.b * (1.0 - 0.869 * a)));
  return premul(o, c0.a);
}`,
  uniforms: [{ id: "quantitat", nom: "Quantitat", tipus: "numero", min: 0, max: 1, pas: 0.01, defecte: 1, animable: true }],
  // Mateixos coeficients amb colorchannelmixer (lib/altaveu/render/registre/biblioteca-efectes.ts)
  render: ["ffmpeg", "gl"],
  ffmpeg: "colorchannelmixer",
  fotosensibilitat: { risc: "cap" },
  fidelitat: "exacta",
  cost: 1,
});

export const efecteVibracio = base({
  id: "vibracio",
  nom: "Vibració del color",
  descripcio: "Augmenta la saturació dels colors apagats sense cremar els vius.",
  categoria: "color",
  etiquetes: ["vibració", "saturació", "viu", "color", "intensitat"],
  glsl: `
uniform float u_quantitat;
vec4 efecte(vec2 uv) {
  vec4 c0 = mostra(uv);
  vec3 color = desp(c0);
  float average = (color.r + color.g + color.b) / 3.0;
  float mx = max(color.r, max(color.g, color.b));
  float amt = (mx - average) * (-u_quantitat * 3.0);
  color = mix(color, vec3(mx), amt);
  return premul(color, c0.a);
}`,
  uniforms: [{ id: "quantitat", nom: "Quantitat", tipus: "numero", min: -1, max: 1, pas: 0.01, defecte: 0.5, animable: true }],
  render: ["gl"],
  fotosensibilitat: { risc: "cap" },
  fidelitat: "exacta",
  cost: 3,
});

export const efecteGraPellicula = base({
  id: "gra-pellicula",
  nom: "Gra de pel·lícula",
  descripcio: "Soroll fi i animat com el gra d'una pel·lícula.",
  categoria: "estil",
  etiquetes: ["gra", "soroll", "pel·lícula", "analògic", "cinema"],
  glsl: `
uniform float u_quantitat;
float randGra(vec2 co) { return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453); }
vec4 efecte(vec2 uv) {
  vec4 c0 = mostra(uv);
  vec3 color = desp(c0);
  float diff = (randGra(uv + fract(u_fotograma * 0.6180339)) - 0.5) * u_quantitat;
  return premul(color + diff, c0.a);
}`,
  uniforms: [{ id: "quantitat", nom: "Quantitat", tipus: "numero", min: 0, max: 0.6, pas: 0.01, defecte: 0.15 }],
  render: ["gl"],
  fotosensibilitat: { risc: "cap", motiu: "Soroll de gra fi de baixa amplitud: no produeix flaixos d'àrea." },
  fidelitat: "soroll",
  cost: 3,
});

export const EFECTES_GLFX: EntradaBiblioteca[] = [efecteSemitoColor, efecteTramaPunts, efecteHexagons, efecteTinta, efecteRemoli, efecteBombolla, efecteSepia, efecteVibracio, efecteGraPellicula];
