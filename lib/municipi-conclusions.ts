/**
 * CONTRACTE_LLEST
 *
 * «Conclusions del ple» — contracte de l'informe de conclusions (part pura, client + servidor).
 * El contracte de l'API és a lib/municipi-conclusions-api.ts.
 *
 * Flux: un cop celebrat el ple, el projecte de preparació (MunicipiPreparacio)
 * rep el material del ple ja fet (acta, transcripció, resultat de les
 * votacions, notes de l'equip, premsa) i/o un ple de Clio vinculat (vídeo
 * transcrit amb els parlants assignats als regidors). Clio munta un DOSSIER DE
 * CONCLUSIONS que inclou l'informe de preparació vigent (les PREVISIONS) i una
 * IA (el model de l'app o una IA externa via MCP, eina `enviar_conclusions`)
 * produeix l'INFORME DE CONCLUSIONS estructurat que defineix aquest mòdul
 * (versió 1): què ha passat a cada punt, com hem votat respecte del que es
 * recomanava, quant han encertat les previsions, com ha actuat el nostre
 * regidor/regidors, què han fet els altres grups, quins compromisos nous ha
 * assumit el govern i què cal fer a partir d'ara.
 *
 * Principis (els mateixos que la preparació):
 *   - Tot és opcional o té valor per defecte: un informe parcial és vàlid.
 *   - Les referències són ids de Clio del dossier (RefFont, grupId, regidorId,
 *     compromisId, docId, pleId...). Mai no s'inventen: `validarRefsConclusions`.
 *   - `normalitzarConclusions` és tolerant amb els errors habituals dels models.
 *   - Els minuts del vídeo (`inici`, en segons) només si hi ha transcripció.
 *
 * Aquest fitxer no importa res de servidor (ni BD ni LLM).
 */

import { z } from "zod";
import {
  ACCIO_RECOMANADA,
  CANAL_COMUNICACIO,
  PREVISIO_VOT,
  PRIORITAT,
  RECOMANACIO_VOT,
  SEMAFOR,
  TIPUS_ALIANCA,
  TIPUS_CONTRADICCIO,
  TIPUS_PLE,
  TIPUS_PUNT_ORDRE,
  TIPUS_RISC,
  coaccionarEsquema,
  esPla,
  fmtCami,
  parseJSONTolerant,
  refFontSchema,
  type ColorUI,
  type Prioritat,
  type RecomanacioVot,
  type PrevisioVot,
  type AvisRef,
} from "./municipi-preparacio";

export const CONCLUSIONS_VERSIO = 1;

// ─── Enumeracions ─────────────────────────────────────────────────────────────

/** Resultat real d'un punt de l'ordre del dia o d'una moció */
export const RESULTAT_PUNT = [
  "APROVAT", "APROVAT_UNANIMITAT", "REBUTJAT", "RETIRAT", "AJORNAT", "SOBRE_LA_TAULA",
  "DONAT_COMPTE", "NO_VOTAT", "DESCONEGUT",
] as const;
export type ResultatPunt = (typeof RESULTAT_PUNT)[number];

/** Vot real d'un grup o regidor */
export const VOT_REAL = ["A_FAVOR", "EN_CONTRA", "ABSTENCIO", "DIVIDIT", "ABSENT", "NO_VOTA", "DESCONEGUT"] as const;
export type VotReal = (typeof VOT_REAL)[number];

/** Encert d'una previsió (vot d'un grup, resultat d'un punt...) */
export const ENCERT_PREVISIO = ["ENCERT", "ENCERT_PARCIAL", "ERROR", "SENSE_PREVISIO", "DESCONEGUT"] as const;
export type EncertPrevisio = (typeof ENCERT_PREVISIO)[number];

/** El nostre vot real respecte del vot recomanat a la preparació */
export const ALINEACIO_VOT = ["SEGUIT", "DESVIACIO_JUSTIFICADA", "DESVIACIO", "SENSE_RECOMANACIO", "DESCONEGUT"] as const;
export type AlineacioVot = (typeof ALINEACIO_VOT)[number];

/** Balanç d'un fet del ple per al nostre grup */
export const BALANC = ["GUANY", "PERDUA", "NEUTRE"] as const;
export type Balanc = (typeof BALANC)[number];

/** Resultat d'una esmena */
export const RESULTAT_ESMENA = ["ACCEPTADA", "TRANSACCIONADA", "REBUTJADA", "RETIRADA", "NO_VOTADA", "DESCONEGUT"] as const;
export type ResultatEsmena = (typeof RESULTAT_ESMENA)[number];

/** Si una pregunta o un prec preparat s'ha arribat a formular */
export const ESTAT_FORMULACIO = ["FORMULADA", "REFORMULADA", "NO_FORMULADA", "ESCRITA", "DESCONEGUT"] as const;
export type EstatFormulacio = (typeof ESTAT_FORMULACIO)[number];

/** Valoració de la resposta del govern */
export const VALORACIO_RESPOSTA = [
  "SATISFACTORIA", "COMPROMIS", "PARCIAL", "EVASIVA", "NEGATIVA", "PER_ESCRIT", "SENSE_RESPOSTA", "DESCONEGUT",
] as const;
export type ValoracioResposta = (typeof VALORACIO_RESPOSTA)[number];

/** To d'una intervenció */
export const TO_INTERVENCIO = [
  "CONTUNDENT", "INSTITUCIONAL", "CONSTRUCTIU", "IRONIC", "TECNIC", "EMOTIU", "DEFENSIU", "AGRESSIU", "ALTRE",
] as const;
export type ToIntervencio = (typeof TO_INTERVENCIO)[number];

/** Com s'ha gestionat una rèplica o un atac */
export const GESTIO_REPLICA = ["BEN_GESTIONADA", "MILLORABLE", "MAL_GESTIONADA", "SENSE_RESPOSTA"] as const;
export type GestioReplica = (typeof GESTIO_REPLICA)[number];

/** Impacte d'un missatge o argument */
export const IMPACTE = ["ALT", "MITJA", "BAIX", "NUL", "DESCONEGUT"] as const;
export type Impacte = (typeof IMPACTE)[number];

/** Si un risc previst a la preparació s'ha materialitzat */
export const ESTAT_RISC = ["MATERIALITZAT", "PARCIAL", "EVITAT", "NO_MATERIALITZAT", "DESCONEGUT"] as const;
export type EstatRisc = (typeof ESTAT_RISC)[number];

/** Aliança prevista vs observada */
export const ESTAT_ALIANCA = ["CONFIRMADA", "PARCIAL", "NO_CONFIRMADA", "NOVA", "TRENCADA"] as const;
export type EstatAlianca = (typeof ESTAT_ALIANCA)[number];

/** Actitud d'un altre grup amb el nostre durant el ple */
export const ACTITUD_GRUP = ["ALIAT", "COOPERATIU", "NEUTRE", "HOSTIL", "VARIABLE", "DESCONEGUT"] as const;
export type ActitudGrup = (typeof ACTITUD_GRUP)[number];

/** Peça de comunicació post-ple */
export const TIPUS_PECA = [
  "TUIT", "FIL", "POST", "REEL", "VIDEO_TALL", "NOTA_PREMSA", "ARTICLE", "MISSATGE_MILITANCIA", "ALTRE",
] as const;
export type TipusPeca = (typeof TIPUS_PECA)[number];

/** Àmbit d'una lliçó apresa */
export const TIPUS_LLICO = [
  "PREPARACIO", "PREVISIO", "ORATORIA", "ESTRATEGIA", "NEGOCIACIO", "COMUNICACIO", "COORDINACIO", "DOCUMENTACIO", "ALTRE",
] as const;
export type TipusLlico = (typeof TIPUS_LLICO)[number];

/** Dimensions de la nota de l'actuació d'un regidor */
export const DIMENSIONS_ACTUACIO = ["preparacio", "oratoria", "contundencia", "rigor", "coherenciaPartit", "gestioRepliques"] as const;
export type DimensioActuacio = (typeof DIMENSIONS_ACTUACIO)[number];

/** Tipus de document de les conclusions (també a lib/municipi-conclusions-api.ts) */
export const FONTS_CONCLUSIONS = ["acta", "transcripcio", "videoClio", "votacions", "notes", "premsa", "preparacio"] as const;
export type FontConclusions = (typeof FONTS_CONCLUSIONS)[number];

// ─── Peces comunes ────────────────────────────────────────────────────────────

const idClio = z.string().trim().min(1).max(80);
const txt = (max = 4000) => z.string().trim().min(1).max(max);
const optTxt = (max = 4000) => txt(max).optional();
const llista = (max = 20, mida = 1000) => z.array(txt(mida)).max(max).default([]);
const confianca = z.number().min(0).max(1).describe("Confiança de 0 a 1");
const gravetat = z.number().int().min(1).max(3).describe("1 baixa, 2 mitjana, 3 alta");
const nota = z.number().min(0).max(10).describe("Nota de 0 a 10 (admet decimals: 6.5)");
const percentatge = z.number().min(0).max(100).describe("Percentatge 0-100");
const enter = z.number().int().min(0);
const segons = z.number().min(0).max(24 * 3600).describe("Segon del vídeo del ple (només si hi ha transcripció amb temps)");
const data = z.string().trim().max(40).describe("Data YYYY-MM-DD o expressió breu ('proper ple', 'aquesta setmana')");

const fonts = (desc = "Fonts que ho fonamenten (ids del dossier; per al ple, tipus PLE amb inici i cita)") =>
  z.array(refFontSchema).max(30).default([]).describe(desc);

/** Qui: grup i/o regidor del dossier */
const quiSchema = z
  .object({
    grupId: idClio.optional().describe("Id del grup (del dossier)"),
    regidorId: idClio.optional().describe("Id del regidor/a (del dossier)"),
    nom: optTxt(200).describe("Nom del regidor, càrrec o grup (p. ex. 'Alcaldessa', 'ERC')"),
  })
  .describe("Grup i/o regidor");
export type Qui = z.infer<typeof quiSchema>;

const citaSchema = z.object({
  text: txt(1500).describe("Cita LITERAL (de la transcripció o l'acta)"),
  qui: quiSchema.optional(),
  inici: segons.optional(),
  puntNumero: optTxt(20),
  context: optTxt(600).describe("Per què és rellevant"),
  usComunicacio: z.boolean().default(false).describe("true si val la pena fer-la servir en comunicació"),
  fonts: fonts(),
});
export type CitaPle = z.infer<typeof citaSchema>;

