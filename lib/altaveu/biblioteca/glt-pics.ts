/**
 * Biblioteca d'Altaveu — «Cortina de pics» (gl-transitions: PolkaDotsCurtain).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: bobylito (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltPics: EntradaBiblioteca = {
  "id": "pics",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Cortina de pics",
  "descripcio": "Cercles que creixen fins a cobrir la imatge.",
  "categoria": "forma",
  "etiquetes": [
    "pics",
    "punts",
    "cercles",
    "cortina"
  ],
  "glsl": "// Author: bobylito\n// License: MIT\n// Description: The incoming image appears through growing polka dots\n// Tags: dots, pattern\nconst float SQRT_2 = 1.414213562373;\n// @param Number of dots across the image\nuniform float dots; // = 20.0\nuniform vec2 center; // = vec2(0, 0)\n\nvec4 transition(vec2 uv) {\n  bool nextImage = distance(fract(uv * dots), vec2(0.5, 0.5)) < ( progress / distance(uv, center));\n  return nextImage ? getToColor(uv) : getFromColor(uv);\n}\n",
  "convencio": "gl-transitions",
  "uniforms": [
    {
      "id": "dots",
      "nom": "Punts",
      "tipus": "numero",
      "min": 2,
      "max": 60,
      "pas": 1,
      "animable": false,
      "defecte": 20
    }
  ],
  "constants": {
    "center": "vec2(0.0, 0.0)"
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
    "autor": "bobylito",
    "url": "https://gl-transitions.com/editor/PolkaDotsCurtain",
    "font": "gl-transitions@1.74.0/transitions/PolkaDotsCurtain.glsl",
    "copyright": "Copyright (c) 2017-present gl-transitions contributors · bobylito",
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
