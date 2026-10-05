/**
 * Conclusions del ple — contracte de l'API (part pura, client + servidor).
 * L'esquema de l'informe de conclusions és a lib/municipi-conclusions.ts.
 *
 * Un cop celebrat el ple, el projecte de preparació (MunicipiPreparacio) té una
 * segona pàgina, «Conclusions», on l'equip adjunta el material del ple ja fet
 * (acta, transcripció, vídeo transcrit de Clio, notes, premsa...) i una IA (la
 * de l'app o una d'externa via MCP, eina `enviar_conclusions`) el compara amb la
 * preparació: com han anat les votacions respecte de les previsions, com ha
 * actuat el nostre regidor/regidors, què han fet els altres grups, quines
 * preguntes i precs s'han respost, què cal fer a partir d'ara...
 *
 *   GET    {apiBase}/preparacions/{id}/conclusions[?versio=<versioId>] → ConclusionsDetall
 *   PATCH  {apiBase}/preparacions/{id}/conclusions  ConclusionsPatch    → ConclusionsDetall
 *   POST   {apiBase}/preparacions/{id}/conclusions                      → { estat } (genera en segon pla)
 *   POST   {apiBase}/preparacions/{id}/conclusions/documents  multipart (file, tipus, nom?) o JSON { tipus, nom, text } → DocumentConclusions
 *   PATCH  {apiBase}/preparacions/{id}/conclusions/documents/{docId} { tipus?, nom? } → DocumentConclusions
 *   GET    {apiBase}/preparacions/{id}/conclusions/documents/{docId}    → fitxer original
 *   DELETE {apiBase}/preparacions/{id}/conclusions/documents/{docId}
 *   GET    {apiBase}/preparacions/{id}/conclusions/dossier              → DossierConclusions (el que rep la IA)
 *   GET    {apiBase}/preparacions/{id}/conclusions/pdf[?versio=]        → PDF de les conclusions
 *
 * Permisos: els mateixos que la preparació (VIEW per llegir, EDIT per escriure / generar).
 * Els documents de conclusions es desen a MunicipiPreparacioDocument amb fase = "CONCLUSIONS"
 * (els de la preparació tenen fase = "PREPARACIO" i són els únics que entren al dossier de preparació).
 */

import type { EstatInforme, GrupBasic, RegidorBasic, VersioInforme } from "./municipi-preparacio-api";

export const TIPUS_DOCUMENT_CONCLUSIONS = ["ACTA", "TRANSCRIPCIO", "VOTACIONS", "NOTES", "PREMSA", "ALTRE"] as const;
export type TipusDocumentConclusions = (typeof TIPUS_DOCUMENT_CONCLUSIONS)[number];
export const TIPUS_DOCUMENT_CONCLUSIONS_LABEL: Record<TipusDocumentConclusions, string> = {
  ACTA: "Acta del ple",
  TRANSCRIPCIO: "Transcripció",
  VOTACIONS: "Resultat de les votacions",
  NOTES: "Notes de l'equip",
  PREMSA: "Premsa / xarxes",
  ALTRE: "Altres",
};

export interface DocumentConclusions {
  id: string;
  tipus: TipusDocumentConclusions;
  nom: string;
  mimeType: string | null;
  mida: number | null;
  caracters: number;
  pagines: number | null;
  teFitxer: boolean;
  createdAt: string;
}

/** Ple celebrat de Clio (vídeo transcrit) vinculat al projecte */
export interface PleVinculat {
  id: string;
  titol: string | null;
  dataPle: string | null;
  estat: string;
  duradaSegons: number | null;
  teTranscripcio: boolean;
  /** Hi ha noms assignats als parlants (permet atribuir intervencions als regidors) */
  parlantsAssignats: number;
}

/** Plens de Clio que es poden vincular (selector) */
export interface PleSeleccionable {
  id: string;
  titol: string | null;
  dataPle: string | null;
  estat: string;
  teTranscripcio: boolean;
}

export interface ConclusionsDesades extends VersioInforme {
  /** InformeConclusions (lib/municipi-conclusions.ts) */
  contingut: unknown;
  avisos: string[];
  /** Versió de l'informe de preparació amb què s'ha comparat (afegit) */
  preparacioInformeId?: string | null;
}

export interface ConclusionsDetall {
  preparacioId: string;
  titol: string;
  dataPle: string | null;
  /** Ple de Clio vinculat (MunicipiPreparacio.pleId) */
  ple: PleVinculat | null;
  plensSeleccionables: PleSeleccionable[];
  /** Notes / impressions de l'equip per a la IA */
  notes: string | null;
  documents: DocumentConclusions[];
  /** Hi ha informe de preparació (previsions a comparar) */
  tePreparacio: boolean;
  preparacioInformeId: string | null;
  estat: EstatInforme | null;
  error: string | null;
  fase: string | null;
  /** Conclusions vigents (o la versió demanada) */
  conclusions: ConclusionsDesades | null;
  versions: VersioInforme[];
  grups: GrupBasic[];
  regidors: RegidorBasic[];
  /** Model d'IA de l'espai (null: cap de configurat → només MCP) */
  model: string | null;
  potEditar: boolean;
}

export interface ConclusionsPatch {
  pleId?: string | null;
  notes?: string | null;
}