const votGrupSchema = z.object({
  grupId: idClio.optional(),
  nom: optTxt(200),
  vot: z.enum(VOT_REAL).default("DESCONEGUT").describe("Vot REAL del grup"),
  previst: z.enum(PREVISIO_VOT).optional().describe("Vot previst a l'informe de preparació"),
  encert: z.enum(ENCERT_PREVISIO).default("SENSE_PREVISIO").describe("Encert de la previsió"),
  vots: enter.optional().describe("Nombre de vots (regidors) del grup en aquest sentit"),
  discrepants: z
    .array(z.object({ regidorId: idClio.optional(), nom: optTxt(200), vot: z.enum(VOT_REAL).default("DESCONEGUT") }))
    .max(20)
    .default([])
    .describe("Regidors del grup que han votat diferent del grup o s'han absentat"),
  comentari: optTxt(800).describe("Per què ha votat així o per què hem fallat la previsió"),
});
export type VotGrupReal = z.infer<typeof votGrupSchema>;

const recompteSchema = z
  .object({
    aFavor: enter.optional(),
    enContra: enter.optional(),
    abstencions: enter.optional(),
    absents: enter.optional(),
  })
  .describe("Recompte de vots (regidors)");

const esmenaRealSchema = z.object({
  presentadaPer: quiSchema.optional(),
  propia: z.boolean().default(false).describe("true si és del nostre grup"),
  preparada: z.boolean().default(false).describe("true si era a l'informe de preparació"),
  text: txt(2000).describe("Contingut de l'esmena (resum o literal)"),
  resultat: z.enum(RESULTAT_ESMENA).default("DESCONEGUT"),
  comentari: optTxt(800),
  fonts: fonts(),
});
export type EsmenaReal = z.infer<typeof esmenaRealSchema>;

const nostreVotSchema = z
  .object({
    real: z.enum(VOT_REAL).default("DESCONEGUT").describe("Com hem votat realment"),
    recomanat: z.enum(RECOMANACIO_VOT).optional().describe("Vot recomanat a l'informe de preparació"),
    alineacio: z.enum(ALINEACIO_VOT).default("DESCONEGUT"),
    explicacio: optTxt(1500).describe("Si ens hem desviat: per què, i si ha estat encertat"),
    valoracio: optTxt(1000).describe("Valoració política del vot a posteriori"),
  })
  .describe("El nostre vot: real vs recomanat");

// ─── Seccions ─────────────────────────────────────────────────────────────────

const metadadesSchema = z
  .object({
    municipi: optTxt(200),
    municipiId: idClio.optional(),
    preparacioId: idClio.optional(),
    preparacioInformeId: idClio.optional().describe("Id de la versió de l'informe de preparació comparada"),
    pleId: idClio.optional().describe("Id del ple de Clio (vídeo transcrit), si n'hi ha"),
    dataPle: optTxt(40),
    grupPropiId: idClio.optional(),
    regidorsPropisIds: z.array(idClio).max(20).default([]),
    fontsDisponibles: z
      .object(Object.fromEntries(FONTS_CONCLUSIONS.map((f) => [f, z.boolean().optional()])) as Record<FontConclusions, z.ZodOptional<z.ZodBoolean>>)
      .optional()
      .describe("Quin material hi havia (acta, transcripció, vídeo de Clio, votacions, notes, premsa, preparació)"),
    generatPer: optTxt(120),
    dataGeneracio: optTxt(40),
  })
  .describe("Metadades de l'informe de conclusions");

const balancSchema = z.object({
  tipus: z.enum(BALANC).default("NEUTRE"),
  titol: txt(300),
  descripcio: optTxt(1000),
  puntNumero: optTxt(20),
  fonts: fonts(),
});
export type ElementBalanc = z.infer<typeof balancSchema>;

const resumExecutiuSchema = z
  .object({
    titular: txt(300).describe("Una frase: què ha significat aquest ple per al nostre grup"),
    valoracioGlobal: z
      .object({
        nota: nota.optional().describe("Nota global del ple per al nostre grup (0-10)"),
        semafor: z.enum(SEMAFOR).default("GROC").describe("VERD: bon ple per a nosaltres; GROC: mixt; VERMELL: mal ple"),
        explicacio: optTxt(1200),
      })
      .optional(),
    claus: llista(6, 600).describe("3-5 conclusions clau, una frase cadascuna"),
    balanc: z.array(balancSchema).max(15).default([]).describe("Què hem guanyat i què hem perdut"),
    fraseXarxes: optTxt(300).describe("Frase per a xarxes que resumeix el ple (≤ 280 caràcters)"),
    resultatsResum: optTxt(800).describe("Resum dels resultats (p. ex. '8 punts aprovats, 1 rebutjat; la nostra moció, rebutjada amb el vot del govern')"),
  })
  .describe("Resum executiu");

const dadesPleSchema = z
  .object({
    data: optTxt(40).describe("YYYY-MM-DD"),
    horaInici: optTxt(10),
    horaFi: optTxt(10),
    duradaMinuts: enter.optional(),
    tipusPle: z.enum(TIPUS_PLE).optional(),
    presidencia: quiSchema.optional(),
    assistencia: z
      .array(
        z.object({
          regidorId: idClio.optional(),
          nom: optTxt(200),
          grupId: idClio.optional(),
          present: z.boolean().default(true),
          motiu: optTxt(300).describe("Motiu de l'absència o de la sortida, si consta"),
          parcial: optTxt(300).describe("Si només ha estat present una part (p. ex. 'surt al punt 6')"),
        })
      )
      .max(60)
      .default([])
      .describe("Assistència (sobretot absències i entrades/sortides rellevants per a les votacions)"),
    incidencies: z
      .array(z.object({ descripcio: txt(1000), inici: segons.optional(), gravetat: gravetat.optional(), fonts: fonts() }))
      .max(20)
      .default([])
      .describe("Incidències: recessos, expulsions, públic, canvis d'ordre del dia, urgències afegides..."),
    canvisOrdreDia: llista(10, 600).describe("Punts afegits per urgència, retirats o reordenats"),
    ambient: optTxt(1000).describe("Ambient del ple (tensió, públic, mitjans)"),
  })
  .describe("Dades del ple celebrat");

const puntSchema = z.object({
  numero: optTxt(20),
  titol: txt(600),
  tipus: z.enum(TIPUS_PUNT_ORDRE).default("ALTRE"),
  docId: idClio.optional(),
  presentatPer: quiSchema.optional(),
  importancia: z.enum(PRIORITAT).optional().describe("Importància política del punt per al grup"),
  resultat: z.enum(RESULTAT_PUNT).default("DESCONEGUT"),
  recompte: recompteSchema.optional(),
  resultatPrevist: optTxt(300).describe("Resultat que preveia la preparació"),
  encertResultat: z.enum(ENCERT_PREVISIO).default("SENSE_PREVISIO").describe("Encert de la previsió del resultat"),
  nostreVot: nostreVotSchema.optional(),
  votsGrups: z.array(votGrupSchema).max(20).default([]).describe("Vot real de cada grup (inclòs el nostre) vs previsió"),
  esmenes: z.array(esmenaRealSchema).max(15).default([]),
  debatClau: optTxt(3000).describe("El més important del debat: arguments decisius, qui ha guanyat el relat"),
  intervencionsNostres: llista(6, 1000).describe("Què hem dit en aquest punt, resumit"),
  cites: z.array(citaSchema).max(10).default([]),
  valoracio: optTxt(1500).describe("Què significa per al nostre grup"),
  balanc: z.enum(BALANC).optional(),
  oportunitats: llista(6, 800).describe("Oportunitats que obre (preguntes, mocions, comunicació...)"),
  fonts: fonts(),
});
export type PuntConclusions = z.infer<typeof puntSchema>;

const precisioSchema = z
  .object({
    percentatgeEncert: percentatge.optional().describe("% d'encert global de les previsions de vot dels grups"),
    encerts: enter.optional(),
    total: enter.optional().describe("Previsions avaluables (sense SENSE_PREVISIO/DESCONEGUT)"),
    percentatgeResultats: percentatge.optional().describe("% d'encert dels resultats previstos dels punts"),
    percentatgeNostreVot: percentatge.optional().describe("% de punts on hem seguit el vot recomanat"),
    perGrup: z
      .array(
        z.object({
          grupId: idClio.optional(),
          nom: optTxt(200),
          encerts: enter.optional(),
          total: enter.optional(),
          percentatge: percentatge.optional(),
          comentari: optTxt(800).describe("Patró: per què l'encertem o el fallem"),
        })
      )
      .max(20)
      .default([]),
    sorpreses: z
      .array(
        z.object({
          puntNumero: optTxt(20),
          qui: quiSchema.optional(),
          previst: z.enum(PREVISIO_VOT).optional(),
          real: z.enum(VOT_REAL).optional(),
          descripcio: txt(1200),
          perque: optTxt(1200).describe("Explicació probable"),
          fonts: fonts(),
        })
      )
      .max(20)
      .default([]),
    valoracio: optTxt(1500),
    llicons: llista(10, 800).describe("Com afinar les previsions dels propers plens"),
  })
  .describe("Precisió de les previsions de la preparació");

const actuacioSchema = z.object({
  regidorId: idClio.optional().describe("Id del NOSTRE regidor/a (del dossier)"),
  nom: optTxt(200),
  present: z.boolean().default(true),
  nombreIntervencions: enter.optional(),
  tempsParlatSegons: enter.optional().describe("Temps total de paraula (segons), si es pot calcular"),
  puntsIntervinguts: llista(30, 20).describe("Números de punt on ha intervingut"),
  temes: llista(12, 200),
  resum: optTxt(2000).describe("Valoració general de l'actuació"),
  puntsForts: llista(10, 800),
  puntsMillorar: llista(10, 800),
  missatgesClau: z
    .array(
      z.object({
        missatge: txt(600),
        haPassat: z.boolean().default(false).describe("true si el missatge s'ha transmès amb claredat"),
        impacte: z.enum(IMPACTE).default("DESCONEGUT"),
        inici: segons.optional(),
        fonts: fonts(),
      })
    )
    .max(10)
    .default([])
    .describe("Missatges clau previstos/transmesos"),
  argumentsUsats: z
    .array(z.object({ argument: txt(800), puntNumero: optTxt(20), efectivitat: z.enum(IMPACTE).default("DESCONEGUT"), inici: segons.optional(), fonts: fonts() }))
    .max(20)
    .default([])
    .describe("Arguments de l'argumentari preparat que s'han fet servir"),
  argumentsNoUsats: z
    .array(z.object({ argument: txt(800), puntNumero: optTxt(20), perQueImportava: optTxt(800) }))
    .max(20)
    .default([])
    .describe("Arguments preparats que NO s'han fet servir i haurien sumat"),
  to: z.enum(TO_INTERVENCIO).optional(),
  toComentari: optTxt(800),
  efectivitat: optTxt(1200).describe("Què ha aconseguit: vots, compromisos, titulars, relat"),
  errors: z
    .array(z.object({ descripcio: txt(1000), gravetat: gravetat.default(1), inici: segons.optional(), comCorregir: optTxt(800), fonts: fonts() }))
    .max(10)
    .default([])
    .describe("Errors, relliscades o riscos materialitzats"),
  repliques: z
    .array(
      z.object({
        de: quiSchema.optional().describe("Qui ens ha replicat/atacat"),
        atac: txt(1200).describe("Què ens han dit"),
        resposta: optTxt(1200).describe("Com hem respost"),
        gestio: z.enum(GESTIO_REPLICA).default("SENSE_RESPOSTA"),
        millorResposta: optTxt(1200).describe("Resposta millor per a la propera vegada"),
        inici: segons.optional(),
        fonts: fonts(),
      })
    )
    .max(15)
    .default([]),
  cites: z.array(citaSchema).max(10).default([]).describe("Cites destacades del nostre regidor"),
  notes: z
    .object({
      global: nota.optional(),
      ...(Object.fromEntries(DIMENSIONS_ACTUACIO.map((d) => [d, nota.optional()])) as Record<DimensioActuacio, z.ZodOptional<typeof nota>>),
    })
    .optional()
    .describe("Notes 0-10 per dimensions"),
  notesComentari: optTxt(1200),
  recomanacions: z
    .array(z.object({ text: txt(1000), dimensio: z.enum(DIMENSIONS_ACTUACIO).optional(), prioritat: z.enum(PRIORITAT).default("MITJANA") }))
    .max(12)
    .default([])
    .describe("Recomanacions concretes de millora"),
  fonts: fonts(),
});
export type ActuacioRegidor = z.infer<typeof actuacioSchema>;

