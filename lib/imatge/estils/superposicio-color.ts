/** Estil de capa «Superposició de color» (F4.7): pinta la forma de la capa amb un color. Exemple real del registre d'estils. */
import type { EstilCapaDef } from "../registre/tipus";
import { imatgeF32 } from "../registre/tipus";

export const ESTIL_SUPERPOSICIO_COLOR: EstilCapaDef = {
  id: "superposicio-color",
  nom: "Superposició de color",
  posicio: "sobre",
  params: [{ id: "color", nom: "Color", tipus: "color", defecte: { r: 1, g: 0, b: 0, a: 1 } }],
  glsl: "vec4 c = mostraCapa(p); return vec4(u_color.rgb, c.a * u_color.a);",
  cpu: (capa, p) => {
    const c = p.color as { r: number; g: number; b: number; a?: number };
    const out = imatgeF32(capa.amplada, capa.alcada);
    for (let i = 0; i < out.dades.length; i += 4) {
      out.dades[i] = c.r;
      out.dades[i + 1] = c.g;
      out.dades[i + 2] = c.b;
      out.dades[i + 3] = capa.dades[i + 3] * (c.a ?? 1);
    }
    return out;
  },
  marge: () => 0,
  mostres: [
    {
      nom: "conserva l'alfa de la capa",
      entrada: imatgeF32(2, 1, new Float32Array([0.2, 0.3, 0.4, 1, 0.9, 0.9, 0.9, 0.5])),
      params: { color: { r: 0, g: 0, b: 1, a: 1 } },
      esperat: imatgeF32(2, 1, new Float32Array([0, 0, 1, 1, 0, 0, 1, 0.5])),
    },
  ],
};
