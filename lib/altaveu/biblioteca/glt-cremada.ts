/**
 * Biblioteca d'Altaveu — «Cremada» (gl-transitions: burn).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: gre (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltCremada: EntradaBiblioteca = {
  "id": "cremada",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Cremada",
  "descripcio": "Fos que s'il·lumina cap a un color al mig.",
  "categoria": "llum",
  "etiquetes": [
    "crema",
    "foc",
    "llum",
    "flaix",
    "brillant"
  ],
  "glsl": "// Author: gre\n// License: MIT\n// Description: A crossfade that brightens toward a color in the middle\n// Tags: fade, color, flash\n// @color Color the images brighten toward\nuniform vec3 color /* = vec3(0.9, 0.4, 0.2) */;\nvec4 transition (vec2 uv) {\n  return mix(\n    getFromColor(uv) + vec4(progress*color, 1.0),\n    getToColor(uv) + vec4((1.0-progress)*color, 1.0),\n    progress\n  );\n}\n",
  "convencio": "gl-transitions",
  "uniforms": [
    {
      "id": "color",
      "nom": "Color",
      "tipus": "color",
      "defecte": "#e66633"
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
    "url": "https://gl-transitions.com/editor/burn",
    "font": "gl-transitions@1.74.0/transitions/burn.glsl",
    "copyright": "Copyright (c) 2017-present gl-transitions contributors · gre",
    "modificacions": "Sense canvis al GLSL; Clio hi afegeix l'embolcall comú (lib/altaveu/biblioteca/glsl.ts) i converteix els uniforms int/bool/vectors."
  },
  "fotosensibilitat": {
    "risc": "baix",
    "motiu": "Un sol flaix de color al mig de la transició.",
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
