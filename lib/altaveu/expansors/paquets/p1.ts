/** Expansors del paquet P1 (vegeu ../tipus.ts). Només el paquet P1 edita aquest fitxer. */

import type { Expansor } from "../tipus";
import { expansorMarcaTalls } from "../marca-talls";
import { expansorMulticam } from "../multicam";

export const EXPANSORS_P1: Expansor[] = [expansorMulticam, expansorMarcaTalls];
