/**
 * Atles — tipus de les dades que consumeix la lògica pura (estat calculat, òrgans,
 * alertes, agregats, mapa, radar). El servidor les carrega una sola vegada de la BD
 * (lib/atles-dades.ts) i les funcions de lib/atles-*.ts hi treballen sense BD, de
 * manera que es poden testejar amb fixtures.
 */

import type { AmbitNode } from "./atles-ambits";
import { REGLA_PARITAT_PER_DEFECTE, SUPLENTS_RECOMANATS_PER_DEFECTE, reglaParitat, type ReglaParitat } from "./atles-candidatura";

export type Prioritat = "ALTA" | "MITJANA" | "BAIXA";
export type Severitat = "CRITICA" | "AVIS" | "INFO";
export type NivellOrganic = "NACIONAL" | "VEGUERIA" | "COMARCA" | "LOCAL" | "DISTRICTE" | "BARRI" | "SECTORIAL" | "EXTERIOR";
export type EstatOrgan = "PROVISIONAL" | "CONSTITUIT" | "EN_RENOVACIO" | "DISSOLT";
export type EstatCarrec = "VACANT" | "OCUPAT" | "EN_FUNCIONS" | "PROPOSAT";
export type CategoriaCarrec = "ORGANIC" | "ELECTORAL" | "INSTITUCIONAL" | "TERRITORIAL" | "ALTRE";
export type EstatRegidor = "ACTIU" | "NO_ADSCRIT" | "BAIXA" | "EXPULSAT";
export type EstatCandidat = "PROPOSAT" | "CONFIRMAT" | "ACCEPTACIO_SIGNADA" | "DOCUMENTACIO_OK" | "RENUNCIA";
export type TipusObjectiu = "ESTAT_IMPLANTACIO" | "CAP_DE_LLISTA" | "LLISTA_COMPLETA" | "ORGAN_CONSTITUIT" | "AFILIATS" | "MILITANTS_JOVES" | "REGIDORS" | "PERCENTATGE_VOT";
export type TipusEleccio = "MUNICIPALS" | "PARLAMENT" | "GENERALS" | "EUROPEES" | "ALTRES";

/** Criteris computables per al càlcul automàtic de l'estat d'implantació. */
export const CRITERIS_ESTAT = [
  "SEMPRE",
  "CONTACTES_MIN",
  "AFILIATS_MIN",
  "MILITANTS_JOVES_MIN",
  "RESPONSABLE",
  "ACTIVITAT_DIES",
  "ORGAN_CONSTITUIT",
  "QUADRE_COMPLET",
  "CAP_DE_LLISTA",
  "CAP_CONFIRMAT",
  "LLISTA_COMPLETA",
  "REGIDORS_MIN",
  "GOVERN",
  "ALCALDIA",
] as const;
export type CriteriClau = (typeof CRITERIS_ESTAT)[number];

export interface CriteriEstat {
  criteri: CriteriClau;
  valor?: number;
}

export interface EstatCataleg {
  id: string;
  clau: string;
  nom: string;
  descripcio?: string | null;
  ordre: number;
  color: string;
  criteris: CriteriEstat[];
  presencia: boolean;
  actiu: boolean;
}

export interface EstatCandidaturaCataleg {
  id: string;
  clau: string;
  nom: string;
  ordre: number;
  color: string;
  /** PREVIA | PREPARACIO | APROVACIO | PRESENTADA | FINAL | DESCARTADA */
  fase: string;
  transicions: string[];
  terminiDies: number | null;
  actiu: boolean;
}

export interface TipusOrganCataleg {
  id: string;
  clau: string;
  nom: string;
  nivell: NivellOrganic;
  minMembres: number | null;
  maxMembres: number | null;
  membresImparell: boolean;
  mandatMesos: number | null;
  maxMandats: number | null;
  reunioCadaDies: number | null;
  constitueixAgrupacio: boolean;
  minAfiliats: number | null;
  actiu: boolean;
}

export interface TipusCarrecCataleg {
  id: string;
  clau: string;
  nom: string;
  categoria: CategoriaCarrec;
  nivells: NivellOrganic[];
  electe: boolean;
  public: boolean;
  multiple: boolean;
  actiu: boolean;
}

export interface QuadreCataleg {
  tipusOrganId: string;
  tipusCarrecId: string;
  obligatori: boolean;
  minim: number;
  maxim: number | null;
  ordre: number;
  actiu: boolean;
}

export interface ReglaCataleg {
  clau: string;
  nom: string;
  severitat: Severitat;
  activa: boolean;
  notificar: boolean;
  parametres: Record<string, unknown>;
  refEstatuts?: string | null;
}

