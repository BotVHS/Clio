/**
 * Informe PDF de la preparació d'un ple — contracte de dades i derivats (pur).
 *
 * El servidor (dades-server.ts) ho resol tot abans de dibuixar: el projecte,
 * la versió de l'informe IA ja normalitzada, grups i regidors (amb foto), el
 * material del dossier (documents, decrets, acords, compromisos) i els
 * enllaços a Clio. El document (document.tsx) només dibuixa.
 *
 * Aquí hi ha també els derivats que fa servir el document i que es poden
 * provar sense renderitzar: la «fitxa d'un cop d'ull» de cada punt, quines
 * seccions surten, la resolució de fonts i el nom del fitxer.
 */

import {
  RECOMANACIO_VOT_LABEL,
  TIPUS_FONT_LABEL,
  type InformePreparacio,
  type MocioAnalisi,
  type PuntPreparacio,
  type RecomanacioVot,
  type RefFont,
  type TipusFont,
} from "../municipi-preparacio";
import type { AcordSeleccionat, CompromisDossier, DecretSeleccionat, EstatPreparacio, TipusDocumentPreparacio, TipusSessio } from "../municipi-preparacio-api";

// ─── Contracte ───────────────────────────────────────────────────────────────

export interface PrepGrup {
  id: string;
  nom: string;
  sigles: string | null;
  /** #rrggbb */
  color: string;
  govern: boolean;
  propi: boolean;
}

export interface PrepRegidor {
  id: string;
  nom: string;
  grupId: string | null;
  /** «Alcalde/ssa», «Regidor/a»... */
  rol: string;
  carrec: string | null;
  propi: boolean;
  actiu: boolean;
  /** Foto retallada en cercle (data URI) o null */
  foto: string | null;
}

export interface PrepDocument {
  id: string;
  tipus: TipusDocumentPreparacio;
  nom: string;
  grupId: string | null;
  pagines: number | null;
}

export interface InformePreparacioDades {
  municipi: { nom: string };
  preparacio: {
    id: string;
    titol: string;
    /** yyyy-mm-dd o null */
    dataPle: string | null;
    estat: EstatPreparacio;
    /** Ordre del dia escrit per l'equip (un punt per línia) */
    ordreDia: { numero: number; text: string }[];
    /** Instruccions i objectius de l'equip */
    notes: string | null;
    actualitzat: string;
    /** Ple (per defecte) o comissió informativa */
    tipusSessio?: TipusSessio;
    /** Nom de la comissió informativa */
    organNom?: string | null;
  };
  /** Informe normalitzat (lib/municipi-preparacio.ts) */
  informe: InformePreparacio;
  versio: {
    id: string;
    origen: "APP" | "MCP";
    model: string | null;
    createdAt: string;
    /** 1 = la més antiga */
    numero: number;
    total: number;
    /** Avisos de validació (referències corregides o descartades) */
    avisos: string[];
  };
  grups: PrepGrup[];
  regidors: PrepRegidor[];
  documents: PrepDocument[];
  decrets: DecretSeleccionat[];
  acords: AcordSeleccionat[];
  /** Compromisos del projecte i els citats a l'informe */
  compromisos: CompromisDossier[];
  /** Enllaços a Clio: origen públic de confiança i prefix de rutes del municipi (null = sense enllaços) */
  enllacos: { origen: string; basePath: string } | null;
  generat: { at: string; per: string };
}

// ─── Nom del fitxer ──────────────────────────────────────────────────────────

/** «Ple ordinari d'octubre» + 2026-10-04 → «preparacio-ple-ple-ordinari-d-octubre-2026-10-04.pdf» */
export function nomFitxerPreparacio(titol: string, ara: Date | string = new Date()): string {
  const slug = titol
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/l·l/gi, "ll")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  const d = typeof ara === "string" ? new Date(ara) : ara;
  const dia = Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
  return `preparacio-ple-${slug || "ple"}${dia ? `-${dia}` : ""}.pdf`;
}

// ─── Grups ───────────────────────────────────────────────────────────────────

