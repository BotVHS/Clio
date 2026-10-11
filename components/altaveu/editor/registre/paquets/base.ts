/**
 * Contribució BASE (v2 migrada) als registres de l'editor. Propietari:
 * coordinació; els paquets P1-P7 NO l'editen (fan servir ./p<N>.ts).
 */

import { EINES_BASE } from "../base/eines";
import { FILES_BASE } from "../base/files";
import { ORDRES_BASE } from "../base/ordres";
import { PANELLS_BASE } from "../base/panells";
import { PESTANYES_BASE } from "../base/pestanyes";
import type { PaquetEditor } from "../tipus";

export const PAQUET_EDITOR_BASE: PaquetEditor = {
  panells: PANELLS_BASE,
  pestanyes: PESTANYES_BASE,
  ordres: ORDRES_BASE,
  eines: EINES_BASE,
  files: FILES_BASE,
};
