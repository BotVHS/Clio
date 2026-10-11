/**
 * Accions de SEQÜÈNCIES (C4 niades, C10 diverses línies de temps, C11
 * multicàmera): les primitives del contracte v3. Propietari: P3 (C4, C10);
 * P1 hi afegeix la creació de multicàmeres a ./text.ts o un fitxer propi.
 */

import { nouId, type FormatClip } from "../base";
import { SEQUENCIA_PRINCIPAL, duckingDefecte, subtitolsV2DePlantilla, trobaSequencia, type Edicio, type Pista, type Sequencia } from "../edicio";
import { clona, muta } from "./comuns";

/** Crea una seqüència buida (amb una pista principal) i en retorna l'id */
export function creaSequencia(e0: Edicio, opcions: { nom?: string; tipus?: Sequencia["tipus"]; format?: FormatClip } = {}): { e: Edicio; id: string } {
  const id = nouId("q");
  const format = opcions.format ?? e0.formatPrincipal;
  const pistes: Pista[] = [{ id: nouId("p"), nom: "Principal", tipus: "video", principal: true, clips: [] }];
  const e = muta(e0, (e) => {
    const n = (e.sequencies?.length ?? 0) + 2;
    (e.sequencies ??= []).push({
      id,
      nom: opcions.nom ?? `Seqüència ${n}`,
      tipus: opcions.tipus ?? "linia",
      pistes,
      transicions: [],
      subtitols: { ...subtitolsV2DePlantilla(e.subtitols.plantilla, format), activat: false },
      ducking: duckingDefecte(),
      marcadors: [],
      ...(opcions.format && opcions.format !== e.formatPrincipal ? { formatPrincipal: opcions.format } : {}),
    });
  });
  return { e, id };
}

export function renomenaSequencia(e0: Edicio, id: string, nom: string): Edicio {
  if (id === SEQUENCIA_PRINCIPAL) return muta(e0, (e) => (e.nomPrincipal = nom));
  if (!trobaSequencia(e0, id)) return e0;
  return muta(e0, (e) => {
    const q = e.sequencies!.find((x) => x.id === id)!;
    q.nom = nom;
  });
}

/** Duplica una seqüència (ids de clips i pistes nous) */
export function duplicaSequencia(e0: Edicio, id: string): { e: Edicio; id: string | null } {
  const q = trobaSequencia(e0, id);
  if (!q) return { e: e0, id: null };
  const nou = clona(q);
  nou.id = nouId("q");
  nou.nom = `${q.nom} (còpia)`;
  const mapa = new Map<string, string>();
  for (const p of nou.pistes) {
    p.id = nouId("p");
    for (const c of p.clips) {
      const n = nouId("c");
      mapa.set(c.id, n);
      c.id = n;
    }
  }
  nou.transicions = nou.transicions.map((t) => ({ ...t, id: nouId("t"), clipA: mapa.get(t.clipA) ?? t.clipA, clipB: mapa.get(t.clipB) ?? t.clipB }));
  if (nou.subtitols) nou.subtitols.linies = nou.subtitols.linies.map((l) => ({ ...l, id: nouId("s"), clipId: l.clipId ? mapa.get(l.clipId) ?? null : null }));
  return { e: muta(e0, (e) => (e.sequencies ??= []).push(nou)), id: nou.id };
}

/** Elimina una seqüència si cap clip no hi fa referència */
export function eliminaSequencia(e0: Edicio, id: string): Edicio {
  if (!trobaSequencia(e0, id)) return e0;
  const usada = [...e0.pistes, ...(e0.sequencies ?? []).flatMap((q) => q.pistes)].some((p) => (p.clips as Array<{ tipus: string; sequenciaId?: string }>).some((c) => (c.tipus === "sequencia" || c.tipus === "multicam") && c.sequenciaId === id));
  if (usada) return e0;
  return muta(e0, (e) => {
    e.sequencies = (e.sequencies ?? []).filter((q) => q.id !== id);
  });
}
