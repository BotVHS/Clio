/**
 * Programa electoral — catàleg declaratiu dels tipus d'element d'un punt.
 *
 * Una sola font de veritat per tipus (IDEA, ACTA, MESURA...) de la qual es
 * deriven: la validació de `dades` (API REST i MCP), el formulari genèric de
 * la UI, les etiquetes d'estat, què entra al document definitiu, què queda
 * bloquejat quan el punt s'aprova, i quins camps són dades personals (que mai
 * s'envien a la IA ni a l'MCP ni s'exporten per defecte).
 *
 * Client-safe: només depèn de zod i de ./constants.
 */

import { z } from "zod";
import type { ElementEstatT } from "./constants";

export const TIPUS_ELEMENT = [
  "IDEA",
  "ACTA",
  "DEMANDA",
  "DADA",
  "OBJECTIU",
  "INDICADOR",
  "MESURA",
  "ENTITAT",
  "NOTICIA",
  "POSICIO_RIVAL",
  "VINCLE",
  "RISC",
  "ARGUMENT",
  "MISSATGE",
  "TASCA",
  "NOTA",
] as const;
export type TipusElementT = (typeof TIPUS_ELEMENT)[number];

/** On pot viure un element: dins un punt (P), a nivell de programa (Pr) o tots dos. */
export type NivellElement = "PUNT" | "PROGRAMA" | "TOTS";

/** Pestanya del punt on es mostra el tipus. */
export type PestanyaPunt = "fitxa" | "idees" | "mesures" | "escolta" | "entorn" | "argumentari" | "seguiment";

export type CampTipus = "text" | "textarea" | "number" | "select" | "multiselect" | "date" | "boolean" | "url" | "tags";

export interface CampSpec {
  /** Clau dins `dades` (admet notació amb punts per a objectes niuats: "cost.importMin") */
  key: string;
  label: string;
  type: CampTipus;
  options?: { value: string; label: string }[];
  placeholder?: string;
  help?: string;
  /** Dada personal: no s'envia a la IA/MCP ni s'exporta per defecte */
  personal?: boolean;
  /** Ample al formulari (2 = fila sencera) */
  span?: 1 | 2;
}

export interface TipusSpec {
  label: string;
  plural: string;
  /** Nom de la icona lucide-react */
  icona: string;
  descripcio: string;
  nivell: NivellElement;
  pestanya: PestanyaPunt;
  /** Etiqueta de cada estat genèric per a aquest tipus */
  estats: Record<ElementEstatT, string>;
  estatInicial: ElementEstatT;
  /** Estat inicial quan l'element el crea un client MCP o la IA (revisió humana) */
  estatInicialExtern: ElementEstatT;
  /** Compromís programàtic: bloquejat si el punt està APROVAT i no es pot acceptar via MCP */
  esCompromis: boolean;
  /** Etiqueta del camp `titol` al formulari */
  titolLabel: string;
  /** Etiqueta del camp `contingut` (null = el tipus no en fa servir) */
  contingutLabel: string | null;
  /** Fa servir assignat + data límit */
  ambAssignacio?: boolean;
  /** Fa servir el camp `data` (data del fet) */
  ambData?: string;
  /** Fa servir prioritat */
  ambPrioritat?: boolean;
  camps: CampSpec[];
  dadesSchema: z.ZodType<Record<string, unknown>>;
}

// ─── Opcions reutilitzades ────────────────────────────────────────────────────

const opt = (pairs: [string, string][]) => pairs.map(([value, label]) => ({ value, label }));

const NIVELL3 = opt([["ALTA", "Alta"], ["MITJANA", "Mitjana"], ["BAIXA", "Baixa"]]);
const NIVELL3_M = opt([["ALT", "Alt"], ["MITJA", "Mitjà"], ["BAIX", "Baix"]]);

