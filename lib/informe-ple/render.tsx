/**
 * Informe PDF de l'anàlisi IA d'un ple — renderitzat amb @react-pdf/renderer.
 * NOMÉS servidor.
 */

import { renderToBuffer } from "@react-pdf/renderer";
import { InformePleDocument } from "./document";
import type { InformeDades } from "./dades";

export async function renderInforme(dades: InformeDades): Promise<Buffer> {
  return renderToBuffer(<InformePleDocument dades={dades} />);
}
