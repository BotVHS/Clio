/**
 * Biblioteca d'Altaveu — «Fase de color» (gl-transitions: colorphase).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: gre (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltFaseColor: EntradaBiblioteca = {
  "id": "fase-color",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Fase de color",
  "descripcio": "Els canals de color canvien un darrere l'altre.",
  "categoria": "color",
  "etiquetes": [
    "color",
    "canal",
    "rgb",
    "arc de sant martí"
  ],
  "glsl": "// Author: gre\n// License: MIT\n// Description: A crossfade in which each color channel changes at a different time\n// Tags: fade, color\n\n// Usage: fromStep and toStep must be in [0.0, 1.0] range \n// and all(fromStep) must be < all(toStep)\n\n// @range(0, 1) When each channel (r, g, b, a) starts changing\nuniform vec4 fromStep; // = vec4(0.0, 0.2, 0.4, 0.0)\n// @range(0, 1) When each channel (r, g, b, a) finishes changing\nuniform vec4 toStep; // = vec4(0.6, 0.8, 1.0, 1.0)\n\nvec4 transition (vec2 uv) {\n  vec4 a = getFromColor(uv);\n  vec4 b = getToColor(uv);\n  return mix(a, b, smoothstep(fromStep, toStep, vec4(progress)));\n}\n",
  "convencio": "gl-transitions",
  "uniforms": [],
  "constants": {
    "fromStep": "vec4(0.0, 0.2, 0.4, 0.0)",
    "toStep": "vec4(0.6, 0.8, 1.0, 1.0)"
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
    "autor": "gre",
    "url": "https://gl-transitions.com/editor/colorphase",
    "font": "gl-transitions@1.74.0/transitions/colorphase.glsl",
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
