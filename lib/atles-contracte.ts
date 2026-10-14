/**
 * Atles d'implantació territorial — CONTRACTE entre el backend (app/api/atles/**) i el
 * frontend (app/(app)/atles, components/atles). Tipus de totes les respostes i cossos,
 * i les rutes. Mòdul de TIPUS (i constants), sense dependències de servidor: es pot
 * importar des del client.
 *
 * Convencions:
 *  - Dates: ISO 8601 (string). Dates sense hora: "yyyy-mm-dd".
 *  - Àmbits: ids de lib/atles-ambits.ts ("CAT", "V01", "D24", "DBCN", "M08298",
 *    "M08019-D01", "M08019-B07"). La geometria (public/maps) usa la "clau geo":
 *    l'INE ("08298") o "08019-D01"/"08019-B07" (= id sense la "M").
 *  - Errors: { error: string, code: string } amb 400 (VALIDATION_ERROR), 401, 403
 *    (FORBIDDEN / FORA_ABAST), 404 (NOT_FOUND), 409 i 500. Només el 409 amb code
 *    CONFLICT és una revisió obsoleta (el cos porta `actual` amb la versió vigent); els
 *    altres 409 porten el seu missatge: ORGAN_DUPLICAT (ja hi ha un òrgan vigent del mateix
 *    tipus a l'àmbit; `organId`), DUPLICAT (candidatura o clau de catàleg repetida) i
 *    JA_VINCULAT (municipi ja vinculat a un altre espai municipal).
 *  - Concurrència optimista: els PATCH d'implantació, òrgans i candidatures porten
 *    `revisio`; si no quadra → 409.
 *  - Minimització (RGPD art. 9): sense atles.persones no s'envien mai telèfons, correus
 *    ni notes de persones; els comptadors de militància per sota del llindar
 *    (paràmetre privacitat.llindarComptadors, 3) es retornen emmascarats.
 *  - Permisos: atles (VIEW/EDIT), atles.organs, atles.candidatures, atles.persones,
 *    atles.importar, atles.exportar, atles.configuracio. A més, l'ABAST territorial de
 *    l'usuari (AtlesAmbitUsuari; sense files = tot Catalunya) filtra totes les dades.
 */

// ─── Rutes ────────────────────────────────────────────────────────────────────

export const ATLES_API = {
  mapa: "/api/atles/mapa", // GET ?eleccio=
  agregats: "/api/atles/agregats", // GET ?nivell=comarca|vegueria|demarcacio|districte&eleccio=
  kpi: "/api/atles/kpi", // GET ?eleccio=&ambit=
  taula: "/api/atles/taula", // GET ?ambit=&tipus=MUNICIPI|BARRI|TOTS&eleccio=
  ambits: "/api/atles/ambits", // GET ?q=&tipus=&pare=&limit= · POST (àmbit personalitzat, AtlesAmbitCrea)
  ambit: (id: string) => `/api/atles/ambits/${encodeURIComponent(id)}`, // GET ?eleccio=
  implantacio: (id: string) => `/api/atles/ambits/${encodeURIComponent(id)}/implantacio`, // PATCH
  historial: (id: string) => `/api/atles/ambits/${encodeURIComponent(id)}/historial`, // GET
  fills: (id: string) => `/api/atles/ambits/${encodeURIComponent(id)}/fills`, // GET ?eleccio=
  organs: "/api/atles/organs", // GET ?ambit=&tipus=&estat=&nomesAlertes=1 · POST
  organ: (id: string) => `/api/atles/organs/${id}`, // GET · PATCH · DELETE (dissol)
  organCarrecs: (id: string) => `/api/atles/organs/${id}/carrecs`, // POST (assigna càrrec)
  organOrganigrama: (id: string) => `/api/atles/organs/${id}/organigrama`, // POST
  carrecs: "/api/atles/carrecs", // GET ?ambit= (càrrecs territorials) · POST
  carrec: (id: string) => `/api/atles/carrecs/${id}`, // PATCH · DELETE (cessa: posa dataFi)
  persones: "/api/atles/persones", // GET ?q=&ambit=&limit=&cursor= · POST
  persona: (id: string) => `/api/atles/persones/${id}`, // GET · PATCH · DELETE (anonimitza)
  personaContacte: (id: string) => `/api/atles/persones/${id}/contacte`, // GET (auditat)
  eleccions: "/api/atles/eleccions", // GET · POST
  eleccio: (id: string) => `/api/atles/eleccions/${id}`, // PATCH
  calendari: "/api/atles/calendari", // GET ?eleccio=
  candidatures: "/api/atles/candidatures", // GET ?eleccio=&estat=&ambit= · POST
  candidatura: (id: string) => `/api/atles/candidatures/${id}`, // GET · PATCH
  candidats: (id: string) => `/api/atles/candidatures/${id}/candidats`, // PUT (substitueix la llista)
  simuladorLlista: "/api/atles/simulador", // POST (no desa)
  necessitats: "/api/atles/necessitats", // GET ?ambit=&eleccio=
  regidors: "/api/atles/regidors", // GET ?ambit=&estat= · POST
  regidor: (id: string) => `/api/atles/regidors/${id}`, // PATCH · DELETE
  regidorsSincronitza: "/api/atles/regidors/sincronitza", // POST
  objectius: "/api/atles/objectius", // GET ?ambit=&eleccio= · POST
  objectiu: (id: string) => `/api/atles/objectius/${id}`, // PATCH · DELETE
  activitats: "/api/atles/activitats", // GET ?ambit=&organ=&tipus=&pendents=1&limit= · POST
  activitat: (id: string) => `/api/atles/activitats/${id}`, // PATCH · DELETE
  recomptes: "/api/atles/recomptes", // GET ?ambit=&tipus= · POST
  alertes: "/api/atles/alertes", // GET ?ambit=&severitat=&regla=&ocultes=1
  alertesGestio: "/api/atles/alertes/gestio", // PATCH
  alertesNotifica: "/api/atles/alertes/notifica", // POST
  radar: "/api/atles/radar", // GET ?ambit=&limit=&nomesSensePresencia=1
  escenaris: "/api/atles/escenaris", // POST
  configuracio: "/api/atles/configuracio", // GET
  cataleg: (c: AtlesCatalegNom) => `/api/atles/configuracio/${c}`, // POST
  catalegElement: (c: AtlesCatalegNom, id: string) => `/api/atles/configuracio/${c}/${encodeURIComponent(id)}`, // PATCH · DELETE
  abast: "/api/atles/abast", // GET ?usuari= · POST · DELETE ?id=
  importar: "/api/atles/importar", // POST multipart (fitxer, tipus, mode, eleccioId?)
  importarPlantilla: "/api/atles/importar/plantilla", // GET ?tipus=&format=csv|xlsx
  exportar: "/api/atles/exportar", // GET ?vista=&format=csv|xlsx&ambit=&eleccio=
  informe: "/api/atles/exportar/informe", // GET ?ambit= (PDF)
  conciliacio: "/api/atles/conciliacio", // GET · POST
} as const;

