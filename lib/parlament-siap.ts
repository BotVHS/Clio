/**
 * Client HTTP del SIAP del Parlament de Catalunya. NOMÉS servidor.
 *
 * Generalitza la tècnica de lib/parlament-fetch.ts (sessió APEX: GET de la
 * pàgina → cookie, p_instance, pSalt, pPageItemsProtected i identificador AJAX
 * de la regió → POST a wwv_flow.ajax) per a tots els cercadors del SIAP:
 * expedients (pàg. 10), documents (pàg. 100), lleis aprovades (pàg. 110) i la
 * fitxa d'expedient amb els tràmits (pàg. 15), més l'exportació CSV i l'API
 * JSON pública `/api/siapcerca/v1/expedient`.
 *
 * Bon veí (robots.txt desaconsella /ext; vegeu l'inventari de fonts):
 *  - Pool concurrent per canal (lib/parlament-pool-core.ts): www/ext i web/www3
 *    (PARLAMENT_CONCURRENCIA, 6), API JSON (PARLAMENT_CONCURRENCIA_API, 8),
 *    mèdia (PARLAMENT_CONCURRENCIA_MEDIA, 4), amb un sostre global
 *    (PARLAMENT_CONCURRENCIA_TOTAL, 10) i una pausa mínima entre sortides de
 *    cada canal (PARLAMENT_ESPAIAT_MS, 100 ms). Control adaptatiu: els 429,
 *    502/503/504 i els temps d'espera divideixen el límit del canal per dos i
 *    alenteixen les sortides (respectant Retry-After); es recupera a poc a poc.
 *    PARLAMENT_CONCURRENCIA=1 torna al comportament antic (una petició alhora
 *    espaiada PARLAMENT_SYNC_INTERVAL_MS).
 *  - Reintents amb backoff exponencial i jitter per a errors de xarxa, 429 i 5xx,
 *    temps màxim per petició, User-Agent identificable (PARLAMENT_USER_AGENT) i
 *    circuit per família d'URL (vegeu més avall).
 *  - Prioritza l'API JSON (permesa) i les exportacions en bloc.
 *
 * Els analitzadors purs són a lib/parlament-siap-core.ts.
 */

import {
  SIAP_BASE,
  apexCsvAction,
  apexItemValue,
  apexRegionHtml,
  parseApexPage,
  parseApexReport,
  parseCercaExpedients,
  parseCercaExpedientsCsv,
  parseExpedientApi,
  parseFitxaExpedient,
  parseTramitsExpedient,
  type ApexInforme,
  type ApexPageInfo,
  type ApexRegionInfo,
  type ExpedientApi,
  type ExpedientLlista,
  type FitxaExpedient,
  type TramitExpedient,
} from "./parlament-siap-core";
import { arxiuActiu, esIgnorable } from "./parlament-raw-core";
import { PoolPeticions, canalDeUrl, configPool, esSaturacio, paginesConcurrents, retryAfterMs, type EstatCanal } from "./parlament-pool-core";
import { decodeAmbEtiqueta, decodeWindows1252 } from "./cp1252";

const DEFAULT_UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 Clio-sync/1.0";

export function siapUserAgent(): string {
  return process.env.PARLAMENT_USER_AGENT?.trim() || DEFAULT_UA;
}

const TIMEOUT_MS = 45_000;
const MAX_REINTENTS = 4;

// ─── Pool de peticions (concurrent per canal, adaptatiu) ─────────────────────

let pool: PoolPeticions | null = null;

function poolPeticions(): PoolPeticions {
  pool ??= new PoolPeticions({ ...configPool(process.env) });
  return pool;
}

/** Estat del pool (límits adaptatius, peticions per minut…) per a la salut i el progrés. */
export function estatPool(): EstatCanal[] {
  return pool?.estat() ?? [];
}

/** Només proves: torna a crear el pool amb la configuració actual de l'entorn. */
export function reiniciaPool(): void {
  pool = null;
}

function espera(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError(signal));
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(abortError(signal));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function abortError(signal?: AbortSignal): Error {
  const r = signal?.reason;
  return r instanceof Error ? r : new Error("Sincronització cancel·lada");
}

export class SiapHttpError extends Error {
  constructor(public status: number, public url: string, message?: string) {
    super(message ?? `parlament.cat ha respost ${status} (${url.replace(SIAP_BASE, "")})`);
  }
}

