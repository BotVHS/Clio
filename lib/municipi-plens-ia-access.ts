/** Qui pot revisar (acceptar/rebutjar) anàlisis IA d'un espai. NOMÉS servidor. */
import { canMunicipi, type MunicipiAccess } from "./municipi-access";

export function potRevisarAnalisis(access: MunicipiAccess): boolean {
  return canMunicipi(access, "plens.ia", "EDIT") || (access.clioAdmin && canMunicipi(access, "plens", "VIEW"));
}
