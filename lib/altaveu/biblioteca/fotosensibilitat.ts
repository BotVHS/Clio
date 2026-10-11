/**
 * Altaveu v3 (P6) — FOTOSENSIBILITAT de l'edició (docs/altaveu/biblioteca-efectes.md §9.3). Pur.
 *
 * Política: `risc: "alt"` → amagat per defecte a la galeria, diàleg de
 * confirmació en aplicar-lo i avís en exportar; `risc: "baix"` → insígnia.
 */

import { entradaBiblioteca } from "../cataleg/biblioteca";
import type { Clip, Edicio } from "../edicio";

export type Risc = "cap" | "baix" | "alt";

const NATIUS: Record<string, Risc> = { "fos-blanc": "baix", glitch: "baix" };

/** Risc de flaixos d'una referència de transició o efecte */
export function riscRef(ref: string): Risc {
  const b = entradaBiblioteca(ref);
  if (b) return b.fotosensibilitat.risc;
  return NATIUS[ref] ?? "cap";
}

export function motiuRisc(ref: string): string | undefined {
  return entradaBiblioteca(ref)?.fotosensibilitat.motiu;
}

export interface AvisFotosensibilitat {
  ref: string;
  nom: string;
  risc: Exclude<Risc, "cap">;
  on: "transicio" | "efecte";
  /** transició: id; efecte: id del clip */
  id: string;
  /** instant de la línia de temps (seqüència on és) */
  t: number;
  sequenciaId: string | null;
}

function nomRef(ref: string): string {
  return entradaBiblioteca(ref)?.nom ?? ref;
}

/** Transicions i efectes de risc (alt primer) de totes les seqüències */
export function avisosFotosensibilitat(e: Edicio): AvisFotosensibilitat[] {
  const out: AvisFotosensibilitat[] = [];
  const visita = (pistes: Edicio["pistes"], transicions: Edicio["transicions"], sequenciaId: string | null) => {
    const clips = new Map<string, Clip>();
    for (const p of pistes) for (const c of p.clips as Clip[]) clips.set(c.id, c);
    for (const t of transicions) {
      const r = riscRef(t.tipus);
      if (r !== "cap") out.push({ ref: t.tipus, nom: nomRef(t.tipus), risc: r, on: "transicio", id: t.id, t: clips.get(t.clipB)?.inici ?? 0, sequenciaId });
    }
    for (const c of Array.from(clips.values())) {
      if (!("efectes" in c) || !Array.isArray(c.efectes)) continue;
      for (const ef of c.efectes) {
        if (!ef.actiu) continue;
        const r = riscRef(ef.efecte);
        if (r !== "cap") out.push({ ref: ef.efecte, nom: nomRef(ef.efecte), risc: r, on: "efecte", id: c.id, t: c.inici, sequenciaId });
      }
    }
  };
  visita(e.pistes, e.transicions, null);
  for (const s of e.sequencies ?? []) visita(s.pistes, s.transicions, s.id);
  return out.sort((a, b) => (a.risc === b.risc ? a.t - b.t : a.risc === "alt" ? -1 : 1));
}

export function teRiscAlt(e: Edicio): boolean {
  return avisosFotosensibilitat(e).some((a) => a.risc === "alt");
}

export const TEXT_RISC_ALT = "Aquesta transició té flaixos ràpids que poden afectar persones amb epilèpsia fotosensible.";
