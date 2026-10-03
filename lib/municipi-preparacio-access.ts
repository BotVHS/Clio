/**
 * Preparació del ple — accés al corpus del partit per a l'usuari de la sessió. NOMÉS servidor.
 */

import type { Session } from "next-auth";
import { currentMunicipiUser } from "./municipi-access";
import { accesCorpus, type AccesCorpus } from "./municipi-preparacio-corpus";

export async function accesCorpusSessio(session: Session): Promise<AccesCorpus> {
  return accesCorpus(await currentMunicipiUser(session));
}