/** Fitxers estàtics de geometria (públics, immutables). */
export const ATLES_GEOMETRIA = {
  catalunya: "/maps/atles-catalunya.v1.json",
  barcelona: "/maps/atles-barcelona.v1.json",
} as const;

// ─── Bàsics ──────────────────────────────────────────────────────────────────

export type AtlesAmbitTipus = "CATALUNYA" | "VEGUERIA" | "DEMARCACIO" | "MUNICIPI" | "DISTRICTE" | "BARRI" | "ALTRE";
export type AtlesNivell = "NACIONAL" | "VEGUERIA" | "COMARCA" | "LOCAL" | "DISTRICTE" | "BARRI" | "SECTORIAL" | "EXTERIOR";
export type AtlesPrioritat = "ALTA" | "MITJANA" | "BAIXA";
export type AtlesSeveritat = "CRITICA" | "AVIS" | "INFO";
export type AtlesOrganEstat = "PROVISIONAL" | "CONSTITUIT" | "EN_RENOVACIO" | "DISSOLT";
export type AtlesCarrecEstat = "VACANT" | "OCUPAT" | "EN_FUNCIONS" | "PROPOSAT";
export type AtlesCategoriaCarrec = "ORGANIC" | "ELECTORAL" | "INSTITUCIONAL" | "TERRITORIAL" | "ALTRE";
export type AtlesEleccioTipus = "MUNICIPALS" | "PARLAMENT" | "GENERALS" | "EUROPEES" | "ALTRES";
export type AtlesCandidatEstat = "PROPOSAT" | "CONFIRMAT" | "ACCEPTACIO_SIGNADA" | "DOCUMENTACIO_OK" | "RENUNCIA";
export type AtlesRegidorEstat = "ACTIU" | "NO_ADSCRIT" | "BAIXA" | "EXPULSAT";
export type AtlesActivitatTipus = "NOTA" | "REUNIO" | "CONTACTE" | "ACTE" | "INCIDENCIA" | "TASCA";
export type AtlesObjectiuTipus = "ESTAT_IMPLANTACIO" | "CAP_DE_LLISTA" | "LLISTA_COMPLETA" | "ORGAN_CONSTITUIT" | "AFILIATS" | "MILITANTS_JOVES" | "REGIDORS" | "PERCENTATGE_VOT";
export type AtlesGestioAlerta = "OBERTA" | "ASSIGNADA" | "AJORNADA" | "DESCARTADA";
export type AtlesSexe = "D" | "H" | "X";

/** Comptador que pot venir emmascarat: número, o "<N" si és inferior al llindar i no hi ha permís. */
export type AtlesComptador = number | `<${number}`;

/** Permisos efectius de l'usuari dins l'Atles (perquè la UI amagui accions). */
export interface AtlesPermisos {
  atles: "NONE" | "VIEW" | "EDIT";
  organs: "NONE" | "VIEW" | "EDIT";
  candidatures: "NONE" | "VIEW" | "EDIT";
  persones: "NONE" | "VIEW" | "EDIT";
  importar: boolean;
  exportar: boolean;
  configuracio: boolean;
  /** Abast territorial: null = tot Catalunya; si no, arrels assignades */
  abast: null | Array<{ ambitId: string; nom: string; edicio: boolean }>;
}

export interface AtlesAmbitRef {
  id: string;
  tipus: AtlesAmbitTipus;
  codi: string;
  nom: string;
}

export interface AtlesEstatRef {
  clau: string;
  nom: string;
  ordre: number;
  color: string;
  presencia: boolean;
}

export interface AtlesEstatCandidaturaRef {
  clau: string;
  nom: string;
  ordre: number;
  color: string;
  fase: string;
}

/** Persona tal com es pot mostrar: el nom només amb el permís que correspon; mai contacte. */
export interface AtlesPersonaRef {
  id: string;
  /** Nom visible ("Nom Cognoms") o null si l'usuari no el pot veure */
  nom: string | null;
  sexe: AtlesSexe | null;
}

// ─── Mapa (payload compacte) ────────────────────────────────────────────────

/**
 * Columnes de cada fila de /api/atles/mapa (tupla, per minimitzar la mida):
 *  0 clau       clau geo (INE "08298" o "08019-B07")
 *  1 estat      índex a `estats` (-1 = sense dades)
 *  2 manual     1 si l'estat està fixat a mà
 *  3 prioritat  0 cap · 1 alta · 2 mitjana · 3 baixa
 *  4 cap        0 sense cap de llista · 1 designat (provisional) · 2 confirmat
 *  5 candEstat  índex a `estatsCandidatura` (-1 = sense candidatura)
 *  6 llistaPct  % de titulars coberts sobre el ple (0-100)
 *  7 ple        regidors del ple (LOREG art. 179)
 *  8 organ      0 sense · 1 provisional · 2 amb vacants · 3 complet · 4 caducat
 *  9 organPct   % de càrrecs obligatoris coberts (0-100; -1 sense òrgan)
 * 10 regidors   regidors propis vigents
 * 11 govern     0 oposició/cap · 1 govern · 2 alcaldia
 * 12 joves      militants joves (-1 sense permís de veure militància; -2 emmascarat <llindar)
 * 13 afiliats   afiliats agregats (mateixa codificació)
 * 14 alertes    nombre d'alertes obertes
 * 15 alertaMax  0 cap · 1 info · 2 avís · 3 crítica
 * 16 activitat  dies des de la darrera activitat (-1 cap)
 * 17 objectiu   0 sense · 1 en curs · 2 assolit · 3 vençut
 * 18 radar      puntuació d'oportunitat 0-100
 * 19 vot        % de vot de referència ×10 (enter; -1 sense dades)
 * 20 fora       1 si és fora de l'abast de l'usuari (es pinta gris, no clicable; la resta de camps a 0)
 */
