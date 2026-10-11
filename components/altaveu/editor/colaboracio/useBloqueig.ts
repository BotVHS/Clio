"use client";

/**
 * G4 · Bloqueig suau d'edició. Qui pot editar envia un batec cada ~20 s
 * (POST …/bloqueig); si una altra sessió el té, l'editor passa a mode lectura
 * (`editable = false`) i la franja (FranjaBloqueig) mostra qui edita i permet
 * «Pren el control» amb confirmació. Els lectors només consulten (GET). En
 * tancar la pestanya s'allibera; si no, caduca sol (BLOQUEIG.duradaS).
 */

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { BloqueigEstat } from "@/lib/altaveu/api-v3";
import { BATEC_CLIENT_S } from "@/lib/altaveu/colaboracio/regles";

export interface Bloqueig {
  estat: BloqueigEstat | null;
  /** una altra sessió edita: mode lectura */
  lectura: boolean;
  /** pren el control (cal haver confirmat abans) */
  pren: () => Promise<void>;
  /** pot editar (permís) i, per tant, competir pel bloqueig */
  potEditar: boolean;
}

// Magatzem del bloqueig actual (la franja i l'editor el comparteixen)
let actual: Bloqueig = { estat: null, lectura: false, pren: async () => undefined, potEditar: false };
const subs = new Set<() => void>();
function publica(b: Bloqueig) {
  actual = b;
  subs.forEach((f) => f());
}

export function useBloqueigActual(): Bloqueig {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => actual,
    () => actual,
  );
}

function novaSessio(): string {
  const r = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return r.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40).padEnd(12, "0");
}

export function useBloqueig(projecteId: string, opcions: { actiu: boolean; potEditar: boolean }): Bloqueig {
  const [estat, setEstat] = useState<BloqueigEstat | null>(null);
  const sessio = useRef<string>("");
  if (!sessio.current) sessio.current = novaSessio();
  const url = `/api/altaveu/projectes/${encodeURIComponent(projecteId)}/bloqueig`;
  const { actiu, potEditar } = opcions;

  const envia = useCallback(
    async (extra: { pren?: boolean; allibera?: boolean } = {}) => {
      try {
        const r = potEditar
          ? await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessio: sessio.current, ...extra }), keepalive: !!extra.allibera })
          : await fetch(`${url}?sessio=${sessio.current}`, { cache: "no-store" });
        if (!r.ok || extra.allibera) return;
        setEstat((await r.json()) as BloqueigEstat);
      } catch {
        /* sense xarxa: es manté l'estat anterior */
      }
    },
    [url, potEditar],
  );

  useEffect(() => {
    if (!actiu) return;
    void envia();
    const id = window.setInterval(() => void envia(), BATEC_CLIENT_S * 1000);
    const allibera = () => {
      if (potEditar) void envia({ allibera: true });
    };
    window.addEventListener("pagehide", allibera);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("pagehide", allibera);
      allibera();
    };
  }, [actiu, envia, potEditar]);

  const lectura = actiu && !!estat?.usuari && !estat.meu;
  const pren = useCallback(() => envia({ pren: true }), [envia]);

  useEffect(() => {
    publica({ estat, lectura, pren, potEditar });
  }, [estat, lectura, pren, potEditar]);
  useEffect(() => () => publica({ estat: null, lectura: false, pren: async () => undefined, potEditar: false }), []);

  return { estat, lectura, pren, potEditar };
}