export const CANALS_IDEA = opt([
  ["REUNIO", "Reunió"], ["EQUIP", "Equip de campanya"], ["MILITANCIA", "Militància"], ["VEINS", "Veïns"],
  ["XARXES", "Xarxes socials"], ["MCP", "Assistent extern (MCP)"], ["ALTRE", "Altre"],
]);
export const TIPUS_REUNIO = opt([
  ["ENTITAT", "Amb entitat"], ["VEINS", "Amb veïns"], ["SECTORIAL", "Sectorial"], ["INTERNA", "Interna"], ["ALTRE", "Altre"],
]);
export const CANALS_DEMANDA = opt([
  ["ACTA", "Reunió (acta)"], ["ENQUESTA", "Enquesta"], ["BUSTIA", "Bústia / formulari"], ["XARXES", "Xarxes"],
  ["PORTA_A_PORTA", "Porta a porta"], ["ALTRE", "Altre"],
]);
export const TIPUS_COST = opt([
  ["INVERSIO", "Inversió"], ["DESPESA_CORRENT", "Despesa corrent"], ["INGRES", "Ingrés"], ["ESTALVI", "Estalvi"], ["SENSE_COST", "Sense cost"],
]);
export const FONTS_FINANCAMENT = opt([
  ["PRESSUPOST_MUNICIPAL", "Pressupost municipal"], ["SUBVENCIO", "Subvenció"], ["DIPUTACIO", "Diputació"],
  ["GENERALITAT", "Generalitat"], ["ESTAT", "Estat"], ["UE", "Unió Europea"], ["PRIVAT", "Col·laboració privada"], ["ALTRES", "Altres"],
]);
export const COMPETENCIES = opt([
  ["PROPIA", "Pròpia"], ["DELEGADA", "Delegada"], ["IMPULS", "Impuls / instar"], ["ALTRA_ADMINISTRACIO", "D'una altra administració"],
]);
export const ANYS_MANDAT = opt([["1", "Any 1"], ["2", "Any 2"], ["3", "Any 3"], ["4", "Any 4"]]);
export const TIPUS_ENTITAT = opt([
  ["AMPA", "AFA / AMPA"], ["ASSOCIACIO_VEINS", "Associació de veïns"], ["COMERC", "Comerç"], ["EMPRESA", "Empresa"],
  ["ESPORTIVA", "Esportiva"], ["CULTURAL", "Cultural"], ["SOCIAL", "Social"], ["EDUCATIVA", "Educativa"],
  ["RELIGIOSA", "Religiosa"], ["SINDICAT", "Sindicat"], ["ALTRE", "Altre"],
]);
export const POSICIONAMENTS = opt([
  ["ALIAT", "Aliat"], ["FAVORABLE", "Favorable"], ["NEUTRAL", "Neutral"], ["CRITIC", "Crític"], ["HOSTIL", "Hostil"], ["DESCONEGUT", "Desconegut"],
]);
export const RELLEVANCIES = opt([["SUPORT", "Ens dona suport"], ["CONTRA", "Ens qüestiona"], ["CONTEXT", "Context"]]);
export const TIPUS_FONT_RIVAL = opt([
  ["PROGRAMA", "Programa electoral"], ["DECLARACIO", "Declaració"], ["VOTACIO_PLE", "Votació al ple"],
  ["XARXES", "Xarxes socials"], ["PREMSA", "Premsa"], ["ALTRE", "Altre"],
]);
export const US_VINCLE = opt([["DIAGNOSI", "Diagnosi"], ["COHERENCIA", "Coherència amb el partit"], ["ARGUMENT", "Argument"], ["ALTRE", "Altre"]]);
export const TIPUS_RISC = opt([
  ["POLITIC", "Polític"], ["JURIDIC", "Jurídic"], ["ECONOMIC", "Econòmic"], ["REPUTACIONAL", "Reputacional"], ["EXECUCIO", "D'execució"],
]);
export const TIPUS_ARGUMENT = opt([
  ["CRITICA", "Crítica que ens faran"], ["PREGUNTA_DEBAT", "Pregunta de debat"], ["ARGUMENT_A_FAVOR", "Argument a favor"],
]);
export const TIPUS_MISSATGE = opt([
  ["MISSATGE_CLAU", "Missatge clau"], ["ESLOGAN", "Eslògan"], ["TITULAR", "Titular"], ["XARXES", "Xarxes socials"], ["PORTA_A_PORTA", "Porta a porta"],
]);
export const HORITZONS = opt([["ANY_1", "Primer any"], ["MEITAT_MANDAT", "Meitat de mandat"], ["FINAL_MANDAT", "Final de mandat"]]);
export const PERIODICITATS = opt([["MENSUAL", "Mensual"], ["TRIMESTRAL", "Trimestral"], ["ANUAL", "Anual"]]);
export const TENDENCIES = opt([["PUJA", "A l'alça"], ["BAIXA", "A la baixa"], ["ESTABLE", "Estable"]]);

const vals = (o: { value: string }[]) => o.map((x) => x.value) as [string, ...string[]];
const enumOf = (o: { value: string }[]) => z.enum(vals(o));

const str = (max = 2000) => z.string().trim().max(max);
const optStr = (max = 2000) => str(max).optional().nullable();
const optNum = () => z.coerce.number().finite().optional().nullable();
const strList = (maxItems = 50, max = 300) => z.array(str(max)).max(maxItems).optional();

// ─── Esquemes de `dades` per tipus ───────────────────────────────────────────

