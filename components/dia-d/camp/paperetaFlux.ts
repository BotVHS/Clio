/**
 * Assistent «És vàlida aquesta papereta?» — flux de preguntes sobre el motor de regles de
 * lib/diad-paperetes.ts (PUR). Pregunta només el que cal: salta les preguntes que no
 * apliquen i s'atura quan una resposta ja decideix la qualificació.
 */

import type { FetsPapereta, ResultatQualificacio } from "@/lib/diad-paperetes";
import { qualificaPapereta } from "@/lib/diad-paperetes";
import type { TipusEleccio } from "@/lib/diad-contracte";

export type CampPregunta = keyof FetsPapereta;

export type TipusResposta = "SI_NO" | "NOMBRE" | "SENYAL";

export interface PreguntaFlux {
  camp: CampPregunta;
  pregunta: string;
  ajuda?: string;
  tipus: TipusResposta;
}

export interface ContextPapereta {
  tipusEleccio: TipusEleccio;
  /** Municipals en municipi petit (llista oberta): fins a 100 hab. (2 marques) o fins a 250 (4 marques) */
  llistaOberta: null | "FINS_100" | "FINS_250";
  /** Papereta del Senat (generals) */
  senat: boolean;
}

export type Respostes = Partial<Record<CampPregunta, boolean | number | "CAP" | "NEUTRE" | "RETRET">>;

const PREGUNTES: PreguntaFlux[] = [
  { camp: "teSobre", pregunta: "La papereta anava dins d'un sobre?", tipus: "SI_NO" },
  { camp: "sobreOficial", pregunta: "El sobre és del model oficial d'aquesta elecció?", tipus: "SI_NO" },
  { camp: "sobreAlterat", pregunta: "El sobre té escrits o marques fetes expressament?", tipus: "SI_NO" },
  { camp: "paperetes", pregunta: "Quantes paperetes hi havia dins el sobre?", tipus: "NOMBRE" },
  { camp: "candidaturesDiferents", pregunta: "Les paperetes són de candidatures diferents?", tipus: "SI_NO" },
  { camp: "paperetaOficial", pregunta: "La papereta és oficial (o impresa segons el model aprovat, o CERA homologada)?", tipus: "SI_NO" },
  { camp: "altraEleccioOCircumscripcio", pregunta: "És d'una altra elecció, municipi o circumscripció?", tipus: "SI_NO" },
  { camp: "candidaturaRetirada", pregunta: "És d'una candidatura legalment retirada?", tipus: "SI_NO" },
  { camp: "nomsModificats", pregunta: "Hi ha noms ratllats, afegits o l'ordre alterat?", tipus: "SI_NO" },
  { camp: "llegendes", pregunta: "Hi ha frases o expressions escrites (per davant o per darrere)?", tipus: "SI_NO" },
  { camp: "trencada", pregunta: "Està trencada o esquinçada?", tipus: "SI_NO" },
  { camp: "senyal", pregunta: "Hi ha algun senyal al costat d'un candidat?", ajuda: "Una creu o aspa neutra no anul·la el vot; un senyal de retret o que altera la papereta, sí.", tipus: "SENYAL" },
  { camp: "marques", pregunta: "Quantes marques (creus) hi ha?", tipus: "NOMBRE" },
  { camp: "alteracioAccidental", pregunta: "L'alteració sembla accidental (una taca, un plec, un esquinç mínim)?", tipus: "SI_NO" },
];

function obert(ctx: ContextPapereta): boolean {
  return ctx.senat || (ctx.tipusEleccio === "MUNICIPALS" && ctx.llistaOberta != null);
}

/** La pregunta s'ha de fer amb les respostes actuals? */
function aplica(p: PreguntaFlux, r: Respostes, ctx: ContextPapereta): boolean {
  const ambSobre = r.teSobre !== false;
  const nPaperetes = typeof r.paperetes === "number" ? r.paperetes : 1;
  switch (p.camp) {
    case "sobreOficial":
    case "sobreAlterat":
    case "paperetes":
      return ambSobre;
    case "candidaturesDiferents":
      return ambSobre && nPaperetes >= 2;
    case "paperetaOficial":
    case "altraEleccioOCircumscripcio":
    case "candidaturaRetirada":
    case "llegendes":
    case "trencada":
      return nPaperetes >= 1;
    case "nomsModificats":
    case "senyal":
      return nPaperetes >= 1 && !obert(ctx);
    case "marques":
      return nPaperetes >= 1 && obert(ctx);
    case "alteracioAccidental":
      return r.sobreAlterat === true || r.trencada === true;
    default:
      return true;
  }
}

/** Fets per al motor: el que no s'ha preguntat pren el valor «normal» (que no anul·la). */
export function fetsDe(r: Respostes, ctx: ContextPapereta): FetsPapereta {
  return {
    tipusEleccio: ctx.tipusEleccio,
    senat: ctx.senat,
    poblacio: ctx.tipusEleccio === "MUNICIPALS" && ctx.llistaOberta ? (ctx.llistaOberta === "FINS_100" ? 100 : 250) : null,
    teSobre: r.teSobre !== false,
    sobreOficial: r.sobreOficial === false ? false : true,
    sobreAlterat: r.sobreAlterat === true,
    paperetes: typeof r.paperetes === "number" ? r.paperetes : 1,
    candidaturesDiferents: r.candidaturesDiferents === true,
    paperetaOficial: r.paperetaOficial === false ? false : true,
    altraEleccioOCircumscripcio: r.altraEleccioOCircumscripcio === true,
    nomsModificats: r.nomsModificats === true,
    llegendes: r.llegendes === true,
    trencada: r.trencada === true,
    senyal: r.senyal === "NEUTRE" || r.senyal === "RETRET" ? r.senyal : "CAP",
    alteracioAccidental: r.alteracioAccidental === true,
    candidaturaRetirada: r.candidaturaRetirada === true,
    marques: typeof r.marques === "number" ? r.marques : obert(ctx) ? 1 : null,
  };
}

/** Regles que una resposta posterior (alteració accidental) encara pot girar. */
const REVISABLES = new Set(["SOBRE_ALTERAT", "TRENCADA"]);

export type PasFlux = { tipus: "PREGUNTA"; pregunta: PreguntaFlux; index: number; total: number } | { tipus: "RESULTAT"; resultat: ResultatQualificacio };

/** Següent pas del flux: una pregunta o el resultat. */
export function seguentPas(r: Respostes, ctx: ContextPapereta): PasFlux {
  const aplicables = PREGUNTES.filter((p) => aplica(p, r, ctx));
  const parcial = qualificaPapereta(fetsDe(r, ctx));
  const decidit = parcial.qualificacio !== "VALID" && (!REVISABLES.has(parcial.regla) || r.alteracioAccidental !== undefined);
  const pendent = aplicables.find((p) => r[p.camp] === undefined);
  if (decidit || !pendent) return { tipus: "RESULTAT", resultat: parcial };
  return { tipus: "PREGUNTA", pregunta: pendent, index: aplicables.indexOf(pendent), total: aplicables.length };
}
