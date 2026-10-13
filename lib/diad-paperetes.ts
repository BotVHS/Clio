/**
 * Dia D — assistent «És vàlid?»: motor de regles de qualificació de paperetes
 * (A-funcional §3.8.1; LOREG 96, Instr. JEC 12/2007 modificada per la 1/2012). PUR.
 *
 * Les regles s'avaluen per ordre; la primera que s'aplica decideix. Quan la
 * qualificació de la mesa contradiu el resultat en perjudici de la candidatura o de
 * la legalitat, l'app proposa la plantilla T-03 (la reclamació conserva la papereta, 97.3).
 */

import type { DiaDTipusEleccio } from "@prisma/client";

export type Qualificacio = "VALID" | "NUL" | "BLANC";

export interface FetsPapereta {
  tipusEleccio: DiaDTipusEleccio;
  /** Senat (dins d'unes generals) */
  senat?: boolean;
  /** Població del municipi (llista oberta a municipals si ≤250) */
  poblacio?: number | null;
  teSobre: boolean;
  /** Sobre del model oficial (no fotocòpia ni d'una altra elecció) */
  sobreOficial?: boolean;
  /** Escrits o marques intencionades al sobre */
  sobreAlterat?: boolean;
  /** Nombre de paperetes dins el sobre */
  paperetes: number;
  /** Les paperetes són de candidatures diferents */
  candidaturesDiferents?: boolean;
  /** Papereta del model oficial (inclou la impresa pel partit segons model aprovat i la CERA homologada) */
  paperetaOficial?: boolean;
  /** Papereta d'una altra elecció o circumscripció/municipi */
  altraEleccioOCircumscripcio?: boolean;
  /** Noms modificats, afegits o ratllats, o ordre alterat */
  nomsModificats?: boolean;
  /** Llegendes o expressions (anvers o revers) */
  llegendes?: boolean;
  /** Trencada o esquinçada (intencionadament) */
  trencada?: boolean;
  /** Senyal al costat d'un candidat: cap, neutre (creu/aspa sense entitat) o que expressa retret / altera la papereta */
  senyal?: "CAP" | "NEUTRE" | "RETRET";
  /** Alteració accidental (taca, plec, esquinç mínim no voluntari) */
  alteracioAccidental?: boolean;
  /** Candidatura legalment retirada */
  candidaturaRetirada?: boolean;
  /** Llistes obertes: nombre de marques */
  marques?: number | null;
  /** Elector temporalment a l'estranger (municipals) sense nom escrit */
  estrangerSenseNom?: boolean;
}

export interface ResultatQualificacio {
  qualificacio: Qualificacio;
  regla: string;
  motiu: string;
  base: string;
  /** Cal recordar que es pot reclamar (T-03) si la mesa qualifica diferent */
  plantilla: "T-03";
}

interface Regla {
  id: string;
  aplica: (f: FetsPapereta) => boolean;
  qualificacio: Qualificacio;
  motiu: string;
  base: string;
}

function maxMarques(f: FetsPapereta): number | null {
  if (f.senat || false) return 3;
  if (f.tipusEleccio === "MUNICIPALS" && f.poblacio != null && f.poblacio <= 250) return f.poblacio <= 100 ? 2 : 4;
  return null;
}

const llistaOberta = (f: FetsPapereta) => maxMarques(f) != null;

