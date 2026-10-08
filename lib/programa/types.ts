/**
 * Programa electoral — contracte de dades (DTO) entre la capa de servei
 * (lib/programa/servei.ts), les rutes API, l'MCP i la UI. Client-safe.
 * Les dates viatgen com a string ISO.
 */

import type {
  ElementEstatT,
  OrigenT,
  PrioritatT,
  ProgramaEstatT,
  PuntEstatT,
} from "./constants";
import type { TipusElementT } from "./tipus";

export interface Capacitats {
  /** Veure el programa i els punts */
  veure: boolean;
  /** Idees, vots i comentaris */
  contribuir: boolean;
  /** Crear/editar punts i elements, enviar a revisió */
  editar: boolean;
  /** Equip, eixos, configuració i estat del programa */
  gestionar: boolean;
  /** Retornar, reobrir i descartar punts */
  revisar: boolean;
  /** Aprovar punts (cap de llista) */
  aprovar: boolean;
  /** Eliminar punts / programes arxivats */
  eliminar: boolean;
  /** Fer servir l'assistent IA */
  ia: boolean;
  /** Exportar documents */
  exportar: boolean;
}

export interface UsuariMini {
  id: string;
  name: string;
}

export interface ProgramaResum {
  id: string;
  titol: string;
  lema: string | null;
  /** Espai municipal al qual pertany */
  espai: { slug: string; nom: string };
  eleccioAny: number;
  dataEleccions: string | null;
  estat: ProgramaEstatT;
  capLlistaNom: string | null;
  totalPunts: number;
  puntsPerEstat: Record<PuntEstatT, number>;
  completesaMitjana: number;
  updatedAt: string;
}

export interface EixDTO {
  id: string;
  nom: string;
  descripcio: string | null;
  color: string | null;
  ordre: number;
  totalPunts: number;
}

/** Membre de l'espai municipal amb accés al programa (equip), segons el seu rol. */
export interface MembreDTO {
  id: string;
  userId: string;
  name: string;
  email: string;
  rolNom: string;
  potEditar: boolean;
  potAprovar: boolean;
  potCoordinar: boolean;
  createdAt: string;
}

export interface ProgramaConfiguracio {
  transversals?: string[];
  partitsRivals?: string[];
  barris?: string[];
  coordinadorPotAprovar?: boolean;
  document?: {
    incloureCostos?: boolean;
    incloureCalendari?: boolean;
    incloureIndicadors?: boolean;
  };
}

export interface DadesMunicipi {
  poblacio?: number | null;
  alcalde?: string | null;
  partitGovern?: string | null;
  composicioPle?: { partit: string; regidors: number }[];
  pressupostTotal?: number | null;
  notes?: string | null;
}

export interface ProgramaDetall extends ProgramaResum {
  textIntroduccio: string | null;
  resumExecutiu: string | null;
  dadesMunicipi: DadesMunicipi | null;
  configuracio: ProgramaConfiguracio | null;
  analisiIA: unknown | null;
  analisiIAAt: string | null;
  aprovatAt: string | null;
  publicatAt: string | null;
  createdAt: string;
  eixos: EixDTO[];
  membres: MembreDTO[];
  capacitats: Capacitats;
}

export interface PuntResum {
  id: string;
  programaId: string;
  codi: string;
  titol: string;
  resum: string | null;
  estat: PuntEstatT;
  prioritat: PrioritatT;
  eixId: string | null;
  responsable: UsuariMini | null;
  dataLimit: string | null;
  ordre: number;
  completesa: number;
  origen: OrigenT;
  comptadors: {
    idees: number;
    mesures: number;
    mesuresAcceptades: number;
    tasquesObertes: number;
    comentarisOberts: number;
    pendentsRevisio: number;
  };
  updatedAt: string;
}

export interface ChecklistItem {
  key: string;
  label: string;
  ok: boolean;
  pes: number;
  pestanya: string;
  ajuda: string;
}

export interface TransicioDTO {
  a: PuntEstatT;
  label: string;
  requereixComentari: boolean;
  permesa: boolean;
  motiu?: string;
}

