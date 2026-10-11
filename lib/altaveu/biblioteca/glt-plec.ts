/**
 * Biblioteca d'Altaveu — «Plec» (gl-transitions: Fold).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: nwoeanhinnogaehr (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltPlec: EntradaBiblioteca = {
  "id": "plec",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Plec",
  "descripcio": "La imatge es plega com un full de paper.",
  "categoria": "3d",
  "etiquetes": [
    "plega",
    "paper",
    "doblega",
    "full"
  ],
  "glsl": "// Author: nwoeanhinnogaehr\n// License: MIT\n// Description: The incoming image unfolds from the left while the outgoing one folds away to the right\n// Tags: fold, slide, horizontal\n// Ported from https://gist.github.com/nwoeanhinnogaehr/f6fc39f4cfcbb97f96a6\n\nvec4 transition(vec2 uv) {\n  // Only sample the visible side: the other one divides by zero at progress 0 and 1.\n  if (progress == 0.0 || uv.x > progress) return getFromColor((uv - vec2(progress, 0.0)) / vec2(1.0 - progress, 1.0));\n  return getToColor(uv / vec2(progress, 1.0));\n}\n",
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
    "url": "https://gl-transitions.com/editor/Fold",
    "font": "gl-transitions@1.74.0/transitions/Fold.glsl",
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
