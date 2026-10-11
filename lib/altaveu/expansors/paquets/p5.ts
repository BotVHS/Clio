/** Expansors del paquet P5 (vegeu ../tipus.ts). Només el paquet P5 edita aquest fitxer. */

import type { Expansor } from "../tipus";
import { expansorCamps } from "../camps";
import { expansorMarca } from "../marca";
import { expansorTextRic } from "../text-ric";

export const EXPANSORS_P5: Expansor[] = [expansorCamps, expansorMarca, expansorTextRic];
