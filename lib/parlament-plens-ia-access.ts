/**
 * Qui pot veure i qui pot analitzar (llançar, acceptar, rebutjar, editar) les
 * anàlisis IA de les sessions. Es fa servir a les rutes i a l'MCP.
 *   - Veure: plens.veure (Ple) / comissions.veure (sobre l'òrgan).
 *   - Analitzar: plens.analitzar (Ple, transversal i seguiment) /
 *     comissions.analitzar (sobre l'òrgan).
 */

import { potParlament, potSobreOrgan, type ParlamentAccess } from "./parlament-espai-access";
import type { FaseAnalisi } from "./parlament-plens-ia";

type Acces = Pick<ParlamentAccess, "efectius" | "motor">;

export const CODI_PLE = "46";

export function accioVeureSessio(organCodi: string): string {
  return organCodi === CODI_PLE ? "plens.veure" : "comissions.veure";
}

export function accioAnalitzarSessio(organCodi: string): string {
  return organCodi === CODI_PLE ? "plens.analitzar" : "comissions.analitzar";
}

export function potVeureSessio(access: Acces, organCodi: string): boolean {
  return potSobreOrgan(access, [accioVeureSessio(organCodi)], [organCodi]);
}

export function potAnalitzarSessio(access: Acces, organCodi: string): boolean {
  return potSobreOrgan(access, [accioAnalitzarSessio(organCodi)], [organCodi]);
}

/** Pot veure una proposta d'aquesta fase (MULTI/SEGUIMENT: les del Ple). */
export function potVeureProposta(access: Acces, fase: FaseAnalisi | string, organCodi: string | null): boolean {
  if (fase === "SESSIO" && organCodi) return potVeureSessio(access, organCodi);
  return potParlament(access, "plens.veure");
}

/** Pot acceptar, rebutjar o editar una proposta d'aquesta fase. */
export function potAnalitzarProposta(access: Acces, fase: FaseAnalisi | string, organCodi: string | null): boolean {
  if (fase === "SESSIO" && organCodi) return potAnalitzarSessio(access, organCodi);
  return potParlament(access, "plens.analitzar");
}

/** Pot llançar alguna anàlisi a l'espai. */
export function potAnalitzarAlgo(access: Acces): boolean {
  return potParlament(access, "plens.analitzar") || potParlament(access, "comissions.analitzar");
}
