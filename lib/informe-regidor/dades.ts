/**
 * Fitxa del regidor/a en PDF — contracte de dades i preparació pura.
 *
 * El servidor (dades-server.ts) ho resol tot abans de dibuixar: la fitxa
 * calculada (la mateixa de l'API de la fitxa), els noms i colors del
 * consistori, les fotos, els documents adjunts (només la llista) i, NOMÉS si
 * qui la demana la pot veure, la darrera anàlisi de personalitat completada.
 * El document (document.tsx) només dibuixa: no consulta res.
 *
 * Reutilitza el sistema visual de l'informe del ple (lib/informe-ple).
 * Tests a __tests__/informe-regidor.test.ts.
 */

import type { FitxaRegidor, RefMoment } from "../municipi-regidor-fitxa";
import type { FontsPerfil, PerfilIA, TipusDocumentRegidor } from "../municipi-regidor-perfil";
import type { InformeGrup, InformeRegidor } from "../informe-ple/dades";

export interface InformeRegidorPle {
  id: string;
  /** Títol del vídeo / de la sessió */
  titol: string | null;
  /** ISO (yyyy-mm-dd…) de la celebració */
  data: string | null;
  /** «Ple de juny de 2026» si té període */
  titolPeriode: string | null;
  /** Enllaç al vídeo (YouTube) */
  videoUrl: string;
}

export interface InformeRegidorDocument {
  tipus: TipusDocumentRegidor;
  nom: string;
  /** yyyy-mm-dd */
  data: string | null;
  /** Enllaç extern, o descàrrega del fitxer adjunt a Clio */
  url: string | null;
  /** Fitxer adjunt a Clio (no un enllaç) */
  fitxer: boolean;
  mimeType: string | null;
  mida: number | null;
  notes: string | null;
}

export interface InformePerfil {
  contingut: PerfilIA;
  model: string | null;
  /** ISO */
  completatAt: string | null;
  autorNom: string | null;
  fonts: FontsPerfil | null;
}

export interface InformeRegidorDades {
  municipi: { nom: string };
  regidor: {
    id: string;
    nom: string;
    /** «Regidor/a», «Alcaldia»... */
    rol: string;
    carrec: string | null;
    portaveu: boolean;
    delegacions: string | null;
    /** ISO */
    dataAlta: string | null;
    dataBaixa: string | null;
    motiuBaixa: string | null;
    enCarrec: boolean;
  };
  fitxa: FitxaRegidor;
  /** Grups de l'espai (+ «No adscrits» si cal) */
  grups: InformeGrup[];
  /** Tot el consistori amb el grup actual; foto (data URI) només dels que surten a l'informe */
  regidors: InformeRegidor[];
  /** Plens transcrits en ordre cronològic */
  plens: InformeRegidorPle[];
  /**
   * Anàlisi de personalitat. `null` = qui demana l'informe NO la pot veure: la
   * secció no surt de cap manera (ni un avís). Si la pot veure: la darrera
   * completada (o null) i si n'hi ha una en curs.
   */
  personalitat: { perfil: InformePerfil | null; enCurs: boolean } | null;
  documents: InformeRegidorDocument[];
  /** Enllaç a la fitxa a Clio (absolut) o null */
  urlFitxa: string | null;
  generat: { at: string; per: string };
}

// ─── Nom del fitxer ──────────────────────────────────────────────────────────

/** «Marta Soler i Puig» + 2026-10-03 → «fitxa-marta-soler-i-puig-2026-10-03.pdf» */
export function nomFitxerFitxa(nom: string, ara: Date | string = new Date()): string {
  const slug = nom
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
  return `fitxa-${slug || "regidor"}${dia ? `-${dia}` : ""}.pdf`;
}

// ─── Seccions ────────────────────────────────────────────────────────────────

export type ClauSeccio = "personalitat" | "resum" | "activitat" | "vots" | "debat" | "fets" | "documents" | "annex";

/** Hi ha dades de debat (preguntes, interaccions, posicions o to) */
export function teDebat(f: FitxaRegidor): boolean {
  return f.preguntes.fetes.length + f.preguntes.rebudes.length + f.interaccions.fetes + f.interaccions.rebudes + f.posicions.length > 0;
}

export function teVots(f: FitxaRegidor): boolean {
  return f.vots.votacions > 0 || f.propostes.length > 0;
}

export function teFets(f: FitxaRegidor): boolean {
  return (
    f.compromisos.items.length + f.contradiccions.length + f.verificacions.items.length + f.citesClau.length + f.alertes.length + f.oportunitats.length + f.anuncis.length >
    0
  );
}

