/**
 * Biblioteca d'Altaveu — «Deformació direccional» (gl-transitions: directionalwarp).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: pschroen (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltDeformacioDireccional: EntradaBiblioteca = {
  "id": "deformacio-direccional",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Deformació direccional",
  "descripcio": "Escombrat en diagonal que deforma la imatge en passar.",
  "categoria": "distorsio",
  "etiquetes": [
    "deforma",
    "diagonal",
    "escombra",
    "warp",
    "direcció"
  ],
  "glsl": "// Author: pschroen\n// License: MIT\n// Description: A diagonal wipe with a warped, smeared edge\n// Tags: wipe, warp, directional\n\n// @param Softness of the edge\nuniform float smoothness; // = 0.1\n// @param Direction of the wipe\nuniform vec2 direction; // = vec2(-1.0, 1.0)\n\nconst vec2 center = vec2(0.5, 0.5);\n\nvec4 transition (vec2 uv) {\n  vec2 v = normalize(direction);\n  v /= abs(v.x) + abs(v.y);\n  float d = v.x * center.x + v.y * center.y;\n  float m = 1.0 - smoothstep(-smoothness, 0.0, v.x * uv.x + v.y * uv.y - (d - 0.5 + progress * (1.0 + smoothness)));\n  return mix(getFromColor((uv - 0.5) * (1.0 - m) + 0.5), getToColor((uv - 0.5) * m + 0.5), m);\n}\n",
  "convencio": "gl-transitions",
  "uniforms": [
    {
      "id": "smoothness",
      "nom": "Suavitat",
      "tipus": "numero",
      "min": 0,
      "max": 1,
      "pas": 0.01,
      "animable": false,
      "defecte": 0.1
    }
  ],
  "constants": {
    "direction": "vec2(-1.0, 1.0)"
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
    "autor": "pschroen",
    "url": "https://gl-transitions.com/editor/directionalwarp",
    "font": "gl-transitions@1.74.0/transitions/directionalwarp.glsl",
    "copyright": "Copyright (c) 2017-present gl-transitions contributors · pschroen",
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
