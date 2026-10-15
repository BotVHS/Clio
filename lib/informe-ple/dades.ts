/**
 * Informe PDF de l'anàlisi IA d'un ple — contracte de dades (pur).
 *
 * El servidor (dades-server.ts) ho resol tot abans de dibuixar: noms de grups i
 * regidors amb el grup que tenien EL DIA DEL PLE, colors, composició del
 * consistori i temps de paraula exacte. El document (document.tsx) només
 * dibuixa: no consulta res.
 */

import type { AnalisiPle } from "../municipi-plens-ia";

export interface InformeGrup {
  /** id de Clio, o "__no_adscrit" */
  id: string;
  nom: string;
  sigles: string | null;
  /** #rrggbb */
  color: string;
  govern: boolean;
  /** Escons el dia del ple */
  escons: number;
}

export interface InformeRegidor {
  id: string;
  nom: string;
  /** Grup el dia del ple (id d'InformeGrup) */
  grupId: string | null;
  /** «Alcalde/ssa», «Regidor/a»... */
  rol: string;
  carrec: string | null;
  portaveu: boolean;
  /** Foto retallada en cercle (data URI PNG, ~120 px) o null si no en té */
  foto: string | null;
}

export interface InformeCompromis {
  numero: number;
  text: string;
  /** PENDENT_VERIFICACIO | EN_CURS | COMPLERT | PARCIAL | INCOMPLERT | DESCARTAT */
  estat: string;
  estatLabel: string;
  dataPrevista: string | null;
  autorRegidorId: string | null;
  grupId: string | null;
}

export interface InformeDades {
  municipi: { nom: string };
  ple: {
    /** «Ple de juny de 2026» (o el títol si no té període) */
    titol: string;
    /** Títol original del vídeo */
    subtitol: string | null;
    /** «juny 2026» */
    periode: string | null;
    /** ISO yyyy-mm-dd */
    dataCelebracio: string | null;
    duradaSegons: number | null;
    youtubeUrl: string;
    descripcio: string | null;
    ordreDia: string[];
    teActa: boolean;
  };
  analisi: AnalisiPle;
  /** Anàlisi antiga (v1) adaptada: hi pot faltar molta informació */
  analisiV1: boolean;
  /** Metadades de l'anàlisi acceptada */
  origen: { acceptadaAt: string | null; model: string | null; revisadaPer: string | null };
  /** Grups amb escons el dia del ple (ordre: govern primer, després per escons) */
  grups: InformeGrup[];
  /** Regidors en càrrec el dia del ple + qualsevol altre citat a l'anàlisi */
  regidors: InformeRegidor[];
  /** Temps de paraula exacte calculat per Clio (segons) */
  tempsParaula: {
    totalSegons: number;
    perGrup: { grupId: string | null; segons: number }[];
    perRegidor: { regidorId: string; segons: number }[];
    /** Segons de veus no identificades */
    noIdentificatSegons: number;
  } | null;
  /** Registre de compromisos de Clio d'aquest ple (amb l'estat de seguiment actual) */
  compromisos: InformeCompromis[];
  generat: { at: string; per: string };
}

/** Segons → «1:02:03» / «12:05» */
export function hhmmss(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s)) return "";
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

/** Enllaç al vídeo en un moment concret */
export function enllacVideo(youtubeUrl: string, segons: number | null | undefined): string {
  if (segons == null) return youtubeUrl;
  try {
    const u = new URL(youtubeUrl);
    // Enllaç directe a un fitxer (mp4...): fragment de mèdia #t= (el navegador hi salta)
    if (!/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i.test(u.hostname)) {
      u.hash = `t=${Math.floor(segons)}`;
      return u.toString();
    }
    u.searchParams.set("t", `${Math.floor(segons)}s`);
    return u.toString();
  } catch {
    return youtubeUrl;
  }
}
