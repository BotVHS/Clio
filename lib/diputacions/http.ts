/**
 * Peticions HTTP «educades» per a les fonts públiques d'Institucions: User-Agent
 * identificable, timeout, reintents amb espera exponencial (429/5xx/xarxa) i un
 * petit interval mínim entre peticions al mateix host per no saturar portals
 * municipals. NOMÉS servidor.
 */

export const USER_AGENT = "Mozilla/5.0 (compatible; ClioBot/1.0; +transparencia)";

const MIN_INTERVAL_MS = Number(process.env.INSTITUCIONS_HTTP_INTERVAL_MS || 350);
const ultimaPeticio = new Map<string, number>();

async function esperaTorn(url: string): Promise<void> {
  let host = "";
  try {
    host = new URL(url).host;
  } catch {
    return;
  }
  const ara = Date.now();
  const prev = ultimaPeticio.get(host) ?? 0;
  const espera = prev + MIN_INTERVAL_MS - ara;
  ultimaPeticio.set(host, Math.max(ara, prev + MIN_INTERVAL_MS));
  if (espera > 0) await new Promise((r) => setTimeout(r, espera));
}

export interface OpcionsFetch extends RequestInit {
  timeoutMs?: number;
  reintents?: number;
}

export class HttpError extends Error {
  constructor(public status: number, public url: string, missatge?: string) {
    super(missatge || `HTTP ${status} a ${url}`);
  }
}

/** fetch amb UA, timeout i reintents. Llança HttpError si la resposta final no és 2xx. */
export async function fetchFont(url: string, opts: OpcionsFetch = {}): Promise<Response> {
  const { timeoutMs = 45_000, reintents = 2, headers, ...rest } = opts;
  let darrerError: unknown = null;
  for (let intent = 0; intent <= reintents; intent++) {
    await esperaTorn(url);
    try {
      const res = await fetch(url, {
        ...rest,
        headers: { "User-Agent": USER_AGENT, "Accept-Language": "ca,es;q=0.8", ...(headers as Record<string, string> | undefined) },
        signal: AbortSignal.timeout(timeoutMs),
        redirect: "follow",
      });
      if (res.ok) return res;
      if (res.status === 429 || res.status >= 500) {
        darrerError = new HttpError(res.status, url);
      } else {
        throw new HttpError(res.status, url);
      }
    } catch (err) {
      if (err instanceof HttpError && err.status < 500 && err.status !== 429) throw err;
      darrerError = err;
    }
    if (intent < reintents) await new Promise((r) => setTimeout(r, 1500 * 2 ** intent));
  }
  throw darrerError instanceof Error ? darrerError : new Error(String(darrerError));
}

export async function fetchText(url: string, opts: OpcionsFetch = {}): Promise<string> {
  return (await fetchFont(url, opts)).text();
}

export async function fetchJson<T>(url: string, opts: OpcionsFetch = {}): Promise<T> {
  return (await fetchFont(url, opts)).json() as Promise<T>;
}
