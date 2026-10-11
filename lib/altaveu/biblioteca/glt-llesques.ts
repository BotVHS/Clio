/**
 * Biblioteca d'Altaveu — «Llesques» (gl-transitions: windowslice).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: gre (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltLlesques: EntradaBiblioteca = {
  "id": "llesques",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Llesques",
  "descripcio": "Llesques verticals que s'obren com una persiana.",
  "categoria": "forma",
  "etiquetes": [
    "persiana",
    "llesques",
    "tires",
    "finestra"
  ],
  "glsl": "// Author: gre\n// License: MIT\n// Description: The incoming image appears through vertical slices that widen\n// Tags: slices, stripes, wipe\n\n// @param Number of slices\nuniform float count; // = 10.0\n// @param Softness of the slices' edges\nuniform float smoothness; // = 0.5\n\nvec4 transition (vec2 p) {\n  float pr = smoothstep(-smoothness, 0.0, p.x - progress * (1.0 + smoothness));\n  float s = step(pr, fract(count * p.x));\n  return mix(getFromColor(p), getToColor(p), s);\n}\n",
  "convencio": "gl-transitions",
  "uniforms": [
    {
      "id": "count",
      "nom": "Llesques",
      "tipus": "numero",
      "min": 2,
      "max": 40,
      "pas": 1,
      "animable": false,
      "defecte": 10
    },
    {
      "id": "smoothness",
      "nom": "Suavitat",
      "tipus": "numero",
      "min": 0,
      "max": 1,
      "pas": 0.01,
      "animable": false,
      "defecte": 0.5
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
    "autor": "gre",
    "url": "https://gl-transitions.com/editor/windowslice",
    "font": "gl-transitions@1.74.0/transitions/windowslice.glsl",
    "copyright": "Copyright (c) 2017-present gl-transitions contributors · gre",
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
