/**
 * Biblioteca d'Altaveu — «Zoom oníric» (gl-transitions: DreamyZoom).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: Zeh Fernando (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltSomniZoom: EntradaBiblioteca = {
  "id": "somni-zoom",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Zoom oníric",
  "descripcio": "Zoom i gir amb una lluentor suau al mig.",
  "categoria": "distorsio",
  "etiquetes": [
    "zoom",
    "somni",
    "gir",
    "apropa",
    "lluentor"
  ],
  "glsl": "// Author: Zeh Fernando\n// License: MIT\n// Description: Zooms and rotates into a bright flash, then out to the incoming image\n// Tags: zoom, rotate, flash\n\n// Definitions --------\n#define DEG2RAD 0.03926990816987241548078304229099 // 1/180*PI\n\n\n// Transition parameters --------\n\n// In degrees\nuniform float rotation; // = 6\n\n// Multiplier\nuniform float scale; // = 1.2\n\n\n// The code proper --------\n\nvec4 transition(vec2 uv) {\n  // Massage parameters\n  float phase = progress < 0.5 ? progress * 2.0 : (progress - 0.5) * 2.0;\n  float angleOffset = progress < 0.5 ? mix(0.0, rotation * DEG2RAD, phase) : mix(-rotation * DEG2RAD, 0.0, phase);\n  float newScale = progress < 0.5 ? mix(1.0, scale, phase) : mix(scale, 1.0, phase);\n  \n  vec2 center = vec2(0, 0);\n\n  // Calculate the source point\n  vec2 assumedCenter = vec2(0.5, 0.5);\n  vec2 p = (uv.xy - vec2(0.5, 0.5)) / newScale * vec2(ratio, 1.0);\n\n  // This can probably be optimized (with distance())\n  float angle = atan(p.y, p.x) + angleOffset;\n  float dist = distance(center, p);\n  p.x = cos(angle) * dist / ratio + 0.5;\n  p.y = sin(angle) * dist + 0.5;\n  vec4 c = progress < 0.5 ? getFromColor(p) : getToColor(p);\n\n  // Finally, apply the color\n  return c + (progress < 0.5 ? mix(0.0, 1.0, phase) : mix(1.0, 0.0, phase));\n}\n",
  "convencio": "gl-transitions",
  "uniforms": [
    {
      "id": "rotation",
      "nom": "Gir",
      "tipus": "numero",
      "min": 0,
      "max": 20,
      "pas": 0.5,
      "animable": false,
      "unitat": "°",
      "defecte": 6
    },
    {
      "id": "scale",
      "nom": "Escala",
      "tipus": "numero",
      "min": 1,
      "max": 3,
      "pas": 0.05,
      "animable": false,
      "unitat": "×",
      "defecte": 1.2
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
    "autor": "Zeh Fernando",
    "url": "https://gl-transitions.com/editor/DreamyZoom",
    "font": "gl-transitions@1.74.0/transitions/DreamyZoom.glsl",
    "copyright": "Copyright (c) 2017-present gl-transitions contributors · Zeh Fernando",
    "modificacions": "Sense canvis al GLSL; Clio hi afegeix l'embolcall comú (lib/altaveu/biblioteca/glsl.ts) i converteix els uniforms int/bool/vectors."
  },
  "fotosensibilitat": {
    "risc": "baix",
    "motiu": "Un sol flaix gran al mig de la transició.",
    "analisi": {
      "flaixosPerSegon": 1,
      "areaMax": 1,
      "versio": "clio-flaixos-1"
    }
  },
  "fidelitat": "exacta",
  "cost": 2,
  "fase": "mvp"
};
