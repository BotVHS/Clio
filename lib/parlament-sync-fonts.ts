/**
 * Registre de les fonts de sincronització del mòdul Parlament. NOMÉS servidor.
 *
 * Per afegir una font nova: implementa `FontSync` (lib/parlament-sync.ts) en un
 * fitxer propi i afegeix-la a la llista. El runner (executaFont) s'encarrega del
 * bloqueig per espai+font, de l'historial i de la programació segons `cadencia`
 * (HORARIA → cada hora; DIARIA → de matinada; MANUAL → només «Sincronitza ara»).
 * La pantalla Configuració → Sincronització les llista automàticament.
 *
 * L'ordre de la llista és l'ordre d'execució dins d'una mateixa cadència (p. ex.
 * la composició abans que les iniciatives, que en fan servir els grups).
 */

import type { FontSync } from "./parlament-sync-tipus";
import { FONT_COMPOSICIO } from "./parlament-sync-composicio";
import { FONT_INICIATIVES, FONT_INICIATIVES_ACTIVES } from "./parlament-iniciatives-sync";
import { FONTS_SESSIONS } from "./parlament-sessions-sync";
import { FONT_ADSCRIPCIONS } from "./parlament-siap-api";
import { FONT_VIDEOS_INICIATIVES } from "./parlament-videos-iniciatives";
import { FONT_DOCUMENTS } from "./parlament-documents";
import { FONT_CERCA_INDEX } from "./parlament-cerca-index";
import { FONT_TRANSCRIPCIO_IA } from "./parlament-transcripcio-ia";
import { FONT_VIDEOS_DESCARREGA } from "./parlament-videos-descarrega";

export const FONTS_SYNC: FontSync[] = [
  // Composició i catàlegs (API JSON) abans de tot: la resta en fa servir els codis
  FONT_COMPOSICIO,
  FONT_ADSCRIPCIONS,
  FONT_INICIATIVES_ACTIVES,
  FONT_INICIATIVES,
  // Òrgans, agenda, sessions, Canal Parlament i intervencions del Govern
  ...FONTS_SESSIONS,
  // Vídeos del Canal per iniciativa (aprofita els vídeos de sessions ja desats)
  FONT_VIDEOS_INICIATIVES,
  // Vídeos sense torns del Canal: transcripció i diarització amb IA (WhisperX a RunPod, en segon pla)
  FONT_TRANSCRIPCIO_IA,
  // Còpia local (MP4) dels vídeos del Ple i de les comissions al Drive (en segon pla)
  FONT_VIDEOS_DESCARREGA,
  // Text dels documents citats (BOPC, DSPC, transcripcions) i, al final de tot,
  // l'índex de cerca incremental (fragments + embeddings + Meilisearch)
  FONT_DOCUMENTS,
  FONT_CERCA_INDEX,
];

export function fontSync(clau: string): FontSync | null {
  return FONTS_SYNC.find((f) => f.clau === clau) ?? null;
}
