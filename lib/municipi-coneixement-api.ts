/**
 * Base de Coneixement del municipi — contracte de l'API (part pura, client + servidor).
 *
 * Material de referència propi de cada espai municipal, que fan servir el
 * preparador de mocions (lib/municipi-mocions-api.ts), el xat de preparació i
 * l'MCP. Dues seccions:
 *  - TEXTOS: qualsevol text de context (ordenances, pressupost, informes,
 *    argumentaris, notes de premsa, programes...), pujat com a fitxer o enganxat.
 *  - MOCIONS: arxiu de mocions (pròpies, d'altres grups, d'altres municipis o
 *    plantilles del partit) amb presentant, dates, tema, resultat i votació.
 *
 * Permís: `coneixement` (VIEW per llegir, EDIT per afegir/editar/eliminar).
 *
 *   GET    {apiBase}/coneixement/resum                          → ResumConeixement
 *
 *   GET    {apiBase}/coneixement/textos?q&tipus&tema&etiqueta   → { items: TextConeixement[], facetes: FacetesTextos }
 *   POST   {apiBase}/coneixement/textos  multipart (file, titol?, tipus?, tema?, etiquetes? "a,b", descripcio?, font?, data?)
 *                                        o JSON TextConeixementInput (amb `text`)  → TextConeixementDetall (201)
 *   GET    {apiBase}/coneixement/textos/{id}                    → TextConeixementDetall (amb text complet)
 *   PATCH  {apiBase}/coneixement/textos/{id}  Partial<TextConeixementInput> → TextConeixementDetall
 *   DELETE {apiBase}/coneixement/textos/{id}                    → { ok: true }
 *   GET    {apiBase}/coneixement/textos/{id}/fitxer             → fitxer original
 *
 *   GET    {apiBase}/coneixement/mocions?q&grupId&presentant&tema&tipus&resultat&origen&desde&fins
 *                                                               → { items: MocioArxiu[], facetes: FacetesMocions, grups: GrupMunicipi[] }
 *   POST   {apiBase}/coneixement/mocions  multipart (file + camps de MocioArxiuInput; `acords` i `votacio` en JSON)
 *                                         o JSON MocioArxiuInput (amb `text`) → MocioArxiuDetall (201)
 *   POST   {apiBase}/coneixement/mocions/extreure  multipart (file) o JSON { text }
 *                                         → ExtraccioMocio (proposta de metadades amb IA; NO desa res)
 *   GET    {apiBase}/coneixement/mocions/{id}                   → MocioArxiuDetall (amb text complet)
 *   PATCH  {apiBase}/coneixement/mocions/{id}  Partial<MocioArxiuInput> → MocioArxiuDetall
 *   DELETE {apiBase}/coneixement/mocions/{id}                   → { ok: true }
 *   GET    {apiBase}/coneixement/mocions/{id}/fitxer            → fitxer original
 */

// ─── Textos ───────────────────────────────────────────────────────────────────

export const TIPUS_TEXT_CONEIXEMENT = [
  "NORMATIVA",
  "ORDENANCA",
  "PRESSUPOST",
  "INFORME",
  "PLA",
  "ARGUMENTARI",
  "PROGRAMA",
  "PREMSA",
  "DADES",
  "ACTA",
  "ALTRE",
] as const;
export type TipusTextConeixement = (typeof TIPUS_TEXT_CONEIXEMENT)[number];
export const TIPUS_TEXT_CONEIXEMENT_LABEL: Record<TipusTextConeixement, string> = {
  NORMATIVA: "Normativa / legislació",
  ORDENANCA: "Ordenança o reglament municipal",
  PRESSUPOST: "Pressupost i dades econòmiques",
  INFORME: "Informe tècnic o jurídic",
  PLA: "Pla o estratègia municipal",
  ARGUMENTARI: "Argumentari del partit",
  PROGRAMA: "Programa electoral",
  PREMSA: "Notícia o nota de premsa",
  DADES: "Dades i estadístiques",
  ACTA: "Acta o transcripció",
  ALTRE: "Altres",
};

export interface TextConeixement {
  id: string;
  titol: string;
  tipus: TipusTextConeixement;
  tema: string | null;
  etiquetes: string[];
  descripcio: string | null;
  /** Origen: URL, publicació, institució... */
  font: string | null;
  /** Data del document (no la de pujada) */
  data: string | null;
  caracters: number;
  pagines: number | null;
  teFitxer: boolean;
  nomFitxer: string | null;
  mimeType: string | null;
  mida: number | null;
  /** APP | MCP */
  origen: "APP" | "MCP";
  autorNom: string | null;
  /** Primers ~280 caràcters del text */
  extracte: string;
  createdAt: string;
  updatedAt: string;
}

export interface TextConeixementDetall extends TextConeixement {
  text: string;
  /** Mocions en preparació que el fan servir de context */
  usatEnMocions: Array<{ id: string; titol: string }>;
}