export type AtlesMapaFila = [
  clau: string,
  estat: number,
  manual: 0 | 1,
  prioritat: 0 | 1 | 2 | 3,
  cap: 0 | 1 | 2,
  candEstat: number,
  llistaPct: number,
  ple: number,
  organ: 0 | 1 | 2 | 3 | 4,
  organPct: number,
  regidors: number,
  govern: 0 | 1 | 2,
  joves: number,
  afiliats: number,
  alertes: number,
  alertaMax: 0 | 1 | 2 | 3,
  activitat: number,
  objectiu: 0 | 1 | 2 | 3,
  radar: number,
  vot: number,
  fora: 0 | 1,
];

export const ATLES_MAPA_COLUMNES = [
  "clau", "estat", "manual", "prioritat", "cap", "candEstat", "llistaPct", "ple", "organ", "organPct",
  "regidors", "govern", "joves", "afiliats", "alertes", "alertaMax", "activitat", "objectiu", "radar", "vot", "fora",
] as const;

export const ATLES_MASCARA = { SENSE_PERMIS: -1, EMMASCARAT: -2 } as const;

export interface AtlesMapaResposta {
  v: 1;
  generat: string;
  eleccio: AtlesEleccioRef | null;
  /** Elecció de referència dels resultats (capa "vot") */
  eleccioResultats: AtlesEleccioRef | null;
  estats: AtlesEstatRef[];
  estatsCandidatura: AtlesEstatCandidaturaRef[];
  /** Llindar d'emmascarament dels comptadors */
  llindarComptadors: number;
  /** Municipis (947) + districtes i barris de Barcelona (83) */
  files: AtlesMapaFila[];
  kpi: AtlesKpi;
  permisos: AtlesPermisos;
}

// ─── KPI i agregats ─────────────────────────────────────────────────────────

export interface AtlesKpi {
  /** Municipis dins l'abast */
  municipis: number;
  ambPresencia: number;
  /** Municipis per estat (clau → n) */
  perEstat: Record<string, number>;
  poblacio: number;
  /** Població en municipis amb estat ≥ paràmetre kpi.estatPoblacioCoberta */
  poblacioCoberta: number;
  pctPoblacioCoberta: number;
  ambCapDeLlista: number;
  capsConfirmats: number;
  pctPoblacioAmbCap: number;
  llistesCompletes: number;
  candidatsConfirmats: number;
  candidatsNecessaris: number;
  regidors: number;
  alcaldies: number;
  agrupacionsConstituides: number;
  organsAmbVacants: number;
  afiliats: AtlesComptador;
  militantsJoves: AtlesComptador;
  objectius: { total: number; assolits: number; vencuts: number };
  alertes: { CRITICA: number; AVIS: number; INFO: number };
  eleccio: null | { id: string; nom: string; data: string; diesFins: number; seguentFita: AtlesFita | null };
}

export type AtlesNivellAgregat = "comarca" | "vegueria" | "demarcacio" | "districte";

export interface AtlesAgregat {
  nivell: AtlesNivellAgregat;
  /** Codi oficial ("24", "07", "BCN", "01") */
  codi: string;
  /** Àmbit de l'Atles corresponent (D24, V07, DBCN, M08019-D01), si n'hi ha */
  ambitId: string | null;
  nom: string;
  unitats: number;
  perEstat: Record<string, number>;
  ambPresencia: number;
  ambCapDeLlista: number;
  pctAmbCap: number;
  llistesCompletes: number;
  agrupacions: number;
  poblacio: number;
  poblacioCoberta: number;
  pctPoblacioCoberta: number;
  regidors: number;
  afiliats: AtlesComptador;
  militantsJoves: AtlesComptador;
  alertes: number;
  alertesCritiques: number;
  titularsNecessaris: number;
  titularsConfirmats: number;
  /** Mitjana del radar d'oportunitat */
  radarMitja: number;
}

export interface AtlesAgregatsResposta {
  nivell: AtlesNivellAgregat;
  agregats: AtlesAgregat[];
}

/** Fila de la taula de municipis/barris (vista llista i fitxa de comarca). */
export interface AtlesFilaTaula {
  ambitId: string;
  clau: string;
  tipus: AtlesAmbitTipus;
  nom: string;
  comarcaCodi: string | null;
  comarcaNom: string | null;
  vegueriaCodi: string | null;
  demarcacioId: string | null;
  poblacio: number | null;
  estat: AtlesEstatRef | null;
  estatManual: boolean;
  prioritat: AtlesPrioritat | null;
  etiquetes: string[];
  /** Cap de llista (nom visible amb atles.candidatures VIEW) */
  capDeLlista: AtlesPersonaRef | null;
  capConfirmat: boolean;
  candidatura: AtlesEstatCandidaturaRef | null;
  titulars: number;
  ple: number;
  pctLlista: number;
  organ: null | { id: string; salut: 0 | 1 | 2 | 3 | 4; pctObligatoris: number; vacants: string[] };
  regidors: number;
  govern: 0 | 1 | 2;
  militantsJoves: AtlesComptador | null;
  afiliats: AtlesComptador | null;
  alertes: number;
  alertaMax: 0 | 1 | 2 | 3;
  diesActivitat: number | null;
  radar: number;
  pctVot: number | null;
  fora: boolean;
}

export interface AtlesTaulaResposta {
  files: AtlesFilaTaula[];
  estats: AtlesEstatRef[];
}

export interface AtlesFillsResposta {
  ambit: AtlesAmbitRef;
  files: AtlesFilaTaula[];
  agregat: AtlesAgregat | null;
}

// ─── Àmbits i fitxa ─────────────────────────────────────────────────────────