export interface Cataleg {
  estats: EstatCataleg[];
  estatsCandidatura: EstatCandidaturaCataleg[];
  tipusOrgan: TipusOrganCataleg[];
  tipusCarrec: TipusCarrecCataleg[];
  quadre: QuadreCataleg[];
  regles: ReglaCataleg[];
}

export interface CarrecDada {
  id: string;
  tipusCarrecId: string;
  organId: string | null;
  ambitId: string | null;
  personaId: string | null;
  estat: EstatCarrec;
  dataInici: Date | null;
  dataFi: Date | null;
  vacantDes: Date | null;
  mandatNum: number | null;
}

export interface OrganDada {
  id: string;
  tipusId: string;
  ambitId: string;
  nom: string;
  estat: EstatOrgan;
  dataConstitucio: Date | null;
  dataEleccio: Date | null;
  dataFiMandat: Date | null;
  ambitsCoberts: string[];
  /** Càrrecs VIGENTS (dataFi null) */
  carrecs: CarrecDada[];
  ultimaReunio: Date | null;
}

export interface CandidatDada {
  id: string;
  personaId: string;
  ordre: number;
  suplent: boolean;
  sexe: string | null;
  estat: EstatCandidat;
  acceptacioSignada: boolean;
  elegibilitatVerificada: boolean;
  excepcioMilitancia: boolean;
}

export interface CandidaturaDada {
  id: string;
  ambitId: string;
  estatClau: string;
  capDeLlistaId: string | null;
  capConfirmat: boolean;
  primaries: boolean | null;
  dataDesignacio: Date | null;
  candidats: CandidatDada[];
}

export interface RegidorDada {
  id: string;
  ambitId: string;
  personaId: string | null;
  nom: string;
  tipusCarrecClau: string | null;
  govern: boolean;
  estat: EstatRegidor;
  mandatNum: number | null;
  dataBaixa: Date | null;
}

/** Dades mínimes d'una persona per a les regles (sense identificadors personals). */
export interface PersonaResum {
  id: string;
  ambitId: string | null;
  afiliat: boolean;
  dataAfiliacio: Date | null;
  quotaAlDia: boolean | null;
  baixa: Date | null;
}

export interface ImplantacioDada {
  ambitId: string;
  estatManualClau: string | null;
  motiuManual: string | null;
  estatClau: string | null;
  prioritat: Prioritat | null;
  etiquetes: string[];
  cobertPerAmbitId: string | null;
  responsableUserId: string | null;
  revisio: number;
  updatedAt: Date | null;
}

export interface ObjectiuDada {
  id: string;
  ambitId: string;
  eleccioId: string | null;
  tipus: TipusObjectiu;
  valorObjectiu: number;
  dataLimit: Date | null;
  assolitAt: Date | null;
}

export interface ResultatDada {
  ambitId: string;
  vots: number;
  percentatge: number | null;
  regidors: number | null;
}

export interface EleccioDada {
  id: string;
  tipus: TipusEleccio;
  nom: string;
  data: Date;
  dataConvocatoria: Date | null;
  reglaParitat: unknown;
  calendari: unknown;
}

export interface ParametresAtles {
  llindarComptadors: number;
  comptarJovesComAfiliats: boolean;
  estatPoblacioCoberta: string;
  suplentsRecomanats: Record<string, number>;
  reglaParitat: ReglaParitat;
  radarPesos: { poblacio: number; vot: number; veins: number; militancia: number; presencia: number };
  radarRadiKm: number;
  escenarisNPartits: number;
  diesConvocatoria: number;
  /**
   * Població legal per a la LOREG (mida del ple, llistes obertes, paritat) quan no coincideix
   * amb la del territori: àmbit (M08019) → habitants. Per defecte s'usa la població del
   * seed de territori (Idescat, darrera anualitat), però la que aplica és la de les xifres
   * oficials del padró que fixa el decret de convocatòria (a 1 de gener de l'any anterior a
   * les eleccions: per a les municipals del 2027, el padró a 1-1-2026).
   */
  poblacioLegal: Record<string, number>;
}

export const PARAMETRES_PER_DEFECTE: ParametresAtles = {
  llindarComptadors: 3,
  comptarJovesComAfiliats: true,
  estatPoblacioCoberta: "CANDIDATURA",
  suplentsRecomanats: { ...SUPLENTS_RECOMANATS_PER_DEFECTE },
  reglaParitat: REGLA_PARITAT_PER_DEFECTE,
  radarPesos: { poblacio: 0.2, vot: 0.3, veins: 0.2, militancia: 0.2, presencia: 0.1 },
  radarRadiKm: 15,
  escenarisNPartits: 4,
  diesConvocatoria: 54,
  poblacioLegal: {},
};