export interface PuntDetall extends PuntResum {
  diagnosi: string | null;
  problema: string | null;
  missatgeClau: string | null;
  ambits: string[];
  transversals: string[];
  ods: number[];
  textDefinitiu: string | null;
  textDefinitiuAt: string | null;
  versioDefinitiu: number;
  /** Hi ha mesures/objectius acceptats modificats després del darrer text definitiu */
  textDesactualitzat: boolean;
  aprovatAt: string | null;
  aprovatPer: string | null;
  analisiIA: Record<string, unknown> | null;
  versio: number;
  eix: { id: string; nom: string; color: string | null } | null;
  checklist: ChecklistItem[];
  transicions: TransicioDTO[];
  comptadorsPerTipus: Partial<Record<TipusElementT, Partial<Record<ElementEstatT, number>>>>;
  capacitats: Capacitats;
  bloquejat: boolean;
  createdAt: string;
}

export interface ElementDTO {
  id: string;
  programaId: string;
  puntId: string | null;
  puntIds: string[];
  tipus: TipusElementT;
  titol: string;
  contingut: string | null;
  dades: Record<string, unknown>;
  estat: ElementEstatT;
  prioritat: PrioritatT | null;
  ordre: number;
  data: string | null;
  assignat: UsuariMini | null;
  dataLimit: string | null;
  vots: number;
  votatPerMi: boolean;
  parentId: string | null;
  derivats: { id: string; tipus: TipusElementT; titol: string }[];
  vincleTipus: string | null;
  vincleId: string | null;
  fitxer: { nom: string; mime: string | null; mida: number | null } | null;
  teTextExtret: boolean;
  confidencial: boolean;
  origen: OrigenT;
  origenDetall: string | null;
  autor: UsuariMini | null;
  comentaris: number;
  createdAt: string;
  updatedAt: string;
}

export interface ComentariDTO {
  id: string;
  puntId: string;
  elementId: string | null;
  autor: UsuariMini | null;
  text: string;
  esRevisio: boolean;
  resolt: boolean;
  resoltAt: string | null;
  origen: OrigenT;
  createdAt: string;
  updatedAt: string;
}

export interface VersioDTO {
  id: string;
  numero: number;
  text?: string;
  motiu: string | null;
  origen: OrigenT;
  autorNom: string | null;
  createdAt: string;
}

export interface ActivitatDTO {
  id: string;
  puntId: string | null;
  elementId: string | null;
  accio: string;
  detalls: Record<string, unknown> | null;
  via: OrigenT;
  usuariNom: string | null;
  clientNom: string | null;
  createdAt: string;
}

export interface TaulerDTO {
  punts: { total: number; perEstat: Record<PuntEstatT, number>; completesaMitjana: number };
  mesures: {
    total: number;
    acceptades: number;
    destacades: number;
    inversioMin: number;
    inversioMax: number;
    despesaAnualMin: number;
    despesaAnualMax: number;
    perAny: Record<"1" | "2" | "3" | "4" | "sense", number>;
    senseCost: number;
  };
  escolta: { entitats: number; entitatsReunides: number; actes: number; demandes: number; demandesIncorporades: number };
  idees: { total: number; safata: number; incorporades: number };
  pendentsRevisio: { total: number; ia: number; mcp: number };
  perEix: { eixId: string | null; nom: string; color: string | null; punts: number; aprovats: number; completesa: number }[];
  pendentsPerMi: {
    punts: { id: string; titol: string; estat: PuntEstatT }[];
    tasques: { id: string; titol: string; puntId: string | null; dataLimit: string | null }[];
    revisions: { id: string; titol: string }[];
  };
  properesDates: { tipus: "punt" | "tasca"; id: string; puntId: string | null; titol: string; dataLimit: string }[];
  cobertura: { ambit: string; label: string; punts: number }[];
  activitatRecent: ActivitatDTO[];
}

export interface Paginat<T> {
  items: T[];
  nextCursor: string | null;
}
