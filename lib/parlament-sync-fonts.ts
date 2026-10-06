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

export const FONTS_SYNC: FontSync[] = [
  FONT_COMPOSICIO,
  FONT_INICIATIVES_ACTIVES,
  FONT_INICIATIVES,
  // Òrgans, agenda, sessions, Canal Parlament i intervencions del Govern
  ...FONTS_SESSIONS,
];

export function fontSync(clau: string): FontSync | null {
  return FONTS_SYNC.find((f) => f.clau === clau) ?? null;
}
