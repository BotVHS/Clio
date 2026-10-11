/**
 * Biblioteca d'Altaveu — «Ona de rajoles» (gl-transitions: TilesWave).
 * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà
 * (canvia la taula de l'script i torna'l a executar).
 * Llicència: MIT · Autoria: numb3r23 (avís complet a public/altaveu/biblioteca/LICENSES.txt).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const gltRajolesOna: EntradaBiblioteca = {
  "id": "rajoles-ona",
  "origen": "biblioteca",
  "tipus": "transicio",
  "nom": "Ona de rajoles",
  "descripcio": "Rajoles que giren en ona d'un costat a l'altre.",
  "categoria": "forma",
  "etiquetes": [
    "rajoles",
    "ona",
    "quadres",
    "onada"
  ],
  "glsl": "// Author: numb3r23\n// License: MIT\n// Description: The incoming image is revealed tile by tile in a diagonal wave\n// Tags: tiles, wave, wipe\n// Ported from https://gist.github.com/numb3r23/169781bb76f310e2bfde\n\n// @param Number of tiles (columns, rows)\nuniform ivec2 tileCount; // = ivec2(8, 8)\nuniform bool flipX; // = true\nuniform bool flipY; // = false\n\nvec4 transition(vec2 uv) {\n  vec2 tileSize = 1.0 / vec2(tileCount);\n  vec2 posInTile = fract(uv * vec2(tileCount));\n  vec2 tileNum = floor(uv * vec2(tileCount));\n  float countTiles = float(tileCount.x * tileCount.y);\n\n  // Diagonal wave from bottom-left to top-right\n  float offset = (tileNum.y + tileNum.x * float(tileCount.y)) / countTiles;\n  float timeOffset = clamp((progress - offset) * countTiles, 0.0, 0.5);\n  float sinTime = 1.0 - abs(cos(fract(timeOffset) * 3.1415926));\n\n  vec2 texC = posInTile;\n\n  if (sinTime <= 0.5) {\n    if (flipX) {\n      if (texC.x < sinTime || texC.x > 1.0 - sinTime)\n        return getFromColor(uv);\n      texC.x = texC.x < 0.5\n        ? (texC.x - sinTime) * 0.5 / (0.5 - sinTime)\n        : (texC.x - 0.5) * 0.5 / (0.5 - sinTime) + 0.5;\n    }\n    if (flipY) {\n      if (texC.y < sinTime || texC.y > 1.0 - sinTime)\n        return getFromColor(uv);\n      texC.y = texC.y < 0.5\n        ? (texC.y - sinTime) * 0.5 / (0.5 - sinTime)\n        : (texC.y - 0.5) * 0.5 / (0.5 - sinTime) + 0.5;\n    }\n    vec2 globalUV = tileNum * tileSize + texC * tileSize;\n    return getFromColor(globalUV);\n  } else {\n    if (flipX) {\n      if (texC.x > sinTime || texC.x < 1.0 - sinTime)\n        return getToColor(uv);\n      texC.x = texC.x < 0.5\n        ? (texC.x - sinTime) * 0.5 / (0.5 - sinTime)\n        : (texC.x - 0.5) * 0.5 / (0.5 - sinTime) + 0.5;\n      texC.x = 1.0 - texC.x;\n    }\n    if (flipY) {\n      if (texC.y > sinTime || texC.y < 1.0 - sinTime)\n        return getToColor(uv);\n      texC.y = texC.y < 0.5\n        ? (texC.y - sinTime) * 0.5 / (0.5 - sinTime)\n        : (texC.y - 0.5) * 0.5 / (0.5 - sinTime) + 0.5;\n      texC.y = 1.0 - texC.y;\n    }\n    vec2 globalUV = tileNum * tileSize + texC * tileSize;\n    return getToColor(globalUV);\n  }\n}\n",
  "convencio": "gl-transitions",
  "uniforms": [
    {
      "id": "flipX",
      "nom": "Gira en horitzontal",
      "tipus": "booleà",
      "defecte": true
    },
    {
      "id": "flipY",
      "nom": "Gira en vertical",
      "tipus": "booleà",
      "defecte": false
    }
  ],
  "constants": {
    "tileCount": "ivec2(8, 8)"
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
    "autor": "numb3r23",
    "url": "https://gl-transitions.com/editor/TilesWave",
    "font": "gl-transitions@1.74.0/transitions/TilesWave.glsl",
    "copyright": "Copyright (c) 2017-present gl-transitions contributors · numb3r23",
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
