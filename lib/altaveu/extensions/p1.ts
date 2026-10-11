/** Extensions de l'edició del paquet P1 (vegeu lib/altaveu/extensions.ts). Claus: `p1.<nom>`. */

import { z } from "zod";
import type { DefExtensio } from "../extensions";

export const EXTENSIONS_P1: DefExtensio[] = [
  /** A3: llista de crosses del projecte (si no n'hi ha, la per defecte de lib/altaveu/text/crosses.ts) */
  { clau: "p1.crosses", ambit: "edicio", esquema: z.array(z.string().min(1).max(40)).max(100), afectaRender: false },
  /**
   * A8: còpia de `transparencia.marcaTalls` perquè entri a la clau de render
   * (clauRender no inclou `transparencia`); l'escriu `posaTransparencia`.
   */
  { clau: "p1.marca-talls", ambit: "edicio", esquema: z.literal(true), afectaRender: true },
];
