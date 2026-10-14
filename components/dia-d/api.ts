/**
 * Dia D (Clio) — client HTTP comú: errors en català, descàrregues i paràmetres.
 * Les rutes són les de `DIAD_RUTES` (lib/diad-contracte.ts).
 */

export class DiaDApiError extends Error {
  status: number;
  code: string;
  cos: unknown;
  constructor(message: string, status: number, code: string, cos: unknown) {
    super(message);
    this.name = "DiaDApiError";
    this.status = status;
    this.code = code;
    this.cos = cos;
  }
}

export interface OpcionsFetch extends Omit<RequestInit, "body"> {
  /** Cos JSON (s'hi posa la capçalera adequada) */
  json?: unknown;
  body?: BodyInit | null;
}

/** fetch amb errors normalitzats ({ error, code } → DiaDApiError). */
export async function diadFetch<T>(url: string, opts: OpcionsFetch = {}): Promise<T> {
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
    throw new DiaDApiError("No hi ha connexió amb el servidor. Comprova la xarxa i torna-ho a provar.", 0, "XARXA", null);
  }
  if (!res.ok) {
    let cos: unknown = null;
    try {
      cos = await res.json();
    } catch {
      cos = null;
    }
    const c = (cos ?? {}) as { error?: unknown; code?: unknown };
    const missatge = typeof c.error === "string" && c.error.trim() ? c.error : missatgePerEstat(res.status);
    throw new DiaDApiError(missatge, res.status, typeof c.code === "string" ? c.code : `HTTP_${res.status}`, cos);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

function missatgePerEstat(status: number): string {
  if (status === 401) return "La sessió ha caducat. Torna a iniciar sessió.";
  if (status === 403) return "No tens permís per fer aquesta acció.";
  if (status === 404) return "No s'ha trobat el recurs demanat.";
  if (status === 409) return "Hi ha un conflicte amb l'estat actual. Actualitza i torna-ho a provar.";
  if (status === 413) return "El fitxer és massa gran.";
  if (status === 423) return "Aquesta acció encara no està disponible.";
  if (status === 429) return "Massa peticions seguides. Espera uns segons.";
  if (status >= 500) return "Error del servidor. Torna-ho a provar d'aquí a una estona.";
  return "No s'ha pogut completar l'acció.";
}

/** Missatge llegible d'un error qualsevol. */
export function missatgeError(err: unknown, perDefecte = "No s'ha pogut carregar. Torna-ho a provar."): string {
  if (err instanceof DiaDApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return perDefecte;
}

export function esErrorPermis(err: unknown): boolean {
  return err instanceof DiaDApiError && (err.status === 403 || err.status === 401);
}

/** Afegeix paràmetres de consulta (ignora els buits). */
export function ambParams(url: string, params: Record<string, string | number | boolean | null | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined || v === "" || v === false) continue;
    sp.set(k, v === true ? "1" : String(v));
  }
  const q = sp.toString();
  if (!q) return url;
  return `${url}${url.includes("?") ? "&" : "?"}${q}`;
}

/** Les rutes /api/public/dia-d/* necessiten ?eleccio= per als usuaris de Clio. */
export function ambEleccio(url: string, eleccioId: string): string {
  return ambParams(url, { eleccio: eleccioId });
}

/** Descarrega un fitxer (XLSX, PDF…) respectant el nom de Content-Disposition. */
export async function descarregaFitxer(url: string, nomPerDefecte: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(url, { credentials: "same-origin", cache: "no-store" });
  } catch {
    throw new DiaDApiError("No hi ha connexió amb el servidor.", 0, "XARXA", null);
  }
  if (!res.ok) {
    let cos: { error?: string; code?: string } | null = null;
    try {
      cos = await res.json();
    } catch {
      cos = null;
    }
    throw new DiaDApiError(cos?.error ?? missatgePerEstat(res.status), res.status, cos?.code ?? `HTTP_${res.status}`, cos);
  }
  const blob = await res.blob();
  const cd = res.headers.get("content-disposition") ?? "";
  const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd);
  const nom = m ? decodeURIComponent(m[1]) : nomPerDefecte;
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

/** Identificador aleatori per a operacions idempotents. */
export function nouClientId(prefix = "clio"): string {
  const r = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${r}`;
}
