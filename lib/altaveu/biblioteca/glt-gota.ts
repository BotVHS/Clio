/**
 * Biblioteca d'Altaveu — «Gota d'aigua» (gl-transitions: WaterDrop).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: Paweł Płóciennik (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltGota: EntradaBiblioteca = {
  "id": "gota",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Gota d'aigua",
  "descripcio": "Una gota cau al centre i l'ona revela la imatge nova.",
  "categoria": "distorsio",
  "etiquetes": [
    "gota",
    "aigua",
    "ona",
    "cercle"
  ],
  "glsl": "// Author: Paweł Płóciennik\n// License: MIT\n// Description: Ripples spread from the center like a drop falling into water, crossfading to the incoming image\n// Tags: ripple, water, blend\n// @param Frequency of the ripples\nuniform float amplitude; // = 30\n// @param Speed of the ripples\nuniform float speed; // = 30\n\nvec4 transition(vec2 p) {\n  vec2 dir = p - vec2(.5);\n  float dist = length(dir);\n\n  if (dist > progress) {\n    return mix(getFromColor( p), getToColor( p), progress);\n  } else {\n    vec2 offset = dir * sin(dist * amplitude - progress * speed);\n    return mix(getFromColor( p + offset), getToColor( p), progress);\n  }\n}\n",
  "convencio": "gl-transitions",
  "uniforms": [
    {
      "id": "amplitude",
      "nom": "Amplitud",
      "tipus": "numero",
      "min": 0,
      "max": 100,
      "pas": 1,
      "animable": false,
      "defecte": 30
    },
    {
      "id": "speed",
      "nom": "Velocitat",
      "tipus": "numero",
      "min": 0,
      "max": 100,
      "pas": 1,
      "animable": false,
      "defecte": 30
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
    "autor": "Paweł Płóciennik",
    "url": "https://gl-transitions.com/editor/WaterDrop",
    "font": "gl-transitions@1.74.0/transitions/WaterDrop.glsl",
    "copyright": "Copyright (c) 2017-present gl-transitions contributors · Paweł Płóciennik",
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
