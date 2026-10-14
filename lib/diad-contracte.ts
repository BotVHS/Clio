/**
 * Dia D — CONTRACTE entre el backend i el frontend. PUR (sense imports de servidor):
 * es pot importar des de components de client.
 *
 * - DIAD_ENUMS: valors dels enums de Prisma (per a selectors i Zod al client).
 * - Tipus de totes les respostes JSON de les rutes /api/dia-d/** i /api/public/dia-d/**.
 * - DIAD_RUTES: constructors de les URL.
 *
 * Convencions: dates en ISO 8601 (string); dates de calendari "YYYY-MM-DD"; errors
 * `{ error, code }` amb HTTP 4xx/5xx. Les mutacions de camp són idempotents per `clientId`
 * (repetir-les retorna el mateix recurs amb `duplicat: true`). DNI i telèfon mai viatgen
 * en clar excepte a /persones/[pid]/dades (auditat) i al contacte del coordinador.
 */

// ═══════════════════════════════════════════════════════════════════════════
// Enums
// ═══════════════════════════════════════════════════════════════════════════

export const DIAD_ENUMS = {
  tipusEleccio: ["MUNICIPALS", "PARLAMENT", "GENERALS", "EUROPEES", "CONSULTA", "ALTRES"],
  estatEleccio: ["PREPARACIO", "ACTIVA", "ESCRUTINI", "TANCADA", "ARXIVADA"],
  nivell: ["NACIONAL", "VEGUERIA", "COMARCA", "MUNICIPI", "COLEGI"],
  rol: ["INTERVENTOR", "INTERVENTOR_SUPLENT", "APODERAT", "COORDINADOR"],
  estatAcreditacio: ["PENDENT_DADES", "PREPARADA", "PRESENTADA_JE", "ACREDITADA", "REBUTJADA", "ANULLADA"],
  torn: ["COMPLET", "MATI", "TARDA", "ESCRUTINI"],
  fase: ["PREPARACIO", "CONSTITUCIO", "OBERTURA", "VOTACIO", "TANCAMENT", "VOT_CORREU", "ESCRUTINI", "ACTES", "LLIURAMENT", "POSTERIOR"],
  tipusCheckin: ["ARRIBADA", "RELLEU", "SORTIDA", "ABSENT"],
  gravetat: ["BAIXA", "MITJANA", "ALTA", "CRITICA"],
  tipusSollicitud: ["AJUDA", "SUBSTITUCIO", "RELLEU_MENJAR", "MATERIAL", "CONSULTA_LEGAL", "APODERAT_NECESSARI", "TRANSPORT", "ACREDITACIO", "ALTRES"],
  prioritat: ["BAIXA", "NORMAL", "ALTA", "URGENT"],
  estatTriatge: ["OBERTA", "PRESA", "EN_CURS", "RESOLTA", "CANCELLADA", "DESCARTADA"],
  estatActa: ["PENDENT_IA", "PROCESSANT_IA", "PENDENT_REVISIO", "VALIDADA", "AMB_DISCREPANCIES", "REBUTJADA"],
  fontRecompte: ["INTERVENTOR", "ACTA_IA", "ACTA_VALIDADA", "PROVISIONAL", "OFICIAL"],
  tipusMissatge: ["AVIS", "ALERTA", "INSTRUCCIO"],
  valorChecklist: ["SI", "NO", "NA"],
  tipusDocument: ["ESCRUTINI", "SESSIO", "CONSTITUCIO", "SOBRES", "ALTRES"],
  estatCobertura: ["COBERTA", "ASSIGNADA", "ABSENT", "SENSE_INTERVENTOR"],
  estatAcces: ["ACTIU", "CADUCAT", "REVOCAT", "BLOQUEJAT"],
  exportacio: ["credencials-jez", "cobertura", "incidencies", "resultats"],
} as const;

export type TipusEleccio = (typeof DIAD_ENUMS.tipusEleccio)[number];
export type EstatEleccio = (typeof DIAD_ENUMS.estatEleccio)[number];
export type NivellAmbit = (typeof DIAD_ENUMS.nivell)[number];
export type RolPersona = (typeof DIAD_ENUMS.rol)[number];
export type EstatAcreditacio = (typeof DIAD_ENUMS.estatAcreditacio)[number];
export type Torn = (typeof DIAD_ENUMS.torn)[number];
export type Fase = (typeof DIAD_ENUMS.fase)[number];
export type TipusCheckin = (typeof DIAD_ENUMS.tipusCheckin)[number];
export type Gravetat = (typeof DIAD_ENUMS.gravetat)[number];
export type TipusSollicitud = (typeof DIAD_ENUMS.tipusSollicitud)[number];
export type Prioritat = (typeof DIAD_ENUMS.prioritat)[number];
export type EstatTriatge = (typeof DIAD_ENUMS.estatTriatge)[number];
export type EstatActa = (typeof DIAD_ENUMS.estatActa)[number];
export type FontRecompte = (typeof DIAD_ENUMS.fontRecompte)[number];
export type TipusMissatge = (typeof DIAD_ENUMS.tipusMissatge)[number];
export type ValorChecklist = (typeof DIAD_ENUMS.valorChecklist)[number];
export type TipusDocument = (typeof DIAD_ENUMS.tipusDocument)[number];
export type EstatCobertura = (typeof DIAD_ENUMS.estatCobertura)[number];
export type EstatAcces = (typeof DIAD_ENUMS.estatAcces)[number];
export type TipusExportacio = (typeof DIAD_ENUMS.exportacio)[number];
export type KindElement = "INCIDENCIA" | "SOLLICITUD";