const ideaSchema = z.object({
  canal: enumOf(CANALS_IDEA).optional().nullable(),
  proposatPer: optStr(150),
  fusionadaAmb: optStr(50),
  motiuDescart: optStr(500),
});

const actaSchema = z.object({
  tipusReunio: enumOf(TIPUS_REUNIO).optional().nullable(),
  lloc: optStr(200),
  entitatIds: z.array(z.string().max(50)).max(30).optional(),
  assistents: strList(60, 200),
  resumIA: optStr(5000),
  acords: strList(50, 1000),
  seguiment: optStr(2000),
  processadaIA: optStr(40),
});

const demandaSchema = z.object({
  canal: enumOf(CANALS_DEMANDA).optional().nullable(),
  entitatId: optStr(50),
  barri: optStr(120),
  recurrencia: optNum(),
  motiuDescart: optStr(500),
});

const dadaSchema = z.object({
  valor: str(200),
  unitat: optStr(60),
  any: optNum(),
  font: str(300),
  fontUrl: optStr(1000),
  comparativa: optStr(500),
  tendencia: enumOf(TENDENCIES).optional().nullable(),
});

const objectiuSchema = z.object({
  horitzo: enumOf(HORITZONS).optional().nullable(),
});

const indicadorSchema = z.object({
  liniaBase: optStr(200),
  meta: str(300),
  unitat: optStr(60),
  font: optStr(300),
  periodicitat: enumOf(PERIODICITATS).optional().nullable(),
  objectiuId: optStr(50),
  mesuraId: optStr(50),
});

const mesuraSchema = z.object({
  objectiuIds: z.array(z.string().max(50)).max(20).optional(),
  cost: z
    .object({
      tipus: enumOf(TIPUS_COST).optional().nullable(),
      importMin: optNum(),
      importMax: optNum(),
      periodicitat: z.enum(["UNIC", "ANUAL"]).optional().nullable(),
      font: enumOf(FONTS_FINANCAMENT).optional().nullable(),
      notes: optStr(1000),
    })
    .optional()
    .nullable(),
  calendari: z
    .object({
      anyInici: z.coerce.number().int().min(1).max(4).optional().nullable(),
      anyFi: z.coerce.number().int().min(1).max(4).optional().nullable(),
      fita: optStr(300),
    })
    .optional()
    .nullable(),
  viabilitat: z
    .object({
      competencia: enumOf(COMPETENCIES).optional().nullable(),
      juridica: enumOf(NIVELL3).optional().nullable(),
      tecnica: enumOf(NIVELL3).optional().nullable(),
      economica: enumOf(NIVELL3).optional().nullable(),
      politica: enumOf(NIVELL3).optional().nullable(),
      notes: optStr(1000),
    })
    .optional()
    .nullable(),
  justificacio: optStr(5000),
  responsableExecucio: optStr(200),
  publicObjectiu: strList(20, 120),
  destacada: z.boolean().optional().nullable(),
  motiuDescart: optStr(500),
});

const entitatSchema = z.object({
  tipusEntitat: enumOf(TIPUS_ENTITAT).optional().nullable(),
  barri: optStr(120),
  posicionament: enumOf(POSICIONAMENTS).optional().nullable(),
  influencia: enumOf(NIVELL3).optional().nullable(),
  interessos: optStr(1000),
  web: optStr(500),
  interlocutor: optStr(200),
  contacte: optStr(300),
});

const noticiaSchema = z.object({
  url: optStr(2000),
  mitja: optStr(200),
  dataPublicacio: optStr(40),
  resum: optStr(3000),
  rellevancia: enumOf(RELLEVANCIES).optional().nullable(),
});

const posicioRivalSchema = z.object({
  partit: str(80),
  tipusFont: enumOf(TIPUS_FONT_RIVAL).optional().nullable(),
  fontUrl: optStr(2000),
  dataFont: optStr(40),
  contraposicio: optStr(3000),
});

const vincleSchema = z.object({
  snapshot: z
    .object({
      titol: optStr(500),
      data: optStr(40),
      extracte: optStr(3000),
      url: optStr(2000),
    })
    .optional()
    .nullable(),
  us: enumOf(US_VINCLE).optional().nullable(),
});

const riscSchema = z.object({
  tipusRisc: enumOf(TIPUS_RISC).optional().nullable(),
  probabilitat: enumOf(NIVELL3_M).optional().nullable(),
  impacte: enumOf(NIVELL3_M).optional().nullable(),
  mitigacio: optStr(3000),
  mesuraId: optStr(50),
});

const argumentSchema = z.object({
  tipusArgument: enumOf(TIPUS_ARGUMENT).optional().nullable(),
  respostaCurta: optStr(400),
  origen: optStr(300),
  mesuraId: optStr(50),
});

