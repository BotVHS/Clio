/**
 * Biblioteca d'Altaveu — «Molinet» (gl-transitions: pinwheel).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: Mr Speaker (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltMolinet: EntradaBiblioteca = {
  "id": "molinet",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Molinet",
  "descripcio": "Pales de molinet que giren i revelen la imatge.",
  "categoria": "forma",
  "etiquetes": [
    "molinet",
    "hèlix",
    "gira",
    "ventall"
  ],
  "glsl": "// Author: Mr Speaker\n// License: MIT\n// Description: A spinning pinwheel reveals the incoming image\n// Tags: pinwheel, radial, rotate\n\n// @param Rotation speed\nuniform float speed; // = 2.0\n\nvec4 transition(vec2 uv) {\n  \n  vec2 p = uv.xy / vec2(1.0).xy;\n  \n  float circPos = atan(p.y - 0.5, p.x - 0.5) + progress * speed;\n  float modPos = mod(circPos, 3.1415 / 4.);\n  float signed = sign(progress - modPos);\n  \n  return mix(getToColor(p), getFromColor(p), step(signed, 0.5));\n  \n}\n",
  "convencio": "gl-transitions",
  "uniforms": [
    {
      "id": "speed",
      "nom": "Velocitat",
      "tipus": "numero",
      "min": 0.5,
      "max": 10,
      "pas": 0.1,
      "animable": false,
      "defecte": 2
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
    "autor": "Mr Speaker",
    "url": "https://gl-transitions.com/editor/pinwheel",
    "font": "gl-transitions@1.74.0/transitions/pinwheel.glsl",
    "copyright": "Copyright (c) 2017-present gl-transitions contributors · Mr Speaker",
    "modificacions": "Sense canvis al GLSL; Clio hi afegeix l'embolcall comú (lib/altaveu/biblioteca/glsl.ts) i converteix els uniforms int/bool/vectors."
  },
  "fotosensibilitat": {
    "risc": "baix",
    "motiu": "L'anàlisi automàtica hi detecta flaixos.",
    "analisi": {
      "flaixosPerSegon": 1,
      "areaMax": 0.44,
      "versio": "clio-flaixos-1"
    }
  },
  "fidelitat": "exacta",
  "cost": 2,
  "fase": "mvp"
};