/** Etiquetes en català per a la UI. */
export const DIAD_ETIQUETES = {
  tipusEleccio: { MUNICIPALS: "Municipals", PARLAMENT: "Parlament de Catalunya", GENERALS: "Generals", EUROPEES: "Europees", CONSULTA: "Consulta", ALTRES: "Altres" },
  estatEleccio: { PREPARACIO: "En preparació", ACTIVA: "Activa (en directe)", ESCRUTINI: "Escrutini", TANCADA: "Tancada", ARXIVADA: "Arxivada" },
  nivell: { NACIONAL: "Nacional", VEGUERIA: "Vegueria", COMARCA: "Comarca", MUNICIPI: "Municipi", COLEGI: "Col·legi" },
  rol: { INTERVENTOR: "Interventor/a", INTERVENTOR_SUPLENT: "Interventor/a suplent", APODERAT: "Apoderat/ada", COORDINADOR: "Coordinador/a" },
  estatAcreditacio: { PENDENT_DADES: "Pendent de dades", PREPARADA: "Llesta per presentar", PRESENTADA_JE: "Presentada a la Junta", ACREDITADA: "Acreditada", REBUTJADA: "Rebutjada", ANULLADA: "Anul·lada" },
  torn: { COMPLET: "Tota la jornada", MATI: "Matí", TARDA: "Tarda", ESCRUTINI: "Escrutini" },
  fase: { PREPARACIO: "Preparació", CONSTITUCIO: "Constitució", OBERTURA: "Obertura", VOTACIO: "Votació", TANCAMENT: "Tancament", VOT_CORREU: "Vot per correu", ESCRUTINI: "Escrutini", ACTES: "Actes", LLIURAMENT: "Lliurament", POSTERIOR: "Post-escrutini" },
  gravetat: { BAIXA: "Informativa", MITJANA: "Lleu", ALTA: "Greu", CRITICA: "Crítica" },
  tipusSollicitud: { AJUDA: "Ajuda", SUBSTITUCIO: "Substitució (no puc continuar)", RELLEU_MENJAR: "Relleu per fer una pausa", MATERIAL: "Falta material", CONSULTA_LEGAL: "Consulta legal urgent", APODERAT_NECESSARI: "Necessito un apoderat més", TRANSPORT: "Transport o desplaçament", ACREDITACIO: "Problema amb l'acreditació", ALTRES: "Altres" },
  prioritat: { BAIXA: "Baixa", NORMAL: "Normal", ALTA: "Alta", URGENT: "Urgent" },
  estatTriatge: { OBERTA: "Nova", PRESA: "Assignada", EN_CURS: "En gestió", RESOLTA: "Resolta", CANCELLADA: "Cancel·lada", DESCARTADA: "No es pot atendre / descartada" },
  estatActa: { PENDENT_IA: "En cua", PROCESSANT_IA: "Llegint", PENDENT_REVISIO: "Pendent de revisió", VALIDADA: "Validada", AMB_DISCREPANCIES: "Amb discrepàncies", REBUTJADA: "Rebutjada" },
  fontRecompte: { INTERVENTOR: "Recompte paral·lel", ACTA_IA: "Lectura IA de l'acta", ACTA_VALIDADA: "Acta validada", PROVISIONAL: "Provisional oficial", OFICIAL: "Oficial (escrutini general)" },
  estatCobertura: { COBERTA: "Coberta", ASSIGNADA: "Assignada (sense check-in)", ABSENT: "Absent", SENSE_INTERVENTOR: "Sense interventor" },
} as const;

// ═══════════════════════════════════════════════════════════════════════════
// Comuns
// ═══════════════════════════════════════════════════════════════════════════

export interface ErrorResposta {
  error: string;
  code: string;
}

export interface Pagina<T> {
  items: T[];
  /** Cursor per a la pàgina següent (null si no n'hi ha) */
  seguent: string | null;
  total: number;
}

export interface Ok {
  ok: true;
}

export interface Ambit {
  nivell: NivellAmbit;
  vegueriaCodi?: string | null;
  comarcaCodi?: string | null;
  municipiIne?: string | null;
  colegiId?: string | null;
}

export interface AmbitEtiquetat extends Ambit {
  etiqueta: string;
}

export interface ProblemaActa {
  id: string;
  nivell: "ERROR" | "AVIS";
  gravetat: "S1" | "S2" | "S3" | "S4";
  missatge: string;
  camp?: string;
  diferencia?: number;
  candidaturaId?: string;
}

export interface ResultatValidacio {
  ok: boolean;
  errors: ProblemaActa[];
  avisos: ProblemaActa[];
  suma: { candidatures: number; valids: number; total: number };
  participacio: number | null;
}

export interface FitaCalendari {
  id: string;
  offsetDies: number;
  data: string;
  hora?: string;
  titol: string;
  base: string;
  accio: string;
  critica: boolean;
}

export interface ConfigEscalat {
  minuts: Record<Prioritat, number>;
  sla: Record<Prioritat, number>;
  nomesEnDirecte: boolean;
}

export interface ConfigAlertes {
  horaCheckin: string;
  minutsActaPendent: number;
  maxVotantsMinut: number;
}

export type ConfigMunicipis = Record<string, { poblacio?: number | null; regidors?: number | null }>;

// ═══════════════════════════════════════════════════════════════════════════
// Clio: eleccions i catàleg
// ═══════════════════════════════════════════════════════════════════════════

