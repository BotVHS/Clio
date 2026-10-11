/**
 * Altaveu v2 — preparació de recursos (paquet D; docs/altaveu/v2-pla.md §8).
 * STUB de la Fase 0: la signatura és el contracte amb la cua (lib/altaveu/cua.ts).
 * NOMÉS servidor.
 */

export interface OpcionsPreparacio {
  /** S'avorta en cancel·lar el recurs o aturar el servidor */
  signal?: AbortSignal;
  /** Intent (1 = el primer) per als reintents */
  intent?: number;
}

/**
 * Descarrega (o llegeix) l'origen, normalitza el mezzanine i genera proxys,
 * sprite, ona, pòster, plans, `parla` i transcripció. Amb `ampliar`, estén
 * l'interval descarregat i incrementa `fitxerRevisio`. En acabar, encua les
 * exportacions pendents (`exportarEnLlest`) dels projectes amb tots els
 * recursos LLEST.
 */
export async function processarRecurs(recursId: string, ampliar?: { inici: number; fi: number } | null, opcions: OpcionsPreparacio = {}): Promise<void> {
  void ampliar;
  void opcions;
  throw new Error(`NotImplemented: processarRecurs(${recursId}) (paquet D)`);
}