const missatgeSchema = z.object({
  tipusMissatge: enumOf(TIPUS_MISSATGE).optional().nullable(),
  public: optStr(200),
  canal: optStr(120),
});

const tascaSchema = z.object({});

const notaSchema = z.object({
  subtipus: z.enum(["BONA_PRACTICA", "DOCUMENT_TREBALL", "ALTRE"]).optional().nullable(),
  municipiReferent: optStr(200),
  fontUrl: optStr(2000),
});

// ─── Catàleg ──────────────────────────────────────────────────────────────────

const ESTATS_PROPOSTA = { PENDENT: "Proposada", EN_CURS: "En estudi", ACCEPTAT: "Acceptada", DESCARTAT: "Descartada" };
const ESTATS_VALIDACIO = { PENDENT: "Proposat", EN_CURS: "En revisió", ACCEPTAT: "Validat", DESCARTAT: "Descartat" };
const ESTATS_VERIFICACIO = { PENDENT: "Per verificar", EN_CURS: "En verificació", ACCEPTAT: "Verificada", DESCARTAT: "Descartada" };

export const TIPUS_CATALEG: Record<TipusElementT, TipusSpec> = {
  IDEA: {
    label: "Idea",
    plural: "Pluja d'idees",
    icona: "Lightbulb",
    descripcio: "Idea ràpida per al punt (sessió de pluja d'idees, aportació de militància o veïns). Es vota i es pot convertir en mesura.",
    nivell: "TOTS",
    pestanya: "idees",
    estats: { PENDENT: "Nova", EN_CURS: "En valoració", ACCEPTAT: "Incorporada", DESCARTAT: "Descartada" },
    estatInicial: "PENDENT",
    estatInicialExtern: "PENDENT",
    esCompromis: false,
    titolLabel: "Idea",
    contingutLabel: "Desenvolupament (opcional)",
    camps: [
      { key: "canal", label: "Canal", type: "select", options: CANALS_IDEA },
      { key: "proposatPer", label: "Proposada per", type: "text", placeholder: "Nom o col·lectiu", personal: true },
    ],
    dadesSchema: ideaSchema,
  },
  ACTA: {
    label: "Acta de reunió",
    plural: "Actes de reunions",
    icona: "FileText",
    descripcio: "Acta d'una reunió amb entitats, veïns o sectors. Pot afectar diversos punts; la IA n'extreu demandes i compromisos.",
    nivell: "PROGRAMA",
    pestanya: "escolta",
    estats: { PENDENT: "Per processar", EN_CURS: "Seguiment obert", ACCEPTAT: "Tancada", DESCARTAT: "Arxivada" },
    estatInicial: "PENDENT",
    estatInicialExtern: "PENDENT",
    esCompromis: false,
    titolLabel: "Títol de la reunió",
    contingutLabel: "Acta / notes de la reunió",
    ambData: "Data de la reunió",
    camps: [
      { key: "tipusReunio", label: "Tipus de reunió", type: "select", options: TIPUS_REUNIO },
      { key: "lloc", label: "Lloc", type: "text" },
      { key: "assistents", label: "Assistents", type: "tags", placeholder: "Nom i càrrec", personal: true, span: 2 },
      { key: "acords", label: "Acords i compromisos", type: "tags", span: 2 },
      { key: "seguiment", label: "Seguiment", type: "textarea", span: 2 },
    ],
    dadesSchema: actaSchema,
  },
  DEMANDA: {
    label: "Demanda veïnal",
    plural: "Demandes",
    icona: "MessageSquareQuote",
    descripcio: "Demanda recollida de veïns o entitats. Traçable fins a la mesura que la respon.",
    nivell: "PUNT",
    pestanya: "escolta",
    estats: { PENDENT: "Recollida", EN_CURS: "En estudi", ACCEPTAT: "Incorporada", DESCARTAT: "Descartada" },
    estatInicial: "PENDENT",
    estatInicialExtern: "PENDENT",
    esCompromis: false,
    titolLabel: "Demanda",
    contingutLabel: "Detall",
    ambPrioritat: true,
    camps: [
      { key: "canal", label: "Canal", type: "select", options: CANALS_DEMANDA },
      { key: "barri", label: "Barri / zona", type: "text" },
      { key: "recurrencia", label: "Vegades que s'ha repetit", type: "number" },
    ],
    dadesSchema: demandaSchema,
  },
  DADA: {
    label: "Dada de diagnosi",
    plural: "Dades clau",
    icona: "BarChart3",
    descripcio: "Dada objectiva i amb font que fonamenta la diagnosi (estadística, pressupost, enquesta...).",
    nivell: "PUNT",
    pestanya: "fitxa",
    estats: ESTATS_VERIFICACIO,
    estatInicial: "ACCEPTAT",
    estatInicialExtern: "PENDENT",
    esCompromis: true,
    titolLabel: "Què mesura",
    contingutLabel: "Interpretació",
    camps: [
      { key: "valor", label: "Valor", type: "text", placeholder: "p.ex. 1.240" },
      { key: "unitat", label: "Unitat", type: "text", placeholder: "fets delictius/any" },
      { key: "any", label: "Any", type: "number" },
      { key: "tendencia", label: "Tendència", type: "select", options: TENDENCIES },
      { key: "font", label: "Font", type: "text", placeholder: "Idescat, Mossos, Ajuntament...", span: 2 },
      { key: "fontUrl", label: "Enllaç a la font", type: "url", span: 2 },
      { key: "comparativa", label: "Comparativa", type: "text", placeholder: "vs. comarca, Catalunya, any anterior", span: 2 },
    ],
    dadesSchema: dadaSchema,
  },
  OBJECTIU: {
    label: "Objectiu",
    plural: "Objectius",
    icona: "Target",
    descripcio: "Què volem aconseguir amb aquest punt durant el mandat.",
    nivell: "PUNT",
    pestanya: "fitxa",
    estats: ESTATS_VALIDACIO,
    estatInicial: "ACCEPTAT",
    estatInicialExtern: "PENDENT",
    esCompromis: true,
    titolLabel: "Objectiu",
    contingutLabel: "Descripció",
    camps: [{ key: "horitzo", label: "Horitzó", type: "select", options: HORITZONS }],
    dadesSchema: objectiuSchema,
  },
  INDICADOR: {
    label: "Indicador (KPI)",
    plural: "Indicadors",
    icona: "Gauge",
    descripcio: "Com mesurarem l'èxit: línia base, meta i font.",
    nivell: "PUNT",
    pestanya: "fitxa",
    estats: ESTATS_VALIDACIO,
    estatInicial: "ACCEPTAT",
    estatInicialExtern: "PENDENT",
    esCompromis: true,
    titolLabel: "Indicador",
    contingutLabel: null,
    camps: [
      { key: "liniaBase", label: "Línia base", type: "text" },
      { key: "meta", label: "Meta", type: "text" },
      { key: "unitat", label: "Unitat", type: "text" },
      { key: "periodicitat", label: "Periodicitat", type: "select", options: PERIODICITATS },
      { key: "font", label: "Font de dades", type: "text", span: 2 },
    ],
    dadesSchema: indicadorSchema,
  },
  MESURA: {
    label: "Mesura",
    plural: "Mesures i propostes",
    icona: "ListChecks",
    descripcio: "Proposta concreta del programa: cost, calendari de mandat, viabilitat i prioritat. Les acceptades formen el document definitiu.",
    nivell: "PUNT",
    pestanya: "mesures",
    estats: ESTATS_PROPOSTA,
    estatInicial: "PENDENT",
    estatInicialExtern: "PENDENT",
    esCompromis: true,
    titolLabel: "Mesura",
    contingutLabel: "Descripció",
    ambPrioritat: true,
    camps: [
      { key: "justificacio", label: "Justificació", type: "textarea", span: 2 },
      { key: "cost.tipus", label: "Tipus de cost", type: "select", options: TIPUS_COST },
      { key: "cost.font", label: "Finançament", type: "select", options: FONTS_FINANCAMENT },
      { key: "cost.importMin", label: "Import mínim (€)", type: "number" },
      { key: "cost.importMax", label: "Import màxim (€)", type: "number" },
      { key: "cost.periodicitat", label: "Periodicitat", type: "select", options: opt([["UNIC", "Únic"], ["ANUAL", "Anual"]]) },
      { key: "cost.notes", label: "Notes del càlcul", type: "text" },
      { key: "calendari.anyInici", label: "Inici (any de mandat)", type: "select", options: ANYS_MANDAT },
      { key: "calendari.anyFi", label: "Final (any de mandat)", type: "select", options: ANYS_MANDAT },
      { key: "calendari.fita", label: "Fita", type: "text", span: 2 },
      { key: "viabilitat.competencia", label: "Competència", type: "select", options: COMPETENCIES },
      { key: "viabilitat.juridica", label: "Viabilitat jurídica", type: "select", options: NIVELL3 },
      { key: "viabilitat.tecnica", label: "Viabilitat tècnica", type: "select", options: NIVELL3 },
      { key: "viabilitat.economica", label: "Viabilitat econòmica", type: "select", options: NIVELL3 },
      { key: "viabilitat.politica", label: "Viabilitat política", type: "select", options: NIVELL3 },
      { key: "responsableExecucio", label: "Àrea executora", type: "text" },
      { key: "publicObjectiu", label: "Públic objectiu", type: "tags", span: 2 },
      { key: "destacada", label: "Compromís estrella", type: "boolean" },
    ],
    dadesSchema: mesuraSchema,
  },
  ENTITAT: {
    label: "Entitat",
    plural: "Entitats i agents",
    icona: "Users",
    descripcio: "Entitat o agent del municipi (mapa d'actors): posicionament, influència i interlocució.",
    nivell: "PROGRAMA",
    pestanya: "escolta",
    estats: { PENDENT: "Per contactar", EN_CURS: "En contacte", ACCEPTAT: "Reunida", DESCARTAT: "Descartada" },
    estatInicial: "PENDENT",
    estatInicialExtern: "PENDENT",
    esCompromis: false,
    titolLabel: "Nom de l'entitat",
    contingutLabel: "Notes",
    camps: [
      { key: "tipusEntitat", label: "Tipus", type: "select", options: TIPUS_ENTITAT },
      { key: "barri", label: "Barri / zona", type: "text" },
      { key: "posicionament", label: "Posicionament", type: "select", options: POSICIONAMENTS },
      { key: "influencia", label: "Influència", type: "select", options: NIVELL3 },
      { key: "interessos", label: "Interessos i demandes", type: "textarea", span: 2 },
      { key: "web", label: "Web", type: "url" },
      { key: "interlocutor", label: "Interlocutor", type: "text", personal: true },
      { key: "contacte", label: "Contacte", type: "text", personal: true, span: 2 },
    ],
    dadesSchema: entitatSchema,
  },
  NOTICIA: {
    label: "Notícia",
    plural: "Notícies",
    icona: "Newspaper",
    descripcio: "Notícia de premsa relacionada amb el punt (del monitor de premsa o un enllaç extern).",
    nivell: "PUNT",
    pestanya: "entorn",
    estats: { PENDENT: "Suggerida", EN_CURS: "En lectura", ACCEPTAT: "Rellevant", DESCARTAT: "Irrellevant" },
    estatInicial: "ACCEPTAT",
    estatInicialExtern: "ACCEPTAT",
    esCompromis: false,
    titolLabel: "Titular",
    contingutLabel: "Per què és rellevant",
    ambData: "Data de publicació",
    camps: [
      { key: "url", label: "URL", type: "url", span: 2 },
      { key: "mitja", label: "Mitjà", type: "text" },
      { key: "rellevancia", label: "Rellevància", type: "select", options: RELLEVANCIES },
      { key: "resum", label: "Resum", type: "textarea", span: 2 },
    ],
    dadesSchema: noticiaSchema,
  },
  POSICIO_RIVAL: {
    label: "Posició d'un rival",
    plural: "Posicions dels rivals",
    icona: "Swords",
    descripcio: "Què defensen els altres partits sobre aquest tema i com ens hi contraposem.",
    nivell: "PUNT",
    pestanya: "entorn",
    estats: ESTATS_VERIFICACIO,
    estatInicial: "ACCEPTAT",
    estatInicialExtern: "PENDENT",
    esCompromis: false,
    titolLabel: "Posició",
    contingutLabel: "Detall",
    ambData: "Data de la font",
    camps: [
      { key: "partit", label: "Partit", type: "text", placeholder: "Sigles" },
      { key: "tipusFont", label: "Font", type: "select", options: TIPUS_FONT_RIVAL },
      { key: "fontUrl", label: "Enllaç", type: "url", span: 2 },
      { key: "contraposicio", label: "La nostra contraposició", type: "textarea", span: 2 },
    ],
    dadesSchema: posicioRivalSchema,
  },
  VINCLE: {
    label: "Material de Clio",
    plural: "Material vinculat",
    icona: "Link2",
    descripcio: "Decret, intervenció, proposta de resolució, document de coneixement, post o arxiu de Clio vinculat al punt.",
    nivell: "PUNT",
    pestanya: "entorn",
    estats: { PENDENT: "Suggerit", EN_CURS: "En revisió", ACCEPTAT: "Rellevant", DESCARTAT: "Descartat" },
    estatInicial: "ACCEPTAT",
    estatInicialExtern: "ACCEPTAT",
    esCompromis: false,
    titolLabel: "Títol",
    contingutLabel: "Nota",
    camps: [{ key: "us", label: "Ús", type: "select", options: US_VINCLE }],
    dadesSchema: vincleSchema,
  },
  RISC: {
    label: "Risc",
    plural: "Riscos",
    icona: "ShieldAlert",
    descripcio: "Risc polític, jurídic, econòmic, reputacional o d'execució, amb mitigació.",
    nivell: "PUNT",
    pestanya: "argumentari",
    estats: { PENDENT: "Obert", EN_CURS: "Mitigant", ACCEPTAT: "Controlat", DESCARTAT: "Descartat" },
    estatInicial: "PENDENT",
    estatInicialExtern: "PENDENT",
    esCompromis: false,
    titolLabel: "Risc",
    contingutLabel: "Descripció",
    camps: [
      { key: "tipusRisc", label: "Tipus", type: "select", options: TIPUS_RISC },
      { key: "probabilitat", label: "Probabilitat", type: "select", options: NIVELL3_M },
      { key: "impacte", label: "Impacte", type: "select", options: NIVELL3_M },
      { key: "mitigacio", label: "Mitigació", type: "textarea", span: 2 },
    ],
    dadesSchema: riscSchema,
  },
  ARGUMENT: {
    label: "Argument / Q&A",
    plural: "Argumentari i Q&A",
    icona: "MessagesSquare",
    descripcio: "Crítica que ens faran o pregunta de debat, amb la resposta curta (≤280) i la llarga.",
    nivell: "PUNT",
    pestanya: "argumentari",
    estats: { PENDENT: "Esborrany", EN_CURS: "En revisió", ACCEPTAT: "Validat", DESCARTAT: "Descartat" },
    estatInicial: "PENDENT",
    estatInicialExtern: "PENDENT",
    esCompromis: false,
    titolLabel: "Crítica o pregunta",
    contingutLabel: "Resposta desenvolupada",
    camps: [
      { key: "tipusArgument", label: "Tipus", type: "select", options: TIPUS_ARGUMENT },
      { key: "respostaCurta", label: "Resposta curta (≤280)", type: "textarea", span: 2 },
      { key: "origen", label: "Qui ens ho dirà", type: "text", span: 2 },
    ],
    dadesSchema: argumentSchema,
  },
  MISSATGE: {
    label: "Missatge",
    plural: "Missatges i eslògans",
    icona: "Megaphone",
    descripcio: "Missatge clau, eslògan, titular o text per a xarxes / porta a porta.",
    nivell: "PUNT",
    pestanya: "argumentari",
    estats: { PENDENT: "Esborrany", EN_CURS: "En revisió", ACCEPTAT: "Validat", DESCARTAT: "Descartat" },
    estatInicial: "PENDENT",
    estatInicialExtern: "PENDENT",
    esCompromis: false,
    titolLabel: "Missatge",
    contingutLabel: null,
    camps: [
      { key: "tipusMissatge", label: "Tipus", type: "select", options: TIPUS_MISSATGE },
      { key: "public", label: "Públic", type: "text" },
      { key: "canal", label: "Canal", type: "text" },
    ],
    dadesSchema: missatgeSchema,
  },
  TASCA: {
    label: "Tasca",
    plural: "Tasques",
    icona: "CheckSquare",
    descripcio: "Feina pendent per desenvolupar el punt, amb responsable i data límit.",
    nivell: "PUNT",
    pestanya: "seguiment",
    estats: { PENDENT: "Pendent", EN_CURS: "En curs", ACCEPTAT: "Feta", DESCARTAT: "Cancel·lada" },
    estatInicial: "PENDENT",
    estatInicialExtern: "PENDENT",
    esCompromis: false,
    titolLabel: "Tasca",
    contingutLabel: "Detall",
    ambAssignacio: true,
    ambPrioritat: true,
    camps: [],
    dadesSchema: tascaSchema,
  },
  NOTA: {
    label: "Nota",
    plural: "Notes i documents de treball",
    icona: "StickyNote",
    descripcio: "Nota lliure, bona pràctica d'un altre municipi o document de treball.",
    nivell: "TOTS",
    pestanya: "seguiment",
    estats: { PENDENT: "Nova", EN_CURS: "En curs", ACCEPTAT: "Vigent", DESCARTAT: "Arxivada" },
    estatInicial: "ACCEPTAT",
    estatInicialExtern: "ACCEPTAT",
    esCompromis: false,
    titolLabel: "Títol",
    contingutLabel: "Contingut",
    camps: [
      { key: "subtipus", label: "Tipus", type: "select", options: opt([["BONA_PRACTICA", "Bona pràctica"], ["DOCUMENT_TREBALL", "Document de treball"], ["ALTRE", "Altre"]]) },
      { key: "municipiReferent", label: "Municipi referent", type: "text" },
      { key: "fontUrl", label: "Enllaç", type: "url", span: 2 },
    ],
    dadesSchema: notaSchema,
  },
};