/**
 * Seccions de l'informe, en ordre: primer la personalitat (si es pot veure),
 * després les de la fitxa en l'ordre de les pestanyes i, al final, l'annex.
 * Les seccions sense dades surten amb una nota d'una línia (excepte la de
 * personalitat sense permís, que no surt mai).
 */
export function seccionsInforme(d: InformeRegidorDades): ClauSeccio[] {
  const out: ClauSeccio[] = [];
  if (d.personalitat) out.push("personalitat");
  out.push("resum", "activitat", "vots", "debat", "fets");
  if (d.documents.length) out.push("documents");
  out.push("annex");
  return out;
}

// ─── Per revisar ─────────────────────────────────────────────────────────────

export interface ElementRevisar {
  n: number;
  text: string;
  /** Secció on es detalla */
  on: ClauSeccio;
}

/** Comptadors de «Per revisar» (com a la pestanya Resum de la fitxa) */
export function perRevisar(f: FitxaRegidor): ElementRevisar[] {
  return [
    { n: f.vots.trencaments.length, text: "Vots diferents del seu grup", on: "vots" },
    { n: f.contradiccions.length, text: "Contradiccions", on: "fets" },
    { n: f.verificacions.perVeredicte.FALS + f.verificacions.perVeredicte.ENGANYOS, text: "Afirmacions falses o enganyoses", on: "fets" },
    { n: f.compromisos.items.filter((c) => c.vencut).length, text: "Compromisos vençuts i oberts", on: "fets" },
    { n: f.alertes.length, text: "Alertes de la transversal", on: "fets" },
  ];
}

/** Avisos de qualitat de les dades (com a la pestanya Resum) */
export function avisosQualitat(f: FitxaRegidor): string[] {
  const a = f.activitat;
  const out: string[] = [];
  if (!a.plensMandat) out.push("Cap ple transcrit dins del seu mandat.");
  else if (f.qualitat.plensMandatAmbAnalisi < a.plensMandat)
    out.push(
      `${a.plensMandat - f.qualitat.plensMandatAmbAnalisi} dels ${a.plensMandat} plens del seu mandat no tenen l’anàlisi IA acceptada: vots, preguntes, to i posicions són parcials.`,
    );
  if (!f.qualitat.transversal.disponible) out.push("Sense anàlisi transversal acceptada: no hi ha verificació de fets ni cites clau.");
  return out;
}

// ─── Referències a moments dels plens ────────────────────────────────────────

const MESOS_CURTS = ["gen.", "febr.", "març", "abr.", "maig", "juny", "jul.", "ag.", "set.", "oct.", "nov.", "des."];

/** Data curta d'un ple: «28/10/2024» (o «oct. 2024» si només té període) */
export function dataPle(p: InformeRegidorPle | undefined): string {
  if (!p) return "Ple desconegut";
  const m = p.data ? /^(\d{4})-(\d{2})-(\d{2})/.exec(p.data) : null;
  if (m) return `${Number(m[3])}/${Number(m[2])}/${m[1]}`;
  return p.titolPeriode ?? p.titol ?? "Ple";
}

/** Etiqueta d'eix per als gràfics: «oct. 24» */
export function mesCurt(p: InformeRegidorPle | undefined): string {
  const m = p?.data ? /^(\d{4})-(\d{2})/.exec(p.data) : null;
  return m ? `${MESOS_CURTS[Number(m[2]) - 1]} ${m[1].slice(2)}` : "";
}

/** Referències úniques (ple + segon), en ordre, fins a `max` */
export function refsUniques<T extends RefMoment>(refs: T[], max = 4): T[] {
  const vist = new Set<string>();
  const out: T[] = [];
  for (const r of refs) {
    const k = `${r.pleId}@${r.inici == null ? "" : Math.floor(r.inici)}`;
    if (vist.has(k)) continue;
    vist.add(k);
    out.push(r);
    if (out.length >= max) break;
  }
  return out;
}

// ─── Gràfic de temps per ple ─────────────────────────────────────────────────

export interface ColumnaTemps {
  pleId: string;
  segons: number;
  grupId: string | null;
  enMandat: boolean;
}

/** Plens del gràfic de temps: els del mandat i els de fora on va parlar (ordre cronològic) */
export function columnesTemps(f: FitxaRegidor): ColumnaTemps[] {
  return f.serie.filter((x) => x.enMandat || x.segons > 0).map((x) => ({ pleId: x.pleId, segons: x.segons, grupId: x.grupId, enMandat: x.enMandat }));
}
