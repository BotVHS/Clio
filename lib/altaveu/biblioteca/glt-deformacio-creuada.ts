/**
 * Biblioteca d'Altaveu — «Deformació creuada» (gl-transitions: crosswarp).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: Eke Péter <peterekepeter@gmail.com> (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltDeformacioCreuada: EntradaBiblioteca = {
  "id": "deformacio-creuada",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Deformació creuada",
  "descripcio": "La imatge s'estira lateralment fins a convertir-se en la següent.",
  "categoria": "distorsio",
  "etiquetes": [
    "deforma",
    "estira",
    "warp",
    "creuat"
  ],
  "glsl": "// Author: Eke Péter <peterekepeter@gmail.com>\n// License: MIT\n// Description: The outgoing image zooms in while the incoming one zooms out into place, sweeping from right to left\n// Tags: warp, zoom, horizontal\nvec4 transition(vec2 p) {\n  float x = progress;\n  x=smoothstep(.0,1.0,(x*2.0+p.x-1.0));\n  return mix(getFromColor((p-.5)*(1.-x)+.5), getToColor((p-.5)*x+.5), x);\n}\n",
  "convencio": "gl-transitions",
  "uniforms": [],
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
    "autor": "Eke Péter <peterekepeter@gmail.com>",
    "url": "https://gl-transitions.com/editor/crosswarp",
    "font": "gl-transitions@1.74.0/transitions/crosswarp.glsl",
    "copyright": "Copyright (c) 2017-present gl-transitions contributors · Eke Péter <peterekepeter@gmail.com>",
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
