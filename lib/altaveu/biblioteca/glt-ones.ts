/**
 * Biblioteca d'Altaveu — «Ones» (gl-transitions: ripple).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: gre (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltOnes: EntradaBiblioteca = {
  "id": "ones",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Ones",
  "descripcio": "Ones concèntriques com quan cau una pedra a l'aigua.",
  "categoria": "distorsio",
  "etiquetes": [
    "ones",
    "aigua",
    "ondulació",
    "estany",
    "onada"
  ],
  "glsl": "// Author: gre\n// License: MIT\n// Description: Ripples spread from the center while crossfading\n// Tags: ripple, wave, blend\n// @param Frequency of the ripples\nuniform float amplitude; // = 100.0\n// @param Speed of the ripples\nuniform float speed; // = 50.0\n\nvec4 transition (vec2 uv) {\n  vec2 dir = uv - vec2(.5);\n  float dist = length(dir);\n  vec2 offset = dir * (sin(progress * dist * amplitude - progress * speed) + .5) / 30. * progress;\n  return mix(\n    getFromColor(uv + offset),\n    getToColor(uv),\n    smoothstep(0.2, 1.0, progress)\n  );\n}\n",
  "convencio": "gl-transitions",
  "uniforms": [
    {
      "id": "amplitude",
      "nom": "Amplitud",
      "tipus": "numero",
      "min": 0,
      "max": 300,
      "pas": 1,
      "animable": false,
      "defecte": 100
    },
    {
      "id": "speed",
      "nom": "Velocitat",
      "tipus": "numero",
      "min": 0,
      "max": 200,
      "pas": 1,
      "animable": false,
      "defecte": 50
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
    "url": "https://gl-transitions.com/editor/ripple",
    "font": "gl-transitions@1.74.0/transitions/ripple.glsl",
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
