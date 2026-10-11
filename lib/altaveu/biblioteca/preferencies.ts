/**
 * Altaveu v3 (P6) — preferències de la biblioteca per usuari (favorits i
 * recents), desades a VideoPreferencies.dades.biblioteca al costat de les de
 * l'editor (F4: lib/altaveu/api-v3.ts preferenciesEditorSchema).
 */

import { z } from "zod";

const ref = z.string().regex(/^(bib:)?[a-z0-9-]{1,64}$/);

export const preferenciesBibliotecaSchema = z.object({
  favorits: z.array(ref).max(200).default([]),
  recents: z.array(ref).max(30).default([]),
});
export type PreferenciesBiblioteca = z.infer<typeof preferenciesBibliotecaSchema>;

/** Afegeix una referència als recents (sense duplicats, la més nova primer) */
export function ambRecent(p: PreferenciesBiblioteca, r: string, max = 12): PreferenciesBiblioteca {
  return { ...p, recents: [r, ...p.recents.filter((x) => x !== r)].slice(0, max) };
}

export function alternaFavorit(p: PreferenciesBiblioteca, r: string): PreferenciesBiblioteca {
  return { ...p, favorits: p.favorits.includes(r) ? p.favorits.filter((x) => x !== r) : [...p.favorits, r] };
}
