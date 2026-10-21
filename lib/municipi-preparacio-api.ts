/**
 * Preparació del ple — contracte de l'API (part pura, client + servidor).
 * L'esquema de l'informe és a lib/municipi-preparacio.ts.
 *
 *   GET    {apiBase}/preparacions                         → { items: PreparacioLlista[] }
 *   POST   {apiBase}/preparacions  { titol, dataPle?, tipusSessio?, organNom? } → PreparacioDetall
 *   GET    {apiBase}/preparacions/{id}[?informe=<versioId>] → PreparacioDetall
 *   PATCH  {apiBase}/preparacions/{id}  PreparacioPatch   → PreparacioDetall
 *   DELETE {apiBase}/preparacions/{id}
 *   POST   {apiBase}/preparacions/{id}/autoseleccio { dies?: number, decrets?: bool, juntes?: bool } → PreparacioDetall
 *   POST   {apiBase}/preparacions/{id}/documents  multipart (file, tipus, grupId?, nom?) o JSON { tipus, nom, text, grupId? } → DocumentPreparacio
 *   PATCH  {apiBase}/preparacions/{id}/documents/{docId} { tipus?, grupId?, nom? } → DocumentPreparacio
 *   GET    {apiBase}/preparacions/{id}/documents/{docId}  → fitxer original
 *   DELETE {apiBase}/preparacions/{id}/documents/{docId}
 *   POST   {apiBase}/preparacions/{id}/informe            → { estat } (genera l'informe en segon pla)
 *   GET    {apiBase}/preparacions/{id}/dossier            → Dossier (el que rep la IA)
 *   GET    {apiBase}/preparacions/{id}/xat                → { missatges: MissatgeXat[], model: string | null }
 *   POST   {apiBase}/preparacions/{id}/xat { missatge }   → { pregunta: MissatgeXat, resposta: MissatgeXat }
 *   DELETE {apiBase}/preparacions/{id}/xat                → buida la conversa
 *   GET    {apiBase}/juntes/acords?desde&fins             → selector d'acords de la JGL
 */

export const ESTATS_PREPARACIO = ["ESBORRANY", "PREPARAT", "TANCAT"] as const;
export type EstatPreparacio = (typeof ESTATS_PREPARACIO)[number];
export const ESTAT_PREPARACIO_LABEL: Record<EstatPreparacio, string> = {
  ESBORRANY: "En preparació",
  PREPARAT: "Preparat",
  TANCAT: "Tancat",
};

export const TIPUS_DOCUMENT_PREPARACIO = ["ORDRE_DIA", "MOCIO", "PROPOSTA", "INFORME", "ALTRE"] as const;
export type TipusDocumentPreparacio = (typeof TIPUS_DOCUMENT_PREPARACIO)[number];
export const TIPUS_DOCUMENT_PREPARACIO_LABEL: Record<TipusDocumentPreparacio, string> = {
  ORDRE_DIA: "Ordre del dia",
  MOCIO: "Moció d'un grup",
  PROPOSTA: "Proposta / dictamen",
  INFORME: "Informe tècnic",
  ALTRE: "Altres",
};

/** Sessió que es prepara: un ple o una sessió d'una comissió informativa */
export const TIPUS_SESSIO = ["PLE", "COMISSIO_INFORMATIVA"] as const;
export type TipusSessio = (typeof TIPUS_SESSIO)[number];
export const TIPUS_SESSIO_LABEL: Record<TipusSessio, string> = {
  PLE: "Ple",
  COMISSIO_INFORMATIVA: "Comissió informativa",
};

export function esComissio(p: { tipusSessio: TipusSessio }): boolean {
  return p.tipusSessio === "COMISSIO_INFORMATIVA";
}

/** Nom curt de la sessió per a textos de la UI: «el ple» / «la comissió» */
export function nomSessio(p: { tipusSessio: TipusSessio }, article = true): string {
  return esComissio(p) ? (article ? "la comissió" : "comissió") : article ? "el ple" : "ple";
}

/** Estat de la generació de l'informe a l'app */
export type EstatInforme = "PENDENT" | "PROCESSANT" | "COMPLETAT" | "ERROR";

