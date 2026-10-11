/** Extensions de l'edició del paquet P2 (vegeu lib/altaveu/extensions.ts). Claus: `p2.<nom>`. */

import { z } from "zod";
import type { DefExtensio } from "../extensions";

export const EXTENSIONS_P2: DefExtensio[] = [
  /**
   * B9: dades de màscara que no són al model, per id de màscara del clip
   * (expansió de la vora en px de referència, −200..200; lib/altaveu/color/mascares.ts).
   */
  {
    clau: "p2.mascares",
    ambit: "clip",
    esquema: z.record(z.string().regex(/^[A-Za-z0-9_-]{1,64}$/), z.object({ expansio: z.number().finite().min(-200).max(200).optional() })).refine((x) => Object.keys(x).length <= 10, { message: "Massa màscares" }),
    afectaRender: true,
  },
];