export interface AtlesAmbitResum extends AtlesAmbitRef {
  parentId: string | null;
  municipiIne: string | null;
  comarcaCodi: string | null;
  vegueriaCodi: string | null;
  poblacio: number | null;
  fora: boolean;
}

/** POST /ambits: àmbit personalitzat (comarca no oficial, art. 26.5; agrupació exterior, art. 13) */
export interface AtlesAmbitCrea {
  nom: string;
  parentId: string;
}

export interface AtlesAmbitLlista {
  ambits: AtlesAmbitResum[];
}

export interface AtlesImplantacio {
  ambitId: string;
  estat: AtlesEstatRef | null;
  estatCalculat: AtlesEstatRef | null;
  manual: boolean;
  motiuManual: string | null;
  suggeriment: string | null;
  prioritat: AtlesPrioritat | null;
  etiquetes: string[];
  cobertPer: AtlesAmbitRef | null;
  resum: string | null;
  responsableUserId: string | null;
  revisio: number;
  actualitzat: string | null;
  /** Criteris de l'estat calculat i si es compleixen (per explicar el càlcul) */
  indicadors: AtlesIndicadors;
}

export interface AtlesIndicadors {
  contactes: AtlesComptador;
  afiliats: AtlesComptador;
  militantsJoves: AtlesComptador;
  responsable: boolean;
  diesActivitat: number | null;
  organConstituit: boolean;
  quadreComplet: boolean;
  capDeLlista: boolean;
  capConfirmat: boolean;
  llistaCompleta: boolean;
  regidors: number;
  govern: boolean;
  alcaldia: boolean;
}

export interface AtlesImplantacioPatch {
  revisio: number;
  /** Clau d'estat per fixar-lo a mà; null = tornar al calculat */
  estatManual?: string | null;
  /** Obligatori si es fixa o es canvia l'estat manual */
  motiu?: string;
  prioritat?: AtlesPrioritat | null;
  etiquetes?: string[];
  cobertPerAmbitId?: string | null;
  resum?: string | null;
  responsableUserId?: string | null;
}

export interface AtlesHistorialEntrada {
  id: string;
  estatAbans: AtlesEstatRef | { clau: string; nom: string } | null;
  estatNou: AtlesEstatRef | { clau: string; nom: string };
  manual: boolean;
  motiu: string | null;
  autor: string | null;
  data: string;
}

export interface AtlesHistorialResposta {
  ambitId: string;
  entrades: AtlesHistorialEntrada[];
}

/** Fitxa completa d'un àmbit (municipi, barri, districte, demarcació, vegueria o Catalunya). */
export interface AtlesFitxaAmbit {
  ambit: AtlesAmbitResum;
  /** Camí de navegació (Catalunya › vegueria › demarcació › municipi…) */
  cami: AtlesAmbitRef[];
  territori: null | {
    ine: string;
    idescat: string;
    comarca: { codi: string; nom: string };
    vegueria: { codi: string; nom: string };
    demarcacio: { codi: string; nom: string };
    poblacio: number | null;
    superficieKm2: number | null;
    densitat: number | null;
  };
  marcLegal: null | {
    ple: number;
    majoria: number;
    llistesObertes: boolean;
    titularsMinimLegal: number;
    suplentsMax: number;
    suplentsRecomanats: number;
    paritat: "EXEMPTA" | "BANDA" | "CREMALLERA";
  };
  implantacio: AtlesImplantacio | null;
  organs: AtlesOrganResum[];
  /** Càrrecs territorials aplicables al nivell (p. ex. Coordinador/a de districte), amb vacants */
  carrecsTerritorials: Array<{ tipus: AtlesTipusCarrecRef; carrecs: AtlesCarrec[]; vacant: boolean }>;
  candidatura: AtlesCandidaturaResum | null;
  regidors: AtlesRegidor[];
  /** Espai municipal enllaçat (si l'usuari hi té accés) */
  espaiMunicipal: null | { slug: string; nom: string };
  resultats: Array<{ eleccio: AtlesEleccioRef; vots: number; percentatge: number | null; regidors: number | null; posicio: number | null }>;
  objectius: AtlesObjectiu[];
  activitat: AtlesActivitat[];
  alertes: AtlesAlerta[];
  /** Agregat del subarbre (per a demarcació, vegueria, districte o Catalunya) */
  agregat: AtlesAgregat | null;
  radar: AtlesRadarFila | null;
  potEditar: boolean;
  permisos: AtlesPermisos;
}

// ─── Catàlegs ───────────────────────────────────────────────────────────────

export type AtlesCatalegNom = "tipus-organ" | "tipus-carrec" | "quadre-minim" | "estats-implantacio" | "estats-candidatura" | "regles-alerta" | "parametres";

export interface AtlesTipusOrgan {
  id: string;
  clau: string;
  nom: string;
  nivell: AtlesNivell;
  descripcio: string | null;
  composicio: string | null;
  minMembres: number | null;
  maxMembres: number | null;
  membresImparell: boolean;
  mandatMesos: number | null;
  maxMandats: number | null;
  reunioCadaDies: number | null;
  constitueixAgrupacio: boolean;
  minAfiliats: number | null;
  refEstatuts: string | null;
  ordre: number;
  actiu: boolean;
  sistema: boolean;
}

export interface AtlesTipusCarrecRef {
  id: string;
  clau: string;
  nom: string;
  categoria: AtlesCategoriaCarrec;
}

export interface AtlesTipusCarrec extends AtlesTipusCarrecRef {
  descripcio: string | null;
  nivells: AtlesNivell[];
  electe: boolean;
  public: boolean;
  multiple: boolean;
  refEstatuts: string | null;
  ordre: number;
  actiu: boolean;
  sistema: boolean;
}

export interface AtlesQuadreMinim {
  id: string;
  tipusOrganId: string;
  tipusCarrecId: string;
  obligatori: boolean;
  minim: number;
  maxim: number | null;
  ordre: number;
  actiu: boolean;
}

export interface AtlesCriteriEstat {
  criteri: string;
  valor?: number;
  /** Text llegible */
  descripcio: string;
}

export interface AtlesEstatImplantacio extends AtlesEstatRef {
  id: string;
  descripcio: string | null;
  criteris: AtlesCriteriEstat[];
  refEstatuts: string | null;
  actiu: boolean;
  sistema: boolean;
}

