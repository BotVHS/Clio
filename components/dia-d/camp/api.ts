"use client";

/**
 * App de camp — accés a l'API pública del Dia D (galeta httpOnly `clio_diad`).
 * - `api()` per a lectures i accions immediates (llença `ErrorApi`; status 0 = sense xarxa).
 * - `transportXhr` per a la cua de sortida: XMLHttpRequest per poder mostrar el progrés de pujada.
 */

import type { ElementSortida } from "./cuaCore";
import type { RespostaTransport } from "./CuaSortida";

export class ErrorApi extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
    public readonly cos: unknown = null
  ) {
    super(message);
    this.name = "ErrorApi";
  }
  get senseXarxa() {
    return this.status === 0;
  }
  get sessio() {
    return this.status === 401;
  }
}

export interface OpcionsApi {
  metode?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  cos?: unknown;
  signal?: AbortSignal;
  /** Temps màxim (ms) abans de considerar que no hi ha connexió útil */
  timeout?: number;
}

/** Missatge entenedor per a un error d'API. */
export function missatgeError(e: unknown, perDefecte = "No s'ha pogut completar l'acció."): string {
  if (e instanceof ErrorApi) {
    if (e.status === 0) return "Sense connexió. Torna-ho a provar quan tinguis cobertura.";
    if (e.status === 401) return "La sessió ha caducat. Torna a obrir l'enllaç que et van enviar.";
    if (e.status === 403) return e.message || "No tens permís per fer això.";
    if (e.status === 429) return "Massa peticions seguides. Espera uns segons i torna-ho a provar.";
    if (e.status >= 500) return "El servidor no respon bé ara mateix. Torna-ho a provar d'aquí a una estona.";
    return e.message || perDefecte;
  }
  return perDefecte;
}

export async function api<T>(url: string, o: OpcionsApi = {}): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), o.timeout ?? 20_000);
  if (o.signal) o.signal.addEventListener("abort", () => ctrl.abort(), { once: true });
  let res: Response;
  try {
    res = await fetch(url, {
      method: o.metode ?? (o.cos !== undefined ? "POST" : "GET"),
      headers: o.cos !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: o.cos !== undefined ? JSON.stringify(o.cos) : undefined,
      credentials: "same-origin",
      cache: "no-store",
      signal: ctrl.signal,
    });
  } catch {
    if (o.signal?.aborted) throw new ErrorApi("Cancel·lat", 0, "CANCELLAT");
    throw new ErrorApi("Sense connexió", 0, "XARXA");
  } finally {
    clearTimeout(t);
  }
  let cos: unknown = null;
  const text = await res.text().catch(() => "");
  if (text) {
    try {
      cos = JSON.parse(text);
    } catch {
      cos = null;
    }
  }
  if (!res.ok) {
    const c = (cos ?? {}) as { error?: string; code?: string };
    throw new ErrorApi(c.error || `Error ${res.status}`, res.status, c.code || `HTTP_${res.status}`, cos);
  }
  return cos as T;
}

/** Transport de la cua de sortida (JSON o multipart) amb progrés de pujada. */
export function transportXhr(e: ElementSortida, url: string, onProgres: (f: number) => void): Promise<RespostaTransport> {
  return new Promise((resolve) => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return resolve({ status: 0, cos: null });
    const xhr = new XMLHttpRequest();
    xhr.open(e.metode, url, true);
    xhr.withCredentials = true;
    xhr.timeout = e.multipart?.fitxers.length ? 120_000 : 25_000;
    let body: XMLHttpRequestBodyInit | null = null;
    if (e.multipart) {
      const fd = new FormData();
      for (const [k, v] of e.multipart.camps) fd.append(k, v);
      for (const f of e.multipart.fitxers) fd.append(f.camp, f.blob, f.nom);
      body = fd;
    } else if (e.cos !== undefined) {
      xhr.setRequestHeader("Content-Type", "application/json");
      body = JSON.stringify(e.cos);
    }
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) onProgres(ev.loaded / ev.total);
    };
    xhr.onload = () => {
      let cos: unknown = null;
      try {
        cos = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        cos = null;
      }
      resolve({ status: xhr.status, cos });
    };
    xhr.onerror = () => resolve({ status: 0, cos: null });
    xhr.ontimeout = () => resolve({ status: 0, cos: null });
    xhr.onabort = () => resolve({ status: 0, cos: null });
    xhr.send(body);
  });
}
