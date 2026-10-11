/**
 * Biblioteca d'Altaveu — «Escombrat angular» (gl-transitions: angular).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: Fernando Kuteken (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltAngular: EntradaBiblioteca = {
  "id": "angular",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Escombrat angular",
  "descripcio": "Escombrat circular com l'agulla d'un rellotge.",
  "categoria": "forma",
  "etiquetes": [
    "angle",
    "rellotge",
    "radial",
    "escombra"
  ],
  "glsl": "// Author: Fernando Kuteken\n// License: MIT\n// Description: A wipe that sweeps around the center from a starting angle\n// Tags: wipe, radial, clock\n\n#define PI 3.141592653589\n\n// @range(0, 360) Angle where the wipe starts, in degrees\nuniform float startingAngle; // = 90\n\nvec4 transition (vec2 uv) {\n  \n  float offset = startingAngle * PI / 180.0;\n  float angle = atan(uv.y - 0.5, uv.x - 0.5) + offset;\n  float normalizedAngle = (angle + PI) / (2.0 * PI);\n  \n  normalizedAngle = normalizedAngle - floor(normalizedAngle);\n\n  return mix(\n    getFromColor(uv),\n    getToColor(uv),\n    step(normalizedAngle, progress)\n    );\n}\n",
  "convencio": "gl-transitions",
  "uniforms": [
    {
      "id": "startingAngle",
      "nom": "Angle inicial",
      "tipus": "numero",
      "min": 0,
      "max": 360,
      "pas": 1,
      "animable": false,
      "unitat": "°",
      "defecte": 90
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
    "autor": "Fernando Kuteken",
    "url": "https://gl-transitions.com/editor/angular",
    "font": "gl-transitions@1.74.0/transitions/angular.glsl",
    "copyright": "Copyright (c) 2017-present gl-transitions contributors · Fernando Kuteken",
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
