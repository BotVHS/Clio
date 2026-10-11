/**
 * Biblioteca d'Altaveu — «Sobreexposició» (gl-transitions: Overexposure).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: Ben Zhang (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltSobreexposicio: EntradaBiblioteca = {
  "id": "sobreexposicio",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Sobreexposició",
  "descripcio": "La imatge es crema de llum blanca i apareix la nova.",
  "categoria": "llum",
  "etiquetes": [
    "llum",
    "blanc",
    "flaix",
    "cremat",
    "exposició"
  ],
  "glsl": "// Author: Ben Zhang\n// License: MIT\n// Description: A crossfade through a washed-out, overexposed white\n// Tags: flash, light, fade\n\n// @param Amount of overexposure\nuniform float strength; // = 0.6\nconst float PI = 3.141592653589793;\n\nvec4 transition (vec2 uv) {\n  vec4 from = getFromColor(uv);\n  vec4 to = getToColor(uv);\n\n  // Multipliers\n  float from_m = 1.0 - progress + sin(PI * progress) * strength;\n  float to_m = progress + sin(PI * progress) * strength;\n  \n  return vec4(\n    from.r * from.a * from_m + to.r * to.a * to_m,\n    from.g * from.a * from_m + to.g * to.a * to_m,\n    from.b * from.a * from_m + to.b * to.a * to_m,\n    mix(from.a, to.a, progress)\n  );\n}\n",
  "convencio": "gl-transitions",
  "uniforms": [
    {
      "id": "strength",
      "nom": "Intensitat",
      "tipus": "numero",
      "min": 0,
      "max": 1,
      "pas": 0.01,
      "animable": false,
      "defecte": 0.6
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
    "autor": "Ben Zhang",
    "url": "https://gl-transitions.com/editor/Overexposure",
    "font": "gl-transitions@1.74.0/transitions/Overexposure.glsl",
    "copyright": "Copyright (c) 2017-present gl-transitions contributors · Ben Zhang",
    "modificacions": "Sense canvis al GLSL; Clio hi afegeix l'embolcall comú (lib/altaveu/biblioteca/glsl.ts) i converteix els uniforms int/bool/vectors."
  },
  "fotosensibilitat": {
    "risc": "baix",
    "motiu": "Un sol flaix blanc gran.",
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