/** Tipus de cada pestanya del punt, en ordre de presentació. */
export const TIPUS_PER_PESTANYA: Record<PestanyaPunt, TipusElementT[]> = {
  fitxa: ["DADA", "OBJECTIU", "INDICADOR"],
  idees: ["IDEA"],
  mesures: ["MESURA"],
  escolta: ["DEMANDA", "ACTA", "ENTITAT"],
  entorn: ["NOTICIA", "POSICIO_RIVAL", "VINCLE"],
  argumentari: ["ARGUMENT", "MISSATGE", "RISC"],
  seguiment: ["TASCA", "NOTA"],
};

export const TIPUS_COMPROMIS: TipusElementT[] = TIPUS_ELEMENT.filter((t) => TIPUS_CATALEG[t].esCompromis);

// ─── Utilitats ────────────────────────────────────────────────────────────────

export function getPath(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, k) => (acc && typeof acc === "object" ? (acc as Record<string, unknown>)[k] : undefined), obj);
}

export function setPath(obj: Record<string, unknown>, path: string, value: unknown): Record<string, unknown> {
  const keys = path.split(".");
  const out: Record<string, unknown> = { ...obj };
  let cur = out;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i];
    const next = cur[k] && typeof cur[k] === "object" ? { ...(cur[k] as Record<string, unknown>) } : {};
    cur[k] = next;
    cur = next;
  }
  cur[keys[keys.length - 1]] = value;
  return out;
}

