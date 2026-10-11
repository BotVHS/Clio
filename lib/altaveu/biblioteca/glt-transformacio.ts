/**
 * Biblioteca d'Altaveu — «Transformació» (gl-transitions: morph).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: paniq (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltTransformacio: EntradaBiblioteca = {
  "id": "transformacio",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Transformació",
  "descripcio": "Les formes d'una imatge es deformen cap a les de l'altra.",
  "categoria": "distorsio",
  "etiquetes": [
    "morf",
    "metamorfosi",
    "transforma",
    "fusió"
  ],
  "glsl": "// Author: paniq\n// License: MIT\n// Description: A crossfade in which each image is displaced by the other's colors, like a morph\n// Tags: morph, distort, blend\n// @param Strength of the displacement\nuniform float strength; // = 0.1\n\nvec4 transition(vec2 p) {\n  vec4 ca = getFromColor(p);\n  vec4 cb = getToColor(p);\n  \n  vec2 oa = (((ca.rg+ca.b)*0.5)*2.0-1.0);\n  vec2 ob = (((cb.rg+cb.b)*0.5)*2.0-1.0);\n  vec2 oc = mix(oa,ob,0.5)*strength;\n  \n  float w0 = progress;\n  float w1 = 1.0-w0;\n  return mix(getFromColor(p+oc*w0), getToColor(p-oc*w1), progress);\n}\n",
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
      "defecte": 0.1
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
    "autor": "paniq",
    "url": "https://gl-transitions.com/editor/morph",
    "font": "gl-transitions@1.74.0/transitions/morph.glsl",
    "copyright": "Copyright (c) 2017-present gl-transitions contributors · paniq",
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