const sensAccents = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export function siglesGrup(g: PrepGrup): string {
  if (g.sigles?.trim()) return g.sigles.trim();
  const paraules = g.nom.split(/\s+/).filter((w) => w.length > 2 && !/^(dels?|les|per|amb|i)$/i.test(w));
  return (
    paraules
      .map((w) => w[0])
      .join("")
      .toUpperCase() || g.nom.slice(0, 3).toUpperCase()
  ).slice(0, 5);
}

/** Grup per id o, si no n'hi ha, pel nom/sigles que ha escrit la IA («ERC», «Esquerra Republicana») */
export function trobaGrup(grups: PrepGrup[], id?: string | null, nom?: string | null): PrepGrup | undefined {
  if (id) {
    const g = grups.find((x) => x.id === id);
    if (g) return g;
  }
  const n = nom ? sensAccents(nom) : "";
  if (!n) return undefined;
  return (
    grups.find((g) => sensAccents(g.nom) === n || (g.sigles && sensAccents(g.sigles) === n)) ??
    grups.find((g) => g.sigles && n.split(" ").includes(sensAccents(g.sigles)))
  );
}

/** El nostre equip: regidors propis en actiu (el grup propi si no n'hi ha cap de marcat) */
export function equip(d: Pick<InformePreparacioDades, "regidors" | "grups">): PrepRegidor[] {
  const propis = d.regidors.filter((r) => r.actiu && r.propi);
  if (propis.length) return propis;
  const grupPropi = d.grups.find((g) => g.propi);
  return grupPropi ? d.regidors.filter((r) => r.actiu && r.grupId === grupPropi.id) : [];
}

// ─── Vots ────────────────────────────────────────────────────────────────────

/** Etiquetes curtes (portada, sumari, taules estretes) */
export const VOT_CURT: Record<RecomanacioVot, string> = {
  A_FAVOR: "A favor",
  EN_CONTRA: "En contra",
  ABSTENCIO: "Abstenció",
  VOT_SEPARAT: "Per parts",
  LLIBERTAT: "Llibertat",
  PENDENT: "Pendent",
};

const TIPUS_SENSE_VOTACIO = new Set(["DONAR_COMPTE", "PREGUNTES", "PRECS"]);

/** El punt no es vota (donar compte, precs i preguntes) i l'informe no hi recomana res */
export function senseVotacio(p: { tipus: string; recomanacioVot: RecomanacioVot }): boolean {
  return TIPUS_SENSE_VOTACIO.has(p.tipus) && p.recomanacioVot === "PENDENT";
}

// ─── Punts de l'ordre del dia ────────────────────────────────────────────────

/** «Punt 4.», «4)», «4» → «4»; «4 bis» → «4bis». Buit si no n'hi ha. */
export function clauPunt(numero: string | number | null | undefined): string {
  if (numero == null) return "";
  return String(numero)
    .toLowerCase()
    .replace(/^\s*(punt|p\.)\s*/, "")
    .replace(/[\s.)\-–:º°]+/g, "")
    .trim();
}

export type NivellRisc = 1 | 2 | 3;

export interface RiscPunt {
  titol: string;
  descripcio?: string;
  gravetat?: number;
  probabilitat?: number;
  comNeutralitzar?: string;
  respostaPreparada?: string;
}

/** Fitxa «d'un cop d'ull» d'un punt: el que cal saber abans d'entrar al ple */
export interface BriefingPunt {
  vot: RecomanacioVot;
  votLabel: string;
  confianca: number | null;
  resultatPrevist: string | null;
  /** Nivell de risc (gravetat màxima dels riscos estructurats del punt) o null si no se'n coneix */
  risc: NivellRisc | null;
  nRiscos: number;
  argumentClau: string | null;
  /** Preguntes per fer en el debat: les del punt + les del torn de preguntes vinculades al punt */
  preguntes: string[];
  riscos: RiscPunt[];
  /** Anàlisi de la moció (secció de mocions) si el punt és una moció analitzada */
  mocio: MocioAnalisi | null;
  /** Índex de la moció a informe.mocions (per enllaçar-hi) */
  mocioIndex: number | null;
  /** Recompte de la previsió de vots dels altres grups */
  previsio: {
    favor: number;
    contra: number;
    abstencio: number;
    altres: number;
  };
}

