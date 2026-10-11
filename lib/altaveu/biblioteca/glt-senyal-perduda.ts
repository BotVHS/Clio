/**
 * Biblioteca d'Altaveu — «Senyal perduda» (gl-transitions: old_tv_lost_signal).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: mernking (gitlab.com/Godswork) (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltSenyalPerduda: EntradaBiblioteca = {
  "id": "senyal-perduda",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Senyal perduda",
  "descripcio": "Televisor antic que perd la senyal i la recupera.",
  "categoria": "retro",
  "etiquetes": [
    "tele",
    "televisió",
    "senyal",
    "soroll",
    "estàtica",
    "antic"
  ],
  "glsl": "// Author: mernking (gitlab.com/Godswork)\n// License: MIT\n// Description: A crossfade with drifting tracking lines and tearing, like a TV losing its signal\n// Tags: retro, glitch, scanlines\n\nfloat hash(vec2 p) {\n    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);\n}\n\nvec4 transition(vec2 uv) {\n\n    float p = progress;\n    float strength = sin(p * 3.14159265);\n\n    vec2 tv = uv;\n\n    vec4 fromColor = getFromColor(tv);\n    vec4 toColor   = getToColor(tv);\n\n    vec4 color = mix(fromColor, toColor, p);\n\n    // horizontal tracking lines (key effect)\n    float lineY = floor(tv.y * 120.0);\n\n    float noise = hash(vec2(lineY, p * 20.0));\n\n    float line = step(0.92, noise);\n\n    // make lines drift during transition\n    float drift =\n        sin(tv.y * 30.0 + p * 10.0)\n        * 0.02\n        * strength;\n\n    vec4 shiftedFrom = getFromColor(tv + vec2(drift, 0.0));\n    vec4 shiftedTo   = getToColor(tv + vec2(drift, 0.0));\n\n    vec4 lineColor = mix(shiftedFrom, shiftedTo, p);\n\n    // apply tearing only on selected scanlines\n    color = mix(color, lineColor, line * strength);\n\n    // mild scanline darkening (CRT feel)\n    float scan =\n        sin(tv.y * 900.0) * 0.03;\n\n    color.rgb -= scan * strength;\n\n    return color;\n}\n",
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
    "autor": "mernking (gitlab.com/Godswork)",
    "url": "https://gl-transitions.com/editor/old_tv_lost_signal",
    "font": "gl-transitions@1.74.0/transitions/old_tv_lost_signal.glsl",
    "copyright": "Copyright (c) 2017-present gl-transitions contributors · mernking (gitlab.com/Godswork)",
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