export interface EleccioResum {
  id: string;
  nom: string;
  tipus: TipusEleccio;
  data: string;
  estat: EstatEleccio;
  ambitDescripcio: string | null;
  horaObertura: string;
  horaTancament: string;
  createdAt: string;
}

export interface EleccioDetall extends EleccioResum {
  configEscalat: ConfigEscalat;
  configAlertes: ConfigAlertes;
  configMunicipis: ConfigMunicipis;
  horesAvanc: string[];
  iaPermetExterna: boolean;
  purgaDadesAt: string | null;
  dadesPurgadesAt: string | null;
  calendari: FitaCalendari[];
  terminiInterventorsTancat: boolean;
  difusioResultatsDes: string;
  comptadors: { candidatures: number; colegis: number; meses: number; persones: number; assignacions: number; coordinadors: number; accessosActius: number };
}

/** GET /api/dia-d/eleccions */
export interface EleccionsResposta {
  items: EleccioResum[];
}

export interface Candidatura {
  id: string;
  sigles: string;
  nom: string;
  color: string | null;
  propia: boolean;
  ambitIne: string;
  circumscripcio: string | null;
  ordre: number;
  sinonims: string[];
}

export interface Colegi {
  id: string;
  nom: string;
  adreca: string | null;
  municipiIne: string;
  municipiNom: string | null;
  comarcaCodi: string | null;
  vegueriaCodi: string | null;
  lat: number | null;
  lng: number | null;
  notes: string | null;
  meses: number;
}

export interface Mesa {
  id: string;
  codi: string;
  provincia: string;
  municipiIne: string;
  municipiNom: string | null;
  districte: string;
  seccio: string;
  mesa: string;
  electors: number | null;
  colegiId: string | null;
  colegiNom: string | null;
  comarcaCodi: string | null;
  vegueriaCodi: string | null;
  prioritaria: boolean;
  constituidaAt: string | null;
  tancadaAt: string | null;
  /** Només amb ?ambCobertura=1 */
  cobertura?: { estat: EstatCobertura; interventors: number; presents: number; darrerCheckinAt: string | null };
}

// ═══════════════════════════════════════════════════════════════════════════
// Clio: persones, assignacions, coordinació i accessos
// ═══════════════════════════════════════════════════════════════════════════

/** Persona minimitzada (llistats): mai DNI ni telèfon en clar. */
export interface PersonaMinima {
  id: string;
  nom: string;
  rolPrincipal: RolPersona;
  /** "***234X" */
  dniMascara: string | null;
  /** "6•••••••12" */
  telefonMascara: string | null;
  teEmail: boolean;
  municipiIne: string | null;
  /** Mesa indicada a la importació quan no s'hi va poder assignar (termini tancat) */
  mesaPreferidaId: string | null;
  userId: string | null;
  actiu: boolean;
  consentiment: boolean;
  assignacions: number;
  createdAt: string;
}

/** GET /api/dia-d/eleccions/[id]/persones/[pid]/dades (auditat; permís diad.persones.dni) */
export interface PersonaDades {
  id: string;
  nom: string;
  dni: string | null;
  telefon: string | null;
  email: string | null;
  notes: string | null;
}

export interface Elegibilitat {
  potVotarALaMesa: boolean | null;
  avisos: string[];
}

export interface Assignacio {
  id: string;
  personaId: string;
  personaNom: string;
  rol: RolPersona;
  mesaId: string | null;
  mesaCodi: string | null;
  colegiId: string | null;
  colegiNom: string | null;
  municipiIne: string | null;
  torn: Torn;
  estatAcreditacio: EstatAcreditacio;
  acreditacioRef: string | null;
  acreditacioAt: string | null;
  elegibilitat: Elegibilitat | null;
}

export interface ConflicteAssignacio {
  tipus: "DUES_MESES_MATEIX_TORN" | "INTERVENTOR_I_APODERAT" | "MASSA_INTERVENTORS";
  personaId?: string;
  mesaId?: string;
  assignacioIds: string[];
  missatge: string;
}

/** GET /api/dia-d/eleccions/[id]/assignacions */
export interface AssignacionsResposta {
  items: Assignacio[];
  conflictes: ConflicteAssignacio[];
  terminiInterventorsTancat: boolean;
  resum: { meses: number; mesesAmbInterventor: number; senseInterventor: number };
}

export interface Coordinacio extends AmbitEtiquetat {
  id: string;
  personaId: string;
  personaNom: string;
  telefonMascara: string | null;
  principal: boolean;
  actiu: boolean;
  tornInici: string | null;
  tornFi: string | null;
  /** Elements oberts assignats a aquest coordinador */
  carrega: number;
}

export interface GraoCadena {
  ambit: AmbitEtiquetat;
  coordinadors: { personaId: string; nom: string }[];
}

/** GET /api/dia-d/eleccions/[id]/coordinacions (amb ?mesaId= inclou la cadena d'escalada) */
export interface CoordinacionsResposta {
  items: Coordinacio[];
  cadena: GraoCadena[] | null;
  cobertura: { municipisAmbMeses: number; municipisAmbCoordinador: number; colegisSenseCoordinador: number };
}

export interface Acces {
  id: string;
  personaId: string;
  personaNom: string;
  estat: EstatAcces;
  caducaAt: string;
  revocatAt: string | null;
  bloquejatFins: string | null;
  darrerAccesAt: string | null;
  enviatPer: string | null;
  intentsFallits: number;
  createdAt: string;
}

/** GET /api/dia-d/eleccions/[id]/accessos */
export interface AccessosResposta {
  items: Acces[];
}