export interface AtlesEstatCandidatura extends AtlesEstatCandidaturaRef {
  id: string;
  descripcio: string | null;
  transicions: string[];
  terminiDies: number | null;
  refEstatuts: string | null;
  actiu: boolean;
  sistema: boolean;
}

export interface AtlesReglaAlerta {
  id: string;
  clau: string;
  nom: string;
  descripcio: string | null;
  severitat: AtlesSeveritat;
  activa: boolean;
  notificar: boolean;
  parametres: Record<string, unknown>;
  refEstatuts: string | null;
  ordre: number;
  sistema: boolean;
  /** Cert si el codi sap avaluar-la (les noves sense implementació no fan res) */
  implementada: boolean;
}

export interface AtlesParametre {
  clau: string;
  valor: unknown;
  descripcio: string | null;
  updatedAt: string;
}

export interface AtlesConfiguracio {
  tipusOrgan: AtlesTipusOrgan[];
  tipusCarrec: AtlesTipusCarrec[];
  quadreMinim: AtlesQuadreMinim[];
  estatsImplantacio: AtlesEstatImplantacio[];
  estatsCandidatura: AtlesEstatCandidatura[];
  reglesAlerta: AtlesReglaAlerta[];
  parametres: AtlesParametre[];
  /** Criteris disponibles per als estats d'implantació */
  criterisDisponibles: Array<{ criteri: string; ambValor: boolean; descripcio: string }>;
  versioSeed: number | null;
}

// ─── Òrgans i càrrecs ───────────────────────────────────────────────────────

export interface AtlesCarrec {
  id: string;
  tipus: AtlesTipusCarrecRef;
  organId: string | null;
  ambitId: string | null;
  /** null = vacant (o sense permís per veure el nom: aleshores `persona.nom` és null) */
  persona: AtlesPersonaRef | null;
  estat: AtlesCarrecEstat;
  origen: string | null;
  dataInici: string | null;
  dataFi: string | null;
  motiuFi: string | null;
  vacantDes: string | null;
  mandatNum: number | null;
  ordre: number;
  notes: string | null;
}

export interface AtlesQuadreEstat {
  tipusCarrecId: string;
  clau: string;
  nom: string;
  obligatori: boolean;
  minim: number;
  maxim: number | null;
  coberts: number;
  vacants: number;
}

export interface AtlesOrganResum {
  id: string;
  tipus: { id: string; clau: string; nom: string; nivell: AtlesNivell };
  ambit: AtlesAmbitRef;
  nom: string;
  estat: AtlesOrganEstat;
  membres: number;
  salut: 0 | 1 | 2 | 3 | 4;
  pctObligatoris: number;
  vacantsObligatoris: string[];
  nombreOk: boolean;
  motiuNombre: string | null;
  fiMandat: string | null;
  diesFiMandat: number | null;
  mandatCaducat: boolean;
  diesSenseReunio: number | null;
  reunioVencuda: boolean;
  revisio: number;
}

export interface AtlesOrganDetall extends AtlesOrganResum {
  dataConstitucio: string | null;
  dataEleccio: string | null;
  dataFiMandat: string | null;
  mandatNum: number | null;
  actaDriveNodeId: string | null;
  organigramaId: string | null;
  notes: string | null;
  ambitsCoberts: AtlesAmbitRef[];
  /** Càrrecs vigents (amb `historic=1`, també els cessats) */
  carrecs: AtlesCarrec[];
  quadre: AtlesQuadreEstat[];
  reunions: AtlesActivitat[];
}

export interface AtlesOrgansLlista {
  organs: AtlesOrganResum[];
}

export interface AtlesOrganCrea {
  tipusId: string;
  ambitId: string;
  nom?: string;
  estat?: AtlesOrganEstat;
  dataConstitucio?: string | null;
  dataEleccio?: string | null;
  dataFiMandat?: string | null;
  mandatNum?: number | null;
  ambitsCoberts?: string[];
  notes?: string | null;
  /** Crea els càrrecs del quadre mínim com a vacants */
  crearVacants?: boolean;
}

export interface AtlesOrganPatch extends Partial<Omit<AtlesOrganCrea, "tipusId" | "ambitId" | "crearVacants">> {
  revisio: number;
  actaDriveNodeId?: string | null;
}

export interface AtlesCarrecCrea {
  tipusCarrecId: string;
  /** Per a càrrecs territorials (POST /carrecs) */
  ambitId?: string;
  personaId?: string | null;
  estat?: AtlesCarrecEstat;
  origen?: string | null;
  dataInici?: string | null;
  mandatNum?: number | null;
  ordre?: number;
  notes?: string | null;
}

export interface AtlesCarrecPatch {
  personaId?: string | null;
  estat?: AtlesCarrecEstat;
  origen?: string | null;
  dataInici?: string | null;
  mandatNum?: number | null;
  ordre?: number;
  notes?: string | null;
  documentDriveNodeId?: string | null;
}

/** DELETE /carrecs/[id] (cessament: posa dataFi; el càrrec queda a l'historial) */
export interface AtlesCarrecCessa {
  motiu?: string;
  dataFi?: string;
  /** Deixa una plaça vacant del mateix tipus */
  deixarVacant?: boolean;
}

// ─── Persones ───────────────────────────────────────────────────────────────

export interface AtlesPersonaResum extends AtlesPersonaRef {
  ambit: AtlesAmbitRef | null;
  afiliat: boolean;
  baixa: string | null;
  /** Càrrecs vigents (text curt) */
  carrecs: string[];
}

export interface AtlesPersonesLlista {
  persones: AtlesPersonaResum[];
  /** Mode de la resposta: llista completa (atles.persones) o cerca mínima per assignar */
  mode: "COMPLET" | "CERCA";
  seguent: string | null;
}

export interface AtlesPersonaDetall extends AtlesPersonaResum {
  cognoms: string | null;
  militantJoveId: string | null;
  userId: string | null;
  dataAfiliacio: string | null;
  quotaAlDia: boolean | null;
  visibilitat: "PRIVADA" | "PUBLICA";
  baseLegal: string | null;
  consentimentAt: string | null;
  /** Només amb atles.persones VIEW */
  notes: string | null;
  /** Indica si té telèfon/correu (el valor s'obté amb /contacte, auditat) */
  teTelefon: boolean;
  teEmail: boolean;
  historialCarrecs: AtlesCarrec[];
  candidatures: Array<{ candidaturaId: string; eleccio: string; ambit: AtlesAmbitRef; ordre: number; suplent: boolean; estat: AtlesCandidatEstat }>;
}

