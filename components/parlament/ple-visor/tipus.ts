/**
 * View model del visor de sessions (Ple i comissions) del mòdul Parlament.
 *
 * Independent de Prisma i de l'API: l'adaptador (`adaptador.ts`) converteix
 * la resposta de `.../sessions/[id]/visor` en aquest model. Els temps són
 * sempre segons relatius a l'inici de la seva font de vídeo.
 */

import type { GrupRef, Vots } from "../ui/viz";

export type TipusFont = "hls" | "mp4";

/** Un fitxer de vídeo del Canal Parlament (una sessió pot tenir-ne diversos: matí, tarda...). */
export interface VisorFont {
  id: string;
  /** «Sessió del matí», «Fragment 2»... */
  titol: string;
  url: string | null;
  tipus: TipusFont;
  /** Durada en segons (si es coneix) */
  durada?: number | null;
  /** Hora de rellotge del segon 0 («09:00:00») */
  horaInici?: string | null;
  /** Fitxa del vídeo al Canal Parlament */
  canalUrl?: string | null;
  /** Segon on comença la sessió (el visor s'hi situa en obrir-se) */
  offsetInici?: number | null;
  /** Còpia descarregada al Drive (MP4 servit per trossos des de Clio) */
  local?: boolean;
  /** HLS del Canal per si la còpia local no es pot reproduir */
  urlAlternativa?: string | null;
  /** Fitxer al Drive (/arxius?obrir=...) quan s'ha descarregat */
  driveHref?: string | null;
}

/** Persona que intervé (diputat, membre del Govern, Mesa, compareixent). */
export interface VisorOrador {
  /** Clau estable: diputatId si n'hi ha; si no, el nom normalitzat */
  clau: string;
  nom: string;
  foto?: string | null;
  grup?: (GrupRef & { codi?: string | null }) | null;
  /** «Portaveu», «Consellera de Salut», «President del Parlament» */
  carrec?: string | null;
  govern?: boolean;
  /** Diputat del grup propi */
  propi?: boolean;
  diputatId?: string | null;
  href?: string | null;
}

/** Una intervenció dins del vídeo. */
export interface VisorSegment {
  id: string;
  fontId: string;
  /** Segon d'inici dins de la font */
  inici: number;
  /** Segon final dins de la font */
  fi: number;
  oradorClau: string;
  /** «Exposició», «Rèplica», «Pregunta»... */
  actuacio?: string | null;
  /** Clau del punt de l'ordre del dia on s'emmarca */
  punt?: string | null;
  /** Transcripció de la intervenció (paràgrafs separats per salts de línia) */
  text?: string | null;
  /** Transcripció pròpia (WhisperX): veu i segments, per corregir-ne l'orador */
  parlantIa?: { transcripcioId: string; speaker: string | null; segments?: number[] };
}

export interface VisorPunt {
  /** Clau estable (els segments hi apunten amb `punt`) */
  clau: string;
  /** Número publicat a l'ordre del dia (null si només surt al Canal) */
  ordre: number | string | null;
  titol: string;
  fontId?: string | null;
  inici?: number | null;
  fi?: number | null;
  resultat?: string | null;
  vots?: Vots | null;
  numExpedient?: string | null;
  tipologia?: string | null;
  /** Iniciativa del grup propi */
  propi?: boolean;
  /** «Debat i votació del dictamen», «Substanciació»... */
  tramit?: string | null;
  /** Proponents tal com surten a l'ordre del dia («GP Junts») */
  proponents?: string | null;
  /** Cos de la iniciativa (què es pregunta / proposa), si el servidor l'envia */
  cos?: string | null;
  /** Fitxa de la iniciativa a Clio */
  href?: string | null;
}

export interface VisorPle {
  titol: string;
  /** Pàgina de la sessió al Canal Parlament (enllaç de reserva sense vídeo) */
  canalUrl?: string | null;
  fonts: VisorFont[];
  oradors: VisorOrador[];
  segments: VisorSegment[];
  punts: VisorPunt[];
  /** Origen de la transcripció (DSPC, transcripció provisional...) */
  transcripcio?: { label: string; href?: string | null; provisional?: boolean } | null;
}

/** Posició de reproducció: font + segon. */
export interface Posicio {
  fontId: string;
  t: number;
}
