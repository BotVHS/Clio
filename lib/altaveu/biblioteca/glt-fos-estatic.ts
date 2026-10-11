/**
 * Biblioteca d'Altaveu — «Fos estàtic» (gl-transitions: StaticFade).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: Ben Lucas (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltFosEstatic: EntradaBiblioteca = {
  "id": "fos-estatic",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Fos estàtic",
  "descripcio": "Fos a través de soroll de televisió.",
  "categoria": "retro",
  "etiquetes": [
    "estàtica",
    "soroll",
    "neu",
    "tele"
  ],
  "glsl": "// Author: Ben Lucas\n// License: MIT\n// Description: Cuts to the incoming image halfway, hidden behind a burst of TV static\n// Tags: static, noise, retro\n\nuniform float n_noise_pixels ; // = 200.0\nuniform float static_luminosity ; // = 0.8\n\nfloat rnd (vec2 st) {\n    return fract(sin(dot(st.xy,\n                         vec2(10.5302340293,70.23492931)))*\n        12345.5453123);\n}\n\nvec4 staticNoise (vec2 st, float offset, float luminosity) {\n  float staticR = luminosity * rnd(st * vec2(offset * 2.0, offset * 3.0));\n  float staticG = luminosity * rnd(st * vec2(offset * 3.0, offset * 5.0));\n  float staticB = luminosity * rnd(st * vec2(offset * 5.0, offset * 7.0));\n  return vec4(staticR, staticG, staticB, 1.0);\n}\n\nfloat staticIntensity(float t)\n{\n  float transitionProgress = abs(2.0*(t-0.5));\n  float transformedThreshold =1.2*(1.0 - transitionProgress)-0.1;\n  return min(1.0, transformedThreshold);\n}\n  \nvec4 transition (vec2 uv) {\n\n  float baseMix = step(0.5, progress);\n  vec4 transitionMix = mix(\n    getFromColor(uv),\n    getToColor(uv),\n    baseMix\n  );\n  \n  vec2 uvStatic = floor(uv * n_noise_pixels)/n_noise_pixels;\n  \n  vec4 staticColor = staticNoise(uvStatic, progress, static_luminosity);\n\n  float staticThresh = staticIntensity(progress);\n  float staticMix = step(rnd(uvStatic), staticThresh);\n\n  return mix(transitionMix, staticColor, staticMix);\n}\n",
  "convencio": "gl-transitions",
  "uniforms": [
    {
      "id": "n_noise_pixels",
      "nom": "Gra del soroll",
      "tipus": "numero",
      "min": 20,
      "max": 600,
      "pas": 10,
      "animable": false,
      "defecte": 200
    },
    {
      "id": "static_luminosity",
      "nom": "Lluminositat",
      "tipus": "numero",
      "min": 0,
      "max": 1,
      "pas": 0.01,
      "animable": false,
      "defecte": 0.8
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
    "autor": "Ben Lucas",
    "url": "https://gl-transitions.com/editor/StaticFade",
    "font": "gl-transitions@1.74.0/transitions/StaticFade.glsl",
    "copyright": "Copyright (c) 2017-present gl-transitions contributors · Ben Lucas",
    "modificacions": "Sense canvis al GLSL; Clio hi afegeix l'embolcall comú (lib/altaveu/biblioteca/glsl.ts) i converteix els uniforms int/bool/vectors."
  },
  "fotosensibilitat": {
    "risc": "baix",
    "motiu": "Soroll de contrast alt breu.",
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