export interface AtlesPersonaContacte {
  telefon: string | null;
  email: string | null;
}

export interface AtlesPersonaCrea {
  nom: string;
  cognoms?: string | null;
  sexe?: AtlesSexe | null;
  telefon?: string | null;
  email?: string | null;
  ambitId?: string | null;
  afiliat?: boolean;
  dataAfiliacio?: string | null;
  quotaAlDia?: boolean | null;
  visibilitat?: "PRIVADA" | "PUBLICA";
  baseLegal?: "ART_9_2_D" | "CONSENTIMENT" | null;
  consentimentAt?: string | null;
  militantJoveId?: string | null;
  userId?: string | null;
  notes?: string | null;
}

export type AtlesPersonaPatch = Partial<AtlesPersonaCrea> & { baixa?: string | null };

// ─── Eleccions i calendari ──────────────────────────────────────────────────

export interface AtlesEleccioRef {
  id: string;
  tipus: AtlesEleccioTipus;
  nom: string;
  data: string;
}

export interface AtlesEleccio extends AtlesEleccioRef {
  dataConvocatoria: string | null;
  activa: boolean;
  reglaParitat: AtlesReglaParitat;
  calendari: Record<string, unknown> | null;
  diadEleccioId: string | null;
  notes: string | null;
  candidatures: number;
}

export interface AtlesReglaParitat {
  exempcioFinsA: number;
  bandaFinsA: number;
  bandaMinPct: number;
  bandaTram: number | null;
  cremallera: boolean;
  comptarSuplents: boolean;
}

export interface AtlesEleccioCrea {
  tipus: AtlesEleccioTipus;
  nom: string;
  data: string;
  dataConvocatoria?: string | null;
  activa?: boolean;
  reglaParitat?: Partial<AtlesReglaParitat> | null;
  calendari?: Record<string, unknown> | null;
  diadEleccioId?: string | null;
  notes?: string | null;
}

export interface AtlesFita {
  clau: string;
  nom: string;
  data: string;
  dataFi?: string;
  refLegal?: string;
  interna: boolean;
  destacada: boolean;
  manual: boolean;
  diesFins: number;
  estat: "PASSADA" | "EN_CURS" | "PENDENT";
}

export interface AtlesCalendariResposta {
  eleccio: AtlesEleccioRef;
  eleccions: string;
  convocatoria: string;
  convocatoriaEstimada: boolean;
  fites: AtlesFita[];
  seguent: AtlesFita | null;
}

// ─── Candidatures ───────────────────────────────────────────────────────────

export interface AtlesCandidat {
  id: string;
  persona: AtlesPersonaRef;
  ordre: number;
  suplent: boolean;
  estat: AtlesCandidatEstat;
  acceptacioSignada: boolean;
  elegibilitatVerificada: boolean;
  excepcioMilitancia: boolean;
  notes: string | null;
}

export interface AtlesValidacioLlista {
  ple: number;
  majoria: number;
  llistesObertes: boolean;
  titularsMinimLegal: number;
  titularsObjectiu: number;
  suplentsMax: number;
  suplentsRecomanats: number;
  titulars: number;
  suplents: number;
  buitsTitulars: number[];
  ordresDuplicats: string[];
  personesDuplicades: string[];
  paritat: { ok: boolean; mode: "EXEMPTA" | "BANDA" | "CREMALLERA"; dones: number; homes: number; altres: number; senseSexe: number; errors: string[]; posicionsConflicte: number[] };
  valida: boolean;
  completa: boolean;
  pctCompletesa: number;
  senseAcceptacio: number;
  senseElegibilitat: number;
  suplentsPendents: number;
  errors: string[];
  avisos: string[];
}

export interface AtlesCandidaturaResum {
  id: string;
  eleccio: AtlesEleccioRef;
  ambit: AtlesAmbitRef;
  estat: AtlesEstatCandidaturaRef;
  capDeLlista: AtlesPersonaRef | null;
  capConfirmat: boolean;
  dataDesignacio: string | null;
  marca: string | null;
  primaries: boolean | null;
  poblacio: number | null;
  titulars: number;
  suplents: number;
  ple: number;
  pctCompletesa: number;
  completa: boolean;
  paritatOk: boolean;
  alertes: number;
  revisio: number;
}

export interface AtlesCandidaturaDetall extends AtlesCandidaturaResum {
  notes: string | null;
  /** Amb atles.candidatures VIEW; sense, llista buida i `candidatsOcults` = nombre */
  candidats: AtlesCandidat[];
  candidatsOcults: number;
  validacio: AtlesValidacioLlista;
  /** Transicions permeses des de l'estat actual (flux editable) */
  transicions: AtlesEstatCandidaturaRef[];
  historial: Array<{ estatAbans: string | null; estatNou: string; motiu: string | null; autor: string | null; data: string }>;
  /** Termini de l'estat (p. ex. impugnació de 3 dies, art. 103) */
  terminiEstat: string | null;
}

export interface AtlesCandidaturesLlista {
  candidatures: AtlesCandidaturaResum[];
  perEstat: Record<string, number>;
  necessitats: AtlesNecessitats;
}

export interface AtlesCandidaturaCrea {
  eleccioId: string;
  ambitId: string;
  estat?: string;
  capDeLlistaId?: string | null;
  marca?: string | null;
  notes?: string | null;
}

export interface AtlesCandidaturaPatch {
  revisio: number;
  /** Clau d'estat de destinació (ha de ser una transició permesa) */
  estat?: string;
  motiu?: string;
  capDeLlistaId?: string | null;
  capConfirmat?: boolean;
  dataDesignacio?: string | null;
  marca?: string | null;
  primaries?: boolean | null;
  notes?: string | null;
}