/** POST /api/dia-d/eleccions/[id]/accessos — l'enllaç i el PIN NOMÉS es mostren aquesta vegada */
export interface AccessosGenerats {
  items: { personaId: string; nom: string; accesId: string; enllac: string; pin: string; caducaAt: string; enviatWhatsApp: boolean; errorWhatsApp: string | null }[];
}

// ═══════════════════════════════════════════════════════════════════════════
// Importacions
// ═══════════════════════════════════════════════════════════════════════════

export interface ErrorFila {
  fila: number;
  missatge: string;
}

/** POST /api/dia-d/eleccions/[id]/import/{meses|persones|resultats} amb mode=previsualitza|confirma */
export interface ImportResposta {
  mode: "previsualitza" | "confirma";
  files: number;
  valides: number;
  errors: ErrorFila[];
  avisos: ErrorFila[];
  /** Columnes reconegudes: camp → capçalera del fitxer */
  columnes: Record<string, string>;
  /** Primeres files interpretades (previsualització) */
  mostra: Record<string, unknown>[];
  /** Només en confirmar */
  resultat?: { creats: number; actualitzats: number; omesos: number; detall?: Record<string, number> };
}

// ═══════════════════════════════════════════════════════════════════════════
// War room
// ═══════════════════════════════════════════════════════════════════════════

export interface AlertaWarRoom {
  clau: string;
  tipus: string;
  gravetat: Gravetat;
  missatge: string;
  mesaId?: string | null;
  colegiId?: string | null;
  municipiIne?: string | null;
  regla?: string;
  valor?: number;
  ack: { at: string; perUserId: string | null; nota: string | null } | null;
}

export interface AgregatCobertura {
  nivell: NivellAmbit;
  ref: string;
  etiqueta: string;
  meses: number;
  cobertes: number;
  assignades: number;
  senseInterventor: number;
  prioritariesSenseInterventor: number;
  percentatge: number;
}

export interface KpisWarRoom {
  meses: number;
  ambInterventor: number;
  cobertes: number;
  senseInterventor: number;
  prioritariesSenseInterventor: number;
  incidenciesObertes: number;
  incidenciesCritiques: number;
  sollicitudsObertes: number;
  senseAssignar: number;
  vencudes: number;
  actesRebudes: number;
  actesValidades: number;
  actesDiscrepants: number;
  actesEnCuaIa: number;
  /** Participació agregada de les meses amb dades a la darrera hora de control */
  participacio: { hora: string; votants: number; electors: number; percentatge: number } | null;
}

export interface FeedElement {
  kind: KindElement;
  id: string;
  titol: string;
  gravetat: Gravetat | null;
  prioritat: Prioritat;
  estat: EstatTriatge;
  nivellActual: NivellAmbit;
  mesaCodi: string | null;
  municipiIne: string;
  updatedAt: string;
  createdAt: string;
}

/** GET /api/dia-d/eleccions/[id]/warroom (?des=ISO per a deltes; ETag/304) */
export interface WarRoomResposta {
  generatAt: string;
  eleccio: EleccioResum;
  enDirecte: boolean;
  kpis: KpisWarRoom;
  coberturaPerVegueria: AgregatCobertura[];
  coberturaPerComarca: AgregatCobertura[];
  coberturaPerMunicipi: AgregatCobertura[];
  /** Elements canviats des de `des` (o els 50 darrers) */
  feed: FeedElement[];
  alertes: AlertaWarRoom[];
  alertesCritiquesSenseAck: number;
}

// ═══════════════════════════════════════════════════════════════════════════
// Missatges de difusió (avisos)
// ═══════════════════════════════════════════════════════════════════════════

export interface MissatgeDifusio {
  id: string;
  tipus: TipusMissatge;
  text: string;
  destiNivell: NivellAmbit | null;
  destiRef: string | null;
  destiRol: RolPersona | null;
  requereixConfirmacio: boolean;
  createdAt: string;
  autor: string | null;
  estadistica: { destinataris: number; llegits: number; confirmats: number };
}

/** GET /api/dia-d/eleccions/[id]/missatges */
export interface MissatgesResposta {
  items: MissatgeDifusio[];
}

// ═══════════════════════════════════════════════════════════════════════════
// Actes i recomptes
// ═══════════════════════════════════════════════════════════════════════════

export interface LiniaRecompte {
  candidaturaId: string;
  sigles: string;
  vots: number;
}

export interface Recompte {
  id: string;
  font: FontRecompte;
  electors: number | null;
  votants: number;
  nuls: number;
  blanc: number;
  valids: number | null;
  certificacions: number | null;
  linies: LiniaRecompte[];
  updatedAt: string;
}

export interface FitxerMeta {
  id: string;
  mimeType: string;
  mida: number;
  sha256: string;
  sha256Original: string | null;
  tipusDocument: string | null;
  capturatAt: string | null;
  createdAt: string;
  /** URL per descarregar-lo (auditat) */
  url: string;
}

export interface ValorsExtretsIA {
  electors: number | null;
  certificacions: number | null;
  votants: number | null;
  nuls: number | null;
  blanc: number | null;
  valids: number | null;
  candidatures: { sigles: string; candidaturaId: string | null; vots: number | null; confianca: number | null }[];
  confianca: Record<string, number>;
  /** Text addicional llegit (signatures, observacions) */
  observacions: string | null;
}