/** Elimina els valors buits ("" / null / undefined / objectes buits) abans de validar. */
export function netejaDades(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(netejaDades).filter((x) => x !== undefined && x !== "");
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      const c = netejaDades(val);
      if (c === undefined || c === null || c === "") continue;
      if (c && typeof c === "object" && !Array.isArray(c) && Object.keys(c).length === 0) continue;
      out[k] = c;
    }
    return out;
  }
  return v;
}

export type ValidacioDades = { ok: true; dades: Record<string, unknown> } | { ok: false; error: string };

/** Valida i normalitza les `dades` d'un element segons el seu tipus. */
export function validaDades(tipus: TipusElementT, dades: unknown): ValidacioDades {
  const spec = TIPUS_CATALEG[tipus];
  const net = netejaDades(dades ?? {});
  const parsed = spec.dadesSchema.safeParse(net);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const camp = issue?.path?.join(".") || "dades";
    return { ok: false, error: `Camp '${camp}' no vàlid per a ${spec.label}: ${issue?.message ?? "format incorrecte"}` };
  }
  return { ok: true, dades: (netejaDades(parsed.data) as Record<string, unknown>) ?? {} };
}

/** Claus de dades personals d'un tipus (redacció per a IA/MCP/exportacions). */
export function campsPersonals(tipus: TipusElementT): string[] {
  return TIPUS_CATALEG[tipus].camps.filter((c) => c.personal).map((c) => c.key);
}

