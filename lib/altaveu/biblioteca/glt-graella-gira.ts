/**
 * Biblioteca d'Altaveu — «Graella que gira» (gl-transitions: GridFlip).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: TimDonselaar (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltGraellaGira: EntradaBiblioteca = {
  "id": "graella-gira",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Graella que gira",
  "descripcio": "La imatge es divideix en rajoles que giren una a una.",
  "categoria": "3d",
  "etiquetes": [
    "graella",
    "rajoles",
    "gira",
    "quadres",
    "mosaic"
  ],
  "glsl": "// License: MIT\n// Author: TimDonselaar\n// Description: The image splits into a grid of tiles that flip one by one to the incoming image\n// Tags: grid, tiles, flip\n// ported by gre from https://gist.github.com/TimDonselaar/9bcd1c4b5934ba60087bdb55c2ea92e5\n\n// @param Number of tiles (columns, rows)\nuniform ivec2 size; // = ivec2(4)\nuniform float pause; // = 0.1\nuniform float dividerWidth; // = 0.05\n// @color Color behind the tiles\nuniform vec4 bgcolor; // = vec4(0.0, 0.0, 0.0, 1.0)\nuniform float randomness; // = 0.1\n \nfloat rand (vec2 co) {\n  return fract(sin(dot(co.xy ,vec2(12.9898,78.233))) * 43758.5453);\n}\n\nfloat getDelta(vec2 p) {\n  vec2 rectanglePos = floor(vec2(size) * p);\n  vec2 rectangleSize = vec2(1.0 / vec2(size).x, 1.0 / vec2(size).y);\n  float top = rectangleSize.y * (rectanglePos.y + 1.0);\n  float bottom = rectangleSize.y * rectanglePos.y;\n  float left = rectangleSize.x * rectanglePos.x;\n  float right = rectangleSize.x * (rectanglePos.x + 1.0);\n  float minX = min(abs(p.x - left), abs(p.x - right));\n  float minY = min(abs(p.y - top), abs(p.y - bottom));\n  return min(minX, minY);\n}\n\nfloat getDividerSize() {\n  vec2 rectangleSize = vec2(1.0 / vec2(size).x, 1.0 / vec2(size).y);\n  return min(rectangleSize.x, rectangleSize.y) * dividerWidth;\n}\n\nvec4 transition(vec2 p) {\n  if(progress < pause) {\n    float currentProg = progress / pause;\n    float a = 1.0;\n    if(getDelta(p) < getDividerSize()) {\n      a = 1.0 - currentProg;\n    }\n    return mix(bgcolor, getFromColor(p), a);\n  }\n  else if(progress < 1.0 - pause){\n    if(getDelta(p) < getDividerSize()) {\n      return bgcolor;\n    } else {\n      float currentProg = (progress - pause) / (1.0 - pause * 2.0);\n      vec2 q = p;\n      vec2 rectanglePos = floor(vec2(size) * q);\n      \n      float r = rand(rectanglePos) - randomness;\n      float cp = smoothstep(0.0, 1.0 - r, currentProg);\n    \n      float rectangleSize = 1.0 / vec2(size).x;\n      float delta = rectanglePos.x * rectangleSize;\n      float offset = rectangleSize / 2.0 + delta;\n      \n      p.x = (p.x - offset)/abs(cp - 0.5)*0.5 + offset;\n      vec4 a = getFromColor(p);\n      vec4 b = getToColor(p);\n      \n      float s = step(abs(vec2(size).x * (q.x - delta) - 0.5), abs(cp - 0.5));\n      return mix(bgcolor, mix(b, a, step(cp, 0.5)), s);\n    }\n  }\n  else {\n    float currentProg = (progress - 1.0 + pause) / pause;\n    float a = 1.0;\n    if(getDelta(p) < getDividerSize()) {\n      a = currentProg;\n    }\n    return mix(bgcolor, getToColor(p), a);\n  }\n}\n",
  "convencio": "gl-transitions",
  "uniforms": [
    {
      "id": "pause",
      "nom": "Pausa",
      "tipus": "numero",
      "min": 0,
      "max": 0.5,
      "pas": 0.01,
      "animable": false,
      "defecte": 0.1
    },
    {
      "id": "dividerWidth",
      "nom": "Separació",
      "tipus": "numero",
      "min": 0,
      "max": 0.2,
      "pas": 0.005,
      "animable": false,
      "defecte": 0.05
    },
    {
      "id": "bgcolor",
      "nom": "Color de fons",
      "tipus": "color",
      "defecte": "#000000"
    },
    {
      "id": "randomness",
      "nom": "Aleatorietat",
      "tipus": "numero",
      "min": 0,
      "max": 1,
      "pas": 0.01,
      "animable": false,
      "defecte": 0.1
    }
  ],
  "constants": {
    "size": "ivec2(4, 4)"
  },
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
    "autor": "TimDonselaar",
    "url": "https://gl-transitions.com/editor/GridFlip",
    "font": "gl-transitions@1.74.0/transitions/GridFlip.glsl",
    "copyright": "Copyright (c) 2017-present gl-transitions contributors · TimDonselaar",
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
  "fidelitat": "soroll",
  "cost": 2,
  "fase": "mvp"
};
