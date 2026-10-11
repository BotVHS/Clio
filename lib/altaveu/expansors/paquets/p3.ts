/** Expansors del paquet P3 (vegeu ../tipus.ts). Només el paquet P3 edita aquest fitxer. */

import { expansorCami } from "../cami";
import { expansorSeguiment } from "../seguiment";
import type { Expansor } from "../tipus";

export const EXPANSORS_P3: Expansor[] = [expansorSeguiment, expansorCami];