/** Primera frase (o tall net) d'un text llarg, per a la fitxa */
export function primeraFrase(s: string | null | undefined, max = 220): string | null {
  const t = (s ?? "").trim();
  if (!t) return null;
  const m = /^(.{20,}?[.!?])(\s|$)/.exec(t);
  const f = m ? m[1] : t;
  if (f.length <= max) return f;
  const tall = f.slice(0, max - 1);
  const esp = tall.lastIndexOf(" ");
  return `${(esp > max * 0.6 ? tall.slice(0, esp) : tall).replace(/[\s,;:.–-]+$/, "")}…`;
}

function argumentClauPunt(p: PuntPreparacio | MocioAnalisi): string | null {
  const iv = p.intervencioSuggerida;
  if (iv?.arguments.length) return iv.arguments[0];
  if ("argumentsAFavor" in p) {
    if (p.recomanacioVot === "A_FAVOR" && p.argumentsAFavor.length) return p.argumentsAFavor[0];
    if (p.recomanacioVot === "EN_CONTRA" && p.argumentsEnContra.length) return p.argumentsEnContra[0];
  }
  return primeraFrase(p.justificacioVot);
}

/** La moció analitzada que correspon a un punt (pel document o pel número) */
export function mocioDelPunt(informe: InformePreparacio, p: PuntPreparacio): { mocio: MocioAnalisi; index: number } | null {
  const k = clauPunt(p.numero);
  const i = informe.mocions.findIndex((m) => (p.docId && m.docId === p.docId) || (k && clauPunt(m.puntNumero) === k));
  return i >= 0 ? { mocio: informe.mocions[i], index: i } : null;
}

export function briefingPunt(informe: InformePreparacio, p: PuntPreparacio): BriefingPunt {
  const k = clauPunt(p.numero);
  const deAquest = <T extends { puntNumero?: string }>(xs: T[]) => (k ? xs.filter((x) => clauPunt(x.puntNumero) === k) : []);
  const riscosInforme = deAquest(informe.riscos);
  const riscos: RiscPunt[] = [
    ...riscosInforme.map((r) => ({
      titol: r.titol,
      descripcio: r.descripcio,
      gravetat: r.gravetat,
      probabilitat: r.probabilitat,
      comNeutralitzar: r.comNeutralitzar,
      respostaPreparada: r.respostaPreparada,
    })),
    ...p.riscos.filter((x) => !riscosInforme.some((r) => r.titol === x)).map((titol) => ({ titol })),
  ];
  const gravetats = riscosInforme.map((r) => r.gravetat).filter((g): g is number => typeof g === "number");
  const preguntes = Array.from(new Set([...p.preguntesAlGovern, ...deAquest(informe.preguntes).map((q) => q.text)]));
  const previsio = { favor: 0, contra: 0, abstencio: 0, altres: 0 };
  for (const v of p.previsioVotsAltresGrups) {
    if (v.vot === "A_FAVOR") previsio.favor++;
    else if (v.vot === "EN_CONTRA") previsio.contra++;
    else if (v.vot === "ABSTENCIO") previsio.abstencio++;
    else previsio.altres++;
  }
  const m = mocioDelPunt(informe, p);
  return {
    vot: p.recomanacioVot,
    votLabel: RECOMANACIO_VOT_LABEL[p.recomanacioVot],
    confianca: p.confianca ?? null,
    resultatPrevist: p.resultatPrevist ?? null,
    risc: gravetats.length ? (Math.max(...gravetats) as NivellRisc) : null,
    nRiscos: riscos.length,
    argumentClau: argumentClauPunt(p) ?? (m ? argumentClauPunt(m.mocio) : null),
    preguntes,
    riscos,
    mocio: m?.mocio ?? null,
    mocioIndex: m?.index ?? null,
    previsio,
  };
}

/** Fitxa d'una moció (mateixos camps que la d'un punt) */
export function briefingMocio(
  informe: InformePreparacio,
  m: MocioAnalisi,
): Pick<BriefingPunt, "vot" | "votLabel" | "confianca" | "risc" | "nRiscos" | "argumentClau"> {
  const k = clauPunt(m.puntNumero);
  const gravetats = k ? informe.riscos.filter((r) => clauPunt(r.puntNumero) === k).map((r) => r.gravetat) : [];
  return {
    vot: m.recomanacioVot,
    votLabel: RECOMANACIO_VOT_LABEL[m.recomanacioVot],
    confianca: m.confianca ?? null,
    risc: gravetats.length ? (Math.max(...gravetats) as NivellRisc) : m.trampes.length ? 2 : null,
    nRiscos: m.trampes.length + gravetats.length,
    argumentClau: argumentClauPunt(m),
  };
}

