/**
 * Informe PDF — utilitats pures: resolució d'ids, etiquetes, dates i tipografia catalana.
 */

import type { AnalisiPle, SentitVot } from "../municipi-plens-ia";
import type { InformeDades, InformeGrup, InformeRegidor } from "./dades";

// ─── Etiquetes pròpies de l'informe ──────────────────────────────────────────

export const FONT_VOT_LABEL: Record<string, string> = {
  ACTA: "Segons l’acta oficial",
  TRANSCRIPCIO: "Segons la transcripció del vídeo",
  AMBDUES: "L’acta i el vídeo coincideixen",
};

/** Postures en l'ordre de lectura de l'informe */
export const ORDRE_POSTURA = ["DEFENSA", "CRITICA", "QUESTIONA", "NEUTRAL"] as const;

/** Etiqueta curta per a la matriu de vots */
export const SENTIT_CURT: Record<SentitVot, string> = {
  FAVOR: "Favor",
  CONTRA: "Contra",
  ABSTENCIO: "Abst.",
  ABSENT: "Absent",
  DIVIDIT: "Dividit",
};

export function intensitatLabel(v: number): string {
  if (v >= 0.75) return "Molt alta";
  if (v >= 0.5) return "Alta";
  if (v >= 0.25) return "Moderada";
  return "Baixa";
}

export function sentimentLabel(v: number): string {
  if (v <= -0.6) return "Molt negatiu";
  if (v <= -0.2) return "Negatiu";
  if (v < 0.2) return "Neutre";
  if (v < 0.6) return "Positiu";
  return "Molt positiu";
}

export function nivellLabel(v: number): string {
  if (v >= 0.75) return "Molt alta";
  if (v >= 0.5) return "Alta";
  if (v >= 0.25) return "Mitjana";
  return "Baixa";
}

export function respostaLabel(v: boolean | null | undefined, teResposta: boolean): string {
  if (!teResposta) return "Sense resposta durant la sessió";
  if (v === true) return "Respon la pregunta";
  if (v === false) return "No respon la pregunta";
  return "Valoració no concloent";
}

// ─── Tipografia ──────────────────────────────────────────────────────────────

