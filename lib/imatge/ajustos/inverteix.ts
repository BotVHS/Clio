/** Ajust «Inverteix» (F3.4): c.rgb = 1 − c.rgb, l'alfa no canvia. Exemple real del registre d'ajustos. */
import type { AjustDef } from "../registre/tipus";
import { imatgeF32 } from "../registre/tipus";

export const AJUST_INVERTEIX: AjustDef = {
  id: "inverteix",
  nom: "Inverteix",
  icona: "Contrast",
  params: [],
  glsl: "return vec4(1.0 - c.rgb, c.a);",
  cpu: (px, n) => {
    for (let i = 0; i < n * 4; i += 4) {
      px[i] = 1 - px[i];
      px[i + 1] = 1 - px[i + 1];
      px[i + 2] = 1 - px[i + 2];
    }
  },
  mostres: [
    {
      nom: "dos píxels",
      entrada: imatgeF32(2, 1, new Float32Array([0, 0.25, 1, 1, 0.5, 0.5, 0.5, 0.2])),
      params: {},
      esperat: imatgeF32(2, 1, new Float32Array([1, 0.75, 0, 1, 0.5, 0.5, 0.5, 0.2])),
    },
  ],
};
