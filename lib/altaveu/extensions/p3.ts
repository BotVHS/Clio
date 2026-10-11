/** Extensions de l'edició del paquet P3 (vegeu lib/altaveu/extensions.ts). Claus: `p3.<nom>`. */

import { z } from "zod";
import type { DefExtensio } from "../extensions";

const finit = z.number().finite();
const id = z.string().min(1).max(64);
const vec = z.tuple([finit.min(-4).max(4), finit.min(-4).max(4)]);

export const EXTENSIONS_P3: DefExtensio[] = [
  {
    // C7: nanses del camí de moviment per node (temps relatiu del fotograma clau)
    clau: "p3.nanses",
    ambit: "clip",
    esquema: z.array(z.object({ t: finit.min(0).max(24 * 3600), ent: vec.nullable().optional(), sor: vec.nullable().optional() })).max(200),
    afectaRender: true,
  },
  {
    // C5: vincle a un seguiment per als clips sense el camp `seguiment` del model (text, adhesiu…)
    clau: "p3.seguiment",
    ambit: "clip",
    esquema: z.object({ seguimentId: id, dx: finit.min(-2).max(2), dy: finit.min(-2).max(2), escala: z.boolean().optional() }),
    afectaRender: true,
  },
  {
    // C5: màscares (difuminat, pixelat…) que segueixen un punt
    clau: "p3.seguiment-mascares",
    ambit: "clip",
    esquema: z.array(z.object({ mascaraId: id, seguimentId: id, dx: finit.min(-2).max(2), dy: finit.min(-2).max(2) })).max(20),
    afectaRender: true,
  },
];
