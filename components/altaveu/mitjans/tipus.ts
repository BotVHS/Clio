/**
 * Tipus compartits entre les rutes de fonts (app/api/altaveu/fonts/**) i les
 * pestanyes de Mitjans. Purs (importables al client i al servidor).
 */

/** Torn d'un ple (pestanya Plens; arrossegable a la línia de temps). */
export interface TornFont {
  idx: number;
  inici: number;
  fi: number;
  regidorId: string | null;
  nom: string;
  grup: string | null;
  color: string | null;
  text: string;
}

/** Intervenció d'un vídeo del Parlament (pestanya Parlament). */
export interface IntervencioFont {
  inici: number;
  fi: number;
  orador: string;
  grup: string | null;
  tipus: string | null;
}

/** Tipus MIME de l'arrossegament de recursos cap a la línia de temps de l'editor. */
export const MIME_RECURS = "application/x-altaveu-recurs";

/**
 * Contingut de l'arrossegament (`dataTransfer.setData(MIME_RECURS, JSON)`).
 * `entrada`/`sortida` en temps del recurs (= temps de l'origen); si falten, tot el recurs.
 * `crear` (torns de ple o del Parlament): el recurs encara no existeix; l'editor
 * l'ha de crear amb POST /api/altaveu/recursos abans d'inserir-lo (o fer servir
 * `onAfegeix`, que ja ho fa).
 */
export interface DragRecurs {
  recursId: string | null;
  tipus: "VIDEO" | "AUDIO" | "IMATGE";
  entrada?: number;
  sortida?: number;
  durada?: number | null;
  nom?: string;
  crear?: import("@/lib/altaveu/api").OrigenRecursInput;
}
