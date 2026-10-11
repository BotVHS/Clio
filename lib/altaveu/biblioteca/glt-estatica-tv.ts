/**
 * Biblioteca d'Altaveu — «Estàtica de televisió» (gl-transitions: TVStatic).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: Brandon Anzaldi (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltEstaticaTv: EntradaBiblioteca = {
  "id": "estatica-tv",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Estàtica de televisió",
  "descripcio": "Soroll de televisió entre les dues imatges.",
  "categoria": "retro",
  "etiquetes": [
    "estàtica",
    "soroll",
    "televisió",
    "neu",
    "interferència"
  ],
  "glsl": "// Author: Brandon Anzaldi\n// License: MIT\n// Description: Cuts to full-screen TV static, then to the incoming image\n// Tags: static, noise, retro\n// @param Part of the transition, at each end, that shows the images instead of static\nuniform float offset; // = 0.05\n\n// Pseudo-random noise function\n// http://byteblacksmith.com/improvements-to-the-canonical-one-liner-glsl-rand-for-opengl-es-2-0/\nhighp float noise(vec2 co)\n{\n    highp float a = 12.9898;\n    highp float b = 78.233;\n    highp float c = 43758.5453;\n    highp float dt= dot(co.xy * progress, vec2(a, b));\n    highp float sn= mod(dt,3.14);\n    return fract(sin(sn) * c);\n}\n\nvec4 transition(vec2 p) {\n  if (progress < offset) {\n    return getFromColor(p);\n  } else if (progress > (1.0 - offset)) {\n    return getToColor(p);\n  } else {\n    return vec4(vec3(noise(p)), 1.0);\n  }\n}\n",
  "convencio": "gl-transitions",
  "uniforms": [
    {
      "id": "offset",
      "nom": "Desplaçament",
      "tipus": "numero",
      "min": 0,
      "max": 0.5,
      "pas": 0.01,
      "animable": false,
      "defecte": 0.05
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
    "autor": "Brandon Anzaldi",
    "url": "https://gl-transitions.com/editor/TVStatic",
    "font": "gl-transitions@1.74.0/transitions/TVStatic.glsl",
    "copyright": "Copyright (c) 2017-present gl-transitions contributors · Brandon Anzaldi",
    "modificacions": "Sense canvis al GLSL; Clio hi afegeix l'embolcall comú (lib/altaveu/biblioteca/glsl.ts) i converteix els uniforms int/bool/vectors."
  },
  "fotosensibilitat": {
    "risc": "alt",
    "motiu": "Soroll de contrast alt que parpelleja ràpidament a tot el quadre.",
    "analisi": {
      "flaixosPerSegon": 0,
      "areaMax": 0,
      "versio": "clio-flaixos-1"
    }
  },
  "fidelitat": "soroll",
  "cost": 2,
  "fase": "mvp"
};
