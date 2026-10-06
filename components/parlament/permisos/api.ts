"use client";

/**
 * Client de l'API de permisos (contracte: lib/parlament-permisos-contracte.ts)
 * i un hook de càrrega amb estats complets (carregant / error / dades).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { PERMISOS_ENDPOINTS as EP } from "@/lib/parlament-permisos-contracte";

export type CodiError = "UNAUTHORIZED" | "FORBIDDEN" | "NOT_FOUND" | "VALIDATION_ERROR" | "CONFLICT" | "ESCALADA" | "NETWORK";

export class ApiError extends Error {
  constructor(message: string, public code: CodiError | string | undefined, public status: number) {
    super(message);
  }
}

export async function api<T>(url: string, init?: RequestInit & { json?: unknown }, fallback = "No s'ha pogut completar l'operació"): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: init?.json !== undefined ? { "Content-Type": "application/json", ...(init?.headers ?? {}) } : init?.headers,
      body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
    });
  } catch {
    throw new ApiError("No hi ha connexió amb el servidor", "NETWORK", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const d = data as { error?: string; code?: string };
    throw new ApiError(d.error || fallback, d.code ?? (res.status === 403 ? "FORBIDDEN" : res.status === 404 ? "NOT_FOUND" : undefined), res.status);
  }
  return data as T;
}

/** Missatge per a l'usuari segons el codi d'error (amb la guarda d'escalada explicada). */
export function missatgeError(e: unknown, fallback = "No s'ha pogut completar l'operació"): string {
  if (e instanceof ApiError) {
    if (e.code === "ESCALADA") return e.message || "No pots concedir permisos que tu mateix no tens.";
    if (e.code === "FORBIDDEN") return e.message || "No tens permís per fer aquesta acció.";
    return e.message || fallback;
  }
  return e instanceof Error ? e.message : fallback;
}

export function urls(apiBase: string) {
  return {
    cataleg: `${apiBase}${EP.cataleg}`,
    efectius: (membreId?: string) => `${apiBase}${EP.efectius}${membreId ? `?membreId=${encodeURIComponent(membreId)}` : ""}`,
    explicar: (q: { membreId: string; accio: string; organ?: string; tipologia?: string }) =>
      `${apiBase}${EP.explicar}?${new URLSearchParams(Object.entries(q).filter(([, v]) => !!v) as Array<[string, string]>).toString()}`,
    simular: (q: { rolIds?: string[]; membreId?: string }) => {
      const sp = new URLSearchParams();
      q.rolIds?.forEach((r) => sp.append("rolId", r));
      if (q.membreId) sp.set("membreId", q.membreId);
      return `${apiBase}${EP.simular}?${sp.toString()}`;
    },
    matriu: (format: "csv" | "json") => `${apiBase}${EP.matriu}?format=${format}`,
    rols: `${apiBase}${EP.rols}`,
    rol: (id: string) => `${apiBase}${EP.rol(id)}`,
    membres: `${apiBase}${EP.membres}`,
    membre: (id: string) => `${apiBase}${EP.membre(id)}`,
    overrides: (m: string) => `${apiBase}${EP.overrides(m)}`,
    override: (m: string, o: string) => `${apiBase}${EP.override(m, o)}`,
    auditoria: (userId: string, limit = 8) => `${apiBase}/auditoria?usuari=${encodeURIComponent(userId)}&limit=${limit}`,
  };
}

export type Carrega<T> =
  | { estat: "carregant"; dades: T | null; error: null }
  | { estat: "ok"; dades: T; error: null }
  | { estat: "error"; dades: T | null; error: ApiError | Error };

/** GET amb estats; `recarrega()` torna a demanar-ho (sense perdre les dades actuals). */
export function useCarrega<T>(url: string | null) {
  const [st, setSt] = useState<Carrega<T>>({ estat: "carregant", dades: null, error: null });
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!url) return;
    const n = ++seq.current;
    setSt((s) => ({ estat: "carregant", dades: s.dades, error: null }));
    try {
      const d = await api<T>(url, { cache: "no-store" });
      if (n === seq.current) setSt({ estat: "ok", dades: d, error: null });
    } catch (e) {
      if (n === seq.current) setSt((s) => ({ estat: "error", dades: s.dades, error: e instanceof Error ? e : new Error(String(e)) }));
    }
  }, [url]);
  useEffect(() => {
    load();
  }, [load]);
  return { ...st, recarrega: load, set: (d: T) => setSt({ estat: "ok", dades: d, error: null }) };
}