export interface PeticioOpts {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
  /** Temps màxim (ms) d'aquesta petició */
  timeout?: number;
  /** "alta": petició interactiva (passa davant de la càrrega de l'històric) */
  prioritat?: "alta" | "normal";
}

/**
 * Arxiu en brut (lib/parlament-raw.ts): en desa una còpia en segon pla de cada
 * resposta correcta, sense consumir l'original ni bloquejar-ne la lectura.
 */
export function arxivaCopia(url: string, opts: Pick<PeticioOpts, "method" | "body">, res: Response): void {
  if (!arxiuActiu() || esIgnorable(res.headers.get("content-type"), url)) return;
  let copia: Response;
  try {
    copia = res.clone();
  } catch {
    return;
  }
  const p = { url, metode: opts.method ?? "GET", body: opts.body ?? null };
  void import("./parlament-raw")
    .then((m) => m.arxivaResposta(p, copia))
    .catch(() => copia.body?.cancel().catch(() => null));
}

// ─── Circuit per família d'URL ───────────────────────────────────────────────
//
// Si una part del web no respon (p. ex. /web i /document redirigeixen a
// www3.parlament.cat i aquest servidor fa temps d'espera), cada petició
// esgotaria 5 intents × 45 s. Després de FALLADES_OBRE fallades seguides
// (xarxa, temps d'espera o 5xx, ja amb reintents) d'una mateixa família
// (host + primer segment: «www.parlament.cat/web»), les peticions següents
// fallen a l'instant durant OBERT_MS; després es torna a provar.

const FALLADES_OBRE = 3;
const OBERT_MS = 10 * 60_000;
const circuits = new Map<string, { fallades: number; obertFins: number; darrerError: string | null; desde: number | null }>();

export function familiaUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${u.host}/${u.pathname.split("/")[1] ?? ""}`;
  } catch {
    return url.slice(0, 60);
  }
}

export class CircuitObertError extends Error {
  constructor(public familia: string, public darrerError: string | null) {
    super(`${familia} no respon (pausa de ${Math.round(OBERT_MS / 60_000)} min després de ${FALLADES_OBRE} fallades seguides${darrerError ? `: ${darrerError}` : ""})`);
  }
}

/** Famílies d'URL amb fallades recents (per a la salut de les fonts). */
export function estatCircuits(): Array<{ familia: string; fallades: number; obert: boolean; desde: string | null; darrerError: string | null }> {
  const ara = Date.now();
  return Array.from(circuits.entries())
    .filter(([, c]) => c.fallades > 0)
    .map(([familia, c]) => ({ familia, fallades: c.fallades, obert: c.obertFins > ara, desde: c.desde ? new Date(c.desde).toISOString() : null, darrerError: c.darrerError }));
}

/** Només proves: buida l'estat dels circuits. */
export function reiniciaCircuits(): void {
  circuits.clear();
}

function missatgeXarxa(e: unknown): string {
  if (!(e instanceof Error)) return String(e);
  const causa = (e as Error & { cause?: { code?: string; message?: string } }).cause;
  if (e.name === "TimeoutError") return "temps d'espera esgotat";
  return causa?.code ? `${e.message} (${causa.code})` : causa?.message ? `${e.message} (${causa.message})` : e.message;
}

/**
 * Petició HTTP amb el pool concurrent per canal, reintents i temps màxim. Retorna la Response
 * (ja comprovada: 2xx). Els 4xx (excepte 408/429) no es reintenten. Les
 * famílies d'URL que no responen es posen en pausa (CircuitObertError).
 */
export async function siapFetch(url: string, opts: PeticioOpts = {}): Promise<Response> {
  const familia = familiaUrl(url);
  const circuit = circuits.get(familia);
  if (circuit && circuit.obertFins > Date.now()) throw new CircuitObertError(familia, circuit.darrerError);
  // Si la família ja falla, no cal esgotar tots els reintents
  const maxReintents = circuit && circuit.fallades > 0 ? 1 : MAX_REINTENTS;
  let darrerError: unknown = null;
  for (let intent = 0; intent <= maxReintents; intent++) {
    if (opts.signal?.aborted) throw abortError(opts.signal);
    if (intent > 0) {
      const base = Math.min(30_000, 2_000 * 2 ** (intent - 1));
      const retry = darrerError instanceof SiapHttpError && darrerError.status === 429 ? 15_000 : 0;
      await espera(Math.max(base, retry) + Math.floor(Math.random() * 1_000), opts.signal);
    }
    try {
      const res = await poolPeticions().executa(
        canalDeUrl(url),
        async (informa) => {
          const timeout = AbortSignal.timeout(opts.timeout ?? TIMEOUT_MS);
          const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
          try {
            const r = await fetch(url, {
              method: opts.method ?? "GET",
              headers: {
                "User-Agent": siapUserAgent(),
                "Accept-Language": "ca,es;q=0.8",
                ...opts.headers,
              },
              body: opts.body,
              redirect: "follow",
              signal,
            });
            if (esSaturacio(r.status)) informa("SATURAT", retryAfterMs(r.headers.get("retry-after")));
            else informa(r.ok || r.status < 500 ? "OK" : "ERROR");
            return r;
          } catch (e) {
            // Xarxa o temps d'espera: el servidor no dona l'abast
            if (!opts.signal?.aborted) informa("SATURAT");
            throw e;
          }
        },
        { signal: opts.signal, prioritat: opts.prioritat }
      );
      if (res.ok) {
        circuits.delete(familia);
        arxivaCopia(url, opts, res);
        return res;
      }
      darrerError = new SiapHttpError(res.status, url);
      if (res.status < 500 && res.status !== 408 && res.status !== 429) {
        circuits.delete(familia);
        await res.body?.cancel().catch(() => null);
        throw darrerError;
      }
      await res.body?.cancel().catch(() => null);
    } catch (e) {
      if (opts.signal?.aborted) throw abortError(opts.signal);
      if (e instanceof SiapHttpError && e.status < 500 && e.status !== 408 && e.status !== 429) throw e;
      darrerError = e instanceof SiapHttpError ? e : new Error(`No s'ha pogut descarregar ${url.replace(SIAP_BASE, "")}: ${missatgeXarxa(e)}`);
    }
  }
  const c = circuits.get(familia) ?? { fallades: 0, obertFins: 0, darrerError: null, desde: null };
  c.fallades++;
  c.desde ??= Date.now();
  c.darrerError = darrerError instanceof Error ? darrerError.message.slice(0, 200) : String(darrerError);
  if (c.fallades >= FALLADES_OBRE) c.obertFins = Date.now() + OBERT_MS;
  circuits.set(familia, c);
  throw darrerError instanceof Error ? darrerError : new Error(`No s'ha pogut descarregar ${url}`);
}