export interface TextConeixementInput {
  titol: string;
  tipus?: TipusTextConeixement;
  tema?: string | null;
  etiquetes?: string[];
  descripcio?: string | null;
  font?: string | null;
  /** YYYY-MM-DD */
  data?: string | null;
  /** Obligatori si no hi ha fitxer */
  text?: string;
}

export interface FacetesTextos {
  temes: string[];
  etiquetes: string[];
  perTipus: Partial<Record<TipusTextConeixement, number>>;
}

// ─── Mocions (arxiu) ──────────────────────────────────────────────────────────

export const TIPUS_MOCIO = ["ORDINARIA", "URGENCIA", "INSTITUCIONAL", "CONJUNTA", "DECLARACIO", "PROPOSICIO"] as const;
export type TipusMocio = (typeof TIPUS_MOCIO)[number];
export const TIPUS_MOCIO_LABEL: Record<TipusMocio, string> = {
  ORDINARIA: "Moció de grup",
  URGENCIA: "Moció d'urgència",
  INSTITUCIONAL: "Declaració / moció institucional",
  CONJUNTA: "Moció conjunta (diversos grups)",
  DECLARACIO: "Declaració política",
  PROPOSICIO: "Proposició",
};

export const RESULTATS_MOCIO = [
  "PENDENT",
  "APROVADA",
  "APROVADA_ESMENADA",
  "REBUTJADA",
  "RETIRADA",
  "SOBRE_LA_TAULA",
  "URGENCIA_NO_ADMESA",
  "NO_DEBATUDA",
  "DESCONEGUT",
] as const;
export type ResultatMocio = (typeof RESULTATS_MOCIO)[number];
export const RESULTAT_MOCIO_LABEL: Record<ResultatMocio, string> = {
  PENDENT: "Pendent de debat",
  APROVADA: "Aprovada",
  APROVADA_ESMENADA: "Aprovada amb esmenes",
  REBUTJADA: "Rebutjada",
  RETIRADA: "Retirada",
  SOBRE_LA_TAULA: "Deixada sobre la taula",
  URGENCIA_NO_ADMESA: "Urgència no admesa",
  NO_DEBATUDA: "No debatuda / decaiguda",
  DESCONEGUT: "Resultat desconegut",
};

export const ORIGENS_MOCIO = ["PROPIA", "ALTRE_GRUP", "ALTRE_MUNICIPI", "PLANTILLA_PARTIT", "ENTITAT"] as const;
export type OrigenMocio = (typeof ORIGENS_MOCIO)[number];
export const ORIGEN_MOCIO_LABEL: Record<OrigenMocio, string> = {
  PROPIA: "Nostra (grup municipal)",
  ALTRE_GRUP: "D'un altre grup del municipi",
  ALTRE_MUNICIPI: "D'un altre municipi",
  PLANTILLA_PARTIT: "Plantilla del partit",
  ENTITAT: "Proposada per una entitat",
};

export const SENTITS_VOT = ["FAVOR", "CONTRA", "ABSTENCIO", "ABSENT"] as const;
export type SentitVot = (typeof SENTITS_VOT)[number];
export const SENTIT_VOT_LABEL: Record<SentitVot, string> = {
  FAVOR: "A favor",
  CONTRA: "En contra",
  ABSTENCIO: "Abstenció",
  ABSENT: "Absent / no vota",
};

export const COMPLIMENTS_MOCIO = ["NO_APLICA", "PENDENT", "EN_CURS", "COMPLERTA", "PARCIAL", "INCOMPLERTA"] as const;
export type ComplimentMocio = (typeof COMPLIMENTS_MOCIO)[number];
export const COMPLIMENT_MOCIO_LABEL: Record<ComplimentMocio, string> = {
  NO_APLICA: "No aplica",
  PENDENT: "Pendent",
  EN_CURS: "En curs",
  COMPLERTA: "Complerta",
  PARCIAL: "Complerta parcialment",
  INCOMPLERTA: "Incomplerta",
};

export const TIPUS_ESMENA = ["TOTALITAT", "MODIFICACIO", "ADDICIO", "SUPRESSIO", "TRANSACCIONAL"] as const;
export type TipusEsmena = (typeof TIPUS_ESMENA)[number];
export const TIPUS_ESMENA_LABEL: Record<TipusEsmena, string> = {
  TOTALITAT: "De totalitat (text alternatiu)",
  MODIFICACIO: "De modificació",
  ADDICIO: "D'addició",
  SUPRESSIO: "De supressió",
  TRANSACCIONAL: "Transaccional",
};

/** Esmena presentada a una moció */
export interface EsmenaMocio {
  /** Grup que la presenta */
  grup: string;
  tipus: TipusEsmena;
  /** Punt d'acord afectat (1-based) o null si és general */
  punt: number | null;
  text: string;
  /** Acceptada pel grup proposant (null: desconegut / pendent) */
  acceptada: boolean | null;
}

