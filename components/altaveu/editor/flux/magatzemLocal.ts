"use client";

/**
 * Altaveu v3 (F8, P6) — desat LOCAL de l'edició a IndexedDB: cada canvi no desat
 * es guarda també aquí (no té el límit de 5 MB de localStorage i sobreviu a
 * tancar el navegador o quedar-se sense connexió). En tornar a obrir el projecte
 * l'editor ofereix recuperar-lo (useEdicio.ts). Tot és opcional: si IndexedDB no
 * hi és (navegació privada antiga), no passa res.
 */

import type { Edicio } from "@/lib/altaveu/edicio";

export interface EsborranyLocal {
  revisio: number;
  edicio: Edicio;
  titol?: string | null;
  ts: number;
}

const BD = "altaveu";
const MAGATZEM = "esborranys";
let bd: Promise<IDBDatabase | null> | null = null;

function obre(): Promise<IDBDatabase | null> {
  if (bd) return bd;
  bd = new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(BD, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(MAGATZEM)) req.result.createObjectStore(MAGATZEM);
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

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | null): Promise<T | null> {
  const db = await obre();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const t = db.transaction(MAGATZEM, mode);
      const r = fn(t.objectStore(MAGATZEM));
      if (!r) return resolve(null);
      r.onsuccess = () => resolve(r.result ?? null);
      r.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** Desa (sobreescriu) l'esborrany d'un projecte; es limita a un desat cada 400 ms */
const darrers = new Map<string, ReturnType<typeof setTimeout>>();
export function desaEsborranyLocal(projecteId: string, e: EsborranyLocal): void {
  const t = darrers.get(projecteId);
  if (t) clearTimeout(t);
  darrers.set(
    projecteId,
    setTimeout(() => {
      darrers.delete(projecteId);
      void tx("readwrite", (s) => s.put(e, projecteId));
    }, 400),
  );
}

export function llegeixEsborranyLocal(projecteId: string): Promise<EsborranyLocal | null> {
  return tx<EsborranyLocal>("readonly", (s) => s.get(projecteId) as IDBRequest<EsborranyLocal>);
}

export function esborraEsborranyLocal(projecteId: string): void {
  const t = darrers.get(projecteId);
  if (t) clearTimeout(t);
  darrers.delete(projecteId);
  void tx("readwrite", (s) => s.delete(projecteId));
}
