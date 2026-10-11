/**
 * Biblioteca d'Altaveu — «Cor» (gl-transitions: heart).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: gre (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltCor: EntradaBiblioteca = {
  "id": "cor",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Cor",
  "descripcio": "Un cor que creix revela la imatge nova.",
  "categoria": "forma",
  "etiquetes": [
    "cor",
    "amor",
    "forma",
    "sant valentí"
  ],
  "glsl": "// Author: gre\n// License: MIT\n// Description: A heart shape grows from the center to reveal the incoming image\n// Tags: shape, wipe, heart\n\nfloat inHeart (vec2 p, vec2 center, float size) {\n  if (size==0.0) return 0.0;\n  vec2 o = (p-center)/(1.6*size);\n  float a = o.x*o.x+o.y*o.y-0.3;\n  return step(a*a*a, o.x*o.x*o.y*o.y*o.y);\n}\nvec4 transition (vec2 uv) {\n  return mix(\n    getFromColor(uv),\n    getToColor(uv),\n    inHeart(uv, vec2(0.5, 0.4), progress)\n  );\n}\n",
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
    "autor": "gre",
    "url": "https://gl-transitions.com/editor/heart",
    "font": "gl-transitions@1.74.0/transitions/heart.glsl",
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