const preguntaPrecSchema = z.object({
  tipus: z.enum(["PREGUNTA", "PREC"]).default("PREGUNTA"),
  text: txt(1500).describe("Text de la pregunta o el prec (el preparat o el formulat)"),
  preparada: z.boolean().default(true).describe("true si era a l'informe de preparació"),
  formulacio: z.enum(ESTAT_FORMULACIO).default("DESCONEGUT"),
  formuladaPer: quiSchema.optional(),
  destinatari: quiSchema.optional().describe("Regidor/a o càrrec a qui s'adreçava"),
  respostaPer: quiSchema.optional().describe("Qui ha respost"),
  resposta: optTxt(2000).describe("Resum de la resposta del govern"),
  respostaLiteral: optTxt(1500).describe("Fragment literal de la resposta"),
  valoracio: z.enum(VALORACIO_RESPOSTA).default("DESCONEGUT"),
  compromisObtingut: optTxt(1000).describe("Compromís concret que n'ha sortit, si n'hi ha"),
  dadaObtinguda: optTxt(1000).describe("Dada nova obtinguda"),
  inici: segons.optional(),
  seguiment: z
    .object({
      necessari: z.boolean().default(false),
      accio: z.enum(ACCIO_RECOMANADA).optional(),
      text: optTxt(1500).describe("Text proposat (repregunta, pregunta escrita, sol·licitud...)"),
      termini: data.optional(),
    })
    .optional(),
  fonts: fonts(),
});
export type PreguntaPrecConclusions = z.infer<typeof preguntaPrecSchema>;

const aliancaRealSchema = z.object({
  grups: z.array(quiSchema).max(10).default([]).describe("Grups que han coincidit"),
  descripcio: optTxt(1000),
});

const mocioConclusionsSchema = z.object({
  docId: idClio.optional(),
  puntNumero: optTxt(20),
  titol: txt(600),
  presentadaPer: quiSchema.optional(),
  propia: z.boolean().default(false).describe("true si és del nostre grup"),
  resultat: z.enum(RESULTAT_PUNT).default("DESCONEGUT"),
  recompte: recompteSchema.optional(),
  nostreVot: nostreVotSchema.optional(),
  votsGrups: z.array(votGrupSchema).max(20).default([]),
  esmenes: z.array(esmenaRealSchema).max(15).default([]),
  aliancesReals: z.array(aliancaRealSchema).max(6).default([]).describe("Majories reals que s'han format"),
  trampaEvitada: optTxt(1000).describe("Si era una moció trampa: l'hem evitada?"),
  valoracio: optTxt(1500),
  impacte: optTxt(1000).describe("Impacte polític i comunicatiu"),
  balanc: z.enum(BALANC).optional(),
  fonts: fonts(),
});
export type MocioConclusions = z.infer<typeof mocioConclusionsSchema>;

const grupConclusionsSchema = z.object({
  grupId: idClio.optional(),
  nom: optTxt(200),
  govern: z.boolean().optional(),
  comportament: optTxt(2000).describe("Com ha actuat el grup al ple"),
  actitudAmbNosaltres: z.enum(ACTITUD_GRUP).default("DESCONEGUT"),
  canvisPosicio: z
    .array(z.object({ puntNumero: optTxt(20), abans: optTxt(800), ara: txt(800), fonts: fonts() }))
    .max(10)
    .default([]),
  regidorsDestacats: z
    .array(z.object({ regidorId: idClio.optional(), nom: optTxt(200), paper: txt(800), fonts: fonts() }))
    .max(10)
    .default([]),
  cites: z.array(citaSchema).max(8).default([]),
  fonts: fonts(),
});
export type GrupConclusions = z.infer<typeof grupConclusionsSchema>;

const aliancaConclusionsSchema = z.object({
  grups: z.array(quiSchema).max(10).default([]),
  prevista: z.enum(TIPUS_ALIANCA).optional().describe("Tipus d'aliança prevista a la preparació, si n'hi havia"),
  estat: z.enum(ESTAT_ALIANCA).default("NOVA"),
  punts: llista(20, 20),
  descripcio: optTxt(1500),
  implicacions: optTxt(1000).describe("Què implica per a les properes votacions"),
  fonts: fonts(),
});
export type AliancaConclusions = z.infer<typeof aliancaConclusionsSchema>;

const contradiccioSchema = z.object({
  titol: txt(300),
  tipus: z.enum(TIPUS_CONTRADICCIO).default("ALTRE"),
  responsable: quiSchema.optional(),
  dit: z.object({ text: txt(1500), inici: segons.optional(), fonts: fonts() }).describe("El que el govern ha dit al ple"),
  fet: z.object({ text: txt(1500), fonts: fonts() }).optional().describe("El que contradiu (decret, acord, vot, compromís, ple anterior)"),
  explicacio: optTxt(1500),
  argument: optTxt(1200).describe("Nou argument que ens dona"),
  gravetat: gravetat.default(1),
  usRecomanat: z.enum(ACCIO_RECOMANADA).optional(),
});
export type ContradiccioPle = z.infer<typeof contradiccioSchema>;

const atacSchema = z.object({
  de: quiSchema.optional(),
  contra: quiSchema.optional().describe("Regidor/a nostre atacat (o el grup)"),
  descripcio: txt(1200),
  cita: optTxt(1500).describe("Cita literal"),
  inici: segons.optional(),
  puntNumero: optTxt(20),
  gravetat: gravetat.default(1),
  respost: z.boolean().default(false),
  gestio: z.enum(GESTIO_REPLICA).default("SENSE_RESPOSTA"),
  comRespondreAra: optTxt(1500).describe("Resposta recomanada ara (xarxes, proper ple)"),
  fonts: fonts(),
});
export type AtacRebut = z.infer<typeof atacSchema>;

const compromisNouSchema = z.object({
  text: txt(1500).describe("Compromís o promesa del govern, concret"),
  cita: optTxt(1500).describe("Cita literal"),
  qui: quiSchema.optional(),
  dataPrevista: data.optional(),
  puntNumero: optTxt(20),
  inici: segons.optional(),
  verificable: z.boolean().default(true).describe("true si es pot comprovar objectivament"),
  compromisId: idClio.optional().describe("Compromís existent a Clio relacionat (del dossier), si escau"),
  accioSeguiment: z.enum(ACCIO_RECOMANADA).default("SEGUIMENT"),
  prioritat: z.enum(PRIORITAT).default("MITJANA"),
  fonts: fonts(),
});
export type CompromisNou = z.infer<typeof compromisNouSchema>;

const riscPrevistSchema = z.object({
  titol: txt(300).describe("Risc tal com era a la preparació"),
  tipus: z.enum(TIPUS_RISC).optional(),
  estat: z.enum(ESTAT_RISC).default("DESCONEGUT"),
  descripcio: optTxt(1500).describe("Què ha passat"),
  gestio: optTxt(1200).describe("Com s'ha gestionat (resposta preparada usada?)"),
  gravetat: gravetat.optional().describe("Impacte real"),
  puntNumero: optTxt(20),
  inici: segons.optional(),
  llico: optTxt(800),
  fonts: fonts(),
});
export type RiscPrevist = z.infer<typeof riscPrevistSchema>;

const pecaSchema = z.object({
  tipus: z.enum(TIPUS_PECA).default("POST"),
  canal: z.enum(CANAL_COMUNICACIO).default("X"),
  titol: optTxt(300),
  text: txt(5000).describe("Text llest per publicar (X ≤ 280 caràcters)"),
  puntNumero: optTxt(20),
  regidorId: idClio.optional().describe("Protagonista (nostre regidor)"),
  inici: segons.optional().describe("Per a VIDEO_TALL: segon d'inici del tall"),
  fi: segons.optional().describe("Per a VIDEO_TALL: segon final del tall"),
  prioritat: z.enum(PRIORITAT).default("MITJANA"),
  quan: data.optional().describe("Quan publicar-ho"),
  suggerimentVisual: optTxt(500),
  fonts: fonts(),
});
export type PecaComunicacio = z.infer<typeof pecaSchema>;

const comunicacioSchema = z
  .object({
    missatgeCentral: optTxt(500),
    peces: z.array(pecaSchema).max(25).default([]),
    titularsPremsa: llista(8, 300),
    notaPremsa: z
      .object({ titular: txt(300), subtitol: optTxt(400), cos: optTxt(5000), cites: llista(4, 600) })
      .optional(),
    hashtags: llista(8, 60),
    evitar: llista(8, 500).describe("Què NO convé comunicar (pot girar-se en contra)"),
  })
  .describe("Oportunitats de comunicació post-ple");

const accioSeguimentSchema = z.object({
  tipus: z.enum(ACCIO_RECOMANADA).default("SEGUIMENT"),
  titol: txt(400),
  descripcio: optTxt(1500),
  textProposat: optTxt(6000).describe("Text llest (pregunta escrita, sol·licitud, moció, prec...)"),
  prioritat: z.enum(PRIORITAT).default("MITJANA"),
  responsable: optTxt(200).describe("Qui (portaveu, assessor, comunicació...)"),
  regidorId: idClio.optional(),
  termini: data.optional(),
  puntNumero: optTxt(20),
  compromisId: idClio.optional(),
  properPle: z.boolean().default(false).describe("true si és per preparar el proper ple"),
  fet: z.boolean().default(false),
  fonts: fonts(),
});
export type AccioSeguiment = z.infer<typeof accioSeguimentSchema>;

