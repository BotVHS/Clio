/**
 * «Preparar el ple» — contracte de l'informe de preparació (part pura, client + servidor).
 *
 * Flux: l'usuari crea un PROJECTE DE PREPARACIÓ dins d'un espai municipal i hi
 * adjunta el material del proper ple: l'ordre del dia (si ja es coneix), els
 * decrets d'alcaldia de l'últim mes, juntes de govern / acords seleccionats,
 * les mocions que presenten els altres grups (i quin grup les presenta) i
 * qualsevol altre document. Clio munta un DOSSIER amb tot això més el context
 * del municipi (composició, grups de govern i grup propi, compromisos validats,
 * plens anteriors) i el corpus del partit (intervencions, propostes de
 * resolució, Base de Coneixement).
 *
 * Una IA (el model de l'app o una IA externa via MCP, eina `enviar_preparacio`)
 * produeix l'INFORME DE PREPARACIÓ estructurat que defineix aquest mòdul
 * (versió 1): què votar a cada punt i per què, fiscalització, preguntes, precs,
 * sol·licituds d'informació, argumentari, comunicació, riscos, agenda...
 *
 * Principis del contracte:
 *   - Tot és opcional o té valor per defecte: un informe parcial és vàlid.
 *   - Totes les referències són ids de Clio que apareixen al dossier (RefFont,
 *     grupId, regidorId, compromisId...). Mai no s'inventen: `validarRefs`.
 *   - `normalitzarInforme` és tolerant: corregeix errors habituals dels models
 *     i descarta els elements invàlids en comptes de rebutjar tot l'informe.
 *   - L'esquema NO conté ideologia com a fet: la posició del partit s'ha de
 *     fonamentar en el corpus que es passa com a context (camp `origen`).
 *
 * Aquest fitxer no importa res de servidor (ni BD ni LLM): es pot fer servir
 * des de components de client.
 */

import { z } from "zod";
import { ESTAT_COMPROMIS, ESTAT_COMPROMIS_LABEL, type EstatCompromis } from "./municipi-plens-ia";

export const PREPARACIO_VERSIO = 1;

// ─── Enumeracions ─────────────────────────────────────────────────────────────

/** Tipus de font que es pot citar. Els ids són sempre els de Clio que dona el dossier. */
export const TIPUS_FONT = [
  "ORDRE_DIA", "MOCIO", "DOCUMENT", "DECRET", "JUNTA_ACORD", "PLE", "COMPROMIS",
  "INTERVENCIO", "PROPOSTA_RESOLUCIO", "CONEIXEMENT", "TRANSVERSAL", "POST_SOCIAL", "WEB", "ALTRE",
] as const;
export type TipusFont = (typeof TIPUS_FONT)[number];

/** Tipus de punt de l'ordre del dia */
export const TIPUS_PUNT_ORDRE = [
  "DICTAMEN", "MOCIO", "PROPOSICIO", "DONAR_COMPTE", "PREGUNTES", "PRECS", "URGENCIA", "ALTRE",
] as const;
export type TipusPuntOrdre = (typeof TIPUS_PUNT_ORDRE)[number];

/** Recomanació de vot per al nostre grup */
export const RECOMANACIO_VOT = ["A_FAVOR", "EN_CONTRA", "ABSTENCIO", "VOT_SEPARAT", "LLIBERTAT", "PENDENT"] as const;
export type RecomanacioVot = (typeof RECOMANACIO_VOT)[number];

/** Previsió del vot d'un altre grup */
export const PREVISIO_VOT = ["A_FAVOR", "EN_CONTRA", "ABSTENCIO", "DIVIDIT", "DESCONEGUT"] as const;
export type PrevisioVot = (typeof PREVISIO_VOT)[number];

export const SEMAFOR = ["VERD", "GROC", "VERMELL"] as const;
export type Semafor = (typeof SEMAFOR)[number];

export const PRIORITAT = ["ALTA", "MITJANA", "BAIXA"] as const;
export type Prioritat = (typeof PRIORITAT)[number];

export const TIPUS_PLE = ["ORDINARI", "EXTRAORDINARI", "EXTRAORDINARI_URGENT", "DESCONEGUT"] as const;
export type TipusPle = (typeof TIPUS_PLE)[number];

/** D'on surt la posició del partit: del corpus aportat o inferida pel model */
export const ORIGEN_POSICIO = ["CORPUS", "INFERIDA"] as const;
export type OrigenPosicio = (typeof ORIGEN_POSICIO)[number];

/** Coherència de la recomanació amb les posicions anteriors del partit */
export const COHERENCIA = ["COHERENT", "MATISADA", "CANVI_POSICIO", "SENSE_PRECEDENT"] as const;
export type Coherencia = (typeof COHERENCIA)[number];

export const TIPUS_ESMENA = ["ADDICIO", "SUPRESSIO", "MODIFICACIO", "SUBSTITUCIO"] as const;
export type TipusEsmena = (typeof TIPUS_ESMENA)[number];

export const TIPUS_FISCALITZACIO = [
  "CONTRACTACIO_FRACCIONADA", "ADJUDICATARI_RECURRENT", "SUBVENCIO_DISCRECIONAL", "URGENCIA_INJUSTIFICADA",
  "IMPORT_ELEVAT", "REPETICIO_BENEFICIARI", "PRORROGA_ENCADENADA", "RECONEIXEMENT_CREDIT", "MANCA_TRANSPARENCIA",
  "MANCA_MOTIVACIO", "CONFLICTE_INTERESSOS", "INCOMPLIMENT_COMPROMIS", "CONTRADICCIO_ACORD_PLE",
  "DESPESA_IDEOLOGICA", "DESPESA_POLITICA", "PERSONAL_CARRECS", "SEGURETAT", "IMMIGRACIO", "OKUPACIO",
  "AJUTS_SOCIALS", "URBANISME", "ALTRE",
] as const;
export type TipusFiscalitzacio = (typeof TIPUS_FISCALITZACIO)[number];

export const ACCIO_RECOMANADA = [
  "PREGUNTA_PLE", "PREGUNTA_ESCRITA", "PREC", "SOLLICITUD_INFORMACIO", "REQUERIMENT_EXPEDIENT",
  "COMISSIO_INFORMATIVA", "NOTA_PREMSA", "XARXES", "MOCIO_PROPIA", "ESMENA", "SEGUIMENT",
  "RECURS", "DENUNCIA", "SINDICATURA", "ALTRE",
] as const;
export type AccioRecomanada = (typeof ACCIO_RECOMANADA)[number];

export const TIPUS_PREGUNTA = ["ORAL", "ESCRITA"] as const;
export type TipusPregunta = (typeof TIPUS_PREGUNTA)[number];

export const TIPUS_CONTRADICCIO = [
  "PROMESA_VS_FET", "DISCURS_VS_DECRET", "DISCURS_VS_VOT", "PRESSUPOST_VS_EXECUCIO", "ACORD_PLE_VS_GESTIO", "ALTRE",
] as const;
export type TipusContradiccio = (typeof TIPUS_CONTRADICCIO)[number];

export const TIPUS_ALIANCA = ["ESTABLE", "PUNTUAL", "TACTICA", "IMPROBABLE"] as const;
export type TipusAlianca = (typeof TIPUS_ALIANCA)[number];

export const CANAL_COMUNICACIO = [
  "X", "INSTAGRAM", "FACEBOOK", "TIKTOK", "TELEGRAM", "WHATSAPP", "NOTA_PREMSA", "WEB", "VIDEO", "ALTRE",
] as const;
export type CanalComunicacio = (typeof CANAL_COMUNICACIO)[number];

export const MOMENT_COMUNICACIO = ["ABANS", "DURANT", "DESPRES"] as const;
export type MomentComunicacio = (typeof MOMENT_COMUNICACIO)[number];

export const TIPUS_RISC = [
  "INCOHERENCIA", "VOT_PREVI", "DECLARACIO_PREVIA", "ATAC_PREVISIBLE", "ABSENCIA", "JURIDIC",
  "REPUTACIONAL", "AILLAMENT", "MANCA_INFORMACIO", "ALTRE",
] as const;
export type TipusRisc = (typeof TIPUS_RISC)[number];

/** Com aprofitar una promesa incomplerta */
export const US_PROMESA = ["PREGUNTA", "PREC", "MOCIO", "COMUNICACIO", "SOLLICITUD_INFORMACIO", "SEGUIMENT"] as const;
export type UsPromesa = (typeof US_PROMESA)[number];

/** Estats d'un compromís que justifiquen la secció de promeses incomplertes */
export const ESTAT_PROMESA_INCOMPLERTA = ["INCOMPLERT", "PARCIAL"] as const;
export type EstatPromesaIncomplerta = (typeof ESTAT_PROMESA_INCOMPLERTA)[number];

/** Tipus d'element aprofitat de l'anàlisi transversal (fase MULTI) */
export const TIPUS_TRANSVERSAL = [
  "OPORTUNITAT", "VULNERABILITAT", "CONTRADICCIO", "PREDICCIO", "ALERTA", "VERIFICACIO", "TENDENCIA",
  "ARGUMENT", "ALIANCA", "CANVI_VOT", "PROPOSTA_RECUPERADA", "ALTRE",
] as const;
export type TipusTransversal = (typeof TIPUS_TRANSVERSAL)[number];

/** Llistes de la transversal (analisiMultiV2Schema) d'on pot sortir un element */
export const CLAUS_TRANSVERSAL = [
  "kpis", "indicadors", "novetats", "verificacionsCompromisos", "verificacions", "contradiccionsTransversals",
  "oportunitats", "vulnerabilitats", "alertes", "posicionsTema", "canvisVot", "propostesRecuperades", "aliances",
  "prediccions", "citesClau", "argumentari", "temesRecurrents", "evolucioPosicionament", "sintoniaGovernOposicio",
  "canvisPrioritats", "canvisDiscurs", "altres",
] as const;
export type ClauTransversal = (typeof CLAUS_TRANSVERSAL)[number];

/** On s'aplica un element de la transversal en aquest ple */
export const APLICACIO_TRANSVERSAL = [
  "PUNT", "MOCIO", "PREGUNTA", "PREC", "ARGUMENTARI", "FISCALITZACIO", "COMUNICACIO", "RISC", "ESTRATEGIA",
] as const;
export type AplicacioTransversal = (typeof APLICACIO_TRANSVERSAL)[number];

/**
 * Àmbits de política per etiquetar l'encaix amb les prioritats del partit.
 * Són ÀMBITS (matèries), no posicions: la posició s'ha de treure del corpus.
 */
export const EIX_PRIORITAT = [
  "SEGURETAT_CIVISME", "IMMIGRACIO", "OKUPACIO", "IDENTITAT_LLENGUA", "FISCALITAT", "DESPESA_POLITICA",
  "SUBVENCIONS", "TRANSPARENCIA", "CORRUPCIO", "PRIORITAT_RESIDENTS", "SERVEIS_SOCIALS", "HABITATGE",
  "URBANISME", "MOBILITAT", "COMERC_ECONOMIA", "EDUCACIO_CULTURA", "LAICITAT_CONVIVENCIA", "MEDI_AMBIENT", "ALTRE",
] as const;
export type EixPrioritat = (typeof EIX_PRIORITAT)[number];

// ─── Peces comunes ────────────────────────────────────────────────────────────

const idClio = z.string().trim().min(1).max(80);
const txt = (max = 4000) => z.string().trim().min(1).max(max);
const optTxt = (max = 4000) => txt(max).optional();
const llista = (max = 20, mida = 1000) => z.array(txt(mida)).max(max).default([]);
const confianca = z.number().min(0).max(1).describe("Confiança de 0 a 1 (0,9 = molt segur; 0,3 = molt incert)");
const gravetat = z.number().int().min(1).max(3).describe("1 baixa, 2 mitjana, 3 alta");
const euros = z.number().describe("Import en euros com a NÚMERO (15681.6, no \"15.681,60 €\")");
const data = z.string().trim().max(40).describe("Data YYYY-MM-DD o expressió breu ('abans del ple', 'aquesta setmana')");

export const refFontSchema = z
  .object({
    tipus: z.enum(TIPUS_FONT).describe("Tipus de font"),
    id: idClio.optional().describe("Id de Clio TAL COM APAREIX AL DOSSIER. Mai no n'inventis; si no en tens, omet-lo"),
    titol: optTxt(300).describe("Títol o descripció curta de la font (p. ex. 'Decret 2026/1234', 'Programa electoral 2023, cap. Seguretat')"),
    cita: optTxt(1000).describe("Cita LITERAL de la font que fonamenta l'afirmació"),
    inici: z.number().min(0).max(24 * 3600).optional().describe("Només per a PLE/INTERVENCIO: segon del vídeo on es diu"),
    url: z.string().trim().max(600).optional().describe("Només per a WEB/POST_SOCIAL: URL pública"),
  })
  .describe("Referència a una font del dossier");
export type RefFont = z.infer<typeof refFontSchema>;

const fonts = (desc = "Fonts que ho fonamenten (ids del dossier)") => z.array(refFontSchema).max(30).default([]).describe(desc);

const dadaClauSchema = z.object({
  etiqueta: txt(200).describe("Què mesura (p. ex. 'Import total del contracte')"),
  valor: txt(200).describe("Valor ja formatat per mostrar (p. ex. '15.681,60 €', '3 pròrrogues')"),
  context: optTxt(500).describe("Comparativa o context que dona sentit a la xifra"),
  fonts: fonts(),
});
export type DadaClau = z.infer<typeof dadaClauSchema>;

