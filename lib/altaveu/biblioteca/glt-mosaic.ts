/**
 * Biblioteca d'Altaveu — «Mosaic» (gl-transitions: Mosaic).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: Xaychru (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltMosaic: EntradaBiblioteca = {
  "id": "mosaic",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Mosaic",
  "descripcio": "La imatge es desplaça en un mosaic de rajoles.",
  "categoria": "forma",
  "etiquetes": [
    "mosaic",
    "rajoles",
    "quadres",
    "desplaça"
  ],
  "glsl": "// License: MIT\n// Author: Xaychru\n// Description: The view pans across a mosaic of rotated tiles from both images and settles on the incoming one\n// Tags: mosaic, tiles, zoom\n// ported by gre from https://gist.github.com/Xaychru/130bb7b7affedbda9df5\n\n#define PI 3.14159265358979323\n#define POW2(X) X*X\n#define POW3(X) X*X*X\nuniform int endx; // = 2\nuniform int endy; // = -1\n\nfloat Rand(vec2 v) {\n  return fract(sin(dot(v.xy ,vec2(12.9898,78.233))) * 43758.5453);\n}\nvec2 Rotate(vec2 v, float a) {\n  mat2 rm = mat2(cos(a), -sin(a),\n                 sin(a), cos(a));\n  return rm*v;\n}\nfloat CosInterpolation(float x) {\n  return -cos(x*PI)/2.+.5;\n}\nvec4 transition(vec2 uv) {\n  vec2 p = uv.xy / vec2(1.0).xy - .5;\n  vec2 rp = p;\n  float rpr = (progress*2.-1.);\n  float z = -(rpr*rpr*2.) + 3.;\n  float az = abs(z);\n  rp *= az;\n  rp += mix(vec2(.5, .5), vec2(float(endx) + .5, float(endy) + .5), POW2(CosInterpolation(progress)));\n  vec2 mrp = mod(rp, 1.);\n  vec2 crp = rp;\n  bool onEnd = int(floor(crp.x))==endx&&int(floor(crp.y))==endy;\n  if(!onEnd) {\n    float ang = float(int(Rand(floor(crp))*4.))*.5*PI;\n    mrp = vec2(.5) + Rotate(mrp-vec2(.5), ang);\n  }\n  if(onEnd || Rand(floor(crp))>.5) {\n    return getToColor(mrp);\n  } else {\n    return getFromColor(mrp);\n  }\n}\n",
  "convencio": "gl-transitions",
  "uniforms": [
    {
      "id": "endx",
      "nom": "Desplaçament horitzontal",
      "tipus": "numero",
      "min": -4,
      "max": 4,
      "pas": 1,
      "animable": false,
      "defecte": 2
    },
    {
      "id": "endy",
      "nom": "Desplaçament vertical",
      "tipus": "numero",
      "min": -4,
      "max": 4,
      "pas": 1,
      "animable": false,
      "defecte": -1
    }
  ],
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
    "autor": "Xaychru",
    "url": "https://gl-transitions.com/editor/Mosaic",
    "font": "gl-transitions@1.74.0/transitions/Mosaic.glsl",
    "copyright": "Copyright (c) 2017-present gl-transitions contributors · Xaychru",
    "modificacions": "Sense canvis al GLSL; Clio hi afegeix l'embolcall comú (lib/altaveu/biblioteca/glsl.ts) i converteix els uniforms int/bool/vectors."
  },
  "fotosensibilitat": {
    "risc": "baix",
    "motiu": "L'anàlisi automàtica hi detecta flaixos.",
    "analisi": {
      "flaixosPerSegon": 2,
      "areaMax": 0.53,
      "versio": "clio-flaixos-1"
    }
  },
  "fidelitat": "soroll",
  "cost": 2,
  "fase": "mvp"
};
