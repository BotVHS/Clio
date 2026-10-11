/**
 * Altaveu v2 — fonts de recursos (paquet D; docs/altaveu/v2-pla.md §8).
 * STUB de la Fase 0: `crearRecurs` és el contracte que fa servir A
 * (POST /api/altaveu/projectes amb `pleMunicipal`) i D (POST /api/altaveu/recursos).
 * NOMÉS servidor.
 */

import type { Prisma, VideoRecurs } from "@prisma/client";
import type { OrigenRecursTipus, SegmentContext } from "../base";
import type { ContextAltaveu } from "../acces";
import type { OrigenRecursInput } from "../api";

/** Entrada de la preparació: URL HTTP (amb capçaleres), fitxer local o pujada completada */
export type EntradaPreparacio =
  | { tipus: "url"; url: string; capcaleres?: Record<string, string>; inici?: number; fi?: number }
  | { tipus: "fitxer"; path: string; inici?: number; fi?: number };

export interface FontRecursos<I> {
  origen: OrigenRecursTipus;
  /** Valida permisos i calcula hashOrigen; retorna un recurs reutilitzable si ja n'hi ha un que cobreix la petició */
  resol(ctx: ContextAltaveu, input: I): Promise<{ crear: Prisma.VideoRecursCreateInput } | { reutilitza: string; ampliar?: { inici: number; fi: number } }>;
  /** Obté el fitxer d'entrada (URL HTTP amb capçaleres, camí local o fitxer pujat) */
  entrada(recurs: VideoRecurs, signal: AbortSignal): Promise<EntradaPreparacio>;
  /** Transcripció i parlants en temps del recurs, si n'hi ha */
  transcripcio?(recurs: VideoRecurs): Promise<{ segments: SegmentContext[]; parla: Array<[number, number]> } | null>;
}

export interface OpcionsCrearRecurs {
  /** Àmbit municipal (slug) quan l'origen no el fixa (pujades, YouTube…) */
  espaiSlug?: string | null;
  /** Projecte on s'afegirà (per comprovar l'àmbit abans de crear-lo) */
  projecteId?: string | null;
  nom?: string;
}

/**
 * Crea (o reutilitza i, si cal, amplia) un recurs i l'encua per preparar-lo.
 * Llança si l'usuari no té permís per a l'origen (A/D en fan 404/403).
 */
export async function crearRecurs(ctx: ContextAltaveu, origen: OrigenRecursInput, opcions: OpcionsCrearRecurs = {}): Promise<{ recurs: VideoRecurs; reutilitzat: boolean }> {
  void ctx;
  void opcions;
  throw new Error(`NotImplemented: crearRecurs(${origen.tipus}) (paquet D)`);
}
