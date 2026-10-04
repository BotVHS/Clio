/**
 * Informe PDF de la preparació d'un ple — renderitzat amb @react-pdf/renderer.
 * Dues passades: la primera calcula on cau cada secció (sumari i capçaleres). NOMÉS servidor.
 */

import { renderAmbPaginacio } from "../informe-comu/peces";
import type { InformePreparacioDades } from "./dades";
import { InformePreparacioDocument } from "./document";

export async function renderInformePreparacio(dades: InformePreparacioDades): Promise<Buffer> {
  return renderAmbPaginacio((p) => <InformePreparacioDocument dades={dades} p={p} />);
}
