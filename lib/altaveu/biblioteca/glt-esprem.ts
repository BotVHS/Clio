/**
 * Biblioteca d'Altaveu — «Esprem» (gl-transitions: squeeze).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: gre (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltEsprem: EntradaBiblioteca = {
  "id": "esprem",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Esprem",
  "descripcio": "La imatge s'esprem amb una separació de colors.",
  "categoria": "forma",
  "etiquetes": [
    "esprem",
    "comprimeix",
    "estreny",
    "aixafa"
  ],
  "glsl": "// Author: gre\n// License: MIT\n// Description: The outgoing image is squeezed into a line with color separation, revealing the incoming one\n// Tags: squeeze, chromatic, vertical\n \n// @param Amount of color separation\nuniform float colorSeparation; // = 0.04\n \nvec4 transition (vec2 uv) {\n  float y = 0.5 + (uv.y-0.5) / (1.0-progress);\n  if (y < 0.0 || y > 1.0) {\n     return getToColor(uv);\n  }\n  else {\n    vec2 fp = vec2(uv.x, y);\n    vec2 off = progress * vec2(0.0, colorSeparation);\n    vec4 c = getFromColor(fp);\n    vec4 cn = getFromColor(fp - off);\n    vec4 cp = getFromColor(fp + off);\n    return vec4(cn.r, c.g, cp.b, c.a);\n  }\n}\n",
  "convencio": "gl-transitions",
  "uniforms": [
    {
      "id": "colorSeparation",
      "nom": "Separació de color",
      "tipus": "numero",
      "min": 0,
      "max": 0.2,
      "pas": 0.005,
      "animable": false,
      "defecte": 0.04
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
    "url": "https://gl-transitions.com/editor/squeeze",
    "font": "gl-transitions@1.74.0/transitions/squeeze.glsl",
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