/**
 * Normalitza el paràmetre "llista.poblacioLegal": { municipis: { "08019": 1700000 } } (o
 * directament { "08019": … }); claus INE de 5 dígits o id d'àmbit (M08019).
 */
export function poblacioLegalDe(valor: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return out;
  const v = valor as Record<string, unknown>;
  const font = v.municipis && typeof v.municipis === "object" && !Array.isArray(v.municipis) ? (v.municipis as Record<string, unknown>) : v;
  for (const [k, n] of Object.entries(font)) {
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0) continue;
    const id = /^\d{5}$/.test(k) ? `M${k}` : k;
    if (/^M\d{5}$/.test(id)) out[id] = Math.floor(n);
  }
  return out;
}

/** Població a efectes de la LOREG d'un àmbit: la configurada o, si no n'hi ha, la del territori. */
export function poblacioLOREG(parametres: Pick<ParametresAtles, "poblacioLegal">, ambitId: string, poblacio: number | null | undefined): number | null {
  const o = parametres.poblacioLegal[ambitId];
  return o !== undefined ? o : poblacio ?? null;
}

/** Converteix les files d'AtlesParametre (clau → valor JSON) en paràmetres tipats. */
export function parametresDe(files: ReadonlyArray<{ clau: string; valor: unknown }>): ParametresAtles {
  const m = new Map(files.map((f) => [f.clau, f.valor]));
  const num = (k: string, d: number) => {
    const v = m.get(k);
    return typeof v === "number" && Number.isFinite(v) ? v : d;
  };
  const obj = <T>(k: string, d: T): T => {
    const v = m.get(k);
    return v && typeof v === "object" && !Array.isArray(v) ? ({ ...d, ...(v as object) } as T) : d;
  };
  return {
    llindarComptadors: Math.max(0, Math.round(num("privacitat.llindarComptadors", PARAMETRES_PER_DEFECTE.llindarComptadors))),
    comptarJovesComAfiliats: typeof m.get("estat.comptarJovesComAfiliats") === "boolean" ? (m.get("estat.comptarJovesComAfiliats") as boolean) : PARAMETRES_PER_DEFECTE.comptarJovesComAfiliats,
    estatPoblacioCoberta: typeof m.get("kpi.estatPoblacioCoberta") === "string" ? (m.get("kpi.estatPoblacioCoberta") as string) : PARAMETRES_PER_DEFECTE.estatPoblacioCoberta,
    suplentsRecomanats: obj("llista.suplentsRecomanats", PARAMETRES_PER_DEFECTE.suplentsRecomanats),
    reglaParitat: reglaParitat(m.get("paritat.regla")),
    radarPesos: obj("radar.pesos", PARAMETRES_PER_DEFECTE.radarPesos),
    radarRadiKm: num("radar.radiKm", PARAMETRES_PER_DEFECTE.radarRadiKm),
    escenarisNPartits: num("escenaris.nPartits", PARAMETRES_PER_DEFECTE.escenarisNPartits),
    diesConvocatoria: num("calendari.diesConvocatoria", PARAMETRES_PER_DEFECTE.diesConvocatoria),
    poblacioLegal: poblacioLegalDe(m.get("llista.poblacioLegal")),
  };
}

/** Instantània de dades de l'Atles (tot el que necessiten els càlculs). */
export interface DadesAtles {
  avui: Date;
  ambits: AmbitNode[];
  cataleg: Cataleg;
  parametres: ParametresAtles;
  implantacions: Map<string, ImplantacioDada>;
  /** Persones (no de baixa) per àmbit de referència */
  persones: Map<string, { total: number; afiliats: number }>;
  /** Darrer recompte agregat per àmbit i tipus */
  recomptes: Map<string, { afiliats?: number; simpatitzants?: number; contactes?: number }>;
  /** Militants joves actius per àmbit de municipi (M<ine>) */
  joves: Map<string, number>;
  /** Darrera activitat registrada per àmbit */
  activitat: Map<string, Date>;
  organs: OrganDada[];
  /** Càrrecs territorials vigents (sense òrgan) */
  carrecsTerritorials: CarrecDada[];
  /** Elecció activa (o la seleccionada) */
  eleccio: EleccioDada | null;
  candidatures: CandidaturaDada[];
  /** Regidors no donats de baixa */
  regidors: RegidorDada[];
  personesInfo: Map<string, PersonaResum>;
  objectius: ObjectiuDada[];
  /** Resultat de referència (darrera elecció amb dades) per àmbit */
  resultats: Map<string, ResultatDada>;
  /** Estat (clau) de cada àmbit fa N dies (per detectar retrocessos) */
  estatAnterior: Map<string, string>;
  qualitat: { personesSenseAmbit: number; jovesSenseIne: number };
  /** Representants generals designats per a l'elecció activa */
  representantsGenerals: number;
}