/** Còpia de `dades` sense els camps personals. */
export function redactaDades(tipus: TipusElementT, dades: unknown): Record<string, unknown> {
  let out = { ...((dades as Record<string, unknown>) ?? {}) };
  for (const key of campsPersonals(tipus)) {
    if (getPath(out, key) !== undefined) out = setPath(out, key, undefined);
  }
  return netejaDades(out) as Record<string, unknown>;
}

/** Descripció textual dels camps de cada tipus (per a la documentació de les eines MCP). */
export function documentacioTipusPerMcp(): string {
  return TIPUS_ELEMENT.map((t) => {
    const s = TIPUS_CATALEG[t];
    const camps = s.camps
      .filter((c) => !c.personal)
      .map((c) => `${c.key}${c.options ? ` (${c.options.map((o) => o.value).join("|")})` : c.type === "number" ? " (número)" : c.type === "tags" ? " (llista de textos)" : c.type === "boolean" ? " (bool)" : ""}`)
      .join(", ");
    return `- ${t} — ${s.descripcio}${camps ? ` Camps de 'dades': ${camps}.` : ""}`;
  }).join("\n");
}

/** Import mitjà d'una mesura (per a totals). */
export function importMesura(dades: unknown): { min: number; max: number; tipus: string | null; anual: boolean } {
  const cost = (getPath(dades, "cost") as Record<string, unknown> | undefined) ?? {};
  const min = Number(cost.importMin ?? cost.importMax ?? 0) || 0;
  const max = Number(cost.importMax ?? cost.importMin ?? 0) || 0;
  return { min, max, tipus: (cost.tipus as string) ?? null, anual: cost.periodicitat === "ANUAL" };
}

export function formatEuros(n: number | null | undefined): string {
  if (n == null || !isFinite(n)) return "—";
  return new Intl.NumberFormat("ca-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n);
}
