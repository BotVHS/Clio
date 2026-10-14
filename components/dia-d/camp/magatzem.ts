"use client";

/**
 * App de camp — emmagatzematge local a IndexedDB (base `clio-diad`):
 *  - `sortida`: la cua d'enviament (keyPath `id`; admet Blobs per a les fotos).
 *  - `dades`: còpia de les dades per treballar sense connexió (jo, esborranys d'acta,
 *    respostes locals de checklist…), amb clau de text.
 * Si IndexedDB no és disponible (navegació privada antiga), tot funciona en memòria.
 */

import { DIAD_IDB } from "@/lib/diad-contracte";
import type { ElementSortida } from "./cuaCore";
import type { MagatzemSortida } from "./CuaSortida";

const VERSIO = 1;
const [SORTIDA, DADES] = DIAD_IDB.magatzems;

let bd: Promise<IDBDatabase | null> | null = null;
const memoria = { sortida: new Map<string, ElementSortida>(), dades: new Map<string, unknown>() };

function obre(): Promise<IDBDatabase | null> {
  if (bd) return bd;
  bd = new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(DIAD_IDB.nom, VERSIO);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SORTIDA)) db.createObjectStore(SORTIDA, { keyPath: "id" });
        if (!db.objectStoreNames.contains(DADES)) db.createObjectStore(DADES);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return bd;
}

function peticio<T>(magatzem: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T | null> {
  return obre().then(
    (db) =>
      new Promise<T | null>((resolve) => {
        if (!db) return resolve(null);
        try {
          const t = db.transaction(magatzem, mode);
          const r = fn(t.objectStore(magatzem));
          r.onsuccess = () => resolve((r.result as T) ?? null);
          r.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      })
  );
}

/** Persistència de la cua de sortida. */
export const magatzemSortida: MagatzemSortida = {
  async totes() {
    const db = await obre();
    if (!db) return Array.from(memoria.sortida.values());
    return (await peticio<ElementSortida[]>(SORTIDA, "readonly", (s) => s.getAll())) ?? [];
  },
  async desa(e) {
    const db = await obre();
    if (!db) {
      memoria.sortida.set(e.id, e);
      return;
    }
    await peticio(SORTIDA, "readwrite", (s) => s.put(e));
  },
  async esborra(id) {
    const db = await obre();
    if (!db) {
      memoria.sortida.delete(id);
      return;
    }
    await peticio(SORTIDA, "readwrite", (s) => s.delete(id));
  },
};

export async function llegeixDada<T>(clau: string): Promise<T | null> {
  const db = await obre();
  if (!db) return (memoria.dades.get(clau) as T) ?? null;
  return peticio<T>(DADES, "readonly", (s) => s.get(clau));
}

export async function desaDada(clau: string, valor: unknown): Promise<void> {
  const db = await obre();
  if (!db) {
    memoria.dades.set(clau, valor);
    return;
  }
  await peticio(DADES, "readwrite", (s) => s.put(valor, clau));
}

export async function esborraDada(clau: string): Promise<void> {
  const db = await obre();
  if (!db) {
    memoria.dades.delete(clau);
    return;
  }
  await peticio(DADES, "readwrite", (s) => s.delete(clau));
}

/** Esborra totes les dades locals (en tancar la sessió: dades d'art. 9 RGPD al dispositiu). */
export async function esborraTotesLesDades(): Promise<void> {
  memoria.dades.clear();
  memoria.sortida.clear();
  const db = await obre();
  if (!db) return;
  await peticio(DADES, "readwrite", (s) => s.clear());
  await peticio(SORTIDA, "readwrite", (s) => s.clear());
}

/** Desa amb retard (esborranys): l'última crida guanya. */
const temporitzadors = new Map<string, ReturnType<typeof setTimeout>>();
export function desaDadaAmbRetard(clau: string, valor: unknown, ms = 400): Promise<void> {
  const t = temporitzadors.get(clau);
  if (t) clearTimeout(t);
  return new Promise((resolve) => {
    temporitzadors.set(
      clau,
      setTimeout(() => {
        temporitzadors.delete(clau);
        void desaDada(clau, valor).then(resolve);
      }, ms)
    );
  });
}
