/** Extensions de l'edició del paquet P5 (vegeu lib/altaveu/extensions.ts). Claus: `p5.<nom>`. */

import { z } from "zod";
import { EXT_TIPOGRAFIA, tipografiaSchema } from "../capes/text-ric";
import type { DefExtensio } from "../extensions";

/** E4: valors actuals dels camps de plantilla (campId → valor); l'expansor «camps» els aplica */
export const EXT_VALORS_CAMPS = "p5.valors-camps";
export const valorsCampsSchema = z.record(z.string().regex(/^[A-Za-z0-9_-]{1,64}$/), z.union([z.string().max(2000), z.number().finite(), z.boolean(), z.null()]));

/** E12: plantilla de projecte d'on surt l'edició (informatiu) */
export const EXT_PLANTILLA = "p5.plantilla";
export const plantillaOrigenSchema = z.object({ id: z.string().min(1).max(80), nom: z.string().max(120) });

export const EXTENSIONS_P5: DefExtensio[] = [
  { clau: EXT_TIPOGRAFIA, ambit: "clip", esquema: tipografiaSchema, afectaRender: true },
  { clau: EXT_VALORS_CAMPS, ambit: "edicio", esquema: valorsCampsSchema, afectaRender: true },
  { clau: EXT_PLANTILLA, ambit: "edicio", esquema: plantillaOrigenSchema, afectaRender: false },
];