/**
 * GET d'un text (HTML/JSON) amb reintent si la connexió es talla mentre es
 * llegeix el cos (siapFetch només reintenta fins a rebre les capçaleres).
 */
export async function siapText(url: string, opts: PeticioOpts & { charset?: string } = {}): Promise<string> {
  let darrer: unknown = null;
  for (let i = 0; i < 2; i++) {
    const res = await siapFetch(url, opts);
    try {
      return await textResposta(res, opts.charset);
    } catch (e) {
      if (opts.signal?.aborted) throw abortError(opts.signal);
      darrer = e;
    }
  }
  throw darrer instanceof Error ? darrer : new Error(`No s'ha pogut llegir ${url}`);
}

/** Text d'una resposta respectant el charset (UTF-8, ISO-8859-1 o Windows-1252). */
export async function textResposta(res: Response, charsetPerDefecte = "utf-8"): Promise<string> {
  const buf = new Uint8Array(await res.arrayBuffer());
  const ct = res.headers.get("content-type") ?? "";
  let charset = ct.match(/charset=([\w-]+)/i)?.[1]?.toLowerCase();
  if (!charset) {
    const head = new TextDecoder("latin1").decode(buf.subarray(0, 3000));
    charset = head.match(/charset=["']?([\w-]+)/i)?.[1]?.toLowerCase() ?? charsetPerDefecte;
  }
  try {
    return decodeAmbEtiqueta(buf, charset);
  } catch {
    return decodeWindows1252(buf);
  }
}

// ─── Sessions APEX ────────────────────────────────────────────────────────────

export interface ApexSessio extends ApexPageInfo {
  alias: string;
  url: string;
  cookie: string;
  html: string;
}

function cookieDe(res: Response): string {
  const h = res.headers as Headers & { getSetCookie?: () => string[] };
  const all = typeof h.getSetCookie === "function" ? h.getSetCookie() : (res.headers.get("set-cookie") ?? "").split(/,(?=\s*\w+=)/);
  return all
    .map((c) => c.split(";")[0].trim())
    .filter((c) => c.startsWith("ORA_WWV"))
    .join("; ");
}

/**
 * Obre una sessió APEX nova sobre una pàgina del SIAP
 * (`/ext/r/pcat_portal/siap-cerca/<alias>?<qs>`).
 */
export async function apexObreSessio(alias: string, qs: string, signal?: AbortSignal): Promise<ApexSessio> {
  const url = `${SIAP_BASE}/ext/r/pcat_portal/siap-cerca/${alias}?${qs}`;
  const res = await siapFetch(url, { signal, headers: { Accept: "text/html,application/xhtml+xml", Referer: SIAP_BASE } });
  const html = await textResposta(res);
  const info = parseApexPage(html);
  const cookie = cookieDe(res);
  if (!info.instance || !info.salt || info.regions.length === 0) {
    throw new Error(`Sessió APEX invàlida a ${alias} (instance=${!!info.instance}, salt=${!!info.salt}, regions=${info.regions.length})`);
  }
  return { ...info, alias, url: res.url || url, cookie, html };
}

function regioDe(s: ApexSessio, staticId: string): ApexRegionInfo {
  const r = s.regions.find((x) => x.staticId === staticId);
  if (!r) throw new Error(`La pàgina ${s.alias} no té la regió ${staticId} (té: ${s.regions.map((x) => x.staticId).join(", ")})`);
  return r;
}

/**
 * Demana l'HTML d'una regió d'informe (lazy loading) amb els valors d'ítems
 * indicats; la resta d'ítems de la regió s'envien amb el valor de la pàgina.
 */
export async function apexRegio(
  s: ApexSessio,
  staticId: string,
  valors: Record<string, string> = {},
  signal?: AbortSignal
): Promise<string> {
  const regio = regioDe(s, staticId);
  const itemsToSubmit = regio.items.map((n) => ({ n, v: valors[n] ?? apexItemValue(s.html, n) }));
  const body = new URLSearchParams({
    p_flow_id: s.flowId,
    p_flow_step_id: s.stepId,
    p_instance: s.instance,
    p_debug: "",
    p_request: `PLUGIN=${regio.ajaxId}`,
    p_widget_action: "reset",
    x01: regio.regionId,
    p_json: JSON.stringify({
      pageItems: { itemsToSubmit, protected: s.protectedValue, rowVersion: "", formRegionChecksums: [] },
      salt: s.salt,
    }),
  });
  const res = await siapFetch(`${SIAP_BASE}/ext/wwv_flow.ajax?p_context=siap-cerca/${s.alias}/${s.instance}`, {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      Cookie: s.cookie,
      Origin: SIAP_BASE,
      Referer: s.url,
      "X-Requested-With": "XMLHttpRequest",
      Accept: "application/json, text/javascript, */*; q=0.01",
    },
    body: body.toString(),
  });
  const { html, error } = apexRegionHtml(await textResposta(res), staticId);
  if (error) throw new Error(`APEX (${s.alias}): ${error}`);
  return html;
}

/**
 * Exportació CSV («Descarregar resultats») de la regió ja demanada amb apexRegio
 * en aquesta mateixa sessió. Retorna null si l'informe no l'ofereix.
 */
export async function apexCsv(s: ApexSessio, regionHtml: string, signal?: AbortSignal): Promise<string | null> {
  const a = apexCsvAction(regionHtml);
  if (!a) return null;
  const qs = new URLSearchParams({
    p_flow_id: s.flowId,
    p_flow_step_id: s.stepId,
    p_instance: s.instance,
    p_debug: "",
    p_request: `PLUGIN=${a.ajaxId}`,
    p_widget_action: a.action,
  });
  const res = await siapFetch(`${SIAP_BASE}/ext/wwv_flow.ajax?${qs}`, {
    signal,
    headers: { Cookie: s.cookie, Referer: s.url, Accept: "text/csv,*/*" },
  });
  return textResposta(res, "windows-1252");
}

// ─── Cercadors ────────────────────────────────────────────────────────────────

export type OrdenacioExpedients = "DATA_OBERTURA_DESC" | "DATA_OBERTURA_ASC" | "NUM_EXP_ASC" | "NUM_EXP_DESC";
export const MIDES_PAGINA_SIAP = [15, 50, 100, 500] as const;

export interface CercaExpedientsOpts {
  legislatura: string;
  offset?: number;
  /** 15, 50, 100 o 500 */
  limit?: (typeof MIDES_PAGINA_SIAP)[number];
  ordenacio?: OrdenacioExpedients;
  /** Codi de proponent (grup: 31 PSC-Units, 1302 Junts, 39 ERC…) */
  proponent?: string;
  numExpedient?: string;
  text?: string;
  /** També descarrega el CSV (una petició més) i el fa servir si el pot llegir */
  csv?: boolean;
  signal?: AbortSignal;
}

/**
 * Una pàgina del cercador d'expedients. Cada pàgina obre una sessió nova
 * (P10_NUM_RESULTATS és protegit: paginar amb la mateixa sessió falla).
 */
export async function cercaExpedients(o: CercaExpedientsOpts): Promise<ExpedientLlista[]> {
  const limit = String(o.limit ?? 500);
  const offset = String(o.offset ?? 0);
  const ordenacio = o.ordenacio ?? "DATA_OBERTURA_DESC";
  const qs = new URLSearchParams({
    p10_legislatura: o.legislatura,
    p10_cerca_executada: "S",
    p10_page_limit: limit,
    p10_page_offset: offset,
    p10_ordenacio: ordenacio,
    clear: "RR,10",
  });
  const s = await apexObreSessio("cerca-expedients", qs.toString(), o.signal);
  const html = await apexRegio(
    s,
    "resultats_cerca",
    {
      P10_CERCA_EXECUTADA: "S",
      P10_LEGISLATURA: o.legislatura,
      P10_PAGE_LIMIT: limit,
      P10_PAGE_OFFSET: offset,
      P10_ORDENACIO: ordenacio,
      ...(o.proponent && { P10_CODI_PERSONA_PROPONENT: o.proponent }),
      ...(o.numExpedient && { P10_NUM_EXPEDIENT: o.numExpedient }),
      ...(o.text && { P10_TITOL_TRAMITACIO: o.text }),
    },
    o.signal
  );
  const files = parseCercaExpedients(html);
  if (o.csv) {
    try {
      const csv = await apexCsv(s, html, o.signal);
      const deCsv = csv ? parseCercaExpedientsCsv(csv) : [];
      if (deCsv.length >= files.length) {
        const urls = new Map(files.map((f) => [f.numTram, f.url]));
        return deCsv.map((f) => ({ ...f, url: urls.get(f.numTram) ?? null }));
      }
    } catch {
      /* el CSV és opcional: es fa servir l'HTML */
    }
  }
  return files;
}

export type TipusDocumentSiap = "PUB_BOPC" | "PUB_DSPCP" | "PUB_DSPCC" | "PUB_DSPCD" | "MOC" | "RESL";

export interface DocumentSiap {
  titol: string;
  numTram: string | null;
  tipusBopc: string | null;
  data: string | null;
  organ: string | null;
  sessions: string | null;
  url: string | null;
  idDocument: string | null;
}

/**
 * Una pàgina del cercador de documents (BOPC, DSPC, mocions, resolucions).
 * Atenció: el servidor retorna com a molt 100 files encara que `limit` sigui
 * 500; per recórrer-ho tot, cercaDocumentsTots().
 */
export async function cercaDocuments(o: {
  tipus: TipusDocumentSiap;
  legislatura: string;
  offset?: number;
  limit?: (typeof MIDES_PAGINA_SIAP)[number];
  numExpedient?: string;
  text?: string;
  signal?: AbortSignal;
}): Promise<DocumentSiap[]> {
  const limit = String(o.limit ?? 50);
  const offset = String(o.offset ?? 0);
  const qs = new URLSearchParams({
    clear: "100",
    p100_tipus_document: o.tipus,
    p100_legislatura: o.legislatura,
    p100_ordenacio: "DATA_DOC_DESC",
    p100_cerca_executada: "S",
    p100_page_limit: limit,
  });
  const s = await apexObreSessio("cerca-de-documents", qs.toString(), o.signal);
  const html = await apexRegio(
    s,
    "resultats_cerca",
    {
      P100_LEGISLATURA: o.legislatura,
      P100_TIPUS_DOCUMENT: o.tipus,
      P100_CERCA_EXECUTADA: "S",
      P100_PAGE_LIMIT: limit,
      P100_PAGE_OFFSET: offset,
      P100_ORDENACIO: "DATA_DOC_DESC",
      ...(o.numExpedient && { P100_NUM_EXPEDIENT: o.numExpedient }),
      ...(o.text && { P100_TEXT_A_CERCAR: o.text }),
    },
    o.signal
  );
  return documentsDeInforme(parseApexReport(html));
}

/**
 * Totes les pàgines del cercador de documents d'un tipus (el servidor en
 * retorna com a molt 100 per pàgina encara que se'n demanin 500). Les pàgines
 * es demanen en paral·lel per tandes (cada una obre la seva sessió APEX).
 */
export async function cercaDocumentsTots(o: {
  tipus: TipusDocumentSiap;
  legislatura: string;
  maxPagines?: number;
  signal?: AbortSignal;
  onPagina?: (offset: number, n: number) => void;
}): Promise<{ docs: DocumentSiap[]; complet: boolean }> {
  const r = await paginesConcurrents(
    async (offset) => {
      const pag = await cercaDocuments({ tipus: o.tipus, legislatura: o.legislatura, offset, limit: 100, signal: o.signal });
      o.onPagina?.(offset, pag.length);
      return pag;
    },
    { mida: 100, n: concurrenciaCanal("ext"), maxPagines: o.maxPagines ?? 200 }
  );
  return { docs: r.files, complet: r.complet };
}

/**
 * Documents (PDF) que es descarreguen i s'analitzen alhora: l'extracció de text
 * és feina de CPU, per això el límit és més baix que el de les pàgines
 * (PARLAMENT_CONCURRENCIA_PDF, 3).
 */
export function concurrenciaPdf(): number {
  const n = parseInt(process.env.PARLAMENT_CONCURRENCIA_PDF ?? "", 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 16) : 3;
}

/** Treballadors recomanats per a una cua que fa peticions a aquest canal (el límit màxim del canal). */
export function concurrenciaCanal(canal: string): number {
  return configPool(process.env).config(canal).max;
}

export type OrdenacioSessions = "DATA_DESC" | "DATA_ASC";

/**
 * Una pàgina del cercador de sessions del SIAP (APEX 300 pàg. 60, àlies
 * `cerca-sessions`): totes les sessions tingudes de tots els òrgans de la
 * legislatura. Màxim 100 files per pàgina. Retorna l'HTML de la regió
 * (l'analitza lib/parlament-sessions-historic-core.ts).
 */
export async function cercaSessionsHtml(o: {
  legislatura: string;
  offset?: number;
  ordenacio?: OrdenacioSessions;
  organ?: string;
  signal?: AbortSignal;
}): Promise<string> {
  const limit = "100";
  const ordenacio = o.ordenacio ?? "DATA_DESC";
  const qs = new URLSearchParams({
    clear: "60",
    p60_legislatura: o.legislatura,
    p60_cerca_executada: "S",
    p60_page_limit: limit,
    p60_ordenacio: ordenacio,
  });
  const s = await apexObreSessio("cerca-sessions", qs.toString(), o.signal);
  return apexRegio(
    s,
    "resultats_cerca",
    {
      P60_LEGISLATURA: o.legislatura,
      P60_CERCA_EXECUTADA: "S",
      P60_PAGE_LIMIT: limit,
      P60_PAGE_OFFSET: String(o.offset ?? 0),
      P60_ORDENACIO: ordenacio,
      ...(o.organ && { P60_ORGAN: o.organ }),
    },
    o.signal
  );
}

export function documentsDeInforme(inf: ApexInforme): DocumentSiap[] {
  return inf.files.map((f) => {
    const url = f.links.DESCARREGAR?.[0] ?? f.links.TITOL_DOCUMENT?.[0] ?? null;
    return {
      titol: f.text.TITOL_DOCUMENT ?? "",
      numTram: f.text.NUM_EXPEDIENT || null,
      tipusBopc: f.text.DESC_TIPUS_BOPC || null,
      data: f.text.DATA_DOCUMENT || null,
      organ: f.text.ENTITAT_DESC_LLARGA || f.text.ENTITAT_DESC_CURTA || null,
      sessions: f.text.SESSIONS || null,
      url,
      idDocument: url?.match(/id_document=(\d+)/)?.[1] ?? null,
    };
  });
}

/** Una pàgina del cercador de lleis aprovades (pàg. 110). Retorna l'informe genèric. */
export async function cercaLleisAprovades(o: { legislatura: string; offset?: number; limit?: (typeof MIDES_PAGINA_SIAP)[number]; signal?: AbortSignal }): Promise<ApexInforme> {
  const limit = String(o.limit ?? 50);
  const qs = new URLSearchParams({ clear: "110", p110_legislatura: o.legislatura, p110_cerca_executada: "S", p110_page_limit: limit });
  const s = await apexObreSessio("cerca-de-lleis-aprovades", qs.toString(), o.signal);
  const html = await apexRegio(
    s,
    "resultats_cerca",
    { P110_LEGISLATURA: o.legislatura, P110_CERCA_EXECUTADA: "S", P110_PAGE_LIMIT: limit, P110_PAGE_OFFSET: String(o.offset ?? 0) },
    o.signal
  );
  return parseApexReport(html);
}

// ─── Fitxa d'expedient (pàg. 15) ─────────────────────────────────────────────

export interface ExpedientDetall {
  fitxa: FitxaExpedient | null;
  tramits: TramitExpedient[];
}

/**
 * Fitxa i tràmits d'un expedient (una sessió, dues regions). Amb
 * `nomesTramits` només es demana la regió de tràmits (una petició menys).
 */
export async function fitxaExpedient(numTram: string, opts: { nomesTramits?: boolean; signal?: AbortSignal } = {}): Promise<ExpedientDetall> {
  const qs = `p15_num_expedient=${encodeURIComponent(numTram)}&p15_branch=10&clear=15`;
  const s = await apexObreSessio("expedient", qs, opts.signal);
  // La regió de tràmits és l'informe amb columnes DESC_LLARGA; la fitxa, la llista dt/dd.
  let fitxa: FitxaExpedient | null = null;
  let tramits: TramitExpedient[] = [];
  for (const r of s.regions) {
    if (opts.nomesTramits && tramits.length) break;
    const html = await apexRegio(s, r.staticId, {}, opts.signal);
    if (/headers="DESC_LLARGA"/.test(html) || /id="DESC_LLARGA"/.test(html)) tramits = parseTramitsExpedient(html);
    else if (/<dt/i.test(html)) {
      if (opts.nomesTramits) continue;
      fitxa = parseFitxaExpedient(html);
    }
  }
  return { fitxa, tramits };
}

// ─── API JSON ─────────────────────────────────────────────────────────────────

/** Fitxa d'un expedient via l'API JSON pública (sense sessió). null si no existeix. */
export async function expedientApi(numTram: string, signal?: AbortSignal): Promise<ExpedientApi | null> {
  const url = `${SIAP_BASE}/api/siapcerca/v1/expedient?num_expedient=${encodeURIComponent(numTram)}`;
  try {
    const res = await siapFetch(url, { signal, headers: { Accept: "application/json" }, timeout: 30_000 });
    return parseExpedientApi(JSON.parse(await textResposta(res)));
  } catch (e) {
    if (e instanceof SiapHttpError && (e.status === 404 || e.status === 400)) return null;
    throw e;
  }
}

/** URL de descàrrega d'un document (BOPC, DSPC…) per id_document. */
export function urlDocument(idDocument: string, pagina?: number | null): string {
  return `${SIAP_BASE}/api/siapcerca/v1/document?id_document=${encodeURIComponent(idDocument)}${pagina ? `#page=${pagina}` : ""}`;
}

/** Descarrega un document (PDF) del Parlament. Límit de mida per seguretat (60 MB). */
export async function descarregaDocument(urlOrId: string, signal?: AbortSignal): Promise<Buffer> {
  const url = /^\d+$/.test(urlOrId) ? urlDocument(urlOrId) : urlOrId.split("#")[0];
  if (!url.startsWith(SIAP_BASE)) throw new Error("Només es descarreguen documents de parlament.cat");
  const res = await siapFetch(url, { signal, headers: { Accept: "application/pdf,*/*" }, timeout: 120_000 });
  const len = parseInt(res.headers.get("content-length") ?? "0", 10);
  if (len > 60 * 1024 * 1024) throw new Error(`Document massa gran (${len} bytes)`);
  return Buffer.from(await res.arrayBuffer());
}