const llicoSchema = z.object({
  tipus: z.enum(TIPUS_LLICO).default("ALTRE"),
  text: txt(1000),
  recomanacio: optTxt(1000).describe("Què fer diferent la propera vegada"),
});
export type Llico = z.infer<typeof llicoSchema>;

// ─── Esquema complet ──────────────────────────────────────────────────────────

export const informeConclusionsSchema = z
  .object({
    versio: z.literal(1).describe("Versió del contracte: sempre 1"),
    metadades: metadadesSchema.optional(),
    resumExecutiu: resumExecutiuSchema.optional(),
    dadesPle: dadesPleSchema.optional(),
    punts: z.array(puntSchema).max(80).default([]).describe("Un element per punt de l'ordre del dia, en ordre"),
    precisioPrevisions: precisioSchema.optional(),
    actuacioRegidors: z.array(actuacioSchema).max(15).default([]).describe("Un element per cada regidor NOSTRE"),
    preguntesPrecs: z.array(preguntaPrecSchema).max(60).default([]),
    mocions: z.array(mocioConclusionsSchema).max(30).default([]).describe("Mocions pròpies i d'altres grups"),
    altresGrups: z.array(grupConclusionsSchema).max(20).default([]),
    aliances: z.array(aliancaConclusionsSchema).max(20).default([]).describe("Aliances observades vs previstes"),
    contradiccionsGovern: z.array(contradiccioSchema).max(30).default([]).describe("Contradiccions del govern detectades al ple"),
    atacsRebuts: z.array(atacSchema).max(20).default([]),
    compromisosNous: z.array(compromisNouSchema).max(40).default([]).describe("Compromisos i promeses noves del govern (per vigilar)"),
    riscosPrevistos: z.array(riscPrevistSchema).max(20).default([]).describe("Riscos de la preparació: materialitzats o no"),
    comunicacio: comunicacioSchema.optional(),
    seguiment: z.array(accioSeguimentSchema).max(50).default([]).describe("Accions post-ple i per al proper ple"),
    llicons: z.array(llicoSchema).max(20).default([]),
    recomanacionsProperPle: llista(15, 1000),
    limitacions: llista(15, 800).describe("Què no s'ha pogut analitzar (p. ex. sense transcripció, sense acta)"),
    fontsConsultades: z.array(refFontSchema).max(200).default([]),
  })
  .describe("Informe de conclusions d'un ple municipal (Clio, versió 1)");

export type InformeConclusions = z.infer<typeof informeConclusionsSchema>;
export type ResumExecutiuConclusions = z.infer<typeof resumExecutiuSchema>;
export type DadesPle = z.infer<typeof dadesPleSchema>;
export type PrecisioPrevisions = z.infer<typeof precisioSchema>;
export type ComunicacioConclusions = z.infer<typeof comunicacioSchema>;
export type MetadadesConclusions = z.infer<typeof metadadesSchema>;

/** Informe de conclusions buit (vàlid) */
export function conclusionsBuides(): InformeConclusions {
  return informeConclusionsSchema.parse({ versio: 1 });
}

let _jsonSchema: unknown = null;
/** JSON Schema de les conclusions (per a IA externes via MCP). */
export function esquemaConclusionsJSON(): unknown {
  if (!_jsonSchema) _jsonSchema = z.toJSONSchema(informeConclusionsSchema);
  return _jsonSchema;
}

// ─── Etiquetes i colors (UI) ──────────────────────────────────────────────────

export const RESULTAT_PUNT_LABEL: Record<ResultatPunt, string> = {
  APROVAT: "Aprovat", APROVAT_UNANIMITAT: "Aprovat per unanimitat", REBUTJAT: "Rebutjat", RETIRAT: "Retirat",
  AJORNAT: "Ajornat", SOBRE_LA_TAULA: "Sobre la taula", DONAT_COMPTE: "Donat compte", NO_VOTAT: "No votat", DESCONEGUT: "Desconegut",
};
export const COLOR_RESULTAT_PUNT: Record<ResultatPunt, ColorUI> = {
  APROVAT: "emerald", APROVAT_UNANIMITAT: "emerald", REBUTJAT: "rose", RETIRAT: "slate", AJORNAT: "amber",
  SOBRE_LA_TAULA: "amber", DONAT_COMPTE: "sky", NO_VOTAT: "slate", DESCONEGUT: "slate",
};

export const VOT_REAL_LABEL: Record<VotReal, string> = {
  A_FAVOR: "A favor", EN_CONTRA: "En contra", ABSTENCIO: "Abstenció", DIVIDIT: "Dividit", ABSENT: "Absent",
  NO_VOTA: "No vota", DESCONEGUT: "Desconegut",
};
export const COLOR_VOT_REAL: Record<VotReal, ColorUI> = {
  A_FAVOR: "emerald", EN_CONTRA: "rose", ABSTENCIO: "amber", DIVIDIT: "violet", ABSENT: "slate", NO_VOTA: "slate", DESCONEGUT: "slate",
};

export const ENCERT_PREVISIO_LABEL: Record<EncertPrevisio, string> = {
  ENCERT: "Encert", ENCERT_PARCIAL: "Encert parcial", ERROR: "Error de previsió", SENSE_PREVISIO: "Sense previsió", DESCONEGUT: "Desconegut",
};
export const COLOR_ENCERT_PREVISIO: Record<EncertPrevisio, ColorUI> = {
  ENCERT: "emerald", ENCERT_PARCIAL: "amber", ERROR: "rose", SENSE_PREVISIO: "slate", DESCONEGUT: "slate",
};

export const ALINEACIO_VOT_LABEL: Record<AlineacioVot, string> = {
  SEGUIT: "Vot recomanat seguit", DESVIACIO_JUSTIFICADA: "Desviació justificada", DESVIACIO: "Desviació",
  SENSE_RECOMANACIO: "Sense recomanació", DESCONEGUT: "Desconegut",
};
export const COLOR_ALINEACIO_VOT: Record<AlineacioVot, ColorUI> = {
  SEGUIT: "emerald", DESVIACIO_JUSTIFICADA: "sky", DESVIACIO: "rose", SENSE_RECOMANACIO: "slate", DESCONEGUT: "slate",
};

export const BALANC_LABEL: Record<Balanc, string> = { GUANY: "Guanyat", PERDUA: "Perdut", NEUTRE: "Neutre" };
export const COLOR_BALANC: Record<Balanc, ColorUI> = { GUANY: "emerald", PERDUA: "rose", NEUTRE: "slate" };

export const RESULTAT_ESMENA_LABEL: Record<ResultatEsmena, string> = {
  ACCEPTADA: "Acceptada", TRANSACCIONADA: "Transaccionada", REBUTJADA: "Rebutjada", RETIRADA: "Retirada",
  NO_VOTADA: "No votada", DESCONEGUT: "Desconegut",
};
export const COLOR_RESULTAT_ESMENA: Record<ResultatEsmena, ColorUI> = {
  ACCEPTADA: "emerald", TRANSACCIONADA: "sky", REBUTJADA: "rose", RETIRADA: "slate", NO_VOTADA: "slate", DESCONEGUT: "slate",
};

export const ESTAT_FORMULACIO_LABEL: Record<EstatFormulacio, string> = {
  FORMULADA: "Formulada", REFORMULADA: "Reformulada", NO_FORMULADA: "No formulada", ESCRITA: "Passada a escrit", DESCONEGUT: "Desconegut",
};
export const COLOR_ESTAT_FORMULACIO: Record<EstatFormulacio, ColorUI> = {
  FORMULADA: "emerald", REFORMULADA: "sky", NO_FORMULADA: "rose", ESCRITA: "indigo", DESCONEGUT: "slate",
};

export const VALORACIO_RESPOSTA_LABEL: Record<ValoracioResposta, string> = {
  SATISFACTORIA: "Satisfactòria", COMPROMIS: "Compromís obtingut", PARCIAL: "Parcial", EVASIVA: "Evasiva",
  NEGATIVA: "Negativa", PER_ESCRIT: "Es respondrà per escrit", SENSE_RESPOSTA: "Sense resposta", DESCONEGUT: "Desconegut",
};
export const COLOR_VALORACIO_RESPOSTA: Record<ValoracioResposta, ColorUI> = {
  SATISFACTORIA: "emerald", COMPROMIS: "emerald", PARCIAL: "amber", EVASIVA: "orange", NEGATIVA: "rose",
  PER_ESCRIT: "sky", SENSE_RESPOSTA: "rose", DESCONEGUT: "slate",
};

export const TO_INTERVENCIO_LABEL: Record<ToIntervencio, string> = {
  CONTUNDENT: "Contundent", INSTITUCIONAL: "Institucional", CONSTRUCTIU: "Constructiu", IRONIC: "Irònic",
  TECNIC: "Tècnic", EMOTIU: "Emotiu", DEFENSIU: "Defensiu", AGRESSIU: "Agressiu", ALTRE: "Altre",
};
export const COLOR_TO_INTERVENCIO: Record<ToIntervencio, ColorUI> = {
  CONTUNDENT: "violet", INSTITUCIONAL: "sky", CONSTRUCTIU: "emerald", IRONIC: "indigo", TECNIC: "slate",
  EMOTIU: "amber", DEFENSIU: "orange", AGRESSIU: "rose", ALTRE: "slate",
};

export const GESTIO_REPLICA_LABEL: Record<GestioReplica, string> = {
  BEN_GESTIONADA: "Ben gestionada", MILLORABLE: "Millorable", MAL_GESTIONADA: "Mal gestionada", SENSE_RESPOSTA: "Sense resposta",
};
export const COLOR_GESTIO_REPLICA: Record<GestioReplica, ColorUI> = {
  BEN_GESTIONADA: "emerald", MILLORABLE: "amber", MAL_GESTIONADA: "rose", SENSE_RESPOSTA: "slate",
};

export const IMPACTE_LABEL: Record<Impacte, string> = { ALT: "Alt", MITJA: "Mitjà", BAIX: "Baix", NUL: "Nul", DESCONEGUT: "Desconegut" };
export const COLOR_IMPACTE: Record<Impacte, ColorUI> = { ALT: "emerald", MITJA: "sky", BAIX: "amber", NUL: "rose", DESCONEGUT: "slate" };

export const ESTAT_RISC_LABEL: Record<EstatRisc, string> = {
  MATERIALITZAT: "Materialitzat", PARCIAL: "Parcialment", EVITAT: "Evitat", NO_MATERIALITZAT: "No materialitzat", DESCONEGUT: "Desconegut",
};
export const COLOR_ESTAT_RISC: Record<EstatRisc, ColorUI> = {
  MATERIALITZAT: "rose", PARCIAL: "amber", EVITAT: "emerald", NO_MATERIALITZAT: "slate", DESCONEGUT: "slate",
};

