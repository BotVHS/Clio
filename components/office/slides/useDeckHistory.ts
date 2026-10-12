"use client";

import { useCallback, useRef, useState } from "react";

/**
 * Historial desfer/refer d'instantànies immutables. Els canvis amb la mateixa
 * clau de fusió (`coalesce`) en menys de 1,5 s (arrossegar, escriure) es combinen
 * en un sol pas.
 */
export function useDeckHistory<T>(initial: T, limit = 150) {
  const [state, setState] = useState<{ past: T[]; present: T; future: T[] }>({ past: [], present: initial, future: [] });
  const lastKey = useRef<{ key: string; t: number } | null>(null);
  const revRef = useRef(0);
  const presentRef = useRef(initial);
  presentRef.current = state.present;

  const set = useCallback((updater: T | ((prev: T) => T), opts: { coalesce?: string; silent?: boolean } = {}) => {
    // La decisió de fusionar es pren fora de l'actualitzador (que React pot cridar dues vegades en StrictMode)
    const now = Date.now();
    const lk = lastKey.current;
    const merge = !opts.silent && !!opts.coalesce && !!lk && lk.key === opts.coalesce && now - lk.t < 1500;
    let counted = false;
    setState((s) => {
      const next = typeof updater === "function" ? (updater as (p: T) => T)(s.present) : updater;
      if (next === s.present) return s;
      presentRef.current = next;
      // Canvis "silenciosos" (p.ex. escala d'ajust automàtic): sense pas d'historial ni canvis pendents
      if (opts.silent) return { ...s, present: next };
      if (!counted) { revRef.current++; counted = true; }
      // Escriptura idempotent (la decisió ja s'ha pres): només quan hi ha hagut canvi
      lastKey.current = opts.coalesce ? { key: opts.coalesce, t: now } : null;
      if (merge) return { past: s.past, present: next, future: [] };
      const past = [...s.past, s.present];
      if (past.length > limit) past.shift();
      return { past, present: next, future: [] };
    });
  }, [limit]);

  const undo = useCallback(() => {
    lastKey.current = null;
    setState((s) => {
      if (!s.past.length) return s;
      revRef.current++;
      const prev = s.past[s.past.length - 1];
      presentRef.current = prev;
      return { past: s.past.slice(0, -1), present: prev, future: [s.present, ...s.future] };
    });
  }, []);

  const redo = useCallback(() => {
    lastKey.current = null;
    setState((s) => {
      if (!s.future.length) return s;
      revRef.current++;
      const next = s.future[0];
      presentRef.current = next;
      return { past: [...s.past, s.present], present: next, future: s.future.slice(1) };
    });
  }, []);

  /** Tanca la fusió en curs (el canvi següent crearà un pas nou) */
  const breakCoalesce = useCallback(() => { lastKey.current = null; }, []);

  return {
    present: state.present,
    presentRef,
    set,
    undo,
    redo,
    breakCoalesce,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    /** Revisió (augmenta amb cada canvi): serveix per saber si hi ha canvis sense desar */
    revRef,
  };
}