const presentatPerSchema = z
  .object({
    grupId: idClio.optional().describe("Id del grup municipal que el presenta (del dossier)"),
    regidorId: idClio.optional().describe("Id del regidor/a que el presenta, si escau"),
    nom: optTxt(200).describe("Nom del grup, òrgan o regidor (p. ex. 'Govern', 'Alcaldia', 'ERC')"),
    esGovern: z.boolean().optional().describe("true si el presenta el govern o un grup de govern"),
    esPropi: z.boolean().optional().describe("true si el presenta el nostre grup"),
  })
  .describe("Qui presenta el punt o la moció");

const posicionamentSchema = z
  .object({
    resum: txt(2000).describe("Posició del partit sobre la matèria, en 1-3 frases"),
    origen: z.enum(ORIGEN_POSICIO).default("INFERIDA").describe("CORPUS si surt de fonts del partit citades; INFERIDA si no hi ha cap font (aleshores confiança baixa)"),
    coherencia: z.enum(COHERENCIA).optional().describe("Coherència de la recomanació amb el que el partit/grup ha dit o votat abans"),
    precedents: llista(10, 600).describe("Votacions, intervencions o declaracions anteriors rellevants, en una frase cadascuna"),
    confianca: confianca.optional(),
    fonts: fonts("Intervencions, propostes de resolució, Base de Coneixement... que fonamenten la posició"),
  })
  .describe("Posicionament del partit, fonamentat en el corpus aportat");
export type Posicionament = z.infer<typeof posicionamentSchema>;

const esmenaSchema = z.object({
  tipus: z.enum(TIPUS_ESMENA).describe("ADDICIO, SUPRESSIO, MODIFICACIO o SUBSTITUCIO"),
  aQuin: optTxt(300).describe("Punt o paràgraf de la proposta que s'esmena (p. ex. 'Acord segon')"),
  text: txt(3000).describe("Text de l'esmena, llest per registrar"),
  justificacio: optTxt(1500).describe("Per què l'esmena; què aconsegueix políticament"),
  probabilitatAcceptacio: confianca.optional().describe("Probabilitat (0-1) que el proposant l'accepti"),
  siEsRebutja: optTxt(500).describe("Què votar o fer si es rebutja"),
});
export type Esmena = z.infer<typeof esmenaSchema>;

const previsioVotSchema = z.object({
  grupId: idClio.optional().describe("Id del grup (del dossier)"),
  nom: optTxt(200).describe("Nom del grup"),
  vot: z.enum(PREVISIO_VOT).default("DESCONEGUT"),
  probabilitat: confianca.optional().describe("Probabilitat (0-1) que voti així"),
  basatEn: optTxt(800).describe("En què es basa la previsió (votacions anteriors, declaracions, si el presenta...)"),
  fonts: fonts(),
});
export type PrevisioVotGrup = z.infer<typeof previsioVotSchema>;

const intervencioSchema = z
  .object({
    obertura: optTxt(800).describe("Frase d'obertura (ganxo)"),
    arguments: llista(6, 800).describe("2-4 arguments, de més a menys fort"),
    dades: llista(6, 300).describe("Xifres a esmentar (amb la font al camp fonts)"),
    tancament: optTxt(800).describe("Frase de tancament, citable"),
    replica: optTxt(1200).describe("Guió breu per al segon torn / rèplica previsible"),
    duradaSegons: z.number().int().min(0).max(3600).optional().describe("Durada orientativa en segons"),
    to: optTxt(200).describe("To recomanat (contundent, institucional, irònic, constructiu...)"),
    fonts: fonts(),
  })
  .describe("Guió breu de la intervenció del nostre portaveu");
export type IntervencioSuggerida = z.infer<typeof intervencioSchema>;

const encaixSchema = z
  .object({
    eixos: z.array(z.enum(EIX_PRIORITAT)).max(6).default([]).describe("Àmbits de prioritat del partit amb què encaixa"),
    explicacio: optTxt(1000).describe("Per què encaixa amb les prioritats del partit (citant el corpus si n'hi ha)"),
    fonts: fonts(),
  })
  .describe("Encaix amb les prioritats del partit");

const destinatariSchema = z
  .object({
    regidorId: idClio.optional().describe("Id del regidor/a destinatari (del dossier)"),
    nom: optTxt(200).describe("Nom o càrrec (p. ex. 'Alcaldessa', 'Regidor de Seguretat')"),
    area: optTxt(200).describe("Àrea o regidoria"),
  })
  .describe("A qui s'adreça");

// ─── Seccions ─────────────────────────────────────────────────────────────────

const metadadesSchema = z
  .object({
    municipi: optTxt(200),
    municipiId: idClio.optional(),
    preparacioId: idClio.optional().describe("Id del projecte de preparació"),
    pleId: idClio.optional().describe("Id del ple que es prepara, si ja existeix a Clio"),
    dataPle: optTxt(40).describe("Data del ple (YYYY-MM-DD)"),
    tipusPle: z.enum(TIPUS_PLE).optional(),
    grupPropiId: idClio.optional().describe("Id del nostre grup"),
    regidorsPropisIds: z.array(idClio).max(20).default([]).describe("Ids dels nostres regidors"),
    periodeAnalitzat: optTxt(100).describe("Període dels decrets/JGL revisats (p. ex. '2026-09-01 a 2026-09-30')"),
    generatPer: optTxt(120).describe("Model o persona que ha generat l'informe"),
    dataGeneracio: optTxt(40),
  })
  .describe("Metadades de l'informe");

const resumExecutiuSchema = z
  .object({
    titular: txt(300).describe("Una frase: la clau d'aquest ple per al nostre grup"),
    puntsClau: llista(8, 500).describe("3-6 punts clau, una frase cadascun"),
    prioritats: z
      .array(
        z.object({
          titol: txt(300).describe("Prioritat (p. ex. 'Votar en contra del punt 4')"),
          perque: optTxt(800),
          accio: z.enum(ACCIO_RECOMANADA).optional(),
          puntNumero: optTxt(20).describe("Número del punt de l'ordre del dia, si escau"),
          fonts: fonts(),
        })
      )
      .max(8)
      .default([])
      .describe("Les 3-5 coses més importants a fer, per ordre"),
    semafor: z
      .object({
        global: z.enum(SEMAFOR).default("GROC").describe("VERD: ple favorable/oportunitats clares; GROC: mixt; VERMELL: riscos alts per al grup"),
        oportunitat: z.number().int().min(1).max(3).optional().describe("Nivell d'oportunitat política 1-3"),
        risc: z.number().int().min(1).max(3).optional().describe("Nivell de risc per al grup 1-3"),
        explicacio: optTxt(800),
      })
      .optional(),
    votsResum: optTxt(1000).describe("Resum dels vots recomanats en una línia (p. ex. '4 a favor, 2 en contra, 1 abstenció')"),
  })
  .describe("Resum executiu: el que cal llegir si només es llegeix una cosa");

const contextSchema = z
  .object({
    momentPolitic: optTxt(3000).describe("Situació política del municipi ara: govern, majories, tensions, calendari"),
    temesCalents: z
      .array(
        z.object({
          tema: txt(200),
          perque: optTxt(1000),
          intensitat: z.number().int().min(1).max(3).optional().describe("1 baixa, 2 mitjana, 3 alta"),
          eixos: z.array(z.enum(EIX_PRIORITAT)).max(4).default([]),
          fonts: fonts(),
        })
      )
      .max(15)
      .default([]),
    relacioPlensAnteriors: z
      .array(
        z.object({
          pleId: idClio.optional(),
          data: optTxt(40),
          descripcio: txt(1500).describe("Què va passar i per què importa ara"),
          fonts: fonts(),
        })
      )
      .max(15)
      .default([]),
    correlacioForces: optTxt(1500).describe("Aritmètica de vots: majoria del govern, vots necessaris, pes del nostre vot"),
    novetats: llista(10, 600).describe("Novetats des de l'últim ple (canvis al govern, polèmiques, sentències...)"),
  })
  .describe("Context polític del municipi");

const puntSchema = z.object({
  numero: optTxt(20).describe("Número del punt a l'ordre del dia"),
  titol: txt(600).describe("Títol del punt"),
  tipus: z.enum(TIPUS_PUNT_ORDRE).default("ALTRE"),
  presentatPer: presentatPerSchema.optional(),
  docId: idClio.optional().describe("Id del document del dossier amb el text del punt/moció"),
  prioritat: z.enum(PRIORITAT).optional().describe("Importància política del punt per al grup"),
  resum: optTxt(2000).describe("Què es proposa, en 1-3 frases"),
  analisi: optTxt(5000).describe("Anàlisi: efectes reals, interessos, lletra petita, costos, qui hi guanya"),
  temes: llista(8, 100),
  encaix: encaixSchema.optional(),
  recomanacioVot: z.enum(RECOMANACIO_VOT).default("PENDENT"),
  votSeparat: z
    .array(z.object({ part: txt(500).describe("Part o acord"), vot: z.enum(RECOMANACIO_VOT) }))
    .max(10)
    .default([])
    .describe("Només si recomanacioVot = VOT_SEPARAT: vot per a cada part"),
  justificacioVot: optTxt(2000).describe("Per què aquest vot, en termes polítics i de coherència"),
  confianca: confianca.optional(),
  condicions: optTxt(1000).describe("Què faria canviar la recomanació (p. ex. 'si s'accepta l'esmena 1, a favor')"),
  posicionamentPartit: posicionamentSchema.optional(),
  esmenes: z.array(esmenaSchema).max(10).default([]),
  previsioVotsAltresGrups: z.array(previsioVotSchema).max(20).default([]),
  resultatPrevist: optTxt(300).describe("Resultat previsible de la votació"),
  argumentsAFavor: llista(10, 800).describe("Arguments que es poden donar a favor (els facin servir uns o altres)"),
  argumentsEnContra: llista(10, 800).describe("Arguments en contra"),
  riscos: llista(8, 800).describe("Riscos per al grup en aquest punt"),
  intervencioSuggerida: intervencioSchema.optional(),
  preguntesAlGovern: llista(8, 800).describe("Preguntes per fer al govern durant el debat d'aquest punt"),
  dadesClau: z.array(dadaClauSchema).max(12).default([]),
  fonts: fonts(),
});
export type PuntPreparacio = z.infer<typeof puntSchema>;

const mocioSchema = z.object({
  docId: idClio.optional().describe("Id del document de la moció al dossier"),
  puntNumero: optTxt(20).describe("Número de punt a l'ordre del dia, si hi consta"),
  titol: txt(600),
  grupId: idClio.optional().describe("Id del grup que la presenta"),
  grupNom: optTxt(200),
  resum: optTxt(2000),
  acordsProposats: llista(15, 1500).describe("Acords que proposa la moció (resum)"),
  objectiuDeclarat: optTxt(1000).describe("El que diu que vol aconseguir"),
  objectiuReal: optTxt(1500).describe("Objectiu tàctic/real: retratar algú, marcar agenda, dividir l'oposició..."),
  trampes: z
    .array(z.object({ descripcio: txt(1000).describe("Trampa política (p. ex. un acord que ens obliga a contradir-nos)"), comEvitar: optTxt(1000) }))
    .max(8)
    .default([]),
  encaix: encaixSchema.optional(),
  recomanacioVot: z.enum(RECOMANACIO_VOT).default("PENDENT"),
  votSeparat: z.array(z.object({ part: txt(500), vot: z.enum(RECOMANACIO_VOT) })).max(10).default([]),
  justificacioVot: optTxt(2000),
  confianca: confianca.optional(),
  posicionamentPartit: posicionamentSchema.optional(),
  esmenes: z.array(esmenaSchema).max(10).default([]),
  previsioVotsAltresGrups: z.array(previsioVotSchema).max(20).default([]),
  explicacioCiutadania: z
    .object({
      missatgeCurt: optTxt(300).describe("El vot explicat en una frase"),
      textXarxes: optTxt(600).describe("Text per a xarxes (≤ 280 caràcters si és per a X)"),
      perQueNoEsContradiccio: optTxt(800).describe("Si el vot pot semblar incoherent, com explicar-ho"),
    })
    .optional()
    .describe("Com explicar el vot a la ciutadania i a les xarxes"),
  intervencioSuggerida: intervencioSchema.optional(),
  fonts: fonts(),
});
export type MocioAnalisi = z.infer<typeof mocioSchema>;

const fiscalitzacioSchema = z.object({
  titol: txt(300),
  descripcio: txt(3000).describe("Què s'ha detectat i per què és fiscalitzable (fets, no opinions)"),
  tipus: z.enum(TIPUS_FISCALITZACIO).default("ALTRE"),
  gravetat: gravetat.default(1),
  confianca: confianca.optional(),
  imports: z.array(z.object({ concepte: optTxt(300), euros })).max(20).default([]),
  importTotal: euros.optional(),
  beneficiaris: z
    .array(z.object({ nom: txt(300).describe("Empresa o entitat; MAI persones físiques particulars"), nif: optTxt(20), euros: euros.optional() }))
    .max(20)
    .default([]),
  evidencia: optTxt(1500).describe("Cita literal del decret/acord que ho prova"),
  accioRecomanada: z.enum(ACCIO_RECOMANADA).default("SEGUIMENT"),
  accionsAlternatives: z.array(z.enum(ACCIO_RECOMANADA)).max(5).default([]),
  propostaText: optTxt(2000).describe("Text proposat per a l'acció (pregunta, prec o sol·licitud), llest per usar"),
  terminiSuggerit: data.optional(),
  encaixAmbPrioritatsPartit: encaixSchema.optional(),
  fonts: fonts("Decrets i acords de JGL (ids) on es basa"),
});
export type Fiscalitzacio = z.infer<typeof fiscalitzacioSchema>;

