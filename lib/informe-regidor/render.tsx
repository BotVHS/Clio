/**
 * Fitxa del regidor/a en PDF — renderitzat amb @react-pdf/renderer. NOMÉS servidor.
 */

import { renderToBuffer } from "@react-pdf/renderer";
import { InformeRegidorDocument } from "./document";
import type { InformeRegidorDades } from "./dades";

export async function renderInformeRegidor(dades: InformeRegidorDades): Promise<Buffer> {
  return renderToBuffer(<InformeRegidorDocument dades={dades} />);
}