/** Punts per a la portada i el full de vots: els de l'informe o, si no n'hi ha, l'ordre del dia de l'equip */
export function ordreDelDia(d: Pick<InformePreparacioDades, "informe" | "preparacio">): {
  numero: string;
  titol: string;
  vot: RecomanacioVot | null;
  index: number | null;
}[] {
  if (d.informe.punts.length) {
    return d.informe.punts.map((p, i) => ({
      numero: p.numero ?? String(i + 1),
      titol: p.titol,
      vot: senseVotacio(p) ? null : p.recomanacioVot,
      index: i,
    }));
  }
  return d.preparacio.ordreDia.map((p) => ({
    numero: String(p.numero),
    titol: p.text,
    vot: null,
    index: null,
  }));
}

/** «4 a favor · 2 en contra · 1 abstenció» (punts + mocions que no són a l'ordre del dia) */
export function recompteVots(informe: InformePreparacio): { vot: RecomanacioVot; n: number }[] {
  const comptes = new Map<RecomanacioVot, number>();
  const punts = new Set(informe.punts.map((p) => clauPunt(p.numero)).filter(Boolean));
  const docs = new Set(informe.punts.map((p) => p.docId).filter(Boolean));
  for (const p of informe.punts) comptes.set(p.recomanacioVot, (comptes.get(p.recomanacioVot) ?? 0) + 1);
  for (const m of informe.mocions) {
    if ((m.puntNumero && punts.has(clauPunt(m.puntNumero))) || (m.docId && docs.has(m.docId))) continue;
    comptes.set(m.recomanacioVot, (comptes.get(m.recomanacioVot) ?? 0) + 1);
  }
  const ordre: RecomanacioVot[] = ["A_FAVOR", "EN_CONTRA", "ABSTENCIO", "VOT_SEPARAT", "LLIBERTAT", "PENDENT"];
  return ordre.filter((v) => comptes.get(v)).map((v) => ({ vot: v, n: comptes.get(v)! }));
}

// ─── Seccions ────────────────────────────────────────────────────────────────

export type ClauSeccioPdf =
  | "resum"
  | "comissio"
  | "objectius"
  | "textLliure"
  | "context"
  | "punts"
  | "mocions"
  | "fiscalitzacio"
  | "preguntes"
  | "precs"
  | "sollicituds"
  | "contradiccions"
  | "compromisos"
  | "promeses"
  | "argumentari"
  | "mocionsPropostes"
  | "aliances"
  | "transversal"
  | "comunicacio"
  | "riscos"
  | "agenda"
  | "postPle"
  | "dades"
  | "material"
  | "fonts";

export type ClauPart = "essencial" | "comissio" | "ordre" | "mocions" | "control" | "estrategia" | "execucio" | "material" | "annex";

export interface DefPart {
  clau: ClauPart;
  titol: string;
  entradeta: string;
  seccions: { clau: ClauSeccioPdf; titol: string }[];
}