export interface DiscrepanciesActa {
  validacio: ResultatValidacio;
  /** Comparació amb el recompte paral·lel de l'interventor i amb el provisional */
  comparacions: { font: FontRecompte; coincideix: boolean; problemes: ProblemaActa[]; transposicions: { a: string; b: string }[] }[];
  /** Validació aritmètica feta per l'interventor al mòbil */
  validacioInterventor?: ResultatValidacio | null;
  /** Xifres de l'acta verificades per l'interventor al mòbil (si les ha enviat) */
  valorsInterventor?: {
    electors?: number | null;
    certificacions?: number | null;
    votants: number | null;
    nuls: number | null;
    blanc: number | null;
    valids?: number | null;
    linies: { candidaturaId: string; vots: number | null }[];
  } | null;
}

export interface ActaResum {
  id: string;
  mesaId: string;
  mesaCodi: string;
  municipiIne: string;
  colegiNom: string | null;
  estat: EstatActa;
  iaProveidor: string | null;
  iaModel: string | null;
  iaError: string | null;
  fitxers: number;
  problemes: number;
  validacions: number;
  validadaAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** GET /api/dia-d/eleccions/[id]/actes */
export interface ActesResposta extends Pagina<ActaResum> {
  resum: Record<EstatActa, number> & { meses: number; mesesAmbActa: number };
}

export interface ValidacioActa {
  perUserId?: string | null;
  perPersonaId?: string | null;
  at: string;
  /** Empremta de les xifres validades: una segona validació només compta si és de les mateixes xifres */
  empremta?: string | null;
}

/** GET /api/dia-d/eleccions/[id]/actes/[aid] */
export interface ActaDetall extends ActaResum {
  mesa: Mesa;
  candidatures: Candidatura[];
  valorsExtrets: ValorsExtretsIA | null;
  discrepancies: DiscrepanciesActa | null;
  validacionsDetall: ValidacioActa[];
  fitxersDetall: FitxerMeta[];
  recomptes: Recompte[];
  /** Cal una segona validació independent (hi ha discrepàncies) */
  requereixDobleValidacio: boolean;
}

/** POST …/actes/[aid]/validar */
export interface ValidarActaResposta {
  acta: ActaResum;
  validacio: ResultatValidacio;
  pendentSegonaValidacio: boolean;
}

/** POST /api/dia-d/eleccions/[id]/missatge-curt */
export interface MissatgeCurtResposta {
  interpretat: {
    mesaCodi: string | null;
    mesaId: string | null;
    electors?: number;
    votants?: number;
    nuls?: number;
    blanc?: number;
    linies: { sigles: string; candidaturaId: string | null; vots: number }[];
  };
  errors: string[];
  validacio: ResultatValidacio | null;
  registrat: boolean;
}

// ═══════════════════════════════════════════════════════════════════════════
// Resultats
// ═══════════════════════════════════════════════════════════════════════════

export interface ResultatCandidatura {
  candidaturaId: string;
  sigles: string;
  propia: boolean;
  vots: number;
  percentatge: number;
}

export interface ResultatAgregat {
  meses: number;
  electors: number;
  votants: number;
  nuls: number;
  blanc: number;
  valids: number;
  candidatures: ResultatCandidatura[];
}

export interface SimulacioEscons {
  escons: number;
  llindarPct: number;
  llindarVots: number;
  repartiment: { candidaturaId: string; sigles: string; escons: number; perGuanyar: number | null; perPerdre: number | null; perLlindar: number | null }[];
  ultimEsco: string | null;
  seguentEsco: string | null;
  /** Vots que separen l'últim escó del primer que es queda fora */
  margeUltimEsco: number | null;
}

export interface ResultatCircumscripcio {
  ref: string;
  etiqueta: string;
  /** Recompte propi: per a cada mesa, la millor font pròpia (acta validada > lectura IA > paral·lel) */
  propi: ResultatAgregat;
  provisional: ResultatAgregat | null;
  oficial: ResultatAgregat | null;
  /** Diferències propi vs provisional en punts percentuals per candidatura */
  diferenciesPp: { candidaturaId: string; sigles: string; pp: number; vots: number }[];
  simulacio: SimulacioEscons | null;
  mesesAmbDiscrepancia: string[];
}

/** GET /api/dia-d/eleccions/[id]/resultats */
export interface ResultatsResposta {
  generatAt: string;
  difusioPermesa: boolean;
  avis: string;
  coberturaMostra: { meses: number; ambRecomptePropi: number; percentatge: number };
  total: { propi: ResultatAgregat; provisional: ResultatAgregat | null; oficial: ResultatAgregat | null };
  circumscripcions: ResultatCircumscripcio[];
  /** `fiable` és fals amb menys de 30 meses: l'interval és només orientatiu */
  projeccio: { candidaturaId: string; quota: number; ic95: [number, number]; n: number; fiable: boolean } | null;
}

// ═══════════════════════════════════════════════════════════════════════════
// Incidències i sol·licituds (Clio i camp)
// ═══════════════════════════════════════════════════════════════════════════

export interface PersonaBreu {
  id: string;
  nom: string;
}

export interface EstatSla {
  slaMinuts: number;
  esperaMinuts: number;
  fraccio: number;
  vencut: boolean;
  color: "VERD" | "AMBRE" | "VERMELL";
}

export interface ElementCua {
  kind: KindElement;
  id: string;
  /** Incidència: codi del catàleg; sol·licitud: tipus */
  codi: string;
  titol: string;
  descripcio: string | null;
  gravetat: Gravetat | null;
  prioritat: Prioritat;
  estat: EstatTriatge;
  nivellActual: NivellAmbit;
  escalats: number;
  mesaId: string | null;
  mesaCodi: string | null;
  colegiId: string | null;
  colegiNom: string | null;
  municipiIne: string;
  creadaPer: PersonaBreu | null;
  assignadaA: PersonaBreu | null;
  protestaFormulada?: boolean;
  consignadaActa?: boolean;
  reclamacioJE?: boolean;
  incidenciaId?: string | null;
  resolucio: string | null;
  sla: EstatSla;
  puntuacio: number;
  missatgesNoLlegits?: number;
  darrerMissatge: { text: string; autor: string | null; at: string } | null;
  fitxers: number;
  createdAt: string;
  updatedAt: string;
  ocorregudaAt?: string;
  escalaAt: string | null;
  presaAt: string | null;
  primeraRespostaAt: string | null;
  resoltaAt: string | null;
  /** Accions permeses a l'actor actual */
  permisos: { actuar: boolean; respondre: boolean; cancellar: boolean; retornar: boolean };
  /** Versió per a concurrència optimista (envia-la com a `versio` al PATCH) */
  versio: string;
}

/** GET /api/public/dia-d/coord/cua i GET /api/dia-d/eleccions/[id]/incidencies */
export interface CuaResposta {
  generatAt: string;
  items: ElementCua[];
  resum: { obertes: number; vencudes: number; senseAssignar: number; meves: number; escalades: number; resoltesAvui: number; tempsMitjaPrimeraRespostaMin: number | null };
  ambits: AmbitEtiquetat[];
}

/** PATCH /api/public/dia-d/coord/[entitat]/[id] */
export interface AccioCuaResposta {
  element: ElementCua;
  /** Si s'ha convertit una sol·licitud en incidència */
  incidenciaCreadaId?: string;
}

export interface MissatgeFil {
  id: string;
  text: string;
  intern: boolean;
  autor: string | null;
  propi: boolean;
  createdAt: string;
}

/** GET/POST /api/public/dia-d/fils/[tipus]/[id]/missatges */
export interface FilResposta {
  items: MissatgeFil[];
}

export interface EscalatHistoric {
  deNivell: NivellAmbit;
  aNivell: NivellAmbit;
  motiu: string;
  at: string;
}

/** GET /api/public/dia-d/incidencies/[iid] i /sollicituds/[sid] */
export interface ElementDetallResposta {
  element: ElementCua;
  escalades: EscalatHistoric[];
}

/** 409 de POST /api/public/dia-d/sollicituds quan ja n'hi ha una d'oberta del mateix tipus */
export interface SollicitudJaObertaError extends ErrorResposta {
  code: "JA_OBERTA";
  sollicitudId: string;
  createdAt: string;
}

/** 409 de PATCH /api/public/dia-d/coord/[entitat]/[id] amb `versio` desfasada */
export interface ConflicteError extends ErrorResposta {
  code: "CONFLICTE";
  element: ElementCua;
}

/** POST /api/public/dia-d/incidencies/[iid]/fotos */
export interface FotosResposta {
  fitxers: { id: string; sha256: string; sha256Original: string; coincideixHashClient: boolean | null }[];
}

/** DELETE /api/dia-d/eleccions/[id]/coordinacions/[cid] */
export interface CoordinacioEliminadaResposta {
  ok: true;
  reassignats: number;
}

/** DELETE /api/dia-d/eleccions/[id]/accessos */
export interface AccessosRevocatsResposta {
  ok: true;
  revocats: number;
}

/**
 * Codis d'error específics del Dia D (camp `code` de l'error) que la UI ha de tractar:
 * CONSENTIMENT_REQUERIT (409, cal demanar el consentiment RGPD), PIN_INCORRECTE (401),
 * BLOQUEJAT (423), ENLLAC_INVALID (410), TERMINI_INTERVENTORS (409, T-3), MAXIM_INTERVENTORS (409),
 * TITULAR_EXISTENT (409), JA_OBERTA (409), CONFLICTE (409), SEGONA_VALIDACIO (409),
 * MOTIU_REQUERIT (400), ABANS_DHORA (423, resultats abans del tancament), FORA_AMBIT (403/409),
 * SENSE_PERSONA (403, usuari de Clio sense fitxa), RATE_LIMITED (429).
 */
export const DIAD_CODIS_ERROR = [
  "CONSENTIMENT_REQUERIT",
  "PIN_INCORRECTE",
  "BLOQUEJAT",
  "ENLLAC_INVALID",
  "TERMINI_INTERVENTORS",
  "MAXIM_INTERVENTORS",
  "TITULAR_EXISTENT",
  "JA_OBERTA",
  "CONFLICTE",
  "SEGONA_VALIDACIO",
  "MOTIU_REQUERIT",
  "ABANS_DHORA",
  "FORA_AMBIT",
  "SENSE_PERSONA",
  "RATE_LIMITED",
] as const;

// ═══════════════════════════════════════════════════════════════════════════
// Camp (interventor / apoderat / coordinador) — /api/public/dia-d/*
// ═══════════════════════════════════════════════════════════════════════════

/** POST /api/public/dia-d/sessio */
export interface SessioResposta {
  ok: true;
  caducaAt: string;
  persona: { nom: string; rol: RolPersona };
}

export interface CoordinadorContacte {
  nom: string;
  nivell: NivellAmbit;
  etiqueta: string;
  /** Telèfon en clar (E.164 sense "+") per a tel:/wa.me; només el del coordinador */
  telefon: string | null;
}

export interface MesaCamp {
  assignacioId: string;
  rol: RolPersona;
  torn: Torn;
  estatAcreditacio: EstatAcreditacio;
  mesa: Mesa | null;
  colegi: { id: string; nom: string; adreca: string | null; lat: number | null; lng: number | null } | null;
  /** Apoderats: meses del col·legi o municipi on poden actuar */
  mesesAccessibles: { id: string; codi: string; teInterventor: boolean }[];
  candidatures: Candidatura[];
  darrerCheckin: { tipus: TipusCheckin; at: string } | null;
  checklist: Record<string, { valor: ValorChecklist; nota: string | null; at: string }>;
  participacio: { hora: string; votants: number }[];
  recompte: Recompte | null;
  actes: { id: string; estat: EstatActa; createdAt: string }[];
  elegibilitat: Elegibilitat | null;
  coordinadors: CoordinadorContacte[];
}

export interface AvisCamp {
  id: string;
  tipus: TipusMissatge;
  text: string;
  createdAt: string;
  requereixConfirmacio: boolean;
  llegitAt: string | null;
  confirmatAt: string | null;
}

/** GET /api/public/dia-d/jo */
export interface JoResposta {
  serverTime: string;
  persona: { id: string; nom: string; rolPrincipal: RolPersona; consentiment: boolean } | null;
  /** Usuari de Clio que entra sense fitxa de persona (war room) */
  usuariClio: boolean;
  eleccio: EleccioResum & { horesAvanc: string[]; diesFins: number; enDirecte: boolean };
  meses: MesaCamp[];
  esCoordinador: boolean;
  ambits: AmbitEtiquetat[];
  avisos: AvisCamp[];
  elements: { incidenciesObertes: number; sollicitudsObertes: number; respostesNoLlegides: number };
  permisos: { warroom: boolean; warroomEdit: boolean };
}

/** POST /api/public/dia-d/checkin */
export interface CheckinResposta {
  id: string;
  tipus: TipusCheckin;
  at: string;
  duplicat: boolean;
}

/** PUT /api/public/dia-d/checklist */
export interface ChecklistResposta {
  desades: number;
  progres: Record<string, { total: number; fets: number; percentatge: number; critics: number; criticsPendents: number; criticsNo: number }>;
  /** Ítems marcats NO amb incidència suggerida */
  suggeriments: { itemId: string; incidencia: string; titol: string }[];
}

/** PUT /api/public/dia-d/participacio */
export interface ParticipacioResposta {
  hora: string;
  votants: number;
  percentatge: number | null;
  avisos: string[];
}

/** POST /api/public/dia-d/incidencies i /sollicituds */
export interface CreacioCampResposta {
  element: ElementCua;
  duplicat: boolean;
}

/** GET /api/public/dia-d/incidencies i /sollicituds (les pròpies, o les de l'àmbit si és coordinador) */
export interface ElementsCampResposta {
  items: ElementCua[];
}

/** PUT /api/public/dia-d/recompte */
export interface RecompteResposta {
  recompte: Recompte;
  validacio: ResultatValidacio;
}

/** POST /api/public/dia-d/actes (multipart) */
export interface ActaPujadaResposta {
  actaId: string;
  estat: EstatActa;
  fitxers: { id: string; sha256: string; sha256Original: string; coincideixHashClient: boolean | null }[];
  duplicat: boolean;
  validacio: ResultatValidacio | null;
  /** Comparació de les xifres de l'acta amb el recompte paral·lel (C-02/C-03/C-04) en el moment de l'enviament */
  comparacions: DiscrepanciesActa["comparacions"];
}

/** GET /api/public/dia-d/coord/cobertura */
export interface CoberturaCoordResposta {
  generatAt: string;
  ambits: AmbitEtiquetat[];
  kpis: Pick<KpisWarRoom, "meses" | "ambInterventor" | "cobertes" | "senseInterventor" | "prioritariesSenseInterventor">;
  colegis: {
    id: string;
    nom: string;
    municipiIne: string;
    meses: { id: string; codi: string; estat: EstatCobertura; prioritaria: boolean; interventors: { nom: string; checkinAt: string | null }[]; incidenciesObertes: number; actaEstat: EstatActa | null }[];
  }[];
  mesesSenseColegi: number;
}

/** GET /api/public/dia-d/contingut — contingut estàtic per a ús sense connexió */
export interface ContingutResposta {
  versio: string;
  checklists: unknown[];
  incidencies: unknown[];
  incidenciesRapides: { clau: string; etiqueta: string; codi: string }[];
  plantilles: unknown[];
  guia: unknown[];
  principis: { titol: string; text: string }[];
  preguntesPaperetes: unknown[];
  avisGuia: string;
}

/** POST /api/dia-d/eleccions/[id]/mostra — mostra PVT estratificada */
export interface MostraResposta {
  sembra: number;
  n: number;
  meses: { id: string; codi: string; municipiIne: string; estrat: string }[];
  estrats: Record<string, number>;
  marcades: number;
}

/** POST /api/dia-d/eleccions/[id]/simulacre */
export interface SimulacreResposta {
  sollicitudId: string;
  nivellInicial: NivellAmbit;
  cadena: GraoCadena[];
}

// ═══════════════════════════════════════════════════════════════════════════
// Rutes
// ═══════════════════════════════════════════════════════════════════════════

const e = (id: string) => `/api/dia-d/eleccions/${encodeURIComponent(id)}`;

export const DIAD_RUTES = {
  // ── Clio (sessió + permisos diad.*) ──
  eleccions: "/api/dia-d/eleccions",
  eleccio: (id: string) => e(id),
  candidatures: (id: string) => `${e(id)}/candidatures`,
  candidatura: (id: string, cid: string) => `${e(id)}/candidatures/${cid}`,
  colegis: (id: string) => `${e(id)}/colegis`,
  colegi: (id: string, cid: string) => `${e(id)}/colegis/${cid}`,
  meses: (id: string) => `${e(id)}/meses`,
  mesa: (id: string, mid: string) => `${e(id)}/meses/${mid}`,
  persones: (id: string) => `${e(id)}/persones`,
  persona: (id: string, pid: string) => `${e(id)}/persones/${pid}`,
  personaDades: (id: string, pid: string) => `${e(id)}/persones/${pid}/dades`,
  assignacions: (id: string) => `${e(id)}/assignacions`,
  assignacio: (id: string, aid: string) => `${e(id)}/assignacions/${aid}`,
  coordinacions: (id: string) => `${e(id)}/coordinacions`,
  coordinacio: (id: string, cid: string) => `${e(id)}/coordinacions/${cid}`,
  accessos: (id: string) => `${e(id)}/accessos`,
  importMeses: (id: string) => `${e(id)}/import/meses`,
  importPersones: (id: string) => `${e(id)}/import/persones`,
  importResultats: (id: string) => `${e(id)}/import/resultats`,
  warroom: (id: string) => `${e(id)}/warroom`,
  missatges: (id: string) => `${e(id)}/missatges`,
  alertaAck: (id: string, clau: string) => `${e(id)}/alertes/${encodeURIComponent(clau)}/ack`,
  incidencies: (id: string) => `${e(id)}/incidencies`,
  dossier: (id: string, iid: string, idioma: "ca" | "es" = "ca") => `${e(id)}/incidencies/${iid}/dossier?idioma=${idioma}`,
  actes: (id: string) => `${e(id)}/actes`,
  acta: (id: string, aid: string) => `${e(id)}/actes/${aid}`,
  actaValidar: (id: string, aid: string) => `${e(id)}/actes/${aid}/validar`,
  actaReprocessar: (id: string, aid: string) => `${e(id)}/actes/${aid}/reprocessar`,
  fitxer: (id: string, fid: string) => `${e(id)}/fitxers/${fid}`,
  resultats: (id: string) => `${e(id)}/resultats`,
  missatgeCurt: (id: string) => `${e(id)}/missatge-curt`,
  simulacre: (id: string) => `${e(id)}/simulacre`,
  mostra: (id: string) => `${e(id)}/mostra`,
  exportar: (id: string, tipus: TipusExportacio) => `${e(id)}/export?tipus=${tipus}`,
  plantillaImportMeses: "/exemple-importacio-dia-d-meses.xlsx",
  plantillaImportPersones: "/exemple-importacio-dia-d-persones.xlsx",
  plantillaImportResultats: "/exemple-importacio-dia-d-resultats.csv",

  // ── Camp i coordinació (galeta clio_diad o sessió de Clio; ?eleccio=<id> per a usuaris de Clio) ──
  public: {
    sessio: "/api/public/dia-d/sessio",
    jo: "/api/public/dia-d/jo",
    contingut: "/api/public/dia-d/contingut",
    checkin: "/api/public/dia-d/checkin",
    checklist: "/api/public/dia-d/checklist",
    participacio: "/api/public/dia-d/participacio",
    incidencies: "/api/public/dia-d/incidencies",
    incidencia: (iid: string) => `/api/public/dia-d/incidencies/${iid}`,
    incidenciaFotos: (iid: string) => `/api/public/dia-d/incidencies/${iid}/fotos`,
    sollicituds: "/api/public/dia-d/sollicituds",
    sollicitud: (sid: string) => `/api/public/dia-d/sollicituds/${sid}`,
    sollicitudCancel: (sid: string) => `/api/public/dia-d/sollicituds/${sid}/cancel`,
    fil: (tipus: "incidencia" | "sollicitud", id: string) => `/api/public/dia-d/fils/${tipus}/${id}/missatges`,
    actes: "/api/public/dia-d/actes",
    recompte: "/api/public/dia-d/recompte",
    fitxer: (fid: string) => `/api/public/dia-d/fitxers/${fid}`,
    avisLlegit: (mid: string) => `/api/public/dia-d/avisos/${mid}/llegit`,
    coordCua: "/api/public/dia-d/coord/cua",
    coordElement: (entitat: "incidencia" | "sollicitud", id: string) => `/api/public/dia-d/coord/${entitat}/${id}`,
    coordCobertura: "/api/public/dia-d/coord/cobertura",
    coordMissatges: "/api/public/dia-d/coord/missatges",
  },

  // ── Pàgines ──
  pagines: {
    accesInterventor: (token: string) => `/interventor/a/${token}`,
    interventor: "/interventor",
    clio: "/dia-d",
  },
} as const;

/** Nom de la galeta de sessió de camp (httpOnly: el client no la llegeix). */
export const DIAD_GALETA = "clio_diad";
/** Base de dades IndexedDB del client de camp i magatzems. */
export const DIAD_IDB = { nom: "clio-diad", magatzems: ["sortida", "dades"] } as const;
/** Intervals de sondeig recomanats (ms). */
export const DIAD_SONDEIG = { warroom: 5_000, cuaCoordinador: 7_500, camp: 30_000 } as const;
/** Mida màxima d'una foto pujada (bytes) i nombre màxim per petició. */
export const DIAD_FOTOS = { midaMaxima: 15 * 1024 * 1024, maxPerPeticio: 6, recomanadaClient: 2 * 1024 * 1024 } as const;
