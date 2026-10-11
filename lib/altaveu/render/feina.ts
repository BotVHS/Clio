/**
 * Altaveu v2 — feina de render d'una exportació (paquet B; docs/altaveu/v2-pla.md §9).
 * STUB de la Fase 0: la signatura és el contracte amb la cua (lib/altaveu/cua.ts).
 * NOMÉS servidor.
 */

export interface OpcionsRender {
  /** S'avorta en cancel·lar l'exportació o aturar el servidor */
  signal?: AbortSignal;
  /** Intent (1 = el primer) per als reintents */
  intent?: number;
}

/** Renderitza VideoExport `exportId` (MP4, SRT, pòster i capítols) i n'actualitza l'estat. */
export async function renderitzarExport(exportId: string, opcions: OpcionsRender = {}): Promise<void> {
  void opcions;
  throw new Error(`NotImplemented: renderitzarExport(${exportId}) (paquet B)`);
}
