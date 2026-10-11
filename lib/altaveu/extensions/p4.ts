/** Extensions de l'edició del paquet P4 (vegeu lib/altaveu/extensions.ts). Claus: `p4.<nom>`. */

import { z } from "zod";
import type { DefExtensio } from "../extensions";

export const EXTENSIONS_P4: DefExtensio[] = [
  // D7: fosos creuats d'àudio als talls de la pista PRINCIPAL (s; 0 = cap). Expansor «fosos-creuats».
  { clau: "p4.fosCreuat", ambit: "pista", esquema: z.number().min(0).max(2), afectaRender: true },
];
