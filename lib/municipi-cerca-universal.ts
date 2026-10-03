/**
 * Cercador universal d'un espai municipal — contracte (part pura, client + servidor).
 *
 * Una sola consulta sobre totes les fonts del municipi a les quals l'usuari té
 * accés: transcripcions i ordres del dia dels plens, decrets d'alcaldia,
 * acords de la Junta de Govern Local i compromisos. Híbrida (semàntica amb el
 * mateix model d'embeddings de Clio + coincidència literal).
 *
 * GET {apiBase}/cerca?q=&fonts=PLE,TRANSCRIPCIO,DECRET,JUNTA,COMPROMIS&desde=YYYY-MM-DD&fins=YYYY-MM-DD&limit=
 */

export const FONTS_CERCA = ["TRANSCRIPCIO", "PLE", "DECRET", "JUNTA", "COMPROMIS"] as const;
export type FontCerca = (typeof FONTS_CERCA)[number];

export const FONT_CERCA_INFO: Record<FontCerca, { label: string; plural: string; color: string; permis: "plens" | "decrets" | "juntes" }> = {
  TRANSCRIPCIO: { label: "Intervenció al ple", plural: "Intervencions", color: "indigo", permis: "plens" },
  PLE: { label: "Ple", plural: "Plens", color: "sky", permis: "plens" },
  DECRET: { label: "Decret", plural: "Decrets", color: "amber", permis: "decrets" },
  JUNTA: { label: "Junta de Govern", plural: "Junta de Govern", color: "emerald", permis: "juntes" },
  COMPROMIS: { label: "Compromís", plural: "Compromisos", color: "violet", permis: "plens" },
};

export interface HitUniversal {
  font: FontCerca;
  id: string;
  titol: string;
  text: string;
  /** Data del document (ISO) */
  data: string | null;
  /** Ruta dins l'espai (sense basePath) */
  ruta: string;
  score: number;
  coincidencia: "semantica" | "literal" | "ambdues";
  /** Qui parla (transcripcions) */
  regidor?: { nom: string; grupNom: string | null; color: string | null } | null;
  parlant?: string | null;
  /** Segon del vídeo (transcripcions) */
  inici?: number | null;
  categoria?: string | null;
  importTotal?: number | null;
  /** Expedient (JGL) o número (decret) */
  referencia?: string | null;
  /** Estat (compromisos) */
  estat?: string | null;
}

export interface CercaUniversalResponse {
  hits: HitUniversal[];
  /** Recompte per font (abans de limitar) */
  perFont: Partial<Record<FontCerca, number>>;
  /** Fonts que l'usuari pot consultar */
  fontsDisponibles: FontCerca[];
  mode: "hibrid" | "literal";
  tookMs: number;
}
