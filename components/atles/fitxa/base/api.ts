"use client";

/**
 * Atles (fitxes i gestió) — client HTTP comú: errors en català, conflicte de revisió
 * (409) i un hook de lectura amb estats de càrrega/error i recàrrega.
 * Rutes: ATLES_API (lib/atles-contracte.ts).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { AtlesApiError } from "@/components/atles/comu/api";

export const MISSATGE_CONFLICTE = "Algú altre ho ha canviat. Torna-ho a carregar.";

// La classe d'error és la comuna de l'Atles: així `instanceof` funciona igual a tot el mòdul
export { AtlesApiError };

/** Crea un AtlesApiError (comú) amb el missatge ja traduït i el cos del servidor. */
export function errorApi(missatge: string, status: number, code: string, cos: unknown): AtlesApiError {
  const actual = cos && typeof cos === "object" && "actual" in cos ? (cos as { actual: unknown }).actual : undefined;
  return new AtlesApiError(status, code, missatge, actual);
}

export interface OpcionsAtlesFetch extends Omit<RequestInit, "body"> {
  /** Cos JSON (s'hi afegeix la capçalera Content-Type) */
  json?: unknown;
  body?: BodyInit | null;
}

function missatgePerEstat(status: number): string {
  if (status === 401) return "La sessió ha caducat. Torna a iniciar sessió.";
  if (status === 403) return "No tens permís per fer aquesta acció.";
  if (status === 404) return "No s'ha trobat el que buscaves.";
  if (status === 409) return MISSATGE_CONFLICTE;
  if (status === 413) return "El fitxer és massa gran.";
  if (status === 429) return "Massa peticions seguides. Espera uns segons.";
  if (status >= 500) return "Error del servidor. Torna-ho a provar d'aquí a una estona.";
  return "No s'ha pogut completar l'acció.";
}

/** fetch amb errors normalitzats ({ error, code } → AtlesApiError). */
export async function atlesFetch<T>(url: string, opts: OpcionsAtlesFetch = {}): Promise<T> {
  const { json, headers, ...resta } = opts;
  let res: Response;
  try {
    res = await fetch(url, {
      credentials: "same-origin",
      cache: "no-store",
      ...resta,
      headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...(headers ?? {}) },
      body: json !== undefined ? JSON.stringify(json) : resta.body,
    });
  } catch {
    throw errorApi("No hi ha connexió amb el servidor. Comprova la xarxa i torna-ho a provar.", 0, "XARXA", null);
  }
  if (!res.ok) {
    let cos: unknown = null;
    try {
      cos = await res.json();
    } catch {
      cos = null;
    }
    const c = (cos ?? {}) as { error?: unknown; code?: unknown };
    const code = typeof c.code === "string" ? c.code : `HTTP_${res.status}`;
    // El 409 de revisió obsoleta sempre amb el mateix missatge, clar i accionable
    const revisio = res.status === 409 && code === "CONFLICT";
    const missatge = revisio ? MISSATGE_CONFLICTE : typeof c.error === "string" && c.error.trim() ? c.error : missatgePerEstat(res.status);
    throw errorApi(missatge, res.status, code, cos);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export function missatgeError(err: unknown, perDefecte = "No s'ha pogut carregar. Torna-ho a provar."): string {
  if (err instanceof AtlesApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return perDefecte;
}

export const esConflicte = (err: unknown) => err instanceof AtlesApiError && err.status === 409 && err.code === "CONFLICT";
export const esSensePermis = (err: unknown) => err instanceof AtlesApiError && (err.status === 403 || err.status === 401);

/** Afegeix paràmetres de consulta (ignora els buits). */
export function ambParams(url: string, params: Record<string, string | number | boolean | null | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined || v === "" || v === false) continue;
    sp.set(k, v === true ? "1" : String(v));
  }
  const q = sp.toString();
  return q ? `${url}${url.includes("?") ? "&" : "?"}${q}` : url;
}

export interface EstatDades<T> {
  dades: T | null;
  error: unknown;
  carregant: boolean;
  /** Torna a demanar les dades (manté les actuals mentre arriben) */
  recarrega: () => void;
  /** Substitueix les dades localment (després d'un desat que retorna l'objecte actualitzat) */
  posa: (d: T) => void;
}

/** Lectura GET amb estats. `url = null` no fa cap petició. */
export function useAtlesDades<T>(url: string | null): EstatDades<T> {
  const [dades, setDades] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [carregant, setCarregant] = useState<boolean>(!!url);
  const [versio, setVersio] = useState(0);
  const darrera = useRef(0);

  useEffect(() => {
    if (!url) {
      setCarregant(false);
      return;
    }
    const id = ++darrera.current;
    const ctrl = new AbortController();
    setCarregant(true);
    setError(null);
    atlesFetch<T>(url, { signal: ctrl.signal })
      .then((d) => {
        if (id === darrera.current) setDades(d);
      })
      .catch((e) => {
        if (ctrl.signal.aborted || id !== darrera.current) return;
        setError(e);
      })
      .finally(() => {
        if (id === darrera.current) setCarregant(false);
      });
    return () => ctrl.abort();
  }, [url, versio]);

  const recarrega = useCallback(() => setVersio((v) => v + 1), []);
  const posa = useCallback((d: T) => setDades(d), []);
  return { dades, error, carregant, recarrega, posa };
}

/** Descarrega un fitxer d'una URL autenticada (plantilles, exportacions). */
export async function descarrega(url: string, nomPerDefecte: string): Promise<void> {
  const res = await fetch(url, { credentials: "same-origin" });
  if (!res.ok) {
    let msg = missatgePerEstat(res.status);
    try {
      const c = (await res.json()) as { error?: string };
      if (c.error) msg = c.error;
    } catch {
      /* sense cos */
    }
    throw errorApi(msg, res.status, `HTTP_${res.status}`, null);
  }
  const blob = await res.blob();
  const cd = res.headers.get("Content-Disposition") ?? "";
  const nom = /filename="?([^";]+)"?/i.exec(cd)?.[1] ?? nomPerDefecte;
  baixaBlob(blob, nom);
}

export function baixaBlob(blob: Blob, nom: string): void {
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
