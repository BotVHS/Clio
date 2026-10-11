/**
 * Biblioteca d'Altaveu — «Desenfocament lineal» (gl-transitions: LinearBlur).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: gre (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltDesenfocamentLineal: EntradaBiblioteca = {
  "id": "desenfocament-lineal",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Desenfocament lineal",
  "descripcio": "Les imatges es desenfoquen i es fonen.",
  "categoria": "desenfocament",
  "etiquetes": [
    "desenfoca",
    "borrós",
    "difumina",
    "moviment"
  ],
  "glsl": "// Author: gre\n// License: MIT\n// Description: A crossfade through a blur\n// Tags: blur, blend\n// @param Amount of blur\nuniform float intensity; // = 0.1\nconst int passes = 6;\n\nvec4 transition(vec2 uv) {\n    vec4 c1 = vec4(0.0);\n    vec4 c2 = vec4(0.0);\n\n    float disp = intensity*(0.5-distance(0.5, progress));\n    for (int xi=0; xi<passes; xi++)\n    {\n        float x = float(xi) / float(passes) - 0.5;\n        for (int yi=0; yi<passes; yi++)\n        {\n            float y = float(yi) / float(passes) - 0.5;\n            vec2 v = vec2(x,y);\n            float d = disp;\n            c1 += getFromColor( uv + d*v);\n            c2 += getToColor( uv + d*v);\n        }\n    }\n    c1 /= float(passes*passes);\n    c2 /= float(passes*passes);\n    return mix(c1, c2, progress);\n}\n",
  "convencio": "gl-transitions",
  "uniforms": [
    {
      "id": "intensity",
      "nom": "Intensitat",
      "tipus": "numero",
      "min": 0,
      "max": 0.5,
      "pas": 0.01,
      "animable": false,
      "defecte": 0.1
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
    "url": "https://gl-transitions.com/editor/LinearBlur",
    "font": "gl-transitions@1.74.0/transitions/LinearBlur.glsl",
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
  "cost": 3,
  "fase": "mvp"
};
