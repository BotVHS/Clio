"use client";

import { useEffect, useState } from "react";
import type { CatalegMcpUi } from "./SelectorPermisosMcp";

/** Catàleg d'àmbits i eines MCP de l'usuari (GET /api/me/mcp-cataleg). */
export function useCatalegMcp(): { cataleg: CatalegMcpUi | null; error: string | null; recarrega: () => void } {
  const [cataleg, setCataleg] = useState<CatalegMcpUi | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    let viu = true;
    setError(null);
    fetch("/api/me/mcp-cataleg")
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!r.ok) throw new Error((d as { error?: string } | null)?.error || "No s'han pogut carregar els permisos disponibles");
        return d as CatalegMcpUi;
      })
      .then((d) => viu && setCataleg(d))
      .catch((e: unknown) => viu && setError(e instanceof Error ? e.message : "Error carregant els permisos"));
    return () => {
      viu = false;
    };
  }, [n]);
  return { cataleg, error, recarrega: () => setN((x) => x + 1) };
}