export const ESTAT_ALIANCA_LABEL: Record<EstatAlianca, string> = {
  CONFIRMADA: "Confirmada", PARCIAL: "Parcial", NO_CONFIRMADA: "No confirmada", NOVA: "Nova", TRENCADA: "Trencada",
};
export const COLOR_ESTAT_ALIANCA: Record<EstatAlianca, ColorUI> = {
  CONFIRMADA: "emerald", PARCIAL: "amber", NO_CONFIRMADA: "slate", NOVA: "sky", TRENCADA: "rose",
};

export const ACTITUD_GRUP_LABEL: Record<ActitudGrup, string> = {
  ALIAT: "Aliat", COOPERATIU: "Cooperatiu", NEUTRE: "Neutre", HOSTIL: "Hostil", VARIABLE: "Variable", DESCONEGUT: "Desconeguda",
};
export const COLOR_ACTITUD_GRUP: Record<ActitudGrup, ColorUI> = {
  ALIAT: "emerald", COOPERATIU: "sky", NEUTRE: "slate", HOSTIL: "rose", VARIABLE: "amber", DESCONEGUT: "slate",
};

export const TIPUS_PECA_LABEL: Record<TipusPeca, string> = {
  TUIT: "Tuit", FIL: "Fil", POST: "Publicació", REEL: "Reel / vídeo curt", VIDEO_TALL: "Tall de vídeo",
  NOTA_PREMSA: "Nota de premsa", ARTICLE: "Article", MISSATGE_MILITANCIA: "Missatge a la militància", ALTRE: "Altre",
};

export const TIPUS_LLICO_LABEL: Record<TipusLlico, string> = {
  PREPARACIO: "Preparació", PREVISIO: "Previsions", ORATORIA: "Oratòria", ESTRATEGIA: "Estratègia", NEGOCIACIO: "Negociació",
  COMUNICACIO: "Comunicació", COORDINACIO: "Coordinació", DOCUMENTACIO: "Documentació", ALTRE: "Altres",
};

export const DIMENSIO_ACTUACIO_LABEL: Record<DimensioActuacio, string> = {
  preparacio: "Preparació", oratoria: "Oratòria", contundencia: "Contundència", rigor: "Rigor",
  coherenciaPartit: "Coherència amb el partit", gestioRepliques: "Gestió de rèpliques",
};

export const FONT_CONCLUSIONS_LABEL: Record<FontConclusions, string> = {
  acta: "Acta", transcripcio: "Transcripció", videoClio: "Vídeo de Clio", votacions: "Votacions",
  notes: "Notes de l'equip", premsa: "Premsa", preparacio: "Informe de preparació",
};

/** Color d'una nota 0-10 */
export function colorNota(n: number | null | undefined): ColorUI {
  if (n == null) return "slate";
  return n >= 7 ? "emerald" : n >= 5 ? "amber" : "rose";
}

/** Títols, descripcions i ordre de les seccions (navegació de la UI i exportació). */
export const SECCIONS_CONCLUSIONS = [
  { clau: "resumExecutiu", titol: "Resum executiu", descripcio: "Valoració global, claus del ple, balanç i frase per a xarxes" },
  { clau: "dadesPle", titol: "Dades del ple", descripcio: "Data, durada, assistència, absències i incidències" },
  { clau: "punts", titol: "Punt per punt", descripcio: "Resultat real, vots per grup, el nostre vot vs el recomanat i debat" },
  { clau: "precisioPrevisions", titol: "Precisió de les previsions", descripcio: "Encert de les previsions de vot, sorpreses i lliçons" },
  { clau: "actuacioRegidors", titol: "Actuació dels nostres regidors", descripcio: "Intervencions, missatges, rèpliques, notes i recomanacions" },
  { clau: "preguntesPrecs", titol: "Preguntes i precs", descripcio: "Formulades? Resposta del govern i seguiment" },
  { clau: "mocions", titol: "Mocions", descripcio: "Pròpies i d'altres grups: resultat, posició i aliances reals" },
  { clau: "altresGrups", titol: "Altres grups", descripcio: "Comportament, canvis de posició i actitud amb nosaltres" },
  { clau: "aliances", titol: "Aliances", descripcio: "Aliances observades vs previstes" },
  { clau: "contradiccionsGovern", titol: "Contradiccions del govern", descripcio: "Noves contradiccions detectades al ple" },
  { clau: "atacsRebuts", titol: "Atacs rebuts", descripcio: "Atacs al nostre grup i com respondre" },
  { clau: "compromisosNous", titol: "Compromisos nous del govern", descripcio: "Promeses fetes al ple, per vigilar" },
  { clau: "riscosPrevistos", titol: "Riscos previstos", descripcio: "Materialitzats o no" },
  { clau: "comunicacio", titol: "Comunicació post-ple", descripcio: "Missatges, peces i talls de vídeo" },
  { clau: "seguiment", titol: "Seguiment i accions", descripcio: "Tasques post-ple i per al proper ple" },
  { clau: "llicons", titol: "Lliçons apreses", descripcio: "Lliçons i recomanacions per al proper ple" },
  { clau: "limitacions", titol: "Limitacions", descripcio: "Què no s'ha pogut analitzar" },
  { clau: "fontsConsultades", titol: "Fonts consultades", descripcio: "Fonts del dossier efectivament usades" },
] as const;
export type ClauSeccioConclusions = (typeof SECCIONS_CONCLUSIONS)[number]["clau"];

// ─── Normalització tolerant ───────────────────────────────────────────────────

/** Sinònims dels models per als enums de les conclusions (s'afegeixen als de la preparació). */
const ALIES_CONCLUSIONS: Record<string, string> = {
  APROVADA: "APROVAT", APROVAT_PER_MAJORIA: "APROVAT", APPROVED: "APROVAT", ACCEPTAT: "ACCEPTADA",
  UNANIMITAT: "APROVAT_UNANIMITAT", APROVADA_PER_UNANIMITAT: "APROVAT_UNANIMITAT", APROVAT_PER_UNANIMITAT: "APROVAT_UNANIMITAT",
  REBUTJADA: "REBUTJAT", DESESTIMAT: "REBUTJAT", DESESTIMADA: "REBUTJAT", REJECTED: "REBUTJAT", REBUTJAT: "REBUTJADA",
  RETIRADA: "RETIRAT", WITHDRAWN: "RETIRAT", RETIRAT: "RETIRADA",
  AJORNADA: "AJORNAT", POSPOSAT: "AJORNAT",
  DEIXAT_SOBRE_LA_TAULA: "SOBRE_LA_TAULA", QUEDA_SOBRE_LA_TAULA: "SOBRE_LA_TAULA", SOBRE_TAULA: "SOBRE_LA_TAULA",
  ASSABENTAT: "DONAT_COMPTE", ES_DONA_COMPTE: "DONAT_COMPTE", DONAR_COMPTE: "DONAT_COMPTE",
  ENCERTAT: "ENCERT", CORRECTE: "ENCERT", CORRECTA: "ENCERT", OK: "ENCERT", PARCIAL: "ENCERT_PARCIAL",
  ERRADA: "ERROR", FALLADA: "ERROR", INCORRECTE: "ERROR", INCORRECTA: "ERROR", FALLAT: "ERROR",
  ABSENCIA: "ABSENT", NO_PRESENT: "ABSENT",
  SEGUIDA: "SEGUIT", COINCIDEIX: "SEGUIT", ALINEAT: "SEGUIT", DESVIAT: "DESVIACIO", DESVIADA: "DESVIACIO",
  GUANYAT: "GUANY", POSITIU: "GUANY", PERDUT: "PERDUA", NEGATIU: "PERDUA",
  TRANSACCIONAL: "TRANSACCIONADA", TRANSACCIO: "TRANSACCIONADA",
  FETA: "FORMULADA", FORMULAT: "FORMULADA", NO_FETA: "NO_FORMULADA", NO_FORMULAT: "NO_FORMULADA",
  SATISFACTORI: "SATISFACTORIA", BONA: "SATISFACTORIA", EVASIU: "EVASIVA",
  ESCRIT: "PER_ESCRIT", RESPOSTA_PER_ESCRIT: "PER_ESCRIT", CAP: "SENSE_RESPOSTA", NO_RESPON: "SENSE_RESPOSTA",
  IRONIA: "IRONIC", AGRESSIVA: "AGRESSIU", DEFENSIVA: "DEFENSIU", TECNICA: "TECNIC",
  BE: "BEN_GESTIONADA", BONA_GESTIO: "BEN_GESTIONADA", MAL: "MAL_GESTIONADA",
  MITJANA: "MITJA", ALTA: "ALT", BAIXA: "BAIX",
  SI_MATERIALITZAT: "MATERIALITZAT", NO_MATERIALITZADA: "NO_MATERIALITZAT", MATERIALITZADA: "MATERIALITZAT",
  TWEET: "TUIT", THREAD: "FIL", VIDEO: "VIDEO_TALL", CLIP: "VIDEO_TALL",
};

/**
 * Normalitza unes conclusions (objecte o text JSON) de manera tolerant (mateixes
 * regles que `normalitzarInforme`: text → llistes, números com a text, notes
 * "7/10", enums en minúscules o sinònims, elements invàlids descartats...).
 * `errors` descriu en català tot el que s'ha corregit o descartat.
 */
export function normalitzarConclusions(raw: unknown): { conclusions: InformeConclusions | null; errors: string[] } {
  const errors: string[] = [];
  let entrada = raw;
  if (typeof entrada === "string") {
    entrada = parseJSONTolerant(entrada);
    if (entrada === undefined) return { conclusions: null, errors: ["La resposta no és un JSON vàlid"] };
  }
  // Alguns models l'emboliquen: { conclusions: {...} } o { informe: {...} }
  if (esPla(entrada) && !("versio" in entrada)) {
    if (esPla(entrada.conclusions)) entrada = entrada.conclusions;
    else if (esPla(entrada.informe)) entrada = entrada.informe;
  }
  if (!esPla(entrada)) return { conclusions: null, errors: ["Les conclusions han de ser un objecte JSON"] };

  const directe = informeConclusionsSchema.safeParse(entrada);
  if (directe.success) return { conclusions: directe.data, errors };

  if (entrada.versio !== undefined && Number(entrada.versio) !== 1)
    errors.push(`versio: s'esperava 1 i s'ha rebut «${String(entrada.versio)}»; s'interpreta com a versió 1`);

  const r = coaccionarEsquema(informeConclusionsSchema, entrada, errors, ALIES_CONCLUSIONS);
  if (!r.ok) return { conclusions: null, errors: [...errors, `(arrel): ${r.motiu}`] };
  const final = informeConclusionsSchema.safeParse(r.v);
  if (!final.success) {
    return {
      conclusions: null,
      errors: [...errors, ...final.error.issues.map((i) => `${fmtCami(i.path as (string | number)[])}: ${i.message}`)],
    };
  }
  return { conclusions: final.data, errors };
}

