/**
 * Altaveu v3 — registre d'expansors de l'edició (vegeu ./tipus.ts). Pur.
 * Aquest fitxer NO s'edita per afegir-ne: cada paquet els llista a ./paquets/p<N>.ts.
 */

import type { Edicio } from "../edicio";
import { EXPANSORS_P1 } from "./paquets/p1";
import { EXPANSORS_P2 } from "./paquets/p2";
import { EXPANSORS_P3 } from "./paquets/p3";
import { EXPANSORS_P4 } from "./paquets/p4";
import { EXPANSORS_P5 } from "./paquets/p5";
import { EXPANSORS_P6 } from "./paquets/p6";
import { EXPANSORS_P7 } from "./paquets/p7";
import type { CtxExpansor, Expansor } from "./tipus";

export type { CtxExpansor, Expansor } from "./tipus";
export { aplicaMarcaEdicio } from "./marca";

const EXPANSORS: Expansor[] = [...EXPANSORS_P1, ...EXPANSORS_P2, ...EXPANSORS_P3, ...EXPANSORS_P4, ...EXPANSORS_P5, ...EXPANSORS_P6, ...EXPANSORS_P7].sort((a, b) => a.ordre - b.ordre);

/** Edició efectiva per avaluar o renderitzar (mateixa referència si cap expansor no hi fa res). */
export function expandeixEdicio(e: Edicio, ctx: CtxExpansor): Edicio {
  let cur = e;
  for (const x of EXPANSORS) if (x.ambits.includes(ctx.ambit)) cur = x.aplica(cur, ctx);
  return cur;
}

export function expansors(): readonly Expansor[] {
  return EXPANSORS;
}