export const PARTS: DefPart[] = [
  {
    clau: "essencial",
    titol: "L’essencial",
    entradeta: "El que cal saber si només es llegeix una pàgina: la clau del ple, les prioritats i el sentit de vot de cada punt.",
    seccions: [
      { clau: "resum", titol: "Resum executiu" },
      { clau: "objectius", titol: "Objectius de l’equip" },
      { clau: "textLliure", titol: "Informe en text lliure" },
      { clau: "context", titol: "Context polític" },
    ],
  },
  {
    clau: "comissio",
    titol: "La comissió informativa",
    entradeta:
      "El vot a cada dictamen i el que preveiem al Ple, què revisar de cada expedient, les preguntes per als tècnics i el govern, les peticions prèvies i la llista de comprovació del regidor.",
    seccions: [{ clau: "comissio", titol: "Dictàmens i seguiment de la gestió" }],
  },
  {
    clau: "ordre",
    titol: "Ordre del dia",
    entradeta:
      "Una fitxa per punt: la nostra posició, el resultat previsible, el risc i l’argument clau, i a continuació el detall per preparar la intervenció.",
    seccions: [{ clau: "punts", titol: "Punts de l’ordre del dia" }],
  },
  {
    clau: "mocions",
    titol: "Mocions d’altres grups",
    entradeta: "Què proposen, què busquen realment, les trampes que amaguen i com votar-les i explicar-ho.",
    seccions: [{ clau: "mocions", titol: "Mocions presentades" }],
  },
  {
    clau: "control",
    titol: "Control del govern",
    entradeta: "Fiscalització de decrets i acords, preguntes, precs, sol·licituds d’informació i compromisos per fer complir.",
    seccions: [
      { clau: "fiscalitzacio", titol: "Fiscalització" },
      { clau: "preguntes", titol: "Preguntes" },
      { clau: "precs", titol: "Precs" },
      { clau: "sollicituds", titol: "Sol·licituds d’informació" },
      { clau: "contradiccions", titol: "Contradiccions del govern" },
      { clau: "compromisos", titol: "Compromisos relacionats" },
      { clau: "promeses", titol: "Promeses incomplertes" },
    ],
  },
  {
    clau: "estrategia",
    titol: "Estratègia i missatge",
    entradeta: "Argumentari, iniciatives pròpies, aliances de vot, comunicació i riscos per al grup.",
    seccions: [
      { clau: "argumentari", titol: "Argumentari" },
      { clau: "mocionsPropostes", titol: "Mocions que podem presentar" },
      { clau: "aliances", titol: "Aliances de vot" },
      { clau: "transversal", titol: "Aprofitament de l’anàlisi transversal" },
      { clau: "comunicacio", titol: "Comunicació" },
      { clau: "riscos", titol: "Riscos i vulnerabilitats" },
    ],
  },
  {
    clau: "execucio",
    titol: "Agenda",
    entradeta: "Les tasques abans del ple i el seguiment posterior.",
    seccions: [
      { clau: "agenda", titol: "Agenda de preparació" },
      { clau: "postPle", titol: "Seguiment després del ple" },
    ],
  },
  {
    clau: "material",
    titol: "Dades i material",
    entradeta: "Les xifres del període i el material del dossier: documents, decrets, acords de la Junta de Govern i compromisos.",
    seccions: [
      { clau: "dades", titol: "Dades del període" },
      { clau: "material", titol: "Material del dossier" },
    ],
  },
  {
    clau: "annex",
    titol: "Annex",
    entradeta: "Limitacions de l’anàlisi, fonts consultades i nota metodològica.",
    seccions: [{ clau: "fonts", titol: "Fonts i metodologia" }],
  },
];

/** Hi ha contingut per a la secció? (les buides no surten) */
export function teSeccio(d: InformePreparacioDades, clau: ClauSeccioPdf): boolean {
  const i = d.informe;
  const dq = i.dadesQuantitatives;
  switch (clau) {
    case "resum":
      return true;
    case "objectius":
      return !!d.preparacio.notes?.trim();
    case "textLliure":
      return !!i.textLliure?.trim();
    case "context": {
      const c = i.context;
      return !!c && !!(c.momentPolitic || c.correlacioForces || c.temesCalents.length || c.relacioPlensAnteriors.length || c.novetats.length);
    }
    case "comissio": {
      const k = i.comissio;
      return (
        !!k &&
        !!(k.estrategia || k.composicio || k.dictamens.length || k.seguimentGestio.length || k.peticionsPrevies.length || k.passaAlPle.length || k.checklist.length)
      );
    }
    case "punts":
      return i.punts.length > 0;
    case "mocions":
      return i.mocions.length > 0;
    case "fiscalitzacio":
      return i.fiscalitzacio.length > 0;
    case "preguntes":
      return i.preguntes.length > 0;
    case "precs":
      return i.precs.length > 0;
    case "sollicituds":
      return i.sollicitudsInformacio.length > 0;
    case "contradiccions":
      return i.contradiccionsGovern.length > 0;
    case "compromisos":
      return i.compromisosRelacionats.length > 0;
    case "promeses":
      return i.promesesIncomplertes.length > 0;
    case "argumentari":
      return i.argumentari.length > 0;
    case "mocionsPropostes":
      return i.mocionsPropostes.length > 0;
    case "aliances":
      return i.aliancesVot.length > 0;
    case "transversal":
      return i.aprofitamentTransversal.length > 0;
    case "comunicacio": {
      const c = i.comunicacio;
      return !!c && !!(c.missatgeCentral || c.publicacions.length || c.titularsPremsa.length || c.notaPremsa || c.momentsRetallar.length || c.hashtags.length);
    }
    case "riscos":
      return i.riscos.length > 0;
    case "agenda":
      return i.agendaPreparacio.length > 0;
    case "postPle":
      return i.seguimentPostPle.length > 0;
    case "dades":
      return (
        !!dq &&
        (dq.nombreDecrets != null ||
          dq.nombreAcordsJunta != null ||
          dq.importTotalDecrets != null ||
          dq.importTotalJunta != null ||
          dq.perCategoria.length > 0 ||
          dq.topBeneficiaris.length > 0 ||
          dq.destacades.length > 0)
      );
    case "material":
      return d.documents.length + d.decrets.length + d.acords.length + d.compromisos.length > 0;
    case "fonts":
      return true;
  }
}

