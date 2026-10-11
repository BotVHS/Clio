/**
 * Biblioteca d'Altaveu — «Somni» (gl-transitions: Dreamy).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: mikolalysenko (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltSomni: EntradaBiblioteca = {
  "id": "somni",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Somni",
  "descripcio": "Una onada suau fon les dues imatges com en un record.",
  "categoria": "distorsio",
  "etiquetes": [
    "somni",
    "onada",
    "ona",
    "oníric",
    "record",
    "flashback"
  ],
  "glsl": "// Author: mikolalysenko\n// License: MIT\n// Description: A crossfade with a gentle wavy distortion\n// Tags: wave, blend\n\nvec2 offset(float progress, float x, float theta) {\n  float phase = progress*progress + progress + theta;\n  float shifty = 0.03*progress*cos(10.0*(progress+x));\n  return vec2(0, shifty);\n}\nvec4 transition(vec2 p) {\n  return mix(getFromColor(p + offset(progress, p.x, 0.0)), getToColor(p + offset(1.0-progress, p.x, 3.14)), progress);\n}\n",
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
    "autor": "mikolalysenko",
    "url": "https://gl-transitions.com/editor/Dreamy",
    "font": "gl-transitions@1.74.0/transitions/Dreamy.glsl",
    "copyright": "Copyright (c) 2017-present gl-transitions contributors · mikolalysenko",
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