export interface AtlesCandidatsPut {
  revisio: number;
  candidats: Array<{
    personaId: string;
    ordre: number;
    suplent: boolean;
    estat?: AtlesCandidatEstat;
    acceptacioSignada?: boolean;
    elegibilitatVerificada?: boolean;
    excepcioMilitancia?: boolean;
    notes?: string | null;
  }>;
  /** Desa encara que la llista no sigui vàlida (esborrany); per defecte cert */
  permetreInvalida?: boolean;
}

/** POST /simulador: valida una llista hipotètica sense desar (simulador P2). */
export interface AtlesSimulacioPeticio {
  poblacio?: number;
  ambitId?: string;
  eleccioId?: string;
  candidats: Array<{ ordre: number; suplent: boolean; sexe?: AtlesSexe | null; personaId?: string; acceptacioSignada?: boolean; elegibilitatVerificada?: boolean }>;
  /** Proposa una ordenació paritària mantenint el número 1 */
  proposaOrdre?: boolean;
}

export interface AtlesSimulacioLlista {
  validacio: AtlesValidacioLlista;
  /** Si s'ha demanat: ordenació proposada (índexs de l'entrada, en l'ordre nou) */
  ordreProposat: number[] | null;
}

export interface AtlesNecessitats {
  municipis: number;
  titularsNecessaris: number;
  recomanats: number;
  titularsConfirmats: number;
  suplentsConfirmats: number;
  deficitTitulars: number;
  deficitRecomanat: number;
}

// ─── Regidors, resultats, objectius, activitat, recomptes ────────────────────

export interface AtlesRegidor {
  id: string;
  ambit: AtlesAmbitRef;
  /** Nom públic (càrrec electe) */
  nom: string;
  personaId: string | null;
  tipusCarrec: AtlesTipusCarrecRef | null;
  eleccio: AtlesEleccioRef | null;
  govern: boolean;
  estat: AtlesRegidorEstat;
  dataAlta: string | null;
  dataBaixa: string | null;
  motiuBaixa: string | null;
  mandatNum: number | null;
  municipiRegidorId: string | null;
  notes: string | null;
}

export interface AtlesRegidorCrea {
  ambitId: string;
  nom: string;
  personaId?: string | null;
  tipusCarrecId?: string | null;
  eleccioId?: string | null;
  govern?: boolean;
  estat?: AtlesRegidorEstat;
  dataAlta?: string | null;
  mandatNum?: number | null;
  notes?: string | null;
}

export type AtlesRegidorPatch = Partial<AtlesRegidorCrea> & { dataBaixa?: string | null; motiuBaixa?: string | null };

export interface AtlesSincronitzacioRegidors {
  espais: number;
  creats: number;
  actualitzats: number;
  baixes: number;
  senseMunicipi: string[];
}

export interface AtlesObjectiu {
  id: string;
  ambit: AtlesAmbitRef;
  eleccioId: string | null;
  tipus: AtlesObjectiuTipus;
  valorObjectiu: number;
  dataLimit: string | null;
  responsableUserId: string | null;
  notes: string | null;
  assolitAt: string | null;
  progres: { actual: number; objectiu: number; pct: number; assolit: boolean; vencut: boolean; diesRestants: number | null };
}

export interface AtlesObjectiuCrea {
  ambitId: string;
  tipus: AtlesObjectiuTipus;
  valorObjectiu: number;
  eleccioId?: string | null;
  dataLimit?: string | null;
  responsableUserId?: string | null;
  notes?: string | null;
}

export type AtlesObjectiuPatch = Partial<Omit<AtlesObjectiuCrea, "ambitId">> & { assolit?: boolean };

export interface AtlesActivitat {
  id: string;
  ambit: AtlesAmbitRef;
  organId: string | null;
  tipus: AtlesActivitatTipus;
  titol: string | null;
  /** Les privades sense atles.persones arriben amb text null */
  text: string | null;
  data: string;
  properaAccio: string | null;
  venciment: string | null;
  feta: boolean;
  privada: boolean;
  autorNom: string | null;
  propia: boolean;
}

export interface AtlesActivitatCrea {
  ambitId: string;
  organId?: string | null;
  tipus?: AtlesActivitatTipus;
  titol?: string | null;
  text: string;
  data?: string;
  properaAccio?: string | null;
  venciment?: string | null;
  privada?: boolean;
}

export type AtlesActivitatPatch = Partial<Omit<AtlesActivitatCrea, "ambitId">> & { feta?: boolean };

export interface AtlesRecompte {
  id: string;
  ambitId: string;
  tipus: "AFILIATS" | "SIMPATITZANTS" | "CONTACTES" | "VOLUNTARIS";
  data: string;
  valor: AtlesComptador;
  font: string | null;
}

// ─── Alertes ────────────────────────────────────────────────────────────────

export interface AtlesAlerta {
  clau: string;
  regla: string;
  severitat: AtlesSeveritat;
  ambit: AtlesAmbitRef | null;
  titol: string;
  detall: string | null;
  objecte: { tipus: "AMBIT" | "ORGAN" | "CANDIDATURA" | "PERSONA" | "REGIDOR" | "OBJECTIU" | "ELECCIO" | "GLOBAL"; id: string };
  dataLimit: string | null;
  ref: string | null;
  gestio: null | { estat: AtlesGestioAlerta; assignadaA: string | null; ajornadaFins: string | null; motiu: string | null };
  oculta: boolean;
}

export interface AtlesAlertesResposta {
  alertes: AtlesAlerta[];
  perSeveritat: { CRITICA: number; AVIS: number; INFO: number };
  perRegla: Record<string, number>;
}

export interface AtlesAlertaGestio {
  clau: string;
  accio: "ASSIGNA" | "AJORNA" | "DESCARTA" | "REOBRE";
  /** ASSIGNA */
  assignadaA?: string | null;
  /** AJORNA: data fins (yyyy-mm-dd) o dies */
  fins?: string;
  dies?: number;
  /** Obligatori per DESCARTA i AJORNA */
  motiu?: string;
}

// ─── Radar i escenaris (P2) ──────────────────────────────────────────────────

export interface AtlesRadarFila {
  ambitId: string;
  nom: string;
  comarcaNom: string | null;
  poblacio: number | null;
  estat: AtlesEstatRef | null;
  puntuacio: number;
  factors: { poblacio: number; vot: number; veins: number; militancia: number; presencia: number };
  veinsForts: number;
}