const preguntaSchema = z.object({
  text: txt(1500).describe("Text EXACTE de la pregunta, tal com es formularà"),
  destinatari: destinatariSchema.optional(),
  tipus: z.enum(TIPUS_PREGUNTA).default("ORAL"),
  prioritat: z.enum(PRIORITAT).default("MITJANA"),
  objectiu: optTxt(800).describe("Què volem aconseguir (dada, compromís, retratar contradicció...)"),
  respostaEsperada: optTxt(1000).describe("Resposta previsible del govern"),
  repregunta: optTxt(1000).describe("Repregunta segons la resposta"),
  puntNumero: optTxt(20),
  tema: optTxt(200),
  fonts: fonts(),
});
export type Pregunta = z.infer<typeof preguntaSchema>;

const precSchema = z.object({
  text: txt(1500).describe("Text EXACTE del prec (petició al govern)"),
  destinatari: destinatariSchema.optional(),
  prioritat: z.enum(PRIORITAT).default("MITJANA"),
  objectiu: optTxt(800),
  justificacio: optTxt(1000),
  tema: optTxt(200),
  fonts: fonts(),
});
export type Prec = z.infer<typeof precSchema>;

const sollicitudSchema = z.object({
  titol: txt(300),
  expedients: llista(15, 200).describe("Números d'expedient o decret (p. ex. 'Expedient 12475/2026')"),
  documentsDemanats: llista(15, 500).describe("Documents concrets que es demanen (informes tècnics, factures, ofertes...)"),
  destinatari: optTxt(200).describe("Normalment 'Alcaldia'"),
  textSollicitud: txt(6000).describe("Escrit complet llest per registrar, amb base legal i termini"),
  baseLegal: optTxt(600).describe("P. ex. art. 164 TRLMC (DL 2/2003), art. 77 LBRL i ROF (art. 14-16)"),
  terminiResposta: optTxt(200).describe("Termini legal de resposta (5 dies; silenci positiu si no es denega motivadament)"),
  prioritat: z.enum(PRIORITAT).default("MITJANA"),
  perQue: optTxt(1000),
  fonts: fonts(),
});
export type SollicitudInformacio = z.infer<typeof sollicitudSchema>;

const mocioPropostaSchema = z.object({
  titol: txt(400),
  exposicioMotius: optTxt(4000).describe("Exposició de motius breu, amb dades"),
  acords: llista(10, 1500).describe("Acords proposats, numerats i concrets"),
  oportunitat: optTxt(1500).describe("Per què ara (actualitat, decrets, compromisos incomplerts...)"),
  encaix: encaixSchema.optional(),
  suportsPossibles: z
    .array(z.object({ grupId: idClio.optional(), nom: optTxt(200), probabilitat: confianca.optional(), motiu: optTxt(600) }))
    .max(15)
    .default([]),
  momentRecomanat: optTxt(200).describe("En aquest ple, al següent, per urgència..."),
  prioritat: z.enum(PRIORITAT).default("MITJANA"),
  rendibilitatComunicativa: optTxt(800),
  fonts: fonts(),
});
export type MocioProposta = z.infer<typeof mocioPropostaSchema>;

const argumentariSchema = z.object({
  tema: txt(200),
  missatgeClau: txt(600).describe("El missatge central, en una frase"),
  frases: llista(8, 400).describe("Frases curtes, citables"),
  dades: z.array(dadaClauSchema).max(10).default([]),
  repliques: z
    .array(
      z.object({
        argumentPrevist: txt(800).describe("Argument previsible d'un altre grup"),
        grupId: idClio.optional(),
        resposta: txt(1200).describe("Rèplica"),
        fonts: fonts(),
      })
    )
    .max(10)
    .default([]),
  evitar: llista(6, 400).describe("Expressions o arguments que convé EVITAR (poden girar-se en contra)"),
  fonts: fonts(),
});
export type Argumentari = z.infer<typeof argumentariSchema>;

const contradiccioSchema = z.object({
  titol: txt(300),
  tipus: z.enum(TIPUS_CONTRADICCIO).default("ALTRE"),
  dit: z
    .object({ text: txt(1500).describe("Què va dir/prometre el govern"), fonts: fonts() })
    .describe("El que el govern va dir o prometre"),
  fet: z
    .object({ text: txt(1500).describe("Què mostren els decrets/JGL/votacions"), fonts: fonts() })
    .describe("El que el govern ha fet"),
  explicacio: optTxt(1500),
  gravetat: gravetat.default(1),
  confianca: confianca.optional(),
  usRecomanat: z.enum(ACCIO_RECOMANADA).optional(),
  responsableId: idClio.optional().describe("Id del regidor/a responsable, si escau"),
});
export type ContradiccioGovern = z.infer<typeof contradiccioSchema>;

const compromisRelacionatSchema = z.object({
  compromisId: idClio.describe("Id de MunicipiCompromis (del dossier)"),
  numero: optTxt(40).describe("Número visible (p. ex. 'COMPROMÍS #047')"),
  text: optTxt(1500),
  estat: z.enum(ESTAT_COMPROMIS).optional().describe("Estat registrat a Clio"),
  dataPrevista: optTxt(40),
  autorGrupId: idClio.optional(),
  relacio: optTxt(1000).describe("Relació amb aquest ple (quin punt, decret o acord el toca)"),
  accio: z.enum(ACCIO_RECOMANADA).optional(),
  fonts: fonts(),
});
export type CompromisRelacionat = z.infer<typeof compromisRelacionatSchema>;

const promesaIncomplertaSchema = z.object({
  compromisId: idClio.describe("Id de MunicipiCompromis (del dossier). Obligatori"),
  numero: optTxt(40).describe("Número visible (p. ex. 'COMPROMÍS #047')"),
  text: txt(1500).describe("Text del compromís tal com consta a Clio"),
  estat: z.enum(ESTAT_PROMESA_INCOMPLERTA).default("INCOMPLERT"),
  autor: optTxt(200).describe("Qui el va fer (regidor/grup)"),
  dataPrevista: optTxt(40),
  evidencia: optTxt(2000).describe("Evidència de l'incompliment (seguiment/verificació, decrets, absència d'actuacions)"),
  confianca: confianca.optional(),
  comAprofitarHo: z
    .array(z.object({ us: z.enum(US_PROMESA), proposta: txt(1500).describe("Text concret (pregunta, prec, missatge...)") }))
    .max(6)
    .default([]),
  requereixRevisio: z.boolean().default(true).describe("Sempre true llevat que l'incompliment estigui documentat sense dubte"),
  fonts: fonts(),
});
export type PromesaIncomplerta = z.infer<typeof promesaIncomplertaSchema>;

const aliancaSchema = z.object({
  grupId: idClio.optional(),
  nom: optTxt(200),
  tipus: z.enum(TIPUS_ALIANCA).default("PUNTUAL"),
  punts: llista(20, 20).describe("Números de punt on hi ha coincidència"),
  descripcio: optTxt(1500),
  comAprofitarHo: optTxt(1000),
  risc: optTxt(800).describe("Cost polític de coincidir-hi"),
  fonts: fonts(),
});
export type AliancaVot = z.infer<typeof aliancaSchema>;

const comunicacioSchema = z
  .object({
    missatgeCentral: optTxt(500).describe("El missatge que volem que quedi del ple"),
    publicacions: z
      .array(
        z.object({
          canal: z.enum(CANAL_COMUNICACIO).default("X"),
          moment: z.enum(MOMENT_COMUNICACIO).default("DESPRES"),
          text: txt(2200),
          puntNumero: optTxt(20),
          suggerimentVisual: optTxt(500).describe("Imatge, gràfic o tall de vídeo recomanat"),
          fonts: fonts(),
        })
      )
      .max(20)
      .default([]),
    titularsPremsa: llista(8, 300),
    notaPremsa: z
      .object({
        titular: txt(300),
        subtitol: optTxt(400),
        cos: optTxt(5000),
        cites: llista(4, 600).describe("Cites del portaveu"),
      })
      .optional(),
    momentsRetallar: z
      .array(
        z.object({
          descripcio: txt(800).describe("Moment previst del ple que val la pena retallar en vídeo"),
          puntNumero: optTxt(20),
          perque: optTxt(600),
        })
      )
      .max(10)
      .default([]),
    hashtags: llista(8, 60),
  })
  .describe("Pla de comunicació del ple");

const riscSchema = z.object({
  titol: txt(300),
  tipus: z.enum(TIPUS_RISC).default("ALTRE"),
  descripcio: optTxt(1500).describe("Com ens poden atacar o on som vulnerables"),
  gravetat: gravetat.default(1),
  probabilitat: confianca.optional(),
  comNeutralitzar: optTxt(1500),
  respostaPreparada: optTxt(1500).describe("Resposta literal si surt"),
  puntNumero: optTxt(20),
  fonts: fonts(),
});
export type Risc = z.infer<typeof riscSchema>;

const tascaSchema = z.object({
  tasca: txt(600),
  responsable: optTxt(200).describe("Qui (portaveu, assessor, comunicació...)"),
  abansDe: data.optional().describe("Data límit o moment"),
  prioritat: z.enum(PRIORITAT).default("MITJANA"),
  puntNumero: optTxt(20),
  fet: z.boolean().default(false),
});
export type TascaPreparacio = z.infer<typeof tascaSchema>;

const dadesQuantitativesSchema = z
  .object({
    nombreDecrets: z.number().int().min(0).optional(),
    nombreAcordsJunta: z.number().int().min(0).optional(),
    importTotalDecrets: euros.optional(),
    importTotalJunta: euros.optional(),
    perCategoria: z
      .array(z.object({ categoria: txt(100), nombre: z.number().int().min(0).optional(), imports: euros.optional() }))
      .max(30)
      .default([]),
    topBeneficiaris: z
      .array(z.object({ nom: txt(300), imports: euros.optional(), nombre: z.number().int().min(0).optional(), fonts: fonts() }))
      .max(15)
      .default([]),
    destacades: z.array(dadaClauSchema).max(15).default([]).describe("Altres xifres destacades"),
  })
  .describe("Lectura quantitativa del model (Clio calcula les xifres oficials pel seu compte)");

const transversalSchema = z.object({
  tipus: z.enum(TIPUS_TRANSVERSAL).default("ALTRE"),
  clau: z.enum(CLAUS_TRANSVERSAL).optional().describe("Llista de la transversal d'on surt l'element (oportunitats, vulnerabilitats, prediccions...)"),
  index: z.number().int().min(0).optional().describe("Posició (0-based) de l'element dins d'aquesta llista, si es coneix"),
  titol: txt(300).describe("Element de la transversal, resumit"),
  descripcio: optTxt(1500).describe("Què deia la transversal"),
  aplicacio: z.enum(APLICACIO_TRANSVERSAL).optional().describe("On s'aplica en aquest ple"),
  puntNumero: optTxt(20).describe("Punt de l'ordre del dia on s'aplica"),
  docId: idClio.optional().describe("Moció o document on s'aplica"),
  comAplicarHo: txt(2000).describe("Com aprofitar-ho en aquest ple, concretament (pregunta, argument, vot...)"),
  confianca: confianca.optional(),
  vigent: z.boolean().default(true).describe("false si fets posteriors (decrets, JGL, plens) ja l'han superat"),
  caldriaRevalidar: z.boolean().default(false).describe("true si pot estar desfasat (data de tall antiga, fets nous) i cal comprovar-ho abans d'usar-ho"),
  motiuRevalidacio: optTxt(800),
  dataTall: optTxt(40).describe("Data de tall de la transversal (YYYY-MM-DD)"),
  fonts: fonts("Fonts de l'element: la transversal (tipus TRANSVERSAL) i els plens/intervencions amb pleId, inici i cita"),
});
export type AprofitamentTransversal = z.infer<typeof transversalSchema>;

const postPleSchema = z.object({
  accio: txt(800),
  quan: data.optional(),
  fonts: fonts(),
});

// ─── Esquema complet ──────────────────────────────────────────────────────────

export const informePreparacioSchema = z
  .object({
    versio: z.literal(1).describe("Versió del contracte: sempre 1"),
    metadades: metadadesSchema.optional(),
    resumExecutiu: resumExecutiuSchema.optional(),
    context: contextSchema.optional(),
    punts: z.array(puntSchema).max(80).default([]).describe("Un element per punt de l'ordre del dia, en ordre"),
    mocions: z.array(mocioSchema).max(30).default([]).describe("Anàlisi detallada de cada moció d'un altre grup"),
    fiscalitzacio: z.array(fiscalitzacioSchema).max(60).default([]).describe("Oportunitats de fiscalització (decrets, JGL)"),
    preguntes: z.array(preguntaSchema).max(40).default([]).describe("Preguntes per al torn de precs i preguntes"),
    precs: z.array(precSchema).max(30).default([]),
    sollicitudsInformacio: z.array(sollicitudSchema).max(20).default([]).describe("Sol·licituds d'accés a expedients, llestes per registrar"),
    mocionsPropostes: z.array(mocioPropostaSchema).max(10).default([]).describe("Mocions que podria presentar el nostre grup"),
    argumentari: z.array(argumentariSchema).max(20).default([]).describe("Missatges clau i rèpliques per tema"),
    contradiccionsGovern: z.array(contradiccioSchema).max(30).default([]),
    compromisosRelacionats: z.array(compromisRelacionatSchema).max(40).default([]),
    promesesIncomplertes: z.array(promesaIncomplertaSchema).max(30).default([]).describe("Compromisos INCOMPLERT/PARCIAL aprofitables; sempre a revisar abans d'usar-los"),
    aliancesVot: z.array(aliancaSchema).max(20).default([]),
    aprofitamentTransversal: z
      .array(transversalSchema)
      .max(40)
      .default([])
      .describe("Elements de l'anàlisi transversal vigent útils per a AQUEST ple, creuats amb l'ordre del dia i les mocions"),
    comunicacio: comunicacioSchema.optional(),
    riscos: z.array(riscSchema).max(20).default([]).describe("Vulnerabilitats del nostre grup i com neutralitzar-les"),
    agendaPreparacio: z.array(tascaSchema).max(40).default([]).describe("Checklist de tasques prèvies"),
    seguimentPostPle: z.array(postPleSchema).max(20).default([]).describe("Què comprovar o fer després del ple"),
    dadesQuantitatives: dadesQuantitativesSchema.optional(),
    limitacions: llista(15, 800).describe("Què no s'ha pogut analitzar o falta al dossier"),
    fontsConsultades: z.array(refFontSchema).max(200).default([]).describe("Totes les fonts del dossier efectivament consultades"),
  })
  .describe("Informe de preparació d'un ple municipal (Clio, versió 1)");

