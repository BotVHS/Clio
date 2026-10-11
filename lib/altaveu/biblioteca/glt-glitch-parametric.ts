/**
 * Biblioteca d'Altaveu — «Glitch paramètric» (gl-transitions: parametric_glitch).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: Yoni Maltsman @friendlyspinach (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltGlitchParametric: EntradaBiblioteca = {
  "id": "glitch-parametric",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Glitch paramètric",
  "descripcio": "Glitch amb amplitud ajustable en cada eix.",
  "categoria": "retro",
  "etiquetes": [
    "glitch",
    "error",
    "digital",
    "interferència"
  ],
  "glsl": "// Author: Yoni Maltsman @friendlyspinach\n// License: MIT\n// Description: A crossfade with glitchy horizontal bands and color shifts\n// Tags: glitch, blend\n\n\n\n// @param Horizontal amplitude of the glitch\nuniform float ampx; // =1.0\n// @param Vertical amplitude of the glitch\nuniform float ampy; //=1.0\n\nvec4 transition (vec2 uv) {\n  vec4 from = getFromColor(uv);\n  vec4 to = getToColor(uv);\n  float r = from.r;\n  float g = from.g;\n  float b = from.b;\n  float sphere = r*r + g*g + b*b - 1.0; //3 to 1\n  float spiralX = cos(sphere - uv.x/(progress + .01));\n  float spiralY = sin(sphere - uv.y/(progress+.01));\n  vec2 st = uv;\n  st.x = fract(ampx*st.x*spiralX); //1 to 2\n  st.y = fract(ampy*st.y*spiralY);\n  vec2 diff = uv - st;\n  from = getFromColor(uv + progress*diff);\n  return mix(from, to, progress);\n}\n",
  "convencio": "gl-transitions",
  "uniforms": [
    {
      "id": "ampx",
      "nom": "Amplitud horitzontal",
      "tipus": "numero",
      "min": 0,
      "max": 3,
      "pas": 0.05,
      "animable": false,
      "defecte": 1
    },
    {
      "id": "ampy",
      "nom": "Amplitud vertical",
      "tipus": "numero",
      "min": 0,
      "max": 3,
      "pas": 0.05,
      "animable": false,
      "defecte": 1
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
    "autor": "Yoni Maltsman @friendlyspinach",
    "url": "https://gl-transitions.com/editor/parametric_glitch",
    "font": "gl-transitions@1.74.0/transitions/parametric_glitch.glsl",
    "copyright": "Copyright (c) 2017-present gl-transitions contributors · Yoni Maltsman @friendlyspinach",
    "modificacions": "Sense canvis al GLSL; Clio hi afegeix l'embolcall comú (lib/altaveu/biblioteca/glsl.ts) i converteix els uniforms int/bool/vectors."
  },
  "fotosensibilitat": {
    "risc": "baix",
    "motiu": "Patró de contrast alt que parpelleja.",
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
