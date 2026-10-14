/**
 * Contribució BASE als registres del model: un exemple real de cada registre.
 * Propietari: coordinació. Les tasques NO l'editen; per substituir-ne una
 * entrada, registren el mateix id al seu paquet (els posteriors guanyen).
 */

import { z } from "zod";
import { AJUST_INVERTEIX } from "../../ajustos/inverteix";
import { ESTIL_SUPERPOSICIO_COLOR } from "../../estils/superposicio-color";
import { FILTRE_DESENFOCA_CAIXA } from "../../filtres/desenfoca-caixa";
import { FORMAT_CLIO_IMG } from "../../formats/clio-img";
import { FUSIO_MULTIPLICA } from "../../fusio/multiplica";
import { FUSIO_NORMAL } from "../../fusio/normal";
import { PLANTILLA_CITA } from "../../plantilles/cita-quadrada";
import type { PaquetImatge } from "../tipus";

export const PAQUET_BASE: PaquetImatge = {
  fusio: [FUSIO_NORMAL, FUSIO_MULTIPLICA],
  filtres: [FILTRE_DESENFOCA_CAIXA],
  ajustos: [AJUST_INVERTEIX],
  estils: [ESTIL_SUPERPOSICIO_COLOR],
  formats: [FORMAT_CLIO_IMG],
  plantilles: [PLANTILLA_CITA],
  // Camp de plantilla lligat a una capa (F4.12 / F4.15 en són propietaris)
  extensions: [{ clau: "f4.t12.camp", ambit: "capa", esquema: z.string().max(64) }],
};