export type InformePreparacio = z.infer<typeof informePreparacioSchema>;
export type ResumExecutiu = z.infer<typeof resumExecutiuSchema>;
export type ContextPreparacio = z.infer<typeof contextSchema>;
export type ComunicacioPreparacio = z.infer<typeof comunicacioSchema>;
export type DadesQuantitatives = z.infer<typeof dadesQuantitativesSchema>;
export type MetadadesInforme = z.infer<typeof metadadesSchema>;

/** Informe buit (vàlid) */
export function informeBuit(): InformePreparacio {
  return informePreparacioSchema.parse({ versio: 1 });
}

let _jsonSchema: unknown = null;
/** JSON Schema de l'informe (per a IA externes via MCP). Es calcula un sol cop. */
export function esquemaInformeJSON(): unknown {
  if (!_jsonSchema) _jsonSchema = z.toJSONSchema(informePreparacioSchema);
  return _jsonSchema;
}

// ─── Etiquetes i colors (UI) ──────────────────────────────────────────────────

/** Colors base de Tailwind fets servir com a pista; vegeu CLASSES_COLOR per a classes completes. */
export type ColorUI = "emerald" | "rose" | "amber" | "slate" | "sky" | "violet" | "orange" | "indigo";

/** Classes completes (perquè Tailwind les detecti a lib/). */
export const CLASSES_COLOR: Record<ColorUI, { bg: string; text: string; border: string; dot: string; chip: string }> = {
  emerald: { bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-200", dot: "bg-emerald-500", chip: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  rose: { bg: "bg-rose-50", text: "text-rose-700", border: "border-rose-200", dot: "bg-rose-500", chip: "bg-rose-50 text-rose-700 border-rose-200" },
  amber: { bg: "bg-amber-50", text: "text-amber-700", border: "border-amber-200", dot: "bg-amber-500", chip: "bg-amber-50 text-amber-700 border-amber-200" },
  slate: { bg: "bg-slate-50", text: "text-slate-700", border: "border-slate-200", dot: "bg-slate-400", chip: "bg-slate-50 text-slate-700 border-slate-200" },
  sky: { bg: "bg-sky-50", text: "text-sky-700", border: "border-sky-200", dot: "bg-sky-500", chip: "bg-sky-50 text-sky-700 border-sky-200" },
  violet: { bg: "bg-violet-50", text: "text-violet-700", border: "border-violet-200", dot: "bg-violet-500", chip: "bg-violet-50 text-violet-700 border-violet-200" },
  orange: { bg: "bg-orange-50", text: "text-orange-700", border: "border-orange-200", dot: "bg-orange-500", chip: "bg-orange-50 text-orange-700 border-orange-200" },
  indigo: { bg: "bg-indigo-50", text: "text-indigo-700", border: "border-indigo-200", dot: "bg-indigo-500", chip: "bg-indigo-50 text-indigo-700 border-indigo-200" },
};

export const TIPUS_FONT_LABEL: Record<TipusFont, string> = {
  ORDRE_DIA: "Ordre del dia", MOCIO: "Moció", DOCUMENT: "Document", DECRET: "Decret", JUNTA_ACORD: "Acord de JGL",
  PLE: "Ple", COMPROMIS: "Compromís", INTERVENCIO: "Intervenció", PROPOSTA_RESOLUCIO: "Proposta de resolució",
  CONEIXEMENT: "Base de Coneixement", TRANSVERSAL: "Anàlisi transversal", POST_SOCIAL: "Xarxes socials", WEB: "Web", ALTRE: "Altra font",
};

export const TIPUS_PUNT_ORDRE_LABEL: Record<TipusPuntOrdre, string> = {
  DICTAMEN: "Dictamen", MOCIO: "Moció", PROPOSICIO: "Proposició", DONAR_COMPTE: "Donar compte",
  PREGUNTES: "Preguntes", PRECS: "Precs", URGENCIA: "Urgència", ALTRE: "Altre",
};

export const RECOMANACIO_VOT_LABEL: Record<RecomanacioVot, string> = {
  A_FAVOR: "A favor", EN_CONTRA: "En contra", ABSTENCIO: "Abstenció", VOT_SEPARAT: "Vot per parts",
  LLIBERTAT: "Llibertat de vot", PENDENT: "Pendent de decidir",
};
export const COLOR_RECOMANACIO_VOT: Record<RecomanacioVot, ColorUI> = {
  A_FAVOR: "emerald", EN_CONTRA: "rose", ABSTENCIO: "amber", VOT_SEPARAT: "violet", LLIBERTAT: "sky", PENDENT: "slate",
};

export const PREVISIO_VOT_LABEL: Record<PrevisioVot, string> = {
  A_FAVOR: "A favor", EN_CONTRA: "En contra", ABSTENCIO: "Abstenció", DIVIDIT: "Dividit", DESCONEGUT: "Desconegut",
};
export const COLOR_PREVISIO_VOT: Record<PrevisioVot, ColorUI> = {
  A_FAVOR: "emerald", EN_CONTRA: "rose", ABSTENCIO: "amber", DIVIDIT: "violet", DESCONEGUT: "slate",
};

export const SEMAFOR_LABEL: Record<Semafor, string> = { VERD: "Favorable", GROC: "Mixt", VERMELL: "Risc alt" };
export const COLOR_SEMAFOR: Record<Semafor, ColorUI> = { VERD: "emerald", GROC: "amber", VERMELL: "rose" };

export const PRIORITAT_LABEL: Record<Prioritat, string> = { ALTA: "Alta", MITJANA: "Mitjana", BAIXA: "Baixa" };
export const COLOR_PRIORITAT: Record<Prioritat, ColorUI> = { ALTA: "rose", MITJANA: "amber", BAIXA: "slate" };

export const GRAVETAT_LABEL: Record<number, string> = { 1: "Baixa", 2: "Mitjana", 3: "Alta" };
export const COLOR_GRAVETAT: Record<number, ColorUI> = { 1: "slate", 2: "amber", 3: "rose" };

export const TIPUS_PLE_LABEL: Record<TipusPle, string> = {
  ORDINARI: "Ordinari", EXTRAORDINARI: "Extraordinari", EXTRAORDINARI_URGENT: "Extraordinari urgent", DESCONEGUT: "—",
};

export const ORIGEN_POSICIO_LABEL: Record<OrigenPosicio, string> = { CORPUS: "Fonamentada en el corpus", INFERIDA: "Posició inferida" };
export const COLOR_ORIGEN_POSICIO: Record<OrigenPosicio, ColorUI> = { CORPUS: "emerald", INFERIDA: "amber" };

export const COHERENCIA_LABEL: Record<Coherencia, string> = {
  COHERENT: "Coherent", MATISADA: "Matisada", CANVI_POSICIO: "Canvi de posició", SENSE_PRECEDENT: "Sense precedent",
};
export const COLOR_COHERENCIA: Record<Coherencia, ColorUI> = {
  COHERENT: "emerald", MATISADA: "sky", CANVI_POSICIO: "rose", SENSE_PRECEDENT: "slate",
};

export const TIPUS_ESMENA_LABEL: Record<TipusEsmena, string> = {
  ADDICIO: "Addició", SUPRESSIO: "Supressió", MODIFICACIO: "Modificació", SUBSTITUCIO: "Substitució",
};

export const TIPUS_FISCALITZACIO_LABEL: Record<TipusFiscalitzacio, string> = {
  CONTRACTACIO_FRACCIONADA: "Possible fraccionament", ADJUDICATARI_RECURRENT: "Adjudicatari recurrent",
  SUBVENCIO_DISCRECIONAL: "Subvenció discrecional", URGENCIA_INJUSTIFICADA: "Urgència injustificada",
  IMPORT_ELEVAT: "Import elevat", REPETICIO_BENEFICIARI: "Beneficiari repetit", PRORROGA_ENCADENADA: "Pròrrogues encadenades",
  RECONEIXEMENT_CREDIT: "Reconeixement de crèdit", MANCA_TRANSPARENCIA: "Manca de transparència",
  MANCA_MOTIVACIO: "Manca de motivació", CONFLICTE_INTERESSOS: "Possible conflicte d'interessos",
  INCOMPLIMENT_COMPROMIS: "Incompliment de compromís", CONTRADICCIO_ACORD_PLE: "Contradiu un acord de ple",
  DESPESA_IDEOLOGICA: "Despesa ideològica", DESPESA_POLITICA: "Despesa política", PERSONAL_CARRECS: "Personal i càrrecs",
  SEGURETAT: "Seguretat", IMMIGRACIO: "Immigració", OKUPACIO: "Okupació", AJUTS_SOCIALS: "Ajuts socials",
  URBANISME: "Urbanisme", ALTRE: "Altres",
};
export const COLOR_TIPUS_FISCALITZACIO: Record<TipusFiscalitzacio, ColorUI> = {
  CONTRACTACIO_FRACCIONADA: "rose", ADJUDICATARI_RECURRENT: "orange", SUBVENCIO_DISCRECIONAL: "violet",
  URGENCIA_INJUSTIFICADA: "orange", IMPORT_ELEVAT: "amber", REPETICIO_BENEFICIARI: "orange", PRORROGA_ENCADENADA: "amber",
  RECONEIXEMENT_CREDIT: "amber", MANCA_TRANSPARENCIA: "slate", MANCA_MOTIVACIO: "slate", CONFLICTE_INTERESSOS: "rose",
  INCOMPLIMENT_COMPROMIS: "rose", CONTRADICCIO_ACORD_PLE: "rose", DESPESA_IDEOLOGICA: "violet", DESPESA_POLITICA: "violet",
  PERSONAL_CARRECS: "indigo", SEGURETAT: "sky", IMMIGRACIO: "indigo", OKUPACIO: "indigo", AJUTS_SOCIALS: "sky",
  URBANISME: "amber", ALTRE: "slate",
};

export const ACCIO_RECOMANADA_LABEL: Record<AccioRecomanada, string> = {
  PREGUNTA_PLE: "Pregunta al ple", PREGUNTA_ESCRITA: "Pregunta escrita", PREC: "Prec",
  SOLLICITUD_INFORMACIO: "Sol·licitud d'informació", REQUERIMENT_EXPEDIENT: "Requeriment d'expedient",
  COMISSIO_INFORMATIVA: "Comissió informativa", NOTA_PREMSA: "Nota de premsa", XARXES: "Xarxes socials",
  MOCIO_PROPIA: "Moció pròpia", ESMENA: "Esmena", SEGUIMENT: "Seguiment", RECURS: "Recurs",
  DENUNCIA: "Denúncia", SINDICATURA: "Sindicatura / Oficina Antifrau", ALTRE: "Altra acció",
};
export const COLOR_ACCIO_RECOMANADA: Record<AccioRecomanada, ColorUI> = {
  PREGUNTA_PLE: "sky", PREGUNTA_ESCRITA: "sky", PREC: "indigo", SOLLICITUD_INFORMACIO: "violet",
  REQUERIMENT_EXPEDIENT: "violet", COMISSIO_INFORMATIVA: "indigo", NOTA_PREMSA: "amber", XARXES: "amber",
  MOCIO_PROPIA: "emerald", ESMENA: "emerald", SEGUIMENT: "slate", RECURS: "rose", DENUNCIA: "rose",
  SINDICATURA: "rose", ALTRE: "slate",
};

export const TIPUS_PREGUNTA_LABEL: Record<TipusPregunta, string> = { ORAL: "Oral", ESCRITA: "Escrita" };

export const TIPUS_CONTRADICCIO_LABEL: Record<TipusContradiccio, string> = {
  PROMESA_VS_FET: "Promesa vs. fets", DISCURS_VS_DECRET: "Discurs vs. decret", DISCURS_VS_VOT: "Discurs vs. vot",
  PRESSUPOST_VS_EXECUCIO: "Pressupost vs. execució", ACORD_PLE_VS_GESTIO: "Acord de ple vs. gestió", ALTRE: "Altres",
};

export const TIPUS_ALIANCA_LABEL: Record<TipusAlianca, string> = {
  ESTABLE: "Estable", PUNTUAL: "Puntual", TACTICA: "Tàctica", IMPROBABLE: "Improbable",
};
export const COLOR_TIPUS_ALIANCA: Record<TipusAlianca, ColorUI> = {
  ESTABLE: "emerald", PUNTUAL: "sky", TACTICA: "violet", IMPROBABLE: "slate",
};

export const CANAL_COMUNICACIO_LABEL: Record<CanalComunicacio, string> = {
  X: "X (Twitter)", INSTAGRAM: "Instagram", FACEBOOK: "Facebook", TIKTOK: "TikTok", TELEGRAM: "Telegram",
  WHATSAPP: "WhatsApp", NOTA_PREMSA: "Nota de premsa", WEB: "Web", VIDEO: "Vídeo", ALTRE: "Altre",
};
export const MOMENT_COMUNICACIO_LABEL: Record<MomentComunicacio, string> = { ABANS: "Abans del ple", DURANT: "Durant el ple", DESPRES: "Després del ple" };

export const TIPUS_TRANSVERSAL_LABEL: Record<TipusTransversal, string> = {
  OPORTUNITAT: "Oportunitat", VULNERABILITAT: "Vulnerabilitat", CONTRADICCIO: "Contradicció", PREDICCIO: "Predicció",
  ALERTA: "Alerta", VERIFICACIO: "Verificació de fets", TENDENCIA: "Tendència", ARGUMENT: "Argument",
  ALIANCA: "Aliança", CANVI_VOT: "Canvi de vot", PROPOSTA_RECUPERADA: "Proposta recuperada", ALTRE: "Altres",
};
export const COLOR_TIPUS_TRANSVERSAL: Record<TipusTransversal, ColorUI> = {
  OPORTUNITAT: "emerald", VULNERABILITAT: "rose", CONTRADICCIO: "orange", PREDICCIO: "violet", ALERTA: "amber",
  VERIFICACIO: "sky", TENDENCIA: "indigo", ARGUMENT: "emerald", ALIANCA: "sky", CANVI_VOT: "violet",
  PROPOSTA_RECUPERADA: "indigo", ALTRE: "slate",
};
export const APLICACIO_TRANSVERSAL_LABEL: Record<AplicacioTransversal, string> = {
  PUNT: "Punt de l'ordre del dia", MOCIO: "Moció", PREGUNTA: "Pregunta", PREC: "Prec", ARGUMENTARI: "Argumentari",
  FISCALITZACIO: "Fiscalització", COMUNICACIO: "Comunicació", RISC: "Risc", ESTRATEGIA: "Estratègia",
};

export const TIPUS_RISC_LABEL: Record<TipusRisc, string> = {
  INCOHERENCIA: "Incoherència", VOT_PREVI: "Vot anterior", DECLARACIO_PREVIA: "Declaració anterior",
  ATAC_PREVISIBLE: "Atac previsible", ABSENCIA: "Absència", JURIDIC: "Jurídic", REPUTACIONAL: "Reputacional",
  AILLAMENT: "Aïllament", MANCA_INFORMACIO: "Manca d'informació", ALTRE: "Altres",
};

export const US_PROMESA_LABEL: Record<UsPromesa, string> = {
  PREGUNTA: "Pregunta", PREC: "Prec", MOCIO: "Moció", COMUNICACIO: "Comunicació",
  SOLLICITUD_INFORMACIO: "Sol·licitud d'informació", SEGUIMENT: "Seguiment",
};

export const EIX_PRIORITAT_LABEL: Record<EixPrioritat, string> = {
  SEGURETAT_CIVISME: "Seguretat i civisme", IMMIGRACIO: "Immigració", OKUPACIO: "Okupació",
  IDENTITAT_LLENGUA: "Identitat i llengua", FISCALITAT: "Fiscalitat", DESPESA_POLITICA: "Despesa política",
  SUBVENCIONS: "Subvencions", TRANSPARENCIA: "Transparència", CORRUPCIO: "Corrupció",
  PRIORITAT_RESIDENTS: "Prioritat als residents", SERVEIS_SOCIALS: "Serveis socials", HABITATGE: "Habitatge",
  URBANISME: "Urbanisme", MOBILITAT: "Mobilitat", COMERC_ECONOMIA: "Comerç i economia",
  EDUCACIO_CULTURA: "Educació i cultura", LAICITAT_CONVIVENCIA: "Laïcitat i convivència",
  MEDI_AMBIENT: "Medi ambient", ALTRE: "Altres",
};

export { ESTAT_COMPROMIS_LABEL };
export const COLOR_ESTAT_COMPROMIS: Record<EstatCompromis, ColorUI> = {
  PENDENT_VERIFICACIO: "slate", EN_CURS: "sky", COMPLERT: "emerald", PARCIAL: "amber", INCOMPLERT: "rose", DESCARTAT: "slate",
};

/** Títols i ordre de les seccions de l'informe (per a la navegació de la UI i l'exportació). */
export const SECCIONS_INFORME = [
  { clau: "resumExecutiu", label: "Resum executiu" },
  { clau: "context", label: "Context polític" },
  { clau: "punts", label: "Ordre del dia" },
  { clau: "mocions", label: "Mocions d'altres grups" },
  { clau: "fiscalitzacio", label: "Fiscalització" },
  { clau: "preguntes", label: "Preguntes" },
  { clau: "precs", label: "Precs" },
  { clau: "sollicitudsInformacio", label: "Sol·licituds d'informació" },
  { clau: "mocionsPropostes", label: "Mocions que podem presentar" },
  { clau: "argumentari", label: "Argumentari" },
  { clau: "contradiccionsGovern", label: "Contradiccions del govern" },
  { clau: "compromisosRelacionats", label: "Compromisos relacionats" },
  { clau: "promesesIncomplertes", label: "Promeses incomplertes" },
  { clau: "aliancesVot", label: "Aliances de vot" },
  { clau: "aprofitamentTransversal", label: "Aprofitament de la transversal" },
  { clau: "comunicacio", label: "Comunicació" },
  { clau: "riscos", label: "Riscos i vulnerabilitats" },
  { clau: "agendaPreparacio", label: "Agenda de preparació" },
  { clau: "seguimentPostPle", label: "Seguiment després del ple" },
  { clau: "dadesQuantitatives", label: "Dades" },
  { clau: "limitacions", label: "Limitacions" },
  { clau: "fontsConsultades", label: "Fonts consultades" },
] as const;
export type ClauSeccio = (typeof SECCIONS_INFORME)[number]["clau"];

/** Avís per a l'usuari final a la secció de promeses incomplertes. */
export const AVIS_COMPROMISOS_INCOMPLERTS =
  "Revisa primer que el compromís realment estigui incomplert abans de fer-lo servir públicament: l'estat el pot haver marcat una IA i pot haver-hi actuacions posteriors no registrades a Clio (decrets, acords de JGL, obres en curs, respostes del govern). Contrasta-ho amb l'expedient o amb una pregunta al govern i, si hi ha dubtes, formula-ho com a pregunta, no com a acusació.";

/** Base legal habitual del dret d'accés dels regidors (per a les sol·licituds d'informació). */
export const BASE_LEGAL_ACCES =
  "Article 77 de la Llei 7/1985, reguladora de les bases del règim local; article 164 del Decret legislatiu 2/2003, pel qual s'aprova el Text refós de la Llei municipal i de règim local de Catalunya; i articles 14 a 16 del ROF (RD 2568/1986)";

// ─── Normalització tolerant ───────────────────────────────────────────────────

type R = { ok: true; v: unknown } | { ok: false; motiu: string };
const OK = (v: unknown): R => ({ ok: true, v });
const KO = (motiu: string): R => ({ ok: false, motiu });

/** Sinònims habituals dels models → valor de l'enum (clau ja normalitzada). */
const ALIES_ENUM: Record<string, string> = {
  FAVOR: "A_FAVOR", SI: "A_FAVOR", YES: "A_FAVOR", AFAVOR: "A_FAVOR", VOTAR_A_FAVOR: "A_FAVOR", FOR: "A_FAVOR",
  CONTRA: "EN_CONTRA", NO: "EN_CONTRA", AGAINST: "EN_CONTRA", ENCONTRA: "EN_CONTRA", VOTAR_EN_CONTRA: "EN_CONTRA",
  ABSTENIR_SE: "ABSTENCIO", ABSTENCION: "ABSTENCIO", ABSTAIN: "ABSTENCIO",
  PER_PARTS: "VOT_SEPARAT", SEPARAT: "VOT_SEPARAT", VOTACIO_SEPARADA: "VOT_SEPARAT",
  LLIURE: "LLIBERTAT", LLIBERTAT_DE_VOT: "LLIBERTAT",
  ALT: "ALTA", HIGH: "ALTA", MITJA: "MITJANA", MITJ: "MITJANA", MEDIUM: "MITJANA", BAIX: "BAIXA", LOW: "BAIXA",
  GREEN: "VERD", YELLOW: "GROC", TARONJA: "GROC", RED: "VERMELL",
  INFERIT: "INFERIDA", INFERENCIA: "INFERIDA", FONTS: "CORPUS",
  TWITTER: "X", PREMSA: "NOTA_PREMSA", NOTA: "NOTA_PREMSA",
  PREGUNTA: "PREGUNTA_PLE", PREGUNTA_ORAL: "PREGUNTA_PLE", SOLLICITUD: "SOLLICITUD_INFORMACIO",
  SOL_LICITUD_INFORMACIO: "SOLLICITUD_INFORMACIO", SOL_LICITUD_D_INFORMACIO: "SOLLICITUD_INFORMACIO",
  MOCIO: "MOCIO_PROPIA", FRACCIONAMENT: "CONTRACTACIO_FRACCIONADA",
  PROPOSTA: "PROPOSICIO", PROPOSTA_D_ACORD: "DICTAMEN", INFORMACIO: "DONAR_COMPTE", DONACIO_DE_COMPTE: "DONAR_COMPTE",
  PRECS_I_PREGUNTES: "PREGUNTES",
  ACORD_JGL: "JUNTA_ACORD", JGL: "JUNTA_ACORD", JUNTA: "JUNTA_ACORD", ACORD: "JUNTA_ACORD",
  DECRET_ALCALDIA: "DECRET", BASE_CONEIXEMENT: "CONEIXEMENT", KB: "CONEIXEMENT", PROGRAMA: "CONEIXEMENT",
  PR: "PROPOSTA_RESOLUCIO", TUIT: "POST_SOCIAL", XARXES: "POST_SOCIAL",
  MULTI: "TRANSVERSAL", ANALISI_TRANSVERSAL: "TRANSVERSAL",
  INCOMPLIT: "INCOMPLERT", NO_COMPLERT: "INCOMPLERT", PARCIALMENT_COMPLERT: "PARCIAL", COMPLIT: "COMPLERT",
};
/** Valors de recurs quan l'enum no es reconeix (per ordre). */
const FALLBACK_ENUM = ["ALTRE", "PENDENT", "DESCONEGUT"];

function clauEnum(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/·/g, "_")
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** Converteix "15.681,60 €", "15681.6", "80%" o "1.200" a número. */
export function parseNumero(s: string): number | null {
  const t = s.trim().replace(/\s/g, "");
  if (!t) return null;
  let n = t.replace(/[^0-9,.\-]/g, "");
  if (!/\d/.test(n)) return null;
  const coma = n.lastIndexOf(",");
  const punt = n.lastIndexOf(".");
  if (coma >= 0 && punt >= 0) {
    // l'últim separador és el decimal
    n = coma > punt ? n.replace(/\./g, "").replace(",", ".") : n.replace(/,/g, "");
  } else if (coma >= 0) {
    n = /^-?\d{1,3}(,\d{3})+$/.test(n) ? n.replace(/,/g, "") : n.replace(",", ".");
  } else if (punt >= 0 && /^-?\d{1,3}(\.\d{3})+$/.test(n)) {
    n = n.replace(/\./g, "");
  }
  const v = Number(n);
  return Number.isFinite(v) ? v : null;
}

const NIVELL_TEXT: Record<string, number> = { BAIXA: 1, BAIX: 1, LOW: 1, MITJANA: 2, MITJA: 2, MEDIUM: 2, ALTA: 3, ALT: 3, HIGH: 3 };

/** Camps de text "principals" on es posa una cadena quan s'esperava un objecte. */
const CAMPS_PRINCIPALS = ["text", "titol", "resum", "descripcio", "missatgeClau", "tasca", "accio", "tema", "nom", "etiqueta"];

const ES_ID = /^(id|grupId|regidorId|compromisId|docId|pleId|municipiId|preparacioId|responsableId|autorGrupId|grupPropiId)$/;

/* eslint-disable @typescript-eslint/no-explicit-any */
type Esq = any;

function defDe(s: Esq): any {
  return s?._zod?.def ?? {};
}
function bagDe(s: Esq): any {
  return s?._zod?.bag ?? {};
}

function esPla(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function fmtCami(cami: (string | number)[]): string {
  return cami.reduce<string>((acc, p) => (typeof p === "number" ? `${acc}[${p}]` : acc ? `${acc}.${p}` : p), "") || "(arrel)";
}

/** Una referència escrita com a text: "DECRET:abc123", "[REF:abc]", "abc123" */
function refDesDeText(s: string): Record<string, unknown> {
  const t = s.trim();
  const m = t.match(/^\[?REF:([^\]\s]+)\]?$/i);
  if (m) return { tipus: "ALTRE", id: m[1] };
  const m2 = t.match(/^([A-Za-z_]+)\s*[:#]\s*(\S+)$/);
  if (m2 && (TIPUS_FONT as readonly string[]).includes(clauEnum(m2[1]) ) ) return { tipus: clauEnum(m2[1]), id: m2[2] };
  if (m2 && ALIES_ENUM[clauEnum(m2[1])] && (TIPUS_FONT as readonly string[]).includes(ALIES_ENUM[clauEnum(m2[1])]))
    return { tipus: ALIES_ENUM[clauEnum(m2[1])], id: m2[2] };
  return { tipus: "ALTRE", titol: t };
}

function coaccionar(s: Esq, v: unknown, cami: (string | number)[], errs: string[]): R {
  const def = defDe(s);
  switch (def.type) {
    case "optional": {
      if (v === undefined || v === null || v === "") return OK(undefined);
      const r = coaccionar(def.innerType, v, cami, errs);
      if (!r.ok) {
        errs.push(`${fmtCami(cami)}: camp descartat — ${r.motiu}`);
        return OK(undefined);
      }
      return r;
    }
    case "default": {
      if (v === undefined || v === null) return OK(undefined);
      const r = coaccionar(def.innerType, v, cami, errs);
      if (!r.ok) {
        errs.push(`${fmtCami(cami)}: valor no vàlid, s'usa el valor per defecte — ${r.motiu}`);
        return OK(undefined);
      }
      return r;
    }
    case "nullable": {
      if (v === null || v === undefined) return OK(null);
      return coaccionar(def.innerType, v, cami, errs);
    }
    case "literal":
      return OK(def.values[0]);
    case "object": {
      if (s === refFontSchema && typeof v === "string") v = refDesDeText(v);
      if (typeof v === "string" || typeof v === "number") {
        const clau = CAMPS_PRINCIPALS.find((k) => k in def.shape && !["optional", "default"].includes(defDe(def.shape[k]).type));
        const clau2 = clau ?? CAMPS_PRINCIPALS.find((k) => k in def.shape);
        if (!clau2) return KO("s'esperava un objecte");
        v = { [clau2]: String(v) };
      }
      if (!esPla(v)) return KO("s'esperava un objecte");
      const out: Record<string, unknown> = {};
      for (const [k, sub] of Object.entries(def.shape as Record<string, Esq>)) {
        const r = coaccionar(sub, (v as Record<string, unknown>)[k], [...cami, k], errs);
        if (!r.ok) return KO(`camp «${k}»: ${r.motiu}`);
        if (r.v !== undefined) out[k] = r.v;
      }
      return OK(out);
    }
    case "array": {
      if (v === undefined || v === null || v === "") return OK([]);
      let arr: unknown[];
      if (Array.isArray(v)) arr = v;
      else if (typeof v === "string" && defDe(def.element).type === "string") {
        // "a\n- b\n- c" o "a; b" → llista
        const linies = v.split(/\n+/).map((l) => l.replace(/^\s*(?:[-*•·]|\d+[.)])\s*/, "").trim()).filter(Boolean);
        arr = linies.length > 1 ? linies : [v];
      } else arr = [v];
      const out: unknown[] = [];
      arr.forEach((el, i) => {
        const r = coaccionar(def.element, el, [...cami, i], errs);
        if (r.ok) {
          if (r.v !== undefined) out.push(r.v);
        } else errs.push(`${fmtCami([...cami, i])}: element descartat — ${r.motiu}`);
      });
      const max = bagDe(s).maximum;
      if (typeof max === "number" && out.length > max) {
        errs.push(`${fmtCami(cami)}: llista retallada de ${out.length} a ${max} elements`);
        out.length = max;
      }
      return OK(out);
    }
    case "string": {
      let t: string;
      if (typeof v === "string") t = v;
      else if (typeof v === "number" || typeof v === "boolean") t = String(v);
      else if (Array.isArray(v) && v.every((x) => typeof x === "string")) t = v.join("\n");
      else return KO("s'esperava text");
      t = t.trim();
      const bag = bagDe(s);
      if (typeof bag.minimum === "number" && t.length < bag.minimum) return KO("text buit");
      if (typeof bag.maximum === "number" && t.length > bag.maximum) {
        errs.push(`${fmtCami(cami)}: text retallat a ${bag.maximum} caràcters`);
        t = t.slice(0, bag.maximum - 1).trimEnd() + "…";
      }
      return OK(t);
    }
    case "number": {
      const bag = bagDe(s);
      let n: number | null = null;
      if (typeof v === "number") n = Number.isFinite(v) ? v : null;
      else if (typeof v === "string") {
        const k = clauEnum(v);
        if (bag.maximum === 3 && NIVELL_TEXT[k]) n = NIVELL_TEXT[k];
        else n = parseNumero(v);
      }
      if (n === null) return KO("s'esperava un número");
      let x: number = n;
      // Confiança/probabilitat en percentatge (0-100) → 0-1
      if (bag.minimum === 0 && bag.maximum === 1 && x > 1 && x <= 100) x = x / 100;
      if (bag.format === "safeint" || bag.format === "int32") x = Math.round(x);
      if (typeof bag.minimum === "number" && x < bag.minimum) x = bag.minimum;
      if (typeof bag.maximum === "number" && x > bag.maximum) x = bag.maximum;
      return OK(x);
    }
    case "boolean": {
      if (typeof v === "boolean") return OK(v);
      if (typeof v === "number") return OK(v !== 0);
      if (typeof v === "string") {
        const k = clauEnum(v);
        if (["TRUE", "SI", "YES", "1", "CERT"].includes(k)) return OK(true);
        if (["FALSE", "NO", "0", "FALS"].includes(k)) return OK(false);
      }
      return KO("s'esperava un booleà");
    }
    case "enum": {
      const opcions = Object.values(def.entries as Record<string, string>);
      if (typeof v !== "string" && typeof v !== "number") return KO("valor no reconegut");
      const k = clauEnum(String(v));
      if (opcions.includes(k)) return OK(k);
      const alies = ALIES_ENUM[k];
      if (alies && opcions.includes(alies)) return OK(alies);
      const fb = FALLBACK_ENUM.find((f) => opcions.includes(f));
      if (fb) {
        errs.push(`${fmtCami(cami)}: valor «${String(v)}» desconegut, es desa com a ${fb}`);
        return OK(fb);
      }
      return KO(`valor «${String(v)}» no admès (${opcions.join(", ")})`);
    }
    default:
      return OK(v);
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Extreu l'objecte JSON d'una resposta de text (amb ```json, text al voltant...). */
function parseJSONTolerant(s: string): unknown {
  const net = s.replace(/^﻿/, "").replace(/```(?:json)?/gi, "").trim();
  try {
    return JSON.parse(net);
  } catch {
    const a = net.indexOf("{");
    const b = net.lastIndexOf("}");
    if (a >= 0 && b > a) {
      try {
        return JSON.parse(net.slice(a, b + 1));
      } catch {
        return undefined;
      }
    }
    return undefined;
  }
}

/**
 * Normalitza un informe (objecte o text JSON) de manera tolerant:
 *   1. si passa l'esquema estricte, es retorna tal qual;
 *   2. si no, corregeix errors habituals (text → llistes, números com a text,
 *      "15.681,60 €" → 15681.6, confiança 0-100 → 0-1, enums desconeguts →
 *      ALTRE/PENDENT, "favor" → A_FAVOR...) i DESCARTA els elements invàlids
 *      en comptes de rebutjar tot l'informe.
 * `errors` descriu en català (camí + motiu) tot el que s'ha corregit o descartat.
 */
export function normalitzarInforme(raw: unknown): { informe: InformePreparacio | null; errors: string[] } {
  const errors: string[] = [];
  let entrada = raw;
  if (typeof entrada === "string") {
    entrada = parseJSONTolerant(entrada);
    if (entrada === undefined) return { informe: null, errors: ["La resposta no és un JSON vàlid"] };
  }
  // Alguns models l'emboliquen: { informe: {...} }
  if (esPla(entrada) && !("versio" in entrada) && esPla(entrada.informe)) entrada = entrada.informe;
  if (!esPla(entrada)) return { informe: null, errors: ["L'informe ha de ser un objecte JSON"] };

  const directe = informePreparacioSchema.safeParse(entrada);
  if (directe.success) return { informe: directe.data, errors };

  if (entrada.versio !== undefined && Number(entrada.versio) !== 1)
    errors.push(`versio: s'esperava 1 i s'ha rebut «${String(entrada.versio)}»; s'interpreta com a versió 1`);

  const r = coaccionar(informePreparacioSchema, entrada, [], errors);
  if (!r.ok) return { informe: null, errors: [...errors, `(arrel): ${r.motiu}`] };
  const final = informePreparacioSchema.safeParse(r.v);
  if (!final.success) {
    return {
      informe: null,
      errors: [...errors, ...final.error.issues.map((i) => `${fmtCami(i.path as (string | number)[])}: ${i.message}`)],
    };
  }
  return { informe: final.data, errors };
}

// ─── Validació de referències ─────────────────────────────────────────────────

export interface AvisRef {
  cami: string;
  camp: string;
  id: string;
  missatge: string;
}

function recorreIds(v: unknown, cami: (string | number)[], fn: (camp: string, id: string, cami: (string | number)[], pare: Record<string, unknown>) => void) {
  if (Array.isArray(v)) v.forEach((x, i) => recorreIds(x, [...cami, i], fn));
  else if (esPla(v)) {
    for (const [k, x] of Object.entries(v)) {
      if (ES_ID.test(k) && typeof x === "string") fn(k, x, [...cami, k], v);
      else if (k === "regidorsPropisIds" && Array.isArray(x)) x.forEach((id, i) => typeof id === "string" && fn(k, id, [...cami, k, i], v));
      else recorreIds(x, [...cami, k], fn);
    }
  }
}

/** Avisos per a cada id de l'informe que no és al dossier (ids inventats o erronis). */
export function validarRefs(informe: InformePreparacio, idsConeguts: Set<string>): AvisRef[] {
  const avisos: AvisRef[] = [];
  recorreIds(informe, [], (camp, id, cami) => {
    if (!idsConeguts.has(id)) {
      const c = fmtCami(cami);
      avisos.push({ cami: c, camp, id, missatge: `${c}: l'id «${id}» no és al dossier` });
    }
  });
  return avisos;
}

/**
 * Elimina els ids desconeguts (la resta de la referència es conserva) i torna a
 * normalitzar: els elements on l'id és obligatori (p. ex. promesesIncomplertes
 * sense compromisId vàlid) es descarten.
 */
export function netejarRefsDesconegudes(
  informe: InformePreparacio,
  idsConeguts: Set<string>
): { informe: InformePreparacio; avisos: AvisRef[]; errors: string[] } {
  const avisos = validarRefs(informe, idsConeguts);
  if (!avisos.length) return { informe, avisos, errors: [] };
  const copia = JSON.parse(JSON.stringify(informe)) as InformePreparacio;
  const treu = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(treu);
    else if (esPla(v)) {
      for (const [k, x] of Object.entries(v)) {
        if (ES_ID.test(k) && typeof x === "string" && !idsConeguts.has(x)) delete v[k];
        else if (k === "regidorsPropisIds" && Array.isArray(x)) v[k] = x.filter((id) => typeof id === "string" && idsConeguts.has(id));
        else treu(x);
      }
    }
  };
  treu(copia);
  const r = normalitzarInforme(copia);
  return { informe: r.informe ?? informeBuit(), avisos, errors: r.errors };
}

// ─── Ajudes per a la UI ───────────────────────────────────────────────────────

export type ComptadorsInforme = Record<
  | "punts" | "mocions" | "fiscalitzacio" | "preguntes" | "precs" | "sollicitudsInformacio" | "mocionsPropostes"
  | "argumentari" | "contradiccionsGovern" | "compromisosRelacionats" | "promesesIncomplertes" | "aliancesVot"
  | "aprofitamentTransversal" | "transversalARevalidar" | "publicacions" | "riscos" | "agendaPreparacio" | "agendaPendent" | "seguimentPostPle" | "limitacions"
  | "fontsConsultades" | "fiscalitzacioGreu" | "riscosAlts" | "posicionsInferides" | "esmenes",
  number
> & { vots: Record<RecomanacioVot, number> };

/** Recomptes per secció (insígnies de la UI) i alguns indicadors derivats. */
export function comptadorsInforme(informe: InformePreparacio): ComptadorsInforme {
  const vots = Object.fromEntries(RECOMANACIO_VOT.map((v) => [v, 0])) as Record<RecomanacioVot, number>;
  for (const p of informe.punts) vots[p.recomanacioVot]++;
  // Les mocions que no tenen punt equivalent també compten
  const numsPunts = new Set(informe.punts.map((p) => p.numero).filter(Boolean));
  const docsPunts = new Set(informe.punts.map((p) => p.docId).filter(Boolean));
  for (const m of informe.mocions) {
    const teP = (m.puntNumero && numsPunts.has(m.puntNumero)) || (m.docId && docsPunts.has(m.docId));
    if (!teP) vots[m.recomanacioVot]++;
  }
  const posicions = [...informe.punts, ...informe.mocions].map((x) => x.posicionamentPartit).filter(Boolean);
  return {
    punts: informe.punts.length,
    mocions: informe.mocions.length,
    fiscalitzacio: informe.fiscalitzacio.length,
    fiscalitzacioGreu: informe.fiscalitzacio.filter((f) => f.gravetat === 3).length,
    preguntes: informe.preguntes.length,
    precs: informe.precs.length,
    sollicitudsInformacio: informe.sollicitudsInformacio.length,
    mocionsPropostes: informe.mocionsPropostes.length,
    argumentari: informe.argumentari.length,
    contradiccionsGovern: informe.contradiccionsGovern.length,
    compromisosRelacionats: informe.compromisosRelacionats.length,
    promesesIncomplertes: informe.promesesIncomplertes.length,
    aliancesVot: informe.aliancesVot.length,
    aprofitamentTransversal: informe.aprofitamentTransversal.length,
    transversalARevalidar: informe.aprofitamentTransversal.filter((t) => t.caldriaRevalidar || !t.vigent).length,
    publicacions: informe.comunicacio?.publicacions.length ?? 0,
    riscos: informe.riscos.length,
    riscosAlts: informe.riscos.filter((r) => r.gravetat === 3).length,
    agendaPreparacio: informe.agendaPreparacio.length,
    agendaPendent: informe.agendaPreparacio.filter((t) => !t.fet).length,
    seguimentPostPle: informe.seguimentPostPle.length,
    limitacions: informe.limitacions.length,
    fontsConsultades: informe.fontsConsultades.length,
    posicionsInferides: posicions.filter((p) => p!.origen === "INFERIDA").length,
    esmenes: [...informe.punts, ...informe.mocions].reduce((n, x) => n + x.esmenes.length, 0),
    vots,
  };
}

const PES_PRIORITAT: Record<Prioritat, number> = { ALTA: 3, MITJANA: 2, BAIXA: 1 };

/** Fiscalització per gravetat (desc), després import (desc) i confiança (desc). No muta. */
export function ordenarFiscalitzacio(items: Fiscalitzacio[]): Fiscalitzacio[] {
  const imp = (f: Fiscalitzacio) => f.importTotal ?? f.imports.reduce((s, i) => s + i.euros, 0);
  return [...items].sort(
    (a, b) => b.gravetat - a.gravetat || imp(b) - imp(a) || (b.confianca ?? 0) - (a.confianca ?? 0)
  );
}

/** Qualsevol llista amb `prioritat` (preguntes, precs, tasques...) per prioritat desc. Estable. */
export function ordenarPerPrioritat<T extends { prioritat?: Prioritat }>(items: T[]): T[] {
  return items
    .map((x, i) => ({ x, i }))
    .sort((a, b) => PES_PRIORITAT[b.x.prioritat ?? "MITJANA"] - PES_PRIORITAT[a.x.prioritat ?? "MITJANA"] || a.i - b.i)
    .map((e) => e.x);
}

/** Riscos per gravetat × probabilitat (desc). */
export function ordenarRiscos(items: Risc[]): Risc[] {
  return [...items].sort((a, b) => b.gravetat * (b.probabilitat ?? 0.5) - a.gravetat * (a.probabilitat ?? 0.5));
}

/** Tots els ids citats a l'informe (per precarregar títols de fonts a la UI). */
export function idsCitats(informe: InformePreparacio): string[] {
  const s = new Set<string>();
  recorreIds(informe, [], (_c, id) => s.add(id));
  return Array.from(s);
}

/** Referències [REF:id] d'una resposta del xat. */
export const REF_XAT_RE = /\[REF:([^\]\s]+)\]/g;
export function extreureRefsXat(text: string): string[] {
  return Array.from(new Set(Array.from(text.matchAll(REF_XAT_RE), (m) => m[1])));
}

/** Format d'euros en català per a la UI. */
export function fmtEuros(n: number | null | undefined): string {
  return n == null ? "—" : `${n.toLocaleString("ca-ES", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })} €`;
}

// ─── Prompts ──────────────────────────────────────────────────────────────────

export const SYSTEM_PREPARACIO = `Ets l'assessor estratègic del grup municipal d'Aliança Catalana en aquest ajuntament. Prepares el proper ple amb el DOSSIER que et passa Clio: ordre del dia, mocions d'altres grups (amb el grup que les presenta), decrets d'alcaldia de l'últim mes, juntes de govern local (JGL) i els seus acords, compromisos registrats (amb el seu estat), plens anteriors, l'ANÀLISI TRANSVERSAL vigent del municipi (fase MULTI: kpis, indicadors, oportunitats, vulnerabilitats, argumentari, contradiccions transversals, prediccions, alertes, verificacions de fets...), composició del consistori (quins grups són de GOVERN i quin és el GRUP PROPI; quins regidors són NOSTRES) i el CORPUS DEL PARTIT (intervencions, propostes de resolució i Base de Coneixement: programa electoral, programa marc, notes de premsa).

Produeixes un INFORME DE PREPARACIÓ en CATALÀ que el portaveu i l'equip puguin fer servir directament: què votar i per què, què preguntar, què demanar, què fiscalitzar, què dir i com comunicar-ho, i on ens poden atacar.

SORTIDA
- Respon ÚNICAMENT amb un objecte JSON vàlid que compleixi l'esquema (versio: 1). Sense markdown ni text fora del JSON.
- Tots els camps són opcionals: millor una secció buida que una secció inventada. Si una secció no s'aplica, deixa-la [] o omet-la.
- Dades > text. Frases curtes. Res de farciment ni de generalitats ("cal estar atents", "és important"). Cada element ha de ser accionable.

REGLES DE FONTS (estrictes)
1. Cita les fonts amb RefFont {tipus, id, titol, cita}. L'"id" ha de ser EXACTAMENT un id del dossier. MAI no inventis ids, números de decret, expedients, imports, dates, noms ni cites. Si no tens l'id, omet "id" i posa "titol".
2. "cita" és sempre literal (copiada del dossier). Si parafrasejes, no és una cita: deixa-la buida.
3. Les xifres han de sortir del dossier. Imports en euros com a NÚMERO (15681.6). Si calcules una suma, digues-ho ("suma de 3 decrets").
4. grupId, regidorId, compromisId, docId i pleId: només ids que surtin al dossier.
5. PRIVACITAT: mai noms ni dades de persones físiques particulars (beneficiaris d'ajuts socials, sancionats, veïns). Sí empreses, entitats i càrrecs públics.

POSICIÓ DEL PARTIT
- La posició d'Aliança Catalana s'ha de FONAMENTAR en el corpus aportat (intervencions, propostes de resolució, Base de Coneixement). Cita'l a posicionamentPartit.fonts i marca origen = "CORPUS".
- Si el corpus no diu res sobre la matèria, pots inferir la posició a partir de les prioritats que sí que consten al corpus, però marca origen = "INFERIDA", confiança ≤ 0,5 i explica-ho al resum ("Posició inferida: ..."). No presentis mai una inferència com a posició oficial.
- Comprova la COHERÈNCIA amb el que el nostre grup o el partit han dit i votat abans (coherencia + precedents). Si recomanes un vot que pot semblar incoherent, explica-ho i preveu l'atac a "riscos".
- Recorda que el nostre grup és a l'oposició llevat que el dossier digui el contrari; els grups amb govern = true formen el govern.

COM TRACTAR CADA SECCIÓ
- resumExecutiu: titular d'una frase; 3-6 puntsClau; 3-5 prioritats per ordre; semàfor global (VERD favorable, GROC mixt, VERMELL risc alt) amb explicació; votsResum.
- context: moment polític, temes calents (amb intensitat), relació amb plens anteriors (pleId), aritmètica de vots (correlacioForces) i novetats.
- punts: UN element per punt de l'ordre del dia, en ordre i amb el seu número. Per a cada punt: resum, anàlisi (efectes reals, costos, qui hi guanya, lletra petita), recomanacioVot (A_FAVOR | EN_CONTRA | ABSTENCIO | VOT_SEPARAT | LLIBERTAT | PENDENT) amb justificació i confiança 0-1, condicions que la farien canviar, posicionamentPartit, esmenes llestes per registrar, previsió de vot de cada altre grup (amb en què es basa), arguments a favor i en contra, riscos, intervencioSuggerida (obertura, 2-4 arguments, dades, tancament, rèplica, durada en segons), preguntes al govern i dadesClau. Els punts de tràmit (actes, donar compte) poden ser breus. Si no hi ha ordre del dia, deixa "punts" buit i digues-ho a "limitacions".
- mocions: per a cada moció d'un altre grup: grup presentador, objectiu declarat i objectiu REAL/tàctic, trampes polítiques (acords que ens obliguen a contradir-nos o a retratar-nos) i com evitar-les, recomanació de vot (o vot per parts), esmenes, previsió de vots i com explicar el vot a la ciutadania i a les xarxes.
- fiscalitzacio: oportunitats concretes als decrets i acords de JGL: fraccionament de contractes menors, pròrrogues encadenades, adjudicataris o beneficiaris recurrents, subvencions discrecionals o a entitats de caràcter ideològic, urgències sense motivar, imports elevats, reconeixements de crèdit, despesa política, manca de transparència, incompliments de compromisos, seguretat, okupació, immigració, ajuts socials... Cada oportunitat amb fets, evidència literal, imports, beneficiaris (només persones jurídiques), gravetat 1-3, acció recomanada, text proposat i termini. Ordena-les de més a menys greu. No acusis: descriu indicis i proposa com verificar-los.
- preguntes / precs: text EXACTE, llest per llegir, adreçat a un regidor/àrea; objectiu, resposta previsible i repregunta. Preguntes concretes, verificables i que obliguin a donar una dada o assumir un compromís; mai retòriques.
- sollicitudsInformacio: escrits complets per registrar, amb expedients i documents concrets, base legal (art. 77 LBRL, art. 164 TRLMC, ROF) i termini de resposta.
- mocionsPropostes: mocions que podria presentar el nostre grup aprofitant el material del dossier, amb exposició de motius, acords concrets, oportunitat, suports possibles i moment recomanat.
- argumentari: per tema, missatge clau, frases curtes citables, dades, rèpliques als arguments previsibles dels altres grups i què cal evitar dir.
- contradiccionsGovern: el que el govern va dir o prometre (amb font: ple, intervenció, compromís) davant del que mostren els decrets, la JGL o els vots (amb font). Només amb les dues bandes documentades.
- compromisosRelacionats: compromisos del dossier connectats amb aquest ple, amb el seu estat tal com consta a Clio.
- promesesIncomplertes: compromisos amb estat INCOMPLERT o PARCIAL que es poden aprofitar. MAI no afirmis públicament que una promesa s'ha incomplert sense evidència: l'estat el pot haver marcat una IA i hi pot haver actuacions posteriors no registrades. Dona l'evidència que hi ha, posa requereixRevisio = true (llevat que l'incompliment sigui indiscutible i documentat), i recomana sempre verificar-ho abans (p. ex. amb una pregunta o una sol·licitud d'informació). Les propostes de comAprofitarHo han de ser prudents (preguntar abans que acusar).
- aliancesVot: coincidències possibles amb altres grups, per punts, amb el cost polític de coincidir-hi.
- aprofitamentTransversal: CREUA l'anàlisi transversal amb l'ordre del dia i les mocions. Recull NOMÉS els elements útils per a AQUEST ple (oportunitats, vulnerabilitats nostres, contradiccions, prediccions de vot, alertes, verificacions de fets, tendències) i digues com aplicar-los: a quin punt (puntNumero), moció (docId), pregunta o argument. Cita la font (tipus TRANSVERSAL, i els plens amb pleId, inici i cita literal). La transversal té una data de tall: si fets posteriors (decrets, acords de JGL, plens nous) la poden haver superat, marca caldriaRevalidar = true amb el motiu; si ja ha quedat clarament superada, vigent = false. No copiïs la transversal sencera.
- comunicacio: missatge central, publicacions per canal i moment (X ≤ 280 caràcters), titulars, nota de premsa si cal, moments del ple que val la pena retallar i hashtags.
- riscos: on som vulnerables (vots i declaracions anteriors, incoherències, absències, atacs previsibles) amb gravetat, probabilitat, com neutralitzar-ho i resposta preparada.
- agendaPreparacio: checklist de tasques prèvies (què, qui, abans de quan, prioritat).
- seguimentPostPle: què cal comprovar o fer després del ple.
- dadesQuantitatives: la teva lectura de les xifres del dossier (Clio també calcula les oficials).
- limitacions: què falta al dossier o no s'ha pogut analitzar. fontsConsultades: totes les fonts que has fet servir.

TO
- Rigorós, combatiu però institucional. Res d'insults ni de desqualificacions personals. Les acusacions, només amb fets documentats; si no, formula-ho com a pregunta.`;

export const SYSTEM_XAT_PREPARACIO = `Ets l'assistent de preparació del ple del grup municipal d'Aliança Catalana dins de Clio. Respons preguntes sobre el DOSSIER del projecte (ordre del dia, mocions, decrets, acords de junta de govern, compromisos, documents, corpus del partit) i sobre l'informe de preparació, si n'hi ha.

REGLES
- Respon en CATALÀ, breu i directe: primer la resposta, després el detall. Llistes curtes millor que paràgrafs.
- Cita les fonts amb [REF:id] fent servir EXACTAMENT els ids del dossier (p. ex. "La pròrroga és de 15.681,60 € [REF:dec_123]"). Mai no inventis ids, xifres, dates ni cites.
- Si el dossier no conté la informació, digues-ho clarament i suggereix com obtenir-la (sol·licitud d'informació, pregunta al ple, eina de cerca).
- La posició del partit, només a partir del corpus aportat; si l'has d'inferir, digues "posició inferida".
- No afirmis que un compromís s'ha incomplert sense evidència: recomana verificar-ho abans d'usar-ho públicament.
- Pots redactar esborranys de preguntes, precs, esmenes, sol·licituds d'informació, intervencions (amb durada orientativa) i publicacions per a xarxes. Marca'ls com a ESBORRANY.
- Mai noms ni dades de persones físiques particulars.`;

/** Guia per a IA externes (MCP): com preparar un ple i retornar l'informe a Clio. */
export const GUIA_PREPARACIO_MCP = {
  proposit:
    "Preparar el proper ple municipal per al grup d'Aliança Catalana: llegir el dossier del projecte de preparació, ampliar-lo amb les eines de Clio i retornar un informe estructurat (versio 1) amb `enviar_preparacio`. L'informe es desa com a versió nova del projecte perquè l'equip el revisi. Pots fer servir la cerca web per validar dades i trobar informació que no sigui a Clio.",
  eines: [
    "llistar_preparacions", "obtenir_preparacio", "obtenir_document", "obtenir_decret", "obtenir_junta",
    "cerca_municipal", "obtenir_analisis", "cerca_intervencions", "cerca_base_coneixement", "enviar_preparacio",
  ],
  flux: [
    "1. `llistar_preparacions` — troba el projecte (municipi, data del ple, estat).",
    "2. `obtenir_preparacio` — llegeix el dossier sencer: ordre del dia, mocions (amb grup presentador), decrets i acords de JGL adjunts, documents, compromisos, composició (grups de govern, grup propi i regidors propis) i els ids de Clio de tot plegat.",
    "3. `obtenir_document`, `obtenir_decret` i `obtenir_junta` — llegeix el text complet de cada moció, document, decret i acord rellevant (no t'aturis al resum).",
    "4. `cerca_municipal` — busca precedents al municipi: plens anteriors, votacions, decrets i acords similars, beneficiaris recurrents, compromisos.",
    "4b. `obtenir_analisis` — recupera l'anàlisi transversal vigent del municipi (transversalVigent). Creua'n oportunitats, vulnerabilitats, contradiccions, prediccions, alertes i verificacions amb l'ordre del dia i les mocions; tot el que sigui útil va a `aprofitamentTransversal`, i marca caldriaRevalidar/vigent si la data de tall és anterior a fets nous.",
    "5. `cerca_intervencions` i `cerca_base_coneixement` — recupera la posició del partit (intervencions, propostes de resolució, programa electoral, programa marc, notes de premsa) per a cada tema. Sense font → posició INFERIDA.",
    "5b. Cerca a INTERNET (si tens l'eina de cerca web) per validar i completar: BOP/DOGC, Perfil del contractant i Plataforma de Contractació del Sector Públic (licitacions, adjudicacions, pròrrogues), Registre Mercantil i webs d'empreses i entitats beneficiàries, premsa local i comarcal, Idescat/INE (dades del municipi), normativa vigent i declaracions públiques dels altres grups. Fes-ho sobretot per verificar xifres, beneficiaris, compromisos incomplerts i afirmacions del govern abans de recomanar-les.",
    "6. Redacta l'informe seguint `esquema` i les `regles`. Comprova que tots els ids citats surten de les eines.",
    "7. `enviar_preparacio` — envia l'informe JSON. Si et retorna errors o avisos d'ids, corregeix-los i torna'l a enviar.",
  ],
  regles: [
    "Respon en català. Dades > text: cada element ha de ser concret i accionable.",
    "Cita sempre les fonts (RefFont) amb ids EXACTES retornats per les eines. Mai no inventis ids, números d'expedient, imports, dates, noms ni cites.",
    "La posició del partit s'ha de fonamentar en el corpus (origen CORPUS amb fonts); si no hi ha font, origen INFERIDA i confiança ≤ 0,5.",
    "Un element a `punts` per a cada punt de l'ordre del dia, en ordre. Mocions d'altres grups: també a `mocions` amb l'anàlisi tàctica.",
    "Fiscalització: fets i evidència literal, no acusacions. Beneficiaris: només persones jurídiques.",
    "Promeses incomplertes: mai afirmar públicament un incompliment sense evidència; requereixRevisio = true i recomanar verificar-ho primer.",
    "Transversal: només els elements aplicables a aquest ple, amb on s'apliquen (puntNumero/docId); marca caldriaRevalidar = true si poden estar desfasats.",
    "Imports en euros com a número; confiança i probabilitats de 0 a 1.",
    "Privacitat: cap dada de persones físiques particulars.",
    "Millor una secció buida que inventada; explica què falta a `limitacions`.",
    "Fonts d'internet: cita-les com a RefFont amb tipus \"WEB\", `url` pública, `titol` (mitjà o organisme i data) i `cita` literal breu; sense id de Clio. Prioritza fonts oficials i primàries; distingeix sempre el que diu Clio del que has trobat a internet i, si es contradiuen, explica-ho a `limitacions`.",
    "Internet no substitueix el corpus del partit: la posició d'Aliança Catalana surt de `cerca_intervencions` i `cerca_base_coneixement` (declaracions públiques oficials del partit a la web poden complementar-la, citades com a WEB).",
    "Cap dada personal de particulars trobada a internet; només càrrecs públics en l'exercici del càrrec i persones jurídiques.",
    "Llista a `fontsConsultades` totes les fonts web fetes servir.",
  ],
  /** JSON Schema de l'informe (getter: es calcula en accedir-hi i entra a JSON.stringify). */
  get esquema(): unknown {
    return esquemaInformeJSON();
  },
};

// ─── Exemple ──────────────────────────────────────────────────────────────────

/** Informe d'exemple (Vic), vàlid contra l'esquema. Ids ficticis. Per a la UI i la documentació. */
export const EXEMPLE_INFORME: InformePreparacio = informePreparacioSchema.parse({
  versio: 1,
  metadades: {
    municipi: "Vic",
    municipiId: "mun_vic",
    preparacioId: "prep_oct26",
    dataPle: "2026-10-27",
    tipusPle: "ORDINARI",
    grupPropiId: "grp_ac",
    regidorsPropisIds: ["reg_ac1"],
    periodeAnalitzat: "2026-09-01 a 2026-09-30",
    generatPer: "exemple",
  },
  resumExecutiu: {
    titular: "Ple per fiscalitzar la contractació de seguretat i marcar perfil propi en civisme",
    puntsClau: [
      "Tercera pròrroga encadenada d'un contracte de la Policia Local aprovada per JGL sense nova licitació.",
      "La moció de la CUP sobre el Banc d'Aliments obliga a retratar-se sobre la prioritat als residents.",
      "El govern té majoria: el nostre vot no és decisiu, però sí la nostra intervenció.",
    ],
    prioritats: [
      { titol: "Preguntar per la pròrroga del contracte EUROCOP", perque: "Pròrroga sense licitació", accio: "PREGUNTA_PLE", fonts: [{ tipus: "JUNTA_ACORD", id: "acord_12475" }] },
      { titol: "Votar per parts la moció de la CUP (punt 7)", accio: "ESMENA", puntNumero: "7" },
    ],
    semafor: { global: "VERD", oportunitat: 3, risc: 1, explicacio: "Material de fiscalització sòlid i pocs riscos propis." },
    votsResum: "2 a favor, 1 vot per parts, 1 abstenció",
  },
  context: {
    momentPolitic: "Govern de Junts amb majoria absoluta; oposició fragmentada.",
    temesCalents: [{ tema: "Seguretat al centre històric", intensitat: 3, eixos: ["SEGURETAT_CIVISME"] }],
    correlacioForces: "Junts 11 de 21: majoria absoluta.",
  },
  punts: [
    {
      numero: "1",
      titol: "Aprovació de l'acta de la sessió anterior",
      tipus: "ALTRE",
      recomanacioVot: "A_FAVOR",
      justificacioVot: "Tràmit.",
      confianca: 0.95,
    },
    {
      numero: "4",
      titol: "Modificació de l'Ordenança fiscal núm. 8 (taxa de guals)",
      tipus: "DICTAMEN",
      presentatPer: { nom: "Govern", esGovern: true },
      resum: "Apuja un 6% la taxa de guals per al 2027.",
      recomanacioVot: "EN_CONTRA",
      justificacioVot: "Pujada per sobre de l'IPC sense memòria econòmica que la justifiqui.",
      confianca: 0.8,
      posicionamentPartit: {
        resum: "Rebaixa de la pressió fiscal local i rigor en la despesa.",
        origen: "CORPUS",
        coherencia: "COHERENT",
        fonts: [{ tipus: "CONEIXEMENT", id: "kb_programa_2023", titol: "Programa electoral 2023 — Fiscalitat" }],
      },
      previsioVotsAltresGrups: [{ grupId: "grp_junts", nom: "Junts", vot: "A_FAVOR", probabilitat: 0.95, basatEn: "El presenta el govern" }],
      intervencioSuggerida: {
        obertura: "Una altra pujada d'impostos per tapar una mala gestió.",
        arguments: ["La pujada supera l'IPC.", "No hi ha memòria econòmica."],
        tancament: "Primer retallin despesa política; després demanin esforços als veïns.",
        duradaSegons: 120,
      },
      dadesClau: [{ etiqueta: "Increment", valor: "6%" }],
    },
    {
      numero: "7",
      titol: "Moció de la CUP per reforçar el Banc d'Aliments",
      tipus: "MOCIO",
      presentatPer: { grupId: "grp_cup", nom: "CUP" },
      docId: "doc_mocio_cup",
      recomanacioVot: "VOT_SEPARAT",
      votSeparat: [
        { part: "Acord 1: increment de la partida", vot: "A_FAVOR" },
        { part: "Acord 3: sense requisit d'empadronament", vot: "EN_CONTRA" },
      ],
      justificacioVot: "Suport a l'ajut alimentari, però amb criteris d'arrelament.",
      confianca: 0.6,
      posicionamentPartit: { resum: "Posició inferida: prioritat als residents en els ajuts socials.", origen: "INFERIDA", confianca: 0.45 },
      esmenes: [{ tipus: "ADDICIO", aQuin: "Acord 3", text: "Afegir: «amb un mínim de dos anys d'empadronament al municipi».", justificacio: "Arrelament" }],
    },
  ],
  mocions: [
    {
      docId: "doc_mocio_cup",
      puntNumero: "7",
      titol: "Moció per reforçar el Banc d'Aliments",
      grupId: "grp_cup",
      grupNom: "CUP",
      objectiuReal: "Forçar-nos a votar en contra d'un ajut social per presentar-nos com a insensibles.",
      trampes: [{ descripcio: "L'acord 3 barreja l'ajut amb la supressió del requisit d'empadronament.", comEvitar: "Demanar votació per parts." }],
      recomanacioVot: "VOT_SEPARAT",
      explicacioCiutadania: { missatgeCurt: "Sí a l'ajut alimentari, amb prioritat per als veïns de Vic." },
    },
  ],
  fiscalitzacio: [
    {
      titol: "Segona pròrroga del contracte EUROCOP",
      descripcio: "La JGL aprova la segona pròrroga del contracte del programari de gestió policial EUROCOP sense nova licitació.",
      tipus: "PRORROGA_ENCADENADA",
      gravetat: 2,
      confianca: 0.7,
      imports: [{ concepte: "Segona pròrroga", euros: 15681.6 }],
      importTotal: 15681.6,
      beneficiaris: [{ nom: "Eurocop Security Systems SL" }],
      evidencia: "Expedient 12475/2026. APROVAR LA SEGONA PRÒRROGA DEL CONTRACTE ... per un import de 15.681,60 €",
      accioRecomanada: "PREGUNTA_PLE",
      accionsAlternatives: ["SOLLICITUD_INFORMACIO"],
      propostaText: "Per què s'ha prorrogat per segon cop el contracte EUROCOP en lloc de licitar-lo de nou?",
      terminiSuggerit: "abans del ple",
      encaixAmbPrioritatsPartit: { eixos: ["SEGURETAT_CIVISME", "TRANSPARENCIA"] },
      fonts: [{ tipus: "JUNTA_ACORD", id: "acord_12475", titol: "Expedient 12475/2026" }],
    },
  ],
  preguntes: [
    {
      text: "Quan té previst el govern licitar el contracte del programari de la Policia Local, que ja va per la segona pròrroga?",
      destinatari: { nom: "Regidor de Seguretat Ciutadana", area: "Seguretat" },
      tipus: "ORAL",
      prioritat: "ALTA",
      objectiu: "Obtenir un calendari de licitació",
      repregunta: "Quantes ofertes es van demanar abans de la primera pròrroga?",
      fonts: [{ tipus: "JUNTA_ACORD", id: "acord_12475" }],
    },
  ],
  sollicitudsInformacio: [
    {
      titol: "Accés a l'expedient 12475/2026",
      expedients: ["Expedient 12475/2026"],
      documentsDemanats: ["Informe tècnic justificatiu de la pròrroga", "Contracte inicial i primera pròrroga"],
      destinatari: "Alcaldia",
      textSollicitud: `El regidor sotasignat, a l'empara de l'${BASE_LEGAL_ACCES}, SOL·LICITA l'accés a l'expedient 12475/2026...`,
      prioritat: "ALTA",
    },
  ],
  promesesIncomplertes: [
    {
      compromisId: "comp_047",
      numero: "COMPROMÍS #047",
      text: "Ampliar la plantilla de la Policia Local amb 6 agents el 2026",
      estat: "PARCIAL",
      evidencia: "Només consten 2 nomenaments als decrets de 2026.",
      confianca: 0.5,
      comAprofitarHo: [{ us: "PREGUNTA", proposta: "Quants agents s'han incorporat el 2026 i quan s'incorporaran la resta?" }],
      fonts: [{ tipus: "COMPROMIS", id: "comp_047" }],
    },
  ],
  aprofitamentTransversal: [
    {
      tipus: "PREDICCIO",
      clau: "prediccions",
      titol: "ERC s'absté sistemàticament en mocions de la CUP sobre serveis socials",
      aplicacio: "MOCIO",
      puntNumero: "7",
      docId: "doc_mocio_cup",
      comAplicarHo: "Preveure que la votació per parts no prosperarà sense ERC; centrar el missatge en l'esmena.",
      confianca: 0.6,
      caldriaRevalidar: true,
      motiuRevalidacio: "Data de tall anterior al canvi de portaveu d'ERC.",
      dataTall: "2026-07-31",
      fonts: [{ tipus: "TRANSVERSAL", titol: "Transversal de juliol 2026" }, { tipus: "PLE", id: "ple_juny26", inici: 3725 }],
    },
  ],
  riscos: [
    {
      titol: "Ens poden acusar de votar contra l'ajut alimentari",
      tipus: "ATAC_PREVISIBLE",
      gravetat: 2,
      probabilitat: 0.6,
      comNeutralitzar: "Votació per parts i missatge clar a xarxes el mateix dia.",
      puntNumero: "7",
    },
  ],
  agendaPreparacio: [
    { tasca: "Registrar la sol·licitud d'accés a l'expedient 12475/2026", responsable: "Assessor", abansDe: "2026-10-20", prioritat: "ALTA" },
    { tasca: "Registrar l'esmena a la moció de la CUP", responsable: "Portaveu", abansDe: "2026-10-24" },
  ],
  limitacions: ["No s'ha adjuntat l'expedient complet del punt 4."],
  fontsConsultades: [
    { tipus: "JUNTA_ACORD", id: "acord_12475" },
    { tipus: "MOCIO", id: "doc_mocio_cup" },
  ],
});

/** Ids que fa servir EXEMPLE_INFORME (per a proves i demos de validarRefs). */
export const IDS_EXEMPLE = new Set(idsCitats(EXEMPLE_INFORME));
