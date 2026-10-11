/**
 * Biblioteca d'Altaveu — «Fos de to» (gl-transitions: HSVfade).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: nwoeanhinnogaehr (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltFosHsv: EntradaBiblioteca = {
  "id": "fos-hsv",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Fos de to",
  "descripcio": "Fos que passa pel to i la saturació.",
  "categoria": "color",
  "etiquetes": [
    "to",
    "color",
    "hsv",
    "saturació",
    "fos"
  ],
  "glsl": "// Author: nwoeanhinnogaehr\n// License: MIT\n// Description: A crossfade through the HSV color space that cycles through hues\n// Tags: fade, color, hue\n// Ported from https://gist.github.com/nwoeanhinnogaehr/b185145363d65751009b\n\n// HSV functions from http://lolengine.net/blog/2013/07/27/rgb-to-hsv-in-glsl\n\nvec3 hsv2rgb(vec3 c) {\n  const vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);\n  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);\n  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);\n}\n\nvec3 rgb2hsv(vec3 c) {\n  const vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);\n  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));\n  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));\n  float d = q.x - min(q.w, q.y);\n  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 0.001)), d / (q.x + 0.001), q.x);\n}\n\nvec4 transition(vec2 uv) {\n  vec3 a = rgb2hsv(getFromColor(uv).rgb);\n  vec3 b = rgb2hsv(getToColor(uv).rgb);\n  vec3 m = mix(a, b, progress);\n  return vec4(hsv2rgb(m), 1.0);\n}\n",
  "convencio": "gl-transitions",
  "uniforms": [],
  "duradaDefecte": 0.8,
  "duradaMin": 0.2,
  "duradaMax": 2,
  "audio": "acrossfade",
  "render": [
    "gl"
  ],
  "llicencia": {
    "spdx": "MIT",
    "url": "https://github.com/gl-transitions/gl-transitions/blob/master/LICENSE"
  },
  "autoria": {
    "autor": "nwoeanhinnogaehr",
    "url": "https://gl-transitions.com/editor/HSVfade",
    "font": "gl-transitions@1.74.0/transitions/HSVfade.glsl",
    "copyright": "Copyright (c) 2017-present gl-transitions contributors · nwoeanhinnogaehr",
    "modificacions": "Sense canvis al GLSL; Clio hi afegeix l'embolcall comú (lib/altaveu/biblioteca/glsl.ts) i converteix els uniforms int/bool/vectors."
  },
  "fotosensibilitat": {
    "risc": "cap",
    "analisi": {
      "flaixosPerSegon": 0,
      "areaMax": 0,
      "versio": "clio-flaixos-1"
    }
  },
  "fidelitat": "exacta",
  "cost": 2,
  "fase": "mvp"
};