/** Vot d'un grup en una moció */
export interface VotGrup {
  /** Grup del municipi (MunicipiGrup) si s'ha pogut identificar */
  grupId: string | null;
  /** Nom o sigles tal com consten (sempre informat) */
  grup: string;
  sentit: SentitVot;
  /** Nombre de regidors (opcional) */
  vots: number | null;
}

export interface MocioArxiu {
  id: string;
  titol: string;
  tipus: TipusMocio;
  /** Grup o partit que la presenta (text lliure, sempre informat) */
  presentant: string;
  /** Grup del municipi que la presenta, si n'és un */
  grupId: string | null;
  /** Regidors signants / qui la defensa */
  signants: string | null;
  /** Altres grups que s'hi adhereixen (conjuntes) */
  adherits: string[];
  /** YYYY-MM-DD */
  dataPresentacio: string | null;
  dataPle: string | null;
  tema: string | null;
  etiquetes: string[];
  origen: OrigenMocio;
  /** Municipi d'origen (si és d'un altre municipi) */
  municipiOrigen: string | null;
  resultat: ResultatMocio;
  votacio: VotGrup[];
  /** Hi va haver votació separada per punts (detall a `resumDebat`) */
  votacioPerPunts: boolean;
  compliment: ComplimentMocio;
  resum: string | null;
  /** Punts d'acord (un per element) */
  acords: string[];
  enllac: string | null;
  /** Ple de Clio on es va debatre */
  pleId: string | null;
  /** Moció del preparador de la qual prové (si s'hi ha arxivat) */
  mocioPreparadaId: string | null;
  caracters: number;
  teFitxer: boolean;
  nomFitxer: string | null;
  origenRegistre: "APP" | "MCP";
  autorNom: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MocioArxiuDetall extends MocioArxiu {
  text: string;
  notes: string | null;
  seguiment: string | null;
  esmenes: EsmenaMocio[];
  /** Resum del debat al ple */
  resumDebat: string | null;
  /** Posició / argument principal de cada grup (grup → text) */
  posicionsGrups: Record<string, string>;
  /** Mocions en preparació que la fan servir de context */
  usatEnMocions: Array<{ id: string; titol: string }>;
}

export interface MocioArxiuInput {
  titol: string;
  presentant: string;
  tipus?: TipusMocio;
  grupId?: string | null;
  signants?: string | null;
  adherits?: string[];
  dataPresentacio?: string | null;
  dataPle?: string | null;
  tema?: string | null;
  etiquetes?: string[];
  origen?: OrigenMocio;
  municipiOrigen?: string | null;
  resultat?: ResultatMocio;
  votacio?: VotGrup[];
  votacioPerPunts?: boolean;
  esmenes?: EsmenaMocio[];
  resumDebat?: string | null;
  posicionsGrups?: Record<string, string>;
  compliment?: ComplimentMocio;
  resum?: string | null;
  acords?: string[];
  enllac?: string | null;
  pleId?: string | null;
  notes?: string | null;
  seguiment?: string | null;
  /** Obligatori si no hi ha fitxer */
  text?: string;
}

export interface FacetesMocions {
  temes: string[];
  presentants: string[];
  etiquetes: string[];
  perResultat: Partial<Record<ResultatMocio, number>>;
  perOrigen: Partial<Record<OrigenMocio, number>>;
  /** Anys amb mocions (dataPle o dataPresentacio) */
  anys: number[];
}

/** Proposta de metadades extretes d'un text de moció (IA o heurística). No es desa. */
export interface ExtraccioMocio {
  proposta: Partial<MocioArxiuInput> & { text: string };
  /** IA | HEURISTICA (si no hi ha model configurat o ha fallat) */
  metode: "IA" | "HEURISTICA";
  model: string | null;
  avisos: string[];
}

/** Grups municipals de l'espai (per triar presentant i omplir la votació) */
export interface GrupMunicipi {
  id: string;
  nom: string;
  sigles: string | null;
  color: string;
  govern: boolean;
  propi: boolean;
  actiu: boolean;
}

// ─── Resum ────────────────────────────────────────────────────────────────────

export interface ResumConeixement {
  textos: number;
  mocions: number;
  mocionsPerResultat: Partial<Record<ResultatMocio, number>>;
  darrersTextos: TextConeixement[];
  darreresMocions: MocioArxiu[];
  /** Temes més freqüents (textos + mocions) */
  temes: Array<{ tema: string; n: number }>;
  grups: GrupMunicipi[];
}

/** Normalitza etiquetes: minúscules, sense duplicats, màxim 20 de 40 caràcters. */
export function normalitzaEtiquetes(raw: unknown): string[] {
  const src = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",") : [];
  const out: string[] = [];
  for (const x of src) {
    if (typeof x !== "string") continue;
    const t = x.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 40);
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= 20) break;
  }
  return out;
}