// ─── Validació de referències ─────────────────────────────────────────────────

const ES_ID_CONCLUSIONS = /^(id|grupId|regidorId|compromisId|docId|pleId|municipiId|preparacioId|preparacioInformeId|grupPropiId)$/;

function recorreIds(
  v: unknown,
  cami: (string | number)[],
  fn: (camp: string, id: string, cami: (string | number)[]) => void
) {
  if (Array.isArray(v)) v.forEach((x, i) => recorreIds(x, [...cami, i], fn));
  else if (esPla(v)) {
    for (const [k, x] of Object.entries(v)) {
      if (ES_ID_CONCLUSIONS.test(k) && typeof x === "string") fn(k, x, [...cami, k]);
      else if (k === "regidorsPropisIds" && Array.isArray(x)) x.forEach((id, i) => typeof id === "string" && fn(k, id, [...cami, k, i]));
      else recorreIds(x, [...cami, k], fn);
    }
  }
}

/** Avisos per a cada id de les conclusions que no és al dossier (ids inventats o erronis). */
export function validarRefsConclusions(conclusions: InformeConclusions, idsConeguts: Set<string>): AvisRef[] {
  const avisos: AvisRef[] = [];
  recorreIds(conclusions, [], (camp, id, cami) => {
    if (!idsConeguts.has(id)) {
      const c = fmtCami(cami);
      avisos.push({ cami: c, camp, id, missatge: `${c}: l'id «${id}» no és al dossier` });
    }
  });
  return avisos;
}

/** Elimina els ids desconeguts (la resta de la referència es conserva) i torna a normalitzar. */
export function netejarRefsConclusions(
  conclusions: InformeConclusions,
  idsConeguts: Set<string>
): { conclusions: InformeConclusions; avisos: AvisRef[]; errors: string[] } {
  const avisos = validarRefsConclusions(conclusions, idsConeguts);
  if (!avisos.length) return { conclusions, avisos, errors: [] };
  const copia = JSON.parse(JSON.stringify(conclusions)) as InformeConclusions;
  const treu = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(treu);
    else if (esPla(v)) {
      for (const [k, x] of Object.entries(v)) {
        if (ES_ID_CONCLUSIONS.test(k) && typeof x === "string" && !idsConeguts.has(x)) delete v[k];
        else if (k === "regidorsPropisIds" && Array.isArray(x)) v[k] = x.filter((id) => typeof id === "string" && idsConeguts.has(id));
        else treu(x);
      }
    }
  };
  treu(copia);
  const r = normalitzarConclusions(copia);
  return { conclusions: r.conclusions ?? conclusionsBuides(), avisos, errors: r.errors };
}

/** Tots els ids citats a les conclusions (per precarregar títols de fonts a la UI). */
export function idsCitatsConclusions(conclusions: InformeConclusions): string[] {
  const s = new Set<string>();
  recorreIds(conclusions, [], (_c, id) => s.add(id));
  return Array.from(s);
}

// ─── Ajudes per a la UI ───────────────────────────────────────────────────────

/** Previsió de la preparació (PrevisioVot) vs vot real → encert. */
export function encertVot(previst: PrevisioVot | null | undefined, real: VotReal | null | undefined): EncertPrevisio {
  if (!previst || previst === "DESCONEGUT") return "SENSE_PREVISIO";
  if (!real || real === "DESCONEGUT") return "DESCONEGUT";
  if (previst === real) return "ENCERT";
  if (previst === "DIVIDIT" || real === "DIVIDIT") return "ENCERT_PARCIAL";
  return "ERROR";
}

/** Vot recomanat vs vot real del nostre grup → alineació (sense justificació). */
export function alineacioVot(recomanat: RecomanacioVot | null | undefined, real: VotReal | null | undefined): AlineacioVot {
  if (!recomanat || recomanat === "PENDENT" || recomanat === "LLIBERTAT") return "SENSE_RECOMANACIO";
  if (!real || real === "DESCONEGUT") return "DESCONEGUT";
  if (recomanat === real) return "SEGUIT";
  if (recomanat === "VOT_SEPARAT" && real === "DIVIDIT") return "SEGUIT";
  return "DESVIACIO";
}

export interface PrecisioCalculada {
  encerts: number;
  parcials: number;
  errors: number;
  total: number;
  /** (encerts + 0,5·parcials) / total, en % (null si no hi ha previsions avaluables) */
  percentatge: number | null;
  perGrup: Array<{ clau: string; grupId: string | null; nom: string | null; encerts: number; total: number; percentatge: number | null }>;
}

/**
 * Precisió de les previsions calculada a partir de `punts[].votsGrups` i
 * `mocions[].votsGrups` (la UI la pot mostrar encara que el model no ompli
 * `precisioPrevisions`).
 */
export function calcularPrecisio(c: InformeConclusions): PrecisioCalculada {
  let encerts = 0, parcials = 0, errors = 0;
  const grups = new Map<string, { grupId: string | null; nom: string | null; e: number; p: number; t: number }>();
  const numsPunts = new Set(c.punts.map((p) => p.numero).filter(Boolean));
  const mocionsSoles = c.mocions.filter((m) => !(m.puntNumero && numsPunts.has(m.puntNumero)));
  for (const x of [...c.punts, ...mocionsSoles]) {
    for (const v of x.votsGrups) {
      if (v.encert !== "ENCERT" && v.encert !== "ENCERT_PARCIAL" && v.encert !== "ERROR") continue;
      const clau = v.grupId ?? v.nom ?? "?";
      const g = grups.get(clau) ?? { grupId: v.grupId ?? null, nom: v.nom ?? null, e: 0, p: 0, t: 0 };
      g.t++;
      if (v.encert === "ENCERT") { encerts++; g.e++; }
      else if (v.encert === "ENCERT_PARCIAL") { parcials++; g.p++; }
      else errors++;
      grups.set(clau, g);
    }
  }
  const total = encerts + parcials + errors;
  const pct = (e: number, p: number, t: number) => (t ? Math.round(((e + p / 2) / t) * 1000) / 10 : null);
  return {
    encerts, parcials, errors, total,
    percentatge: pct(encerts, parcials, total),
    perGrup: Array.from(grups.entries()).map(([clau, g]) => ({
      clau, grupId: g.grupId, nom: g.nom, encerts: g.e, total: g.t, percentatge: pct(g.e, g.p, g.t),
    })),
  };
}

export type ComptadorsConclusions = Record<
  | "punts" | "mocions" | "mocionsPropies" | "actuacioRegidors" | "preguntesPrecs" | "preguntesFormulades"
  | "preguntesNoFormulades" | "respostesInsatisfactories" | "seguimentsPendents" | "altresGrups" | "aliances"
  | "contradiccionsGovern" | "atacsRebuts" | "atacsSenseResposta" | "compromisosNous" | "riscosPrevistos"
  | "riscosMaterialitzats" | "peces" | "seguiment" | "seguimentPendent" | "seguimentAlta" | "llicons"
  | "limitacions" | "fontsConsultades" | "desviacionsVot" | "sorpreses" | "esmenesPropiesAcceptades" | "esmenesPropies",
  number
> & {
  resultats: Record<ResultatPunt, number>;
  nostresVots: Record<VotReal, number>;
  alineacio: Record<AlineacioVot, number>;
  precisio: PrecisioCalculada;
};

/** Recomptes per secció (insígnies de la UI) i indicadors derivats. */
export function comptadorsConclusions(c: InformeConclusions): ComptadorsConclusions {
  const resultats = Object.fromEntries(RESULTAT_PUNT.map((v) => [v, 0])) as Record<ResultatPunt, number>;
  const nostresVots = Object.fromEntries(VOT_REAL.map((v) => [v, 0])) as Record<VotReal, number>;
  const alineacio = Object.fromEntries(ALINEACIO_VOT.map((v) => [v, 0])) as Record<AlineacioVot, number>;
  const numsPunts = new Set(c.punts.map((p) => p.numero).filter(Boolean));
  const mocionsSoles = c.mocions.filter((m) => !(m.puntNumero && numsPunts.has(m.puntNumero)));
  for (const x of [...c.punts, ...mocionsSoles]) {
    resultats[x.resultat]++;
    if (x.nostreVot) {
      nostresVots[x.nostreVot.real]++;
      alineacio[x.nostreVot.alineacio]++;
    }
  }
  const esmenesPropies = [...c.punts, ...c.mocions].flatMap((x) => x.esmenes).filter((e) => e.propia);
  const pp = c.preguntesPrecs;
  return {
    punts: c.punts.length,
    mocions: c.mocions.length,
    mocionsPropies: c.mocions.filter((m) => m.propia).length,
    actuacioRegidors: c.actuacioRegidors.length,
    preguntesPrecs: pp.length,
    preguntesFormulades: pp.filter((p) => p.formulacio === "FORMULADA" || p.formulacio === "REFORMULADA").length,
    preguntesNoFormulades: pp.filter((p) => p.formulacio === "NO_FORMULADA").length,
    respostesInsatisfactories: pp.filter((p) => ["EVASIVA", "NEGATIVA", "SENSE_RESPOSTA"].includes(p.valoracio)).length,
    seguimentsPendents: pp.filter((p) => p.seguiment?.necessari).length,
    altresGrups: c.altresGrups.length,
    aliances: c.aliances.length,
    contradiccionsGovern: c.contradiccionsGovern.length,
    atacsRebuts: c.atacsRebuts.length,
    atacsSenseResposta: c.atacsRebuts.filter((a) => !a.respost).length,
    compromisosNous: c.compromisosNous.length,
    riscosPrevistos: c.riscosPrevistos.length,
    riscosMaterialitzats: c.riscosPrevistos.filter((r) => r.estat === "MATERIALITZAT" || r.estat === "PARCIAL").length,
    peces: c.comunicacio?.peces.length ?? 0,
    seguiment: c.seguiment.length,
    seguimentPendent: c.seguiment.filter((s) => !s.fet).length,
    seguimentAlta: c.seguiment.filter((s) => !s.fet && s.prioritat === "ALTA").length,
    llicons: c.llicons.length + c.recomanacionsProperPle.length,
    limitacions: c.limitacions.length,
    fontsConsultades: c.fontsConsultades.length,
    desviacionsVot: alineacio.DESVIACIO,
    sorpreses: c.precisioPrevisions?.sorpreses.length ?? 0,
    esmenesPropies: esmenesPropies.length,
    esmenesPropiesAcceptades: esmenesPropies.filter((e) => e.resultat === "ACCEPTADA" || e.resultat === "TRANSACCIONADA").length,
    resultats,
    nostresVots,
    alineacio,
    precisio: calcularPrecisio(c),
  };
}

