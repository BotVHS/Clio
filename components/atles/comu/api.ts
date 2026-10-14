/**
 * Atles (client) — crides a l'API amb errors tipats i missatges en català.
 *
 * Totes les rutes són a ATLES_API (lib/atles-contracte.ts). Errors del servidor:
 * { error, code, actual? }. El 409 (revisió obsoleta) porta la versió vigent a `actual`.
 */

export class AtlesApiError extends Error {
  status: number;
  code: string;
  /** Versió vigent de l'objecte en un 409 (CONFLICT) */
  actual: unknown;

  constructor(status: number, code: string, message: string, actual?: unknown) {
    super(message);
    this.name = "AtlesApiError";
    this.status = status;
    this.code = code;
    this.actual = actual;
  }

  /** Revisió obsoleta (409 CONFLICT). Altres 409 (p. ex. ORGAN_DUPLICAT) porten el seu missatge. */
  get esConflicte() {
    return this.status === 409 && this.code === "CONFLICT";
  }
}

/** Missatge per a l'usuari a partir de qualsevol error. */
export function missatgeError(e: unknown): string {
  if (e instanceof AtlesApiError) {
    if (e.esConflicte) return "Algú altre ho ha canviat. Torna-ho a carregar.";
    if (e.status === 401) return "La sessió ha caducat. Torna a iniciar la sessió.";
    if (e.status === 403) return e.code === "FORA_ABAST" ? "Aquest àmbit és fora del teu abast territorial." : "No tens permís per fer aquesta acció.";
    if (e.status === 404) return "No s'ha trobat l'element. Potser s'ha esborrat.";
    if (e.status >= 500) return "El servidor no ha pogut respondre. Torna-ho a provar d'aquí a una estona.";
    return e.message || "No s'ha pogut completar l'acció.";
  }
  if (e instanceof TypeError) return "No hi ha connexió amb el servidor.";
  if (e instanceof Error && e.message) return e.message;
  return "No s'ha pogut completar l'acció.";
}

export async function atlesFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  if (!res.ok) {
    let cos: { error?: string; code?: string; actual?: unknown } = {};
    try {
      cos = await res.json();
    } catch {
      /* resposta sense JSON (p. ex. HTML d'error) */
    }
    throw new AtlesApiError(res.status, cos.code ?? `HTTP_${res.status}`, cos.error ?? `Error ${res.status}`, cos.actual);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const atlesPatch = <T>(url: string, body: unknown) => atlesFetch<T>(url, { method: "PATCH", body: JSON.stringify(body) });
export const atlesPost = <T>(url: string, body: unknown) => atlesFetch<T>(url, { method: "POST", body: JSON.stringify(body) });
