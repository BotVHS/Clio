/**
 * Contribució BASE als registres de l'editor: un exemple real de cada registre
 * (eina «Mou», panell «Info», ordres «Desfés»/«Refés», espai de treball «Bàsic»).
 * Propietari: coordinació; les tasques NO l'editen (registren el mateix id al
 * seu paquet per substituir-ne una entrada).
 */

import { Info } from "lucide-react";
import { EINA_MOU } from "../../eines/mou";
import { ORDRE_DESFES, ORDRE_REFES } from "../../ordres/historial";
import { PanellInfo } from "../../panells/PanellInfo";
import type { PaquetEditorImatge } from "../tipus";

export const PAQUET_EDITOR_BASE: PaquetEditorImatge = {
  eines: [EINA_MOU],
  panells: [{ id: "info", nom: "Info", icona: Info, zona: "dreta", ordre: 90, Component: PanellInfo, inicial: true, mobil: true }],
  ordres: [ORDRE_DESFES, ORDRE_REFES],
  espais: [{ id: "basic", nom: "Bàsic", panells: { dreta: ["capes", "propietats", "info"] } }],
};
