/**
 * Exemple d'entrada de biblioteca (contracte v3): un fos lineal escrit amb la
 * convenció de gl-transitions, amb el port a expressió d'xfade perquè el
 * render no necessiti el camí per píxel. Obra pròpia (MIT, Clio).
 * Serveix de plantilla per a les entrades importades de gl-transitions: copia
 * el GLSL original sense canvis, omple `llicencia` i `autoria` amb les dades
 * del fitxer original i marca `fotosensibilitat`.
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";

export const fosLinealExemple: EntradaBiblioteca = {
  id: "fos-lineal-exemple",
  origen: "biblioteca",
  tipus: "transicio",
  nom: "Fos lineal (exemple de biblioteca)",
  categoria: "fos",
  convencio: "gl-transitions",
  glsl: `
uniform float intensitat; // = 1.0
vec4 transition(vec2 uv) {
  return mix(getFromColor(uv), getToColor(uv), clamp(progress * intensitat, 0.0, 1.0));
}`,
  uniforms: [{ id: "intensitat", nom: "Intensitat", tipus: "numero", min: 1, max: 4, pas: 0.1, defecte: 1 }],
  duradaDefecte: 0.5,
  duradaMin: 0.1,
  duradaMax: 2,
  audio: "acrossfade",
  render: ["xfade-custom"],
  // P = progrés de l'escena (0→1); amb intensitat 1 (els paràmetres no arriben a l'expressió: P6 decidirà com)
  xfadeExpr: "A*(1-P)+B*P",
  llicencia: { spdx: "MIT", url: "https://opensource.org/license/mit" },
  autoria: { autor: "Clio" },
  fotosensibilitat: { risc: "cap" },
  cost: 1,
  fase: "3",
};