/** Nom del document segons la sessió: «Preparació del ple» o «Preparació de la comissió informativa» */
export function nomDocumentPreparacio(d: Pick<InformePreparacioDades, "preparacio">): { curt: string; sessio: string } {
  return d.preparacio.tipusSessio === "COMISSIO_INFORMATIVA"
    ? { curt: "Preparació de la comissió informativa", sessio: "la comissió" }
    : { curt: "Preparació del ple", sessio: "el ple" };
}

/** Parts amb les seccions que tenen contingut (les parts buides no surten) */
export function partsActives(d: InformePreparacioDades): DefPart[] {
  return PARTS.map((p) => ({
    ...p,
    seccions: p.seccions.filter((s) => teSeccio(d, s.clau)),
  })).filter((p) => p.seccions.length > 0);
}

// ─── Fonts ───────────────────────────────────────────────────────────────────

export interface FontResolta {
  tipus: TipusFont;
  tipusLabel: string;
  text: string;
  url: string | null;
  cita: string | null;
}

function urlSegura(u: string | undefined | null): string | null {
  return u && /^https?:\/\//i.test(u) ? u : null;
}

function dataCurtaIso(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${Number(m[3])}/${Number(m[2])}/${m[1]}` : "";
}

/** Una referència de l'informe → text llegible i enllaç (a Clio o extern) */
export function resolFont(d: Pick<InformePreparacioDades, "decrets" | "acords" | "documents" | "compromisos" | "enllacos">, f: RefFont): FontResolta {
  const tipusLabel = TIPUS_FONT_LABEL[f.tipus];
  const base = d.enllacos ? `${d.enllacos.origen}${d.enllacos.basePath}` : null;
  let text = f.titol ?? "";
  let url: string | null = null;
  const id = f.id;
  switch (f.tipus) {
    case "DECRET": {
      const x = id ? d.decrets.find((y) => y.id === id) : undefined;
      if (!text && x) text = x.numero ? `Decret ${x.numero}` : x.titol;
      if (id && base) url = `${base}/decrets/${encodeURIComponent(id)}`;
      break;
    }
    case "JUNTA_ACORD": {
      const x = id ? d.acords.find((y) => y.id === id) : undefined;
      if (!text && x) text = `JGL ${x.juntaNumero ?? dataCurtaIso(x.data)} · ${x.titol}`;
      if (x && base) url = `${base}/juntes/${encodeURIComponent(x.juntaId)}`;
      break;
    }
    case "PLE":
    case "INTERVENCIO":
      if (id && base && f.tipus === "PLE") url = `${base}/plens/${encodeURIComponent(id)}${f.inici != null ? `?t=${Math.floor(f.inici)}` : ""}`;
      break;
    case "COMPROMIS": {
      const x = id ? d.compromisos.find((y) => y.id === id) : undefined;
      if (!text && x) text = `Compromís #${x.numero}`;
      if (x && base) url = `${base}/plens/${encodeURIComponent(x.pleId)}${x.inici != null ? `?t=${Math.floor(x.inici)}` : ""}`;
      break;
    }
    case "MOCIO":
    case "DOCUMENT":
    case "ORDRE_DIA": {
      const x = id ? d.documents.find((y) => y.id === id) : undefined;
      if (!text && x) text = x.nom;
      break;
    }
    case "WEB":
    case "POST_SOCIAL":
      url = urlSegura(f.url);
      if (!text && url) text = url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 80);
      break;
  }
  if (f.inici != null && (f.tipus === "PLE" || f.tipus === "INTERVENCIO")) {
    const s = Math.max(0, Math.floor(f.inici));
    const h = Math.floor(s / 3600);
    const mm = Math.floor((s % 3600) / 60);
    const ss = String(s % 60).padStart(2, "0");
    text = `${text || tipusLabel} · ${h ? `${h}:${String(mm).padStart(2, "0")}` : mm}:${ss}`;
  }
  return {
    tipus: f.tipus,
    tipusLabel,
    text: text || tipusLabel,
    url,
    cita: f.cita ?? null,
  };
}

