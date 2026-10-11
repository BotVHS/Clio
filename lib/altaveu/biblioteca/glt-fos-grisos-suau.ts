/**
 * Biblioteca d'Altaveu — «Fos per grisos» (gl-transitions: fadegrayscale).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: gre (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltFosGrisosSuau: EntradaBiblioteca = {
  "id": "fos-grisos-suau",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Fos per grisos",
  "descripcio": "Les imatges perden el color, es fonen i el recuperen.",
  "categoria": "color",
  "etiquetes": [
    "gris",
    "blanc i negre",
    "fos",
    "desatura"
  ],
  "glsl": "// Author: gre\n// License: MIT\n// Description: A crossfade through grayscale\n// Tags: fade, grayscale, color\n\n// @range(0, 1) How long the grayscale phase lasts\nuniform float intensity; // = 0.3; // if 0.0, the image directly turn grayscale, if 0.9, the grayscale transition phase is very important\n \nvec3 grayscale (vec3 color) {\n  return vec3(0.2126*color.r + 0.7152*color.g + 0.0722*color.b);\n}\n \nvec4 transition (vec2 uv) {\n  vec4 fc = getFromColor(uv);\n  vec4 tc = getToColor(uv);\n  return mix(\n    mix(vec4(grayscale(fc.rgb), 1.0), fc, smoothstep(1.0-intensity, 0.0, progress)),\n    mix(vec4(grayscale(tc.rgb), 1.0), tc, smoothstep(    intensity, 1.0, progress)),\n    progress);\n}\n",
  "convencio": "gl-transitions",
  "uniforms": [
    {
      "id": "intensity",
      "nom": "Intensitat",
      "tipus": "numero",
      "min": 0,
      "max": 0.95,
      "pas": 0.01,
      "animable": false,
      "defecte": 0.3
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
    "url": "https://gl-transitions.com/editor/fadegrayscale",
    "font": "gl-transitions@1.74.0/transitions/fadegrayscale.glsl",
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