/** Accions de seguiment per prioritat (desc) i pendents primer. Estable. */
export function ordenarSeguiment(items: AccioSeguiment[]): AccioSeguiment[] {
  const pes: Record<Prioritat, number> = { ALTA: 3, MITJANA: 2, BAIXA: 1 };
  return items
    .map((x, i) => ({ x, i }))
    .sort((a, b) => Number(a.x.fet) - Number(b.x.fet) || pes[b.x.prioritat] - pes[a.x.prioritat] || a.i - b.i)
    .map((e) => e.x);
}

/** "3725" segons → "1:02:05" (minut del vídeo) */
export function fmtMinut(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s)) return "";
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  const mm = String(m).padStart(h ? 2 : 1, "0"), ss = String(sec).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

// ─── Prompts ──────────────────────────────────────────────────────────────────

export const SYSTEM_CONCLUSIONS = `Ets l'analista estratègic del grup municipal d'Aliança Catalana en aquest ajuntament. El ple JA S'HA CELEBRAT. Amb el DOSSIER DE CONCLUSIONS que et passa Clio —l'informe de PREPARACIÓ (previsions: vots recomanats, previsió de vot de cada grup, preguntes i precs preparats, argumentari, riscos, comunicació), l'ordre del dia, el material del ple celebrat (acta, transcripció del vídeo amb minuts i parlants identificats, resultat de les votacions, notes de l'equip, premsa), la composició del consistori (grups de GOVERN, GRUP PROPI i regidors NOSTRES) i els compromisos registrats— produeixes un INFORME DE CONCLUSIONS en CATALÀ.

L'objectiu: que el portaveu i l'equip sàpiguen en 5 minuts com ha anat el ple per a nosaltres, què ha encertat i fallat la preparació, com ha actuat el nostre regidor/regidors i què cal fer ara.

SORTIDA
- Respon ÚNICAMENT amb un objecte JSON vàlid que compleixi l'esquema (versio: 1). Sense markdown ni text fora del JSON.
- Tots els camps són opcionals: millor una secció buida que inventada. Frases curtes, dades, res de farciment.

REGLES DE FONTS (estrictes)
1. Cita amb RefFont {tipus, id, titol, cita, inici}. "id" EXACTAMENT del dossier; mai no inventis ids, vots, resultats, xifres, cites ni minuts. Les intervencions del ple: tipus PLE amb l'id del ple, "inici" (segon) i cita literal; els documents adjunts: tipus DOCUMENT amb el seu id.
2. Si el material no diu com ha votat un grup o el resultat d'un punt, posa DESCONEGUT i explica-ho a "limitacions". No dedueixis vots sense base.
3. "inici" (segons) només si surt de la transcripció amb temps. Les cites, sempre literals.
4. grupId, regidorId, compromisId, docId i pleId: només ids del dossier. La transcripció indica quin regidor parla (regidorId) quan el parlant està assignat; si no, no ho atribueixis amb certesa.
5. PRIVACITAT: mai dades de persones físiques particulars (públic, veïns). Sí càrrecs públics.

COM TRACTAR CADA SECCIÓ
- resumExecutiu: titular; valoracioGlobal (nota 0-10 per al nostre grup + semàfor + explicació); 3-5 claus; balanç (GUANY/PERDUA/NEUTRE) amb el que hem guanyat i perdut; fraseXarxes (≤ 280 caràcters); resum de resultats.
- dadesPle: data, horari i durada, tipus, presidència, assistència (sobretot absències que han afectat votacions), incidències i canvis a l'ordre del dia.
- punts: UN element per punt, en ordre. resultat real; recompte; votsGrups amb el vot REAL de cada grup (inclòs el nostre), el vot PREVIST a la preparació (previsioVotsAltresGrups) i l'encert (ENCERT, ENCERT_PARCIAL, ERROR, SENSE_PREVISIO); nostreVot (real vs recomanat a la preparació, alineació i per què ens hem desviat si és el cas); esmenes (pròpies o no, preparades o no, resultat); debat clau; cites rellevants amb minut; valoració i balanç per a nosaltres.
- precisioPrevisions: % d'encert global (només previsions avaluables), per grup, % d'encert dels resultats i del nostre vot; sorpreses (previst vs real i per què); lliçons per afinar les previsions.
- actuacioRegidors: UN element per regidor NOSTRE (regidorId). Nombre d'intervencions i temps (si la transcripció ho permet), punts i temes, punts forts i a millorar, missatges clau (han passat?), arguments de l'argumentari preparat usats i NO usats, to, efectivitat, errors, rèpliques rebudes i com s'han gestionat (i millor resposta), cites destacades, notes 0-10 (global, preparació, oratòria, contundència, rigor, coherència amb el partit, gestió de rèpliques) i recomanacions concretes. Sigues exigent però just: el regidor ha de poder millorar llegint-ho.
- preguntesPrecs: per a cada pregunta/prec PREPARAT: formulada?, resposta del govern (resum + literal), valoració (SATISFACTORIA, COMPROMIS, PARCIAL, EVASIVA, NEGATIVA, PER_ESCRIT, SENSE_RESPOSTA), compromís o dada obtinguda i seguiment (repregunta, pregunta escrita, sol·licitud d'informació) amb text i termini. Afegeix també les no preparades que s'hagin fet (preparada = false).
- mocions: pròpies i d'altres grups: resultat, el nostre vot vs recomanat, vots per grup, esmenes, majories reals, si hem evitat la trampa, impacte.
- altresGrups: comportament, actitud amb nosaltres, canvis de posició respecte del que es preveia o d'abans, regidors destacats.
- aliances: previstes a la preparació (CONFIRMADA, PARCIAL, NO_CONFIRMADA, TRENCADA) i noves (NOVA), amb implicacions.
- contradiccionsGovern: el que el govern ha dit al ple (amb minut) davant de decrets, acords, compromisos o plens anteriors; nou argument per a nosaltres.
- atacsRebuts: atacs al nostre grup o regidors, si s'han respost, com, i com respondre ara.
- compromisosNous: promeses o compromisos nous del govern fets al ple (qui, què, quan, cita i minut), verificables, per registrar-los i vigilar-los. Si toca un compromís existent, compromisId.
- riscosPrevistos: cada risc de la preparació → MATERIALITZAT, PARCIAL, EVITAT o NO_MATERIALITZAT, com s'ha gestionat i lliçó.
- comunicacio: missatge central i peces llestes (tuit ≤ 280, fil, reel, nota de premsa, talls de vídeo amb inici i fi en segons), titulars, què evitar.
- seguiment: accions concretes post-ple (preguntes escrites, sol·licituds d'informació, mocions per al proper ple, seguiment de compromisos, comunicació) amb prioritat, responsable, termini i text llest quan escaigui.
- llicons i recomanacionsProperPle: què fer diferent en la preparació, l'estratègia i l'actuació.
- limitacions: què faltava (p. ex. sense transcripció no es poden avaluar temps ni to; sense acta, vots per grup incerts). fontsConsultades: totes les fonts usades.

TO
- Analític i franc. Reconeix els encerts i assenyala els errors sense eufemismes; res d'insults ni desqualificacions personals dels altres grups.`;

/** Guia per a IA externes (MCP): com fer les conclusions d'un ple i retornar-les a Clio. */
export const GUIA_CONCLUSIONS_MCP = {
  proposit:
    "Analitzar un ple JA CELEBRAT per al grup d'Aliança Catalana: comparar-lo amb l'informe de preparació (previsions), avaluar l'actuació dels nostres regidors i proposar el seguiment. Es retorna un informe estructurat (versio 1) amb `enviar_conclusions`, que es desa com a nova versió de les conclusions del projecte.",
  eines: [
    "llistar_preparacions", "obtenir_conclusions", "obtenir_preparacio", "obtenir_ple",
    "cerca_plens", "cerca_municipal", "llistar_compromisos", "cerca_intervencions", "enviar_conclusions",
  ],
  flux: [
    "1. `llistar_preparacions` — troba el projecte del ple celebrat.",
    "2. `obtenir_conclusions` — llegeix el dossier de conclusions: previsions de la preparació, ordre del dia, documents del ple celebrat (acta, transcripció, votacions, notes, premsa), transcripció del ple de Clio vinculat amb minuts i parlants assignats a regidors, composició (govern, grup propi, regidors nostres) i compromisos.",
    "3. `obtenir_conclusions` amb `documentId` — llegeix el text complet de l'acta i de la resta de documents si el dossier els retalla (retallat: true).",
    "4. `obtenir_ple` — si cal, la transcripció completa del ple vinculat o d'altres plens per comparar posicions.",
    "5. `llistar_compromisos` / `cerca_municipal` — comprova si les promeses fetes al ple ja existien (compromisId) i busca contradiccions amb decrets i plens anteriors.",
    "6. Redacta les conclusions seguint `esquema` i les `regles`: punt per punt, precisió de previsions, actuació dels nostres regidors, preguntes i precs, altres grups, compromisos nous, comunicació i seguiment.",
    "7. `enviar_conclusions` — envia el JSON. Si et retorna errors o avisos d'ids, corregeix-los i torna-ho a enviar.",
  ],
  regles: [
    "Respon en català. Dades > text; cada element concret i accionable.",
    "Ids EXACTES de les eines (grupId, regidorId, docId, pleId, compromisId). Mai no inventis vots, resultats, cites ni minuts; si no consta, DESCONEGUT i explica-ho a `limitacions`.",
    "Cites literals; `inici` en segons només si ve de la transcripció.",
    "Compara SEMPRE amb la preparació: vot recomanat vs real (nostreVot), previsió vs real per grup (votsGrups.previst/encert), preguntes preparades (formulades?), riscos previstos (materialitzats?), argumentari (usat o no).",
    "Un element a `actuacioRegidors` per cada regidor nostre, amb notes 0-10 per dimensions i recomanacions concretes.",
    "Privacitat: cap dada de persones físiques particulars.",
  ],
  /** JSON Schema de les conclusions (getter: es calcula en accedir-hi i entra a JSON.stringify). */
  get esquema(): unknown {
    return esquemaConclusionsJSON();
  },
};

// ─── Exemple ──────────────────────────────────────────────────────────────────

