/**
 * PDF de les conclusions d'un ple — renderitzat amb @react-pdf/renderer (dues passades). NOMÉS servidor.
 */

import { renderAmbPaginacio } from "../informe-comu/peces";
import type { ConclusionsPdfDades } from "./dades";
import { ConclusionsDocument } from "./document";

export async function renderConclusions(dades: ConclusionsPdfDades): Promise<Buffer> {
  return renderAmbPaginacio((p) => <ConclusionsDocument dades={dades} p={p} />);
}