export const REGLES_PAPERETES: Regla[] = [
  { id: "SOBRE_BUIT", aplica: (f) => f.teSobre && f.paperetes === 0 && f.sobreOficial !== false && !f.sobreAlterat, qualificacio: "BLANC", motiu: "Sobre buit", base: "96.5" },
  { id: "SENSE_SOBRE", aplica: (f) => !f.teSobre, qualificacio: "NUL", motiu: "Papereta sense sobre", base: "96.1" },
  { id: "SOBRE_NO_OFICIAL", aplica: (f) => f.sobreOficial === false, qualificacio: "NUL", motiu: "Sobre diferent del model oficial", base: "96.1" },
  { id: "SOBRE_ALTERAT", aplica: (f) => !!f.sobreAlterat && !f.alteracioAccidental, qualificacio: "NUL", motiu: "Sobre alterat (escrits o marques intencionades)", base: "96.4" },
  { id: "CANDIDATURES_DIFERENTS", aplica: (f) => f.paperetes >= 2 && !!f.candidaturesDiferents, qualificacio: "NUL", motiu: "Sobre amb paperetes de candidatures diferents", base: "96.1" },
  { id: "PAPERETA_NO_OFICIAL", aplica: (f) => f.paperetaOficial === false, qualificacio: "NUL", motiu: "Papereta diferent del model oficial (fotocòpia, model no aprovat)", base: "96.1" },
  { id: "ALTRA_ELECCIO", aplica: (f) => !!f.altraEleccioOCircumscripcio, qualificacio: "NUL", motiu: "Papereta d'una altra elecció, municipi o circumscripció", base: "96.1" },
  { id: "CANDIDATURA_RETIRADA", aplica: (f) => !!f.candidaturaRetirada, qualificacio: "BLANC", motiu: "Papereta d'una candidatura legalment retirada", base: "Manual mesa 2023" },
  { id: "NOMS_MODIFICATS", aplica: (f) => !!f.nomsModificats && !llistaOberta(f), qualificacio: "NUL", motiu: "Noms modificats, afegits o ratllats, o ordre alterat", base: "96.2" },
  { id: "LLEGENDES", aplica: (f) => !!f.llegendes, qualificacio: "NUL", motiu: "Llegendes o expressions a la papereta", base: "96.2; Instr. JEC 1/2012" },
  { id: "TRENCADA", aplica: (f) => !!f.trencada && !f.alteracioAccidental, qualificacio: "NUL", motiu: "Papereta trencada o esquinçada", base: "Instr. JEC 12/2007 mod. 1/2012" },
  { id: "SENYAL_RETRET", aplica: (f) => f.senyal === "RETRET" && !llistaOberta(f), qualificacio: "NUL", motiu: "Senyal que expressa retret o altera la configuració de la papereta", base: "Instr. JEC 1/2012" },
  { id: "MASSA_MARQUES", aplica: (f) => llistaOberta(f) && (f.marques ?? 0) > (maxMarques(f) ?? Infinity), qualificacio: "NUL", motiu: "Més marques de les permeses en llista oberta", base: "96.3, 184" },
  { id: "SENSE_MARQUES", aplica: (f) => llistaOberta(f) && f.paperetes >= 1 && (f.marques ?? 0) === 0, qualificacio: "BLANC", motiu: "Papereta de llista oberta sense cap marca", base: "96.5; manual" },
  { id: "ESTRANGER_SENSE_NOM", aplica: (f) => !!f.estrangerSenseNom, qualificacio: "BLANC", motiu: "Vot d'elector temporalment a l'estranger sense nom escrit", base: "Manual mesa" },
  { id: "DUES_MATEIXA", aplica: (f) => f.paperetes >= 2 && !f.candidaturesDiferents, qualificacio: "VALID", motiu: "Dues o més paperetes de la mateixa candidatura: compta com un vot vàlid", base: "96.1" },
  { id: "SENYAL_NEUTRE", aplica: (f) => f.senyal === "NEUTRE", qualificacio: "VALID", motiu: "Senyal, creu o aspa al costat d'un candidat sense entitat per alterar la papereta", base: "Instr. JEC 1/2012, punt 2" },
  { id: "ACCIDENTAL", aplica: (f) => !!f.alteracioAccidental, qualificacio: "VALID", motiu: "Alteració accidental (taca, plec, esquinç mínim no voluntari)", base: "96.2 (criteri d'intencionalitat)" },
  { id: "VALID", aplica: () => true, qualificacio: "VALID", motiu: "Sobre oficial amb una papereta oficial sense alteracions", base: "96 a contrario" },
];

/** Qualifica una papereta segons els fets observats. */
export function qualificaPapereta(f: FetsPapereta): ResultatQualificacio {
  const r = REGLES_PAPERETES.find((x) => x.aplica(f))!;
  return { qualificacio: r.qualificacio, regla: r.id, motiu: r.motiu, base: r.base, plantilla: "T-03" };
}

/**
 * Cal reclamar? Si la mesa ha qualificat diferent del que diu el motor. `perjudicaPropia`
 * indica que la qualificació de la mesa resta un vot a la candidatura pròpia.
 */
export function calReclamar(motor: Qualificacio, mesa: Qualificacio, perjudicaPropia: boolean): { reclamar: boolean; prioritari: boolean } {
  const diferent = motor !== mesa;
  return { reclamar: diferent, prioritari: diferent && perjudicaPropia };
}

/** Preguntes de l'assistent (ordre de la UI); cada una omple un camp de FetsPapereta. */
export const PREGUNTES_PAPERETES: { camp: keyof FetsPapereta; pregunta: string; ajuda?: string; nomesLlistaOberta?: boolean }[] = [
  { camp: "teSobre", pregunta: "La papereta anava dins d'un sobre?" },
  { camp: "sobreOficial", pregunta: "El sobre és del model oficial d'aquesta elecció?" },
  { camp: "sobreAlterat", pregunta: "El sobre té escrits o marques fetes expressament?" },
  { camp: "paperetes", pregunta: "Quantes paperetes hi havia dins el sobre?" },
  { camp: "candidaturesDiferents", pregunta: "Les paperetes són de candidatures diferents?" },
  { camp: "paperetaOficial", pregunta: "La papereta és oficial (o impresa pel partit segons el model aprovat, o CERA homologada)?" },
  { camp: "altraEleccioOCircumscripcio", pregunta: "És d'una altra elecció, municipi o circumscripció?" },
  { camp: "candidaturaRetirada", pregunta: "És d'una candidatura legalment retirada?" },
  { camp: "nomsModificats", pregunta: "Hi ha noms ratllats, afegits o l'ordre alterat?" },
  { camp: "llegendes", pregunta: "Hi ha frases o expressions escrites (per davant o per darrere)?" },
  { camp: "trencada", pregunta: "Està trencada o esquinçada?" },
  { camp: "senyal", pregunta: "Hi ha algun senyal al costat d'un candidat?", ajuda: "Una creu o aspa neutra no anul·la; un senyal de retret, sí" },
  { camp: "alteracioAccidental", pregunta: "L'alteració sembla accidental (taca, plec)?" },
  { camp: "marques", pregunta: "Quantes marques (creus) hi ha?", nomesLlistaOberta: true },
];