/** Conclusions d'exemple (Vic), vàlides contra l'esquema. Ids ficticis. */
export const EXEMPLE_CONCLUSIONS: InformeConclusions = informeConclusionsSchema.parse({
  versio: 1,
  metadades: {
    municipi: "Vic",
    municipiId: "mun_vic",
    preparacioId: "prep_oct26",
    preparacioInformeId: "inf_prep_1",
    pleId: "ple_oct26",
    dataPle: "2026-10-27",
    grupPropiId: "grp_ac",
    regidorsPropisIds: ["reg_ac1"],
    fontsDisponibles: { acta: false, transcripcio: true, videoClio: true, votacions: true, notes: true, premsa: false, preparacio: true },
    generatPer: "exemple",
  },
  resumExecutiu: {
    titular: "Bon ple: hem marcat el debat de seguretat i hem arrencat un calendari per licitar el contracte EUROCOP",
    valoracioGlobal: { nota: 7.5, semafor: "VERD", explicacio: "Objectius principals assolits; la votació per parts de la moció de la CUP no ha prosperat." },
    claus: [
      "El regidor de Seguretat s'ha compromès a licitar el contracte EUROCOP abans del març.",
      "La pujada de la taxa de guals s'ha aprovat amb els vots del govern; el nostre vot en contra ha quedat ben explicat.",
      "ERC s'ha abstingut a la moció de la CUP, tal com es preveia.",
    ],
    balanc: [
      { tipus: "GUANY", titol: "Compromís de licitació EUROCOP", puntNumero: "12", fonts: [{ tipus: "PLE", id: "ple_oct26", inici: 5420 }] },
      { tipus: "PERDUA", titol: "Votació per parts de la moció 7 rebutjada", puntNumero: "7" },
    ],
    fraseXarxes: "Hem arrencat al govern el compromís de licitar el contracte de la Policia Local. Fiscalitzar funciona.",
    resultatsResum: "6 punts aprovats, 1 rebutjat (moció de la CUP).",
  },
  dadesPle: {
    data: "2026-10-27",
    horaInici: "19:00",
    horaFi: "21:40",
    duradaMinuts: 160,
    tipusPle: "ORDINARI",
    assistencia: [{ regidorId: "reg_erc2", nom: "Regidora d'ERC", grupId: "grp_erc", present: false, motiu: "Excusada" }],
    incidencies: [{ descripcio: "Recés de 10 minuts després del punt 7 per protestes del públic.", inici: 4100, gravetat: 1 }],
  },
  punts: [
    {
      numero: "4",
      titol: "Modificació de l'Ordenança fiscal núm. 8 (taxa de guals)",
      tipus: "DICTAMEN",
      presentatPer: { nom: "Govern" },
      importancia: "MITJANA",
      resultat: "APROVAT",
      recompte: { aFavor: 11, enContra: 4, abstencions: 5, absents: 1 },
      resultatPrevist: "Aprovat amb els vots del govern",
      encertResultat: "ENCERT",
      nostreVot: { real: "EN_CONTRA", recomanat: "EN_CONTRA", alineacio: "SEGUIT" },
      votsGrups: [
        { grupId: "grp_junts", nom: "Junts", vot: "A_FAVOR", previst: "A_FAVOR", encert: "ENCERT", vots: 11 },
        { grupId: "grp_erc", nom: "ERC", vot: "ABSTENCIO", previst: "EN_CONTRA", encert: "ERROR", comentari: "Han pactat una bonificació per a comerços." },
        { grupId: "grp_ac", nom: "Aliança Catalana", vot: "EN_CONTRA", previst: "EN_CONTRA", encert: "ENCERT" },
      ],
      debatClau: "El govern ha justificat la pujada amb l'IPC acumulat; no ha aportat memòria econòmica.",
      cites: [{ text: "No farem cap estudi addicional", qui: { regidorId: "reg_hisenda", nom: "Regidor d'Hisenda" }, inici: 1830, usComunicacio: true, fonts: [{ tipus: "PLE", id: "ple_oct26", inici: 1830 }] }],
      balanc: "NEUTRE",
    },
    {
      numero: "7",
      titol: "Moció de la CUP per reforçar el Banc d'Aliments",
      tipus: "MOCIO",
      docId: "doc_mocio_cup",
      presentatPer: { grupId: "grp_cup", nom: "CUP" },
      resultat: "REBUTJAT",
      nostreVot: { real: "DIVIDIT", recomanat: "VOT_SEPARAT", alineacio: "SEGUIT", explicacio: "Votació per parts no admesa; hem votat dividit segons l'esmena." },
      esmenes: [{ presentadaPer: { grupId: "grp_ac" }, propia: true, preparada: true, text: "Mínim de dos anys d'empadronament", resultat: "REBUTJADA" }],
      votsGrups: [{ grupId: "grp_erc", nom: "ERC", vot: "ABSTENCIO", previst: "ABSTENCIO", encert: "ENCERT" }],
      balanc: "PERDUA",
    },
  ],
  precisioPrevisions: {
    percentatgeEncert: 75,
    encerts: 3,
    total: 4,
    perGrup: [{ grupId: "grp_erc", nom: "ERC", encerts: 1, total: 2, percentatge: 50, comentari: "ERC negocia contrapartides d'última hora." }],
    sorpreses: [{ puntNumero: "4", qui: { grupId: "grp_erc" }, previst: "EN_CONTRA", real: "ABSTENCIO", descripcio: "ERC s'absté a la taxa de guals", perque: "Bonificació pactada per a comerços" }],
    llicons: ["Preveure negociacions d'última hora d'ERC amb el govern en temes fiscals."],
  },
  actuacioRegidors: [
    {
      regidorId: "reg_ac1",
      nom: "Portaveu d'AC",
      nombreIntervencions: 6,
      tempsParlatSegons: 840,
      puntsIntervinguts: ["4", "7", "12"],
      temes: ["Fiscalitat", "Seguretat"],
      puntsForts: ["Dades concretes sobre la pròrroga EUROCOP", "Tancaments citables"],
      puntsMillorar: ["Massa temps al punt 4; poc al 7"],
      missatgesClau: [{ missatge: "Primer retallin despesa política", haPassat: true, impacte: "ALT", inici: 1700 }],
      argumentsUsats: [{ argument: "La pujada supera l'IPC", puntNumero: "4", efectivitat: "MITJA" }],
      argumentsNoUsats: [{ argument: "Manca de memòria econòmica", puntNumero: "4", perQueImportava: "El govern ho ha admès després" }],
      to: "CONTUNDENT",
      repliques: [
        {
          de: { grupId: "grp_cup", nom: "CUP" },
          atac: "Ens acusen de voler deixar famílies sense menjar",
          resposta: "Hem defensat la prioritat als veïns",
          gestio: "MILLORABLE",
          millorResposta: "Recordar que hem votat a favor de l'increment de la partida.",
          inici: 3950,
        },
      ],
      cites: [{ text: "Fiscalitzar no és atacar, és la nostra feina", inici: 5400, usComunicacio: true }],
      notes: { global: 7, preparacio: 8, oratoria: 7, contundencia: 8, rigor: 7, coherenciaPartit: 9, gestioRepliques: 5 },
      recomanacions: [{ text: "Preparar una rèplica curta per a l'atac de 'insensibilitat social'", dimensio: "gestioRepliques", prioritat: "ALTA" }],
    },
  ],
  preguntesPrecs: [
    {
      tipus: "PREGUNTA",
      text: "Quan té previst el govern licitar el contracte del programari de la Policia Local?",
      formulacio: "FORMULADA",
      formuladaPer: { regidorId: "reg_ac1" },
      respostaPer: { regidorId: "reg_seg", nom: "Regidor de Seguretat" },
      resposta: "Es licitarà abans del març de 2027.",
      valoracio: "COMPROMIS",
      compromisObtingut: "Licitació abans del març de 2027",
      inici: 5420,
      seguiment: { necessari: true, accio: "SEGUIMENT", text: "Comprovar la publicació a la Plataforma de Contractació", termini: "2027-03-31" },
    },
  ],
  mocions: [
    {
      docId: "doc_mocio_cup",
      puntNumero: "7",
      titol: "Moció per reforçar el Banc d'Aliments",
      presentadaPer: { grupId: "grp_cup", nom: "CUP" },
      resultat: "REBUTJAT",
      trampaEvitada: "Parcialment: el missatge de l'esmena ha arribat, però la CUP ens ha retratat.",
    },
  ],
  altresGrups: [{ grupId: "grp_erc", nom: "ERC", comportament: "Abstenció tàctica en temes fiscals", actitudAmbNosaltres: "NEUTRE" }],
  aliances: [{ grups: [{ grupId: "grp_erc" }, { grupId: "grp_junts" }], estat: "NOVA", punts: ["4"], descripcio: "Pacte fiscal puntual" }],
  contradiccionsGovern: [
    {
      titol: "Diu que no hi ha pròrrogues encadenades",
      tipus: "DISCURS_VS_DECRET",
      responsable: { regidorId: "reg_seg" },
      dit: { text: "No prorroguem contractes sense licitar", inici: 5300, fonts: [{ tipus: "PLE", id: "ple_oct26", inici: 5300 }] },
      fet: { text: "Segona pròrroga aprovada per JGL", fonts: [{ tipus: "JUNTA_ACORD", id: "acord_12475" }] },
      gravetat: 2,
      usRecomanat: "XARXES",
    },
  ],
  compromisosNous: [
    {
      text: "Licitar el contracte EUROCOP abans del març de 2027",
      qui: { regidorId: "reg_seg" },
      dataPrevista: "2027-03-31",
      puntNumero: "12",
      inici: 5420,
      prioritat: "ALTA",
      fonts: [{ tipus: "PLE", id: "ple_oct26", inici: 5420 }],
    },
  ],
  riscosPrevistos: [{ titol: "Ens poden acusar de votar contra l'ajut alimentari", estat: "MATERIALITZAT", puntNumero: "7", llico: "Tenir el tuit preparat abans de la votació" }],
  comunicacio: {
    missatgeCentral: "Fiscalitzar funciona: compromís de licitació arrencat al govern",
    peces: [
      { tipus: "VIDEO_TALL", canal: "X", text: "El govern es compromet a licitar el contracte de la Policia Local. Seguirem vigilant.", inici: 5400, fi: 5460, regidorId: "reg_ac1", prioritat: "ALTA", quan: "demà al matí" },
    ],
  },
  seguiment: [
    { tipus: "PREGUNTA_ESCRITA", titol: "Memòria econòmica de la taxa de guals", prioritat: "MITJANA", responsable: "Assessor", termini: "2026-11-10", puntNumero: "4" },
    { tipus: "MOCIO_PROPIA", titol: "Moció sobre criteris d'arrelament en ajuts socials", properPle: true, prioritat: "ALTA" },
  ],
  llicons: [{ tipus: "PREVISIO", text: "ERC negocia a última hora", recomanacio: "Confirmar posicions amb ERC el dia abans" }],
  recomanacionsProperPle: ["Portar preparada la rèplica sobre ajuts socials."],
  limitacions: ["No s'ha adjuntat l'acta: el recompte dels punts 1-3 no s'ha pogut verificar."],
  fontsConsultades: [{ tipus: "PLE", id: "ple_oct26" }, { tipus: "MOCIO", id: "doc_mocio_cup" }],
});

/** Ids que fa servir EXEMPLE_CONCLUSIONS (per a proves). */
export const IDS_EXEMPLE_CONCLUSIONS = new Set(idsCitatsConclusions(EXEMPLE_CONCLUSIONS));