/** Fonts sense repeticions (mateix tipus + id, o mateix títol si no hi ha id) */
export function fontsUniques(fonts: RefFont[]): RefFont[] {
  const vist = new Set<string>();
  const out: RefFont[] = [];
  for (const f of fonts) {
    const k = `${f.tipus}:${f.id ?? f.url ?? f.titol ?? ""}`;
    if (vist.has(k)) continue;
    vist.add(k);
    out.push(f);
  }
  return out;
}

/** Fonts consultades agrupades per tipus (ordre del contracte) */
export function fontsAgrupades(fonts: RefFont[]): { tipus: TipusFont; label: string; fonts: RefFont[] }[] {
  const uniques = fontsUniques(fonts);
  const ordre = Object.keys(TIPUS_FONT_LABEL) as TipusFont[];
  return ordre
    .map((t) => ({
      tipus: t,
      label: TIPUS_FONT_LABEL[t],
      fonts: uniques.filter((f) => f.tipus === t),
    }))
    .filter((g) => g.fonts.length > 0);
}

// ─── Compromisos del material ────────────────────────────────────────────────

/** Compromisos a llistar al material: els del projecte i els que cita l'informe, per número desc. */
export function compromisosDelMaterial(tots: CompromisDossier[], informe: InformePreparacio, idsProjecte: string[]): CompromisDossier[] {
  const ids = new Set<string>(idsProjecte);
  for (const c of informe.compromisosRelacionats) ids.add(c.compromisId);
  for (const c of informe.promesesIncomplertes) ids.add(c.compromisId);
  const recull = (fonts: RefFont[]) => fonts.forEach((f) => f.tipus === "COMPROMIS" && f.id && ids.add(f.id));
  JSON.stringify(informe, (k, v) => {
    if (k === "fonts" && Array.isArray(v)) recull(v as RefFont[]);
    return v;
  });
  recull(informe.fontsConsultades);
  return tots.filter((c) => ids.has(c.id)).sort((a, b) => b.numero - a.numero);
}

// ─── Dates ───────────────────────────────────────────────────────────────────

/** Dies naturals de `araIso` (hora de Catalunya) a la data del ple (yyyy-mm-dd). Negatiu si ja ha passat. */
export function diesFinsPle(dataPle: string | null | undefined, araIso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dataPle ?? "");
  if (!m) return null;
  const ara = new Date(araIso);
  if (Number.isNaN(ara.getTime())) return null;
  let avui = araIso.slice(0, 10);
  try {
    avui = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Madrid",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(ara);
  } catch {
    /* sense ICU: data UTC */
  }
  return Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.parse(`${avui}T00:00:00Z`)) / 86_400_000);
}

/** «Falten 4 dies» / «Demà» / «Avui» / «Celebrat fa 3 dies» */
export function textDiesPle(n: number | null): string | null {
  if (n == null) return null;
  if (n === 0) return "És avui";
  if (n === 1) return "És demà";
  if (n === -1) return "Va ser ahir";
  return n > 0 ? `Falten ${n} dies` : `Va ser fa ${-n} dies`;
}