export interface AtlesRadarResposta {
  pesos: { poblacio: number; vot: number; veins: number; militancia: number; presencia: number };
  radiKm: number;
  files: AtlesRadarFila[];
  nota: string;
}

export interface AtlesEscenariPeticio {
  /** % de vot global hipotètic */
  pct: number;
  /** Limita als municipis d'un àmbit (per defecte, tot l'abast) */
  ambitId?: string;
  /** Només municipis amb candidatura a l'elecció activa */
  nomesAmbCandidatura?: boolean;
  /** Rivals: nombre de candidatures iguals (per defecte el paràmetre escenaris.nPartits) */
  nPartits?: number;
  /** % per municipi (sobreescriu el global): clau INE o ambitId */
  perMunicipi?: Record<string, number>;
  /** Escenari d'un sol municipi amb rivals explícits */
  municipi?: { ambitId: string; rivals?: Array<{ id: string; pct: number }> };
}

export interface AtlesEscenariResposta {
  pct: number;
  municipis: number;
  ambCandidatura: number;
  regidors: number;
  majories: number;
  ambRepresentacio: number;
  detall: Array<{ ambitId: string; nom: string; ple: number; regidors: number | null; pctMinim1: number | null }>;
  municipi: null | { ambitId: string; ple: number; llistesObertes: boolean; regidors: number | null; repartiment: Record<string, number> | null; majoria: boolean };
  nota: string;
}

// ─── Importació, exportació, conciliació, abast ─────────────────────────────

export type AtlesImportTipus = "ESTATS" | "RESULTATS" | "RECOMPTES" | "PERSONES" | "CANDIDATS" | "CARRECS" | "REGIDORS";

export interface AtlesImportFila {
  fila: number;
  accio: "NOU" | "ACTUALITZA" | "SENSE_CANVIS" | "ERROR";
  ambitId: string | null;
  ambitNom: string | null;
  /** Com s'ha resolt el municipi (INE, nom exacte, sinònim…) */
  resolucio: string | null;
  canvis: Record<string, { abans: unknown; despres: unknown }>;
  errors: string[];
  /** Propostes si el nom no s'ha pogut resoldre amb seguretat */
  candidats: Array<{ ine: string; nom: string }>;
}

export interface AtlesImportResultat {
  tipus: AtlesImportTipus;
  mode: "PREVISUALITZA" | "APLICA";
  totals: { files: number; nous: number; actualitzacions: number; senseCanvis: number; errors: number };
  files: AtlesImportFila[];
  /** Columnes reconegudes (capçalera del fitxer → camp) */
  columnes: Record<string, string>;
  aplicat: boolean;
}

export type AtlesExportVista = "municipis" | "alertes" | "candidatures" | "organs" | "agregats";

export interface AtlesConciliacioPendent {
  origen: "MILITANT_JOVE" | "ESPAI_MUNICIPAL";
  text: string;
  /** Comarca (text) informada, si n'hi ha */
  comarca: string | null;
  registres: number;
  proposta: { ine: string; nom: string; metode: string; segur: boolean } | null;
  candidats: Array<{ ine: string; nom: string }>;
}

export interface AtlesConciliacioResposta {
  pendents: AtlesConciliacioPendent[];
  resolts: { militantsJoves: number; espais: number };
}

export interface AtlesConciliacioAplica {
  /** Resol automàticament tots els textos segurs */
  auto?: boolean;
  /** Assignacions manuals */
  assignacions?: Array<{ origen: "MILITANT_JOVE" | "ESPAI_MUNICIPAL"; text: string; ine: string; desaSinonim?: boolean }>;
}

export interface AtlesAbastFila {
  id: string;
  userId: string;
  usuari: { id: string; nom: string | null; email: string | null } | null;
  ambit: AtlesAmbitRef;
  edicio: boolean;
  createdAt: string;
}

export interface AtlesAbastResposta {
  assignacions: AtlesAbastFila[];
}

export interface AtlesAbastCrea {
  userId: string;
  ambitId: string;
  edicio?: boolean;
}

export interface AtlesOk {
  ok: true;
}

export interface AtlesConflicte<T> {
  error: string;
  code: "CONFLICT";
  actual: T;
}

// ─── Respostes de llistat i d'acció (embolcalls) ───────────────────────────

/** GET /carrecs */
export interface AtlesCarrecsLlista {
  carrecs: AtlesCarrec[];
}
/** GET /regidors */
export interface AtlesRegidorsLlista {
  regidors: AtlesRegidor[];
}
/** GET /objectius */
export interface AtlesObjectiusLlista {
  objectius: AtlesObjectiu[];
}
/** GET /activitats */
export interface AtlesActivitatsLlista {
  activitats: AtlesActivitat[];
}
/** GET /recomptes */
export interface AtlesRecomptesLlista {
  recomptes: AtlesRecompte[];
}
/** GET /eleccions */
export interface AtlesEleccionsLlista {
  eleccions: AtlesEleccio[];
}
/** POST /organs/[id]/organigrama */
export interface AtlesOrganigramaResposta {
  organigramaId: string;
  actualitzat: boolean;
}
/** POST /conciliacio */
export interface AtlesConciliacioResultat {
  militantsJoves: number;
  espais: number;
}
/** POST|PATCH /configuracio/[cataleg](/[id]) */
export interface AtlesCatalegResposta {
  id: string;
  configuracio: AtlesConfiguracio;
}
/** DELETE /configuracio/[cataleg]/[id] */
export interface AtlesCatalegEliminat {
  resultat: "ESBORRAT" | "DESACTIVAT";
  configuracio: AtlesConfiguracio;
}
/** POST /abast */
export interface AtlesAbastCreat {
  id: string;
}
/** DELETE /abast */
export interface AtlesAbastRetirat {
  ok: true;
  avis: string | null;
}
/** POST /alertes/notifica */
export interface AtlesNotificacioResultat {
  alertes: number;
  notificacions: number;
}
/** Error 400 de PUT /candidatures/[id]/candidats amb la validació */
export interface AtlesErrorValidacioLlista {
  error: string;
  code: "VALIDATION_ERROR";
  validacio: AtlesValidacioLlista;
}