export interface PreparacioLlista {
  id: string;
  titol: string;
  tipusSessio: TipusSessio;
  /** Nom de la comissió informativa (només comissions) */
  organNom: string | null;
  /** Data de la sessió (ple o comissió) */
  dataPle: string | null;
  estat: EstatPreparacio;
  nDocuments: number;
  nDecrets: number;
  nAcords: number;
  informeEstat: EstatInforme | null;
  darrerInformeAt: string | null;
  updatedAt: string;
  createdAt: string;
}

export interface DocumentPreparacio {
  id: string;
  tipus: TipusDocumentPreparacio;
  nom: string;
  grupId: string | null;
  mimeType: string | null;
  mida: number | null;
  caracters: number;
  pagines: number | null;
  teFitxer: boolean;
  createdAt: string;
}

export interface DecretSeleccionat {
  id: string;
  numero: string | null;
  titol: string;
  data: string;
  categoria: string | null;
  importTotal: number | null;
  rellevancia: number | null;
  resum: string | null;
}

export interface AcordSeleccionat {
  id: string;
  juntaId: string;
  juntaNumero: string | null;
  data: string;
  expedient: string | null;
  titol: string;
  categoria: string | null;
  importTotal: number | null;
  rellevancia: number | null;
  resum: string | null;
}

export interface CompromisDossier {
  id: string;
  numero: number;
  text: string;
  estat: string;
  tema: string | null;
  grupId: string | null;
  autorRegidorId: string | null;
  pleId: string;
  dataPle: string | null;
  dataPrevista: string | null;
  inici: number | null;
  cita: string | null;
  /** Darrera verificació registrada (nota) */
  darreraVerificacio: string | null;
}

export interface VersioInforme {
  id: string;
  origen: "APP" | "MCP";
  model: string | null;
  createdAt: string;
}

export interface InformeDesat extends VersioInforme {
  /** InformePreparacio (lib/municipi-preparacio.ts) */
  contingut: unknown;
  avisos: string[];
}

export interface GrupBasic {
  id: string;
  nom: string;
  sigles: string | null;
  color: string;
  govern: boolean;
  propi: boolean;
}

export interface RegidorBasic {
  id: string;
  nom: string;
  grupId: string | null;
  rol: string;
  carrec: string | null;
  propi: boolean;
  actiu: boolean;
}

export interface PreparacioDetall extends PreparacioLlista {
  /** Regidors membres de la comissió (només comissions) */
  organMembresIds: string[];
  votPonderat: boolean;
  ordreDia: string | null;
  notes: string | null;
  decretIds: string[];
  juntaIds: string[];
  acordIds: string[];
  pleId: string | null;
  informeError: string | null;
  informeFase: string | null;
  documents: DocumentPreparacio[];
  decrets: DecretSeleccionat[];
  acords: AcordSeleccionat[];
  /** Compromisos del municipi (validats i pendents) que la IA té en compte */
  compromisos: CompromisDossier[];
  /** Hi ha una anàlisi transversal acceptada (la IA la creua amb el ple) */
  transversal: { propostaId: string; acceptadaAt: string | null; titular: string | null; nPlens: number } | null;
  /** Informe vigent (o la versió demanada) */
  informe: InformeDesat | null;
  versions: VersioInforme[];
  grups: GrupBasic[];
  regidors: RegidorBasic[];
  /** L'usuari pot veure el corpus del partit (posicionament) */
  potCorpus: boolean;
  /** Model d'IA de l'espai per al preparador (null: cap de configurat) */
  model: string | null;
}

export interface PreparacioPatch {
  titol?: string;
  tipusSessio?: TipusSessio;
  organNom?: string | null;
  organMembresIds?: string[];
  votPonderat?: boolean;
  dataPle?: string | null;
  estat?: EstatPreparacio;
  ordreDia?: string | null;
  notes?: string | null;
  decretIds?: string[];
  juntaIds?: string[];
  acordIds?: string[];
  pleId?: string | null;
}

export interface MissatgeXat {
  id: string;
  role: "user" | "assistant";
  content: string;
  model: string | null;
  createdAt: string;
}

/** Punts de l'ordre del dia (un per línia; treu numeracions «1.», «1)», «Punt 1.-»). */
export function puntsOrdreDia(text: string | null | undefined): Array<{ numero: number; text: string }> {
  return (text ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 2)
    .map((l, i) => {
      const m = l.match(/^(?:punt\s*)?(\d{1,3})\s*[.)\-–:]+\s*-?\s*(.*)$/i);
      return { numero: m ? Number(m[1]) : i + 1, text: (m ? m[2] : l).trim() };
    });
}
