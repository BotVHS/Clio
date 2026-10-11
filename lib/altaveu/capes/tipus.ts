/**
 * Altaveu v3 — REGISTRE DE TIPUS DE CAPA (ClipCapa, lib/altaveu/edicio.ts).
 * Definició PURA i compartida (client i servidor): esquema de les `props`,
 * valors per defecte, recursos que fa servir i mida natural. El render i la
 * previsualització en tenen registres propis:
 *   - lib/altaveu/render/registre/clips/<id>.ts (com es renderitza amb ffmpeg o per píxel)
 *   - components/altaveu/motor/registre/capes/<id>.tsx (com es previsualitza)
 *
 * Afegir un tipus de capa = crear lib/altaveu/capes/<id>.ts i llistar-lo a
 * l'índex del paquet (lib/altaveu/capes/index.ts → paquets).
 * NO importis ./edicio en temps d'execució (edicio.ts importa aquest registre).
 */

import type { z } from "zod";
import type { FormatClip } from "../base";

export interface TipusCapa<P extends Record<string, unknown> = Record<string, unknown>> {
  /** = ClipCapa.capa */
  id: string;
  nom: string;
  /** Funció (ID del pla v3) per a la documentació i la galeria */
  funcio: string;
  /** Esquema zod de `props` */
  props: z.ZodType<P>;
  /** Props per defecte d'una capa nova en un format */
  defecte: (format: FormatClip) => P;
  /** Durada per defecte (s) */
  duradaDefecte: number;
  /** Mida natural (px de referència, costat curt 1080) a escala 1: base de la transformació */
  mida: (props: P, format: FormatClip) => { w: number; h: number };
  /** Recursos (VideoRecurs) que fa servir (p. ex. el PDF d'un document, E8) */
  recursos?: (props: P) => string[];
  /** Pista on va per defecte */
  pista: "grafics" | "video";
  /** Mostrar a la galeria de gràfics */
  galeria?: boolean;
  fase: "mvp" | "3";
}
