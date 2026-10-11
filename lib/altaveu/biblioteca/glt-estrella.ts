/**
 * Biblioteca d'Altaveu — «Estrella» (gl-transitions: StarWipe).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: Ben Lucas (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltEstrella: EntradaBiblioteca = {
  "id": "estrella",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Estrella",
  "descripcio": "Una estrella que creix revela la imatge nova.",
  "categoria": "forma",
  "etiquetes": [
    "estrella",
    "forma",
    "cortina"
  ],
  "glsl": "// Author: Ben Lucas\n// License: MIT\n// Description: A growing star reveals the incoming image\n// Tags: wipe, shape, star\n#define PI 3.141592653589793\n#define STAR_ANGLE 1.2566370614359172\n\n// @param Thickness of the star's border\nuniform float border_thickness;// = 0.01\nuniform float star_rotation;// = 0.75\n// @color Color of the star's border\nuniform vec4 border_color; // = vec4(1.0)\n// @param Center of the star\nuniform vec2 star_center;// = vec2(0.5)\n\nvec2 rotate(vec2 v, float theta) {\n    float cosTheta = cos(theta);\n    float sinTheta = sin(theta);\n\n    return vec2(\n        cosTheta * v.x - sinTheta * v.y,\n        sinTheta * v.x + cosTheta * v.y\n    );\n}\n\nbool inStar(vec2 uv, vec2 center, float radius){\n  vec2 uv_centered = uv - center;\n  uv_centered = rotate(uv_centered, star_rotation * STAR_ANGLE);\n  float theta = atan(uv_centered.y, uv_centered.x) + PI;\n\n  vec2 uv_rotated = rotate(uv_centered, -STAR_ANGLE * (floor(theta / STAR_ANGLE) + 0.5));\n\n  float slope = 0.3;\n  if(uv_rotated.y > 0.0){\n      return (radius + uv_rotated.x * slope > uv_rotated.y);\n  } else {\n     return (-radius - uv_rotated.x * slope < uv_rotated.y);\n  }\n}\n\nvec4 transition (vec2 uv) {\n  float progressScaled = (2.0 * border_thickness + 1.0) * progress - border_thickness;\n  if(inStar(uv, star_center, progressScaled)){\n    return getToColor(uv);\n  } else if(inStar(uv, star_center, progressScaled+border_thickness)){\n    return border_color;\n  } else {\n    return getFromColor(uv);\n  }\n}\n",
  "convencio": "gl-transitions",
  "uniforms": [
    {
      "id": "border_thickness",
      "nom": "Gruix de la vora",
      "tipus": "numero",
      "min": 0,
      "max": 0.1,
      "pas": 0.005,
      "animable": false,
      "defecte": 0.01
    },
    {
      "id": "star_rotation",
      "nom": "Gir de l'estrella",
      "tipus": "numero",
      "min": 0,
      "max": 2,
      "pas": 0.01,
      "animable": false,
      "defecte": 0.75
    },
    {
      "id": "border_color",
      "nom": "Color de la vora",
      "tipus": "color",
      "defecte": "#ffffff"
    }
  ],
  "constants": {
    "star_center": "vec2(0.5, 0.5)"
  },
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
    "autor": "Ben Lucas",
    "url": "https://gl-transitions.com/editor/StarWipe",
    "font": "gl-transitions@1.74.0/transitions/StarWipe.glsl",
    "copyright": "Copyright (c) 2017-present gl-transitions contributors · Ben Lucas",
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