/** Apòstrofs i cometes tipogràfics, punt volat i guions: «l’acta», «text». */
export function t(s: string | null | undefined): string {
  if (!s) return "";
  return s
    .replace(/l\.l/g, "l·l")
    .replace(/(\w)'(\w)/g, "$1’$2")
    .replace(/'(\w)/g, "’$1")
    .replace(/(\w)'/g, "$1’")
    .replace(/"([^"]+)"/g, "«$1»")
    .replace(/“([^”]+)”/g, "«$1»")
    .replace(/ - /g, " – ")
    .replace(/\.\.\./g, "…")
    .replace(/(\d) ?%/g, "$1\u00a0%")
    .trim();
}

/** Comença per vocal o h muda? (per elidir «de» → «d’») */
function vocalInicial(s: string): boolean {
  return /^[aeiouàèéíòóúAEIOUÀÈÉÍÒÓÚ]|^[hH][aeiouàèéíòóú]/.test(s.trim()) && !/^(?:[iu][aeiou]|hi[aeou]|hu[aei])/i.test(s.trim());
}

/** «de Marc Torres» / «d’Elena Vidal» */
export function de(nom: string): string {
  return vocalInicial(nom) ? `d’${nom}` : `de ${nom}`;
}

/** Primera lletra en majúscula */
export function majuscula(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/** Retalla en una paraula sencera */
export function retalla(s: string, max: number): string {
  if (s.length <= max) return s;
  const tall = s.slice(0, max - 1);
  const esp = tall.lastIndexOf(" ");
  return `${(esp > max * 0.6 ? tall.slice(0, esp) : tall).replace(/[\s,;:.–-]+$/, "")}…`;
}

// ─── Dates i durades ─────────────────────────────────────────────────────────

const MESOS = ["gener", "febrer", "març", "abril", "maig", "juny", "juliol", "agost", "setembre", "octubre", "novembre", "desembre"];
const DIES = ["diumenge", "dilluns", "dimarts", "dimecres", "dijous", "divendres", "dissabte"];

function mesAmbDe(m: number): string {
  const nom = MESOS[m];
  return /^[aeiou]/.test(nom) ? `d’${nom}` : `de ${nom}`;
}

/** yyyy-mm-dd → «28 de juny de 2026» (opcionalment amb el dia de la setmana) */
export function dataLlarga(iso: string | null | undefined, ambDia = false): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const [any, mes, dia] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  const base = `${dia} ${mesAmbDe(mes)} de ${any}`;
  if (!ambDia) return base;
  const dow = new Date(Date.UTC(any, mes, dia)).getUTCDay();
  return `${majuscula(DIES[dow])}, ${base}`;
}

/** yyyy-mm-dd → «31/12/2026» */
export function dataCurta(iso: string | null | undefined): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${Number(m[3])}/${Number(m[2])}/${m[1]}` : iso;
}

/** ISO amb hora → «2 d’octubre de 2026, a les 15.54 h» (hora de Catalunya) */
export function dataHora(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
        .formatToParts(d)
        .map((p) => [p.type, p.value]),
    );
    return `${dataLlarga(`${parts.year}-${parts.month}-${parts.day}`)}, a les ${parts.hour}.${parts.minute} h`;
  } catch {
    return dataLlarga(iso.slice(0, 10));
  }
}

/** Segons → «0:20:40» (sempre amb hores: és la marca del marge) */
export function marca(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s)) return "";
  const x = Math.max(0, Math.floor(s));
  return `${Math.floor(x / 3600)}:${String(Math.floor((x % 3600) / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
}

/** Segons → «1 h 12 min» / «19 min» / «45 s» */
export function durada(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s)) return "";
  const x = Math.round(s);
  if (x < 60) return `${x} s`;
  const h = Math.floor(x / 3600);
  const m = Math.round((x % 3600) / 60);
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Segons → «12:05» (minuts:segons; per a taules de temps) */
export function minSeg(s: number): string {
  const x = Math.max(0, Math.round(s));
  const h = Math.floor(x / 3600);
  const m = Math.floor((x % 3600) / 60);
  const sec = x % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

/** 0.4567 → «45,7 %» */
export function pct(v: number, decimals = 0): string {
  return `${(v * 100).toFixed(decimals).replace(".", ",")} %`;
}

export function num(v: number): string {
  return v.toLocaleString("ca-ES");
}

// ─── Resolució d'ids ─────────────────────────────────────────────────────────

export interface Resolutor {
  grup: (id: string | null | undefined) => InformeGrup | undefined;
  regidor: (id: string | null | undefined) => InformeRegidor | undefined;
  /** Sigles del grup o abreviació del nom */
  sigles: (id: string | null | undefined) => string;
  nomGrup: (id: string | null | undefined) => string;
  nomRegidor: (id: string | null | undefined) => string;
  /** Grup del regidor el dia del ple */
  grupDe: (regidorId: string | null | undefined) => InformeGrup | undefined;
  color: (grupId: string | null | undefined) => string;
}

export const REGIDOR_DESCONEGUT = "Regidor/a no identificat/da";
export const GRUP_DESCONEGUT = "Grup no identificat";

export function siglesDe(g: InformeGrup): string {
  if (g.sigles?.trim()) return g.sigles.trim();
  const paraules = g.nom.split(/\s+/).filter((w) => w.length > 2 && !/^(dels?|les|per|amb|i)$/i.test(w));
  return (
    paraules
      .map((w) => w[0])
      .join("")
      .toUpperCase() || g.nom.slice(0, 3).toUpperCase()
  ).slice(0, 5);
}

export function resolutor(d: InformeDades): Resolutor {
  return resolutorDe(d.grups, d.regidors);
}

/** Resolutor a partir de les llistes de grups i regidors (compartit amb la fitxa del regidor) */
export function resolutorDe(grupsLlista: InformeGrup[], regidorsLlista: InformeRegidor[]): Resolutor {
  const grups = new Map(grupsLlista.map((g) => [g.id, g]));
  const regidors = new Map(regidorsLlista.map((r) => [r.id, r]));
  const grup = (id: string | null | undefined) => (id ? grups.get(id) : undefined);
  const regidor = (id: string | null | undefined) => (id ? regidors.get(id) : undefined);
  return {
    grup,
    regidor,
    sigles: (id) => {
      const g = grup(id);
      return g ? siglesDe(g) : "—";
    },
    nomGrup: (id) => grup(id)?.nom ?? GRUP_DESCONEGUT,
    nomRegidor: (id) => regidor(id)?.nom ?? REGIDOR_DESCONEGUT,
    grupDe: (rid) => grup(regidor(rid)?.grupId),
    color: (id) => grup(id)?.color ?? "#9b958c",
  };
}

// ─── Derivats de l'anàlisi ───────────────────────────────────────────────────

export interface FilaVot {
  numero: string | null;
  titol: string;
  resultat: string;
  unanimitat?: boolean;
  vots: Record<string, SentitVot>;
  votsIndividuals?: Record<string, SentitVot>;
  inici?: number;
}

/** Votacions: dels punts si n'hi ha; si no, de la llista compatible amb la v1 */
export function filesVot(a: AnalisiPle): FilaVot[] {
  const dePunts = a.punts
    .filter((p) => p.votacio)
    .map((p) => ({
      numero: p.numero ?? null,
      titol: p.titol,
      resultat: p.votacio!.resultat,
      unanimitat: p.votacio!.unanimitat,
      vots: p.votacio!.vots ?? {},
      votsIndividuals: p.votacio!.votsIndividuals,
      inici: p.votacio!.inici ?? p.inici,
    }));
  if (dePunts.length) return dePunts;
  return a.votacions.map((v) => {
    const m = /^\s*(\d{1,3}[a-z]?)[.)\-–:]\s*(.+)$/i.exec(v.punt);
    return { numero: m ? m[1] : null, titol: m ? m[2] : v.punt, resultat: v.resultat, unanimitat: v.unanimitat, vots: v.vots ?? {}, inici: v.inici };
  });
}

/** Coincidència de vot entre dos grups (proporció de votacions amb el mateix sentit) */
export function coincidencia(files: FilaVot[], a: string, b: string): { iguals: number; n: number } {
  let iguals = 0;
  let n = 0;
  for (const f of files) {
    const va = f.vots[a];
    const vb = f.vots[b];
    if (!va || !vb || va === "ABSENT" || vb === "ABSENT") continue;
    n++;
    if (va === vb) iguals++;
  }
  return { iguals, n };
}

/** Normalitza un text per comparar-lo (compromisos de l'anàlisi ↔ registre) */
export function clauText(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
