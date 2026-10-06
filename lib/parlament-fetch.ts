/**
 * APEX scraping logic for parlament.cat interventions.
 * Kept in a lib file (not the route) so it can be imported
 * from sync-job.ts and other server-side code without triggering
 * Next.js route-export type errors.
 */

import type { ParlamentIntervencio } from "@/lib/parlament";
import { arxivaCopia } from "@/lib/parlament-siap";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const APEX_BASE = "https://www.parlament.cat";
const APEX_PAGE_URL = `${APEX_BASE}/ext/r/pcat_portal/siap-cerca/cerca-intervencions`;
const APEX_AJAX_URL = `${APEX_BASE}/ext/wwv_flow.ajax`;
/** internalRegionId per defecte (si no es pot llegir de la pàgina; canvia amb els desplegaments d'APEX) */
const REGION_ID = "1733046733595490818";

// ─── APEX session state ───────────────────────────────────────────────────────

interface ApexSession {
  cookie: string;
  sessionId: string;
  ajaxIdentifier: string;
  protectedValue: string;
  salt: string;
  initUrl: string;
  /** internalRegionId de la regió de resultats (x01) */
  regionId: string;
}

// ─── HTML helpers ─────────────────────────────────────────────────────────────

function htmlDecode(s: string): string {
  return s
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&middot;/g, "·")
    .replace(/&rsquo;/g, "'")
    .replace(/&lsquo;/g, "'")
    .replace(/&#x2F;/g, "/")
    .replace(/&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) =>
      String.fromCharCode(parseInt(h, 16))
    )
    .replace(/\s+/g, " ")
    .trim();
}

function extractHiddenField(html: string, name: string): string {
  const m =
    html.match(new RegExp(`name="${name}"\\s+value="([^"]*)"`, "i")) ||
    html.match(new RegExp(`name="${name}"[^>]*value="([^"]*)"`, "i"));
  return m?.[1] ?? "";
}

function extractCookie(res: Response): string {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const all: string[] = typeof (res.headers as any).getSetCookie === "function"
    ? (res.headers as any).getSetCookie() as string[]
    : (res.headers.get("set-cookie") ?? "").split(/,(?=\s*\w+=)/).map((s: string) => s.trim());
  const ora = all.find((c) => c.startsWith("ORA_WWV_APP_"));
  return ora ? ora.split(";")[0].trim() : "";
}

function unescapeApex(s: string): string {
  return s.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) =>
    String.fromCharCode(parseInt(h, 16))
  );
}

function extractAjaxIdentifier(html: string): string {
  const m = html.match(
    /apex\.widget\.report\.init\s*\(\s*"resultats_cerca"\s*,\s*"([^"]+)"/
  );
  return m ? unescapeApex(m[1]) : "";
}

/** internalRegionId de la regió de resultats (canvia en cada desplegament d'APEX). */
function extractRegionId(html: string): string {
  const m = html.match(
    /apex\.widget\.report\.init\s*\(\s*"resultats_cerca"\s*,\s*"[^"]+"\s*,\s*\{[^}]*"internalRegionId"\s*:\s*"(\d+)"/
  );
  return m?.[1] ?? REGION_ID;
}

function extractSalt(html: string): string {
  const m =
    html.match(/value="(\d{10,})"[^>]*id="pSalt"/) ||
    html.match(/id="pSalt"[^>]*value="(\d{10,})"/);
  return m?.[1] ?? "";
}

function extractProtected(html: string): string {
  const m =
    html.match(/id="pPageItemsProtected"[^>]*value="([^"]+)"/) ||
    html.match(/value="([^"]+)"[^>]*id="pPageItemsProtected"/);
  if (!m) return "";
  return m[1]
    .replace(/&#x([0-9a-fA-F]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"');
}

// ─── DSPC parsing ─────────────────────────────────────────────────────────────

/**
 * Format antic de la columna DESC_DSPC: "110 - 107 108" (número - pàgina inicial
 * [pàgina final]). El format actual ("DSPC-P 110") no porta les pàgines: van a
 * les columnes NUM_DSPC / DSPC_PAG_INICI / DSPC_PAG_FI.
 */
export function parseDspc(
  dspc: string
): { num: number; startPage: number; endPage: number } | null {
  const m = dspc.trim().match(/^(\d+)\s*-\s*(\d+)(?:\s+(\d+))?$/);
  if (!m) return null;
  return {
    num: parseInt(m[1], 10),
    startPage: parseInt(m[2], 10),
    endPage: m[3] ? parseInt(m[3], 10) : parseInt(m[2], 10),
  };
}

function positiveInt(v: string | undefined): number | undefined {
  const n = parseInt((v ?? "").trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Text DSPC en el format antic ("110 - 107 108"), que és el que es desa a les etiquetes. */
function legacyDspcText(num: number, start: number, end: number): string {
  return `${num} - ${start}${end !== start ? ` ${end}` : ""}`;
}

/**
 * Enllaç al PDF del diari. Formats:
 *  - antic:  https://www.parlament.cat/document/dspcp/<id>.pdf (o dspcc)
 *  - actual: https://www.parlament.cat/api/siapcerca/v1/document?id_document=<id>#page=<n>
 */
function parsePdfLink(cellHtml: string | undefined): { url: string; docId?: string; legacyType?: "dspcc" | "dspcp"; page?: number } | undefined {
  if (!cellHtml) return undefined;
  for (const m of Array.from(cellHtml.matchAll(/href="([^"]+)"/g))) {
    const url = htmlDecode(m[1]).replace(/^\/(?!\/)/, `${APEX_BASE}/`);
    const legacy = url.match(/^https:\/\/www\.parlament\.cat\/document\/(dspcc|dspcp)\/(\d+)\.pdf/);
    if (legacy) {
      const page = positiveInt(url.match(/#page=(\d+)/)?.[1]);
      return { url, docId: legacy[2], legacyType: legacy[1] as "dspcc" | "dspcp", page };
    }
    const api = url.match(/^https:\/\/www\.parlament\.cat\/api\/siapcerca\/v1\/document\?(?:[^#]*&)?id_document=(\d+)/);
    if (api) return { url, docId: api[1], page: positiveInt(url.match(/#page=(\d+)/)?.[1]) };
    if (/^https:\/\/www\.parlament\.cat\/document\//.test(url)) return { url };
  }
  return undefined;
}

// ─── Table parser ─────────────────────────────────────────────────────────────

/**
 * Analitza la taula de resultats del cercador d'intervencions. Accepta el
 * format antic (DESC_DSPC "110 - 107 108" + PDF /document/dspcp/<id>.pdf) i
 * l'actual (DESC_DSPC "DSPC-P 110" + NUM_DSPC / DSPC_PAG_INICI / DSPC_PAG_FI +
 * PDF /api/siapcerca/v1/document?id_document=<id>#page=<n>). En tots dos casos
 * `dspc` es retorna en el format antic perquè les etiquetes desades no canviïn.
 */
export function parseParliamentTable(html: string): ParlamentIntervencio[] {
  const results: ParlamentIntervencio[] = [];

  const tableMatch = html.match(
    /<table[^>]*id="report_table_resultats_cerca"[^>]*>([\s\S]*?)<\/table>/i
  );
  if (!tableMatch) return results;

  const tbodyMatch = tableMatch[1].match(/<tbody>([\s\S]*?)<\/tbody>/i);
  if (!tbodyMatch) return results;

  const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRegex.exec(tbodyMatch[1])) !== null) {
    const rowHtml = rowMatch[1];
    const cells: Record<string, string> = {};
    const cellRegex = /<td[^>]*headers="([^"]+)"[^>]*>([\s\S]*?)<\/td>/gi;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRegex.exec(rowHtml)) !== null) {
      cells[cellMatch[1]] = cellMatch[2];
    }
    if (!cells["INTERVINENT"]) continue;

    const expedientLinkMatch = cells["NUM_EXPEDIENT"]?.match(/href="([^"]+)"/);
    const expedientUrl = expedientLinkMatch
      ? `${APEX_BASE}${htmlDecode(expedientLinkMatch[1])}`
      : undefined;

    const pdf = parsePdfLink(cells["DOCUMENTS"]);
    const pdfUrl = pdf?.url;
    const pdfDocId = pdf?.docId;

    const descDspc = htmlDecode(cells["DESC_DSPC"] ?? "");
    const serie = descDspc.match(/^DSPC-([PCD])\b/i)?.[1]?.toUpperCase();
    let pdfType: "committee" | "plenary" | undefined;
    if (pdf?.legacyType) pdfType = pdf.legacyType === "dspcc" ? "committee" : "plenary";
    else if (serie === "C") pdfType = "committee";
    else if (serie === "P") pdfType = "plenary";

    // Número i pàgines: columnes noves → format antic → fragment #page del PDF
    const legacy = parseDspc(descDspc);
    const num = positiveInt(htmlDecode(cells["NUM_DSPC"] ?? "")) ?? legacy?.num ?? positiveInt(descDspc.match(/^DSPC-[PCD]\s+(\d+)/i)?.[1]);
    const startPage = positiveInt(htmlDecode(cells["DSPC_PAG_INICI"] ?? "")) ?? legacy?.startPage ?? pdf?.page;
    const endPage = positiveInt(htmlDecode(cells["DSPC_PAG_FI"] ?? "")) ?? legacy?.endPage ?? startPage;
    const dspcText = legacy
      ? descDspc
      : num && startPage
        ? legacyDspcText(num, startPage, Math.max(startPage, endPage ?? startPage))
        : descDspc;

    results.push({
      expedient: htmlDecode(cells["NUM_EXPEDIENT"] ?? ""),
      expedientUrl,
      descripcio: htmlDecode(cells["TITOL_TRAMITACIO"] ?? ""),
      organ: htmlDecode(cells["ORGAN_SESSIO"] ?? ""),
      data: htmlDecode(cells["DATA_REUNIO"] ?? ""),
      intervinent: htmlDecode(cells["INTERVINENT"] ?? ""),
      actuacio: htmlDecode(cells["ACTUACIO"] ?? ""),
      dspc: dspcText,
      dspcNum: num,
      dspcStartPage: startPage,
      dspcEndPage: startPage ? Math.max(startPage, endPage ?? startPage) : endPage,
      pdfUrl,
      pdfDocId,
      pdfType,
    });
  }

  return results;
}

// ─── Step 1: Init APEX session ────────────────────────────────────────────────

async function initApexSession(
  codiPersona: string,
  nomCerca: string,
): Promise<ApexSession> {
  const parts: string[] = [
    `p20_legislatura=-`,
    `p20_cerca_executada=S`,
    `p20_page_limit=100`,
    `p20_page_offset=0`,
    `clear=RR,20`,
  ];
  if (codiPersona)
    parts.push(`p20_codi_persona_intervinent=${encodeURIComponent(codiPersona)}`);
  if (nomCerca)
    parts.push(`p20_persona_intervinent=${encodeURIComponent(nomCerca)}`);
  if (!codiPersona && nomCerca) parts.push(`p20_nom_exacte=N`);

  const initUrl = `${APEX_PAGE_URL}?${parts.join("&")}`;

  const initRes = await fetch(initUrl, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "ca,es;q=0.9",
      Referer: APEX_BASE,
    },
    redirect: "follow",
    signal: AbortSignal.timeout(25_000),
  });

  if (!initRes.ok) throw new Error(`APEX init returned ${initRes.status}`);
  arxivaCopia(initUrl, {}, initRes);

  const initHtml = await initRes.text();
  const cookie = extractCookie(initRes);
  const sessionId = extractHiddenField(initHtml, "p_instance");
  const ajaxIdentifier = extractAjaxIdentifier(initHtml);
  const protectedValue = extractProtected(initHtml);
  const salt = extractSalt(initHtml);
  const regionId = extractRegionId(initHtml);

  if (!cookie || !sessionId || !ajaxIdentifier) {
    throw new Error(
      `APEX session init failed (cookie=${!!cookie}, session=${!!sessionId}, ajaxId=${!!ajaxIdentifier})`
    );
  }

  return { cookie, sessionId, ajaxIdentifier, protectedValue, salt, initUrl, regionId };
}

// ─── Step 2: Fetch one page of results ────────────────────────────────────────

async function fetchApexPage(
  apexSession: ApexSession,
  codiPersona: string,
  nomCerca: string,
  limit: number,
  offset: number,
): Promise<ParlamentIntervencio[]> {
  const { cookie, sessionId, ajaxIdentifier, protectedValue, salt, initUrl, regionId } = apexSession;

  const itemsToSubmit: Array<{ n: string; v: string | string[]; s?: string }> = [
    { n: "P20_CERCA_EXECUTADA", v: "S" },
    { n: "P20_LEGISLATURA", v: "-" },
    { n: "P20_ORGAN_SESSIO", v: [], s: "|" },
    { n: "P20_NUM_EXPEDIENT", v: "" },
    { n: "P20_TITOL_TRAMITACIO", v: "" },
    { n: "P20_DATA_REUNIO_INICI", v: "" },
    { n: "P20_DATA_REUNIO_FI", v: "" },
    { n: "P20_PERSONA_INTERVINENT", v: nomCerca || "" },
    { n: "P20_NOM_EXACTE", v: "N" },
    { n: "P20_CODI_PERSONA_INTERVINENT", v: codiPersona },
    { n: "P20_PAGE_OFFSET", v: offset.toString() },
    { n: "P20_ORDENACIO", v: "DATA_REUNIO_DESC" },
    { n: "P20_PAGE_LIMIT", v: limit.toString() },
  ];

  const PAGE_ALIAS = "siap-cerca/cerca-intervencions";
  const ajaxUrl = `${APEX_AJAX_URL}?p_context=${PAGE_ALIAS}/${sessionId}`;

  const ajaxBody = new URLSearchParams({
    p_flow_id: "300",
    p_flow_step_id: "20",
    p_instance: sessionId,
    p_debug: "",
    p_request: `PLUGIN=${ajaxIdentifier}`,
    p_widget_action: "reset",
    x01: regionId,
    p_json: JSON.stringify({
      pageItems: {
        itemsToSubmit,
        protected: protectedValue,
        rowVersion: "",
        formRegionChecksums: [],
      },
      salt,
    }),
  });

  const ajaxRes = await fetch(ajaxUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      Cookie: cookie,
      "User-Agent": USER_AGENT,
      Origin: APEX_BASE,
      Referer: initUrl,
      "X-Requested-With": "XMLHttpRequest",
      Accept: "text/html, */*; q=0.01",
      "Accept-Language": "es-ES,es;q=0.9",
    },
    body: ajaxBody.toString(),
    signal: AbortSignal.timeout(30_000),
  });

  if (!ajaxRes.ok) throw new Error(`APEX AJAX returned ${ajaxRes.status}`);
  arxivaCopia(ajaxUrl, { method: "POST", body: ajaxBody.toString() }, ajaxRes);

  const responseText = await ajaxRes.text();
  let regionHtml = responseText;

  if (responseText.trim().startsWith("{")) {
    try {
      const json = JSON.parse(responseText) as {
        regions?: Array<{ id: string; html: string }>;
        error?: string;
        item?: Array<{ id: string; value: string }>;
      };
      if (json.error) throw new Error(`APEX error: ${json.error}`);
      const regionEntry = json.regions?.find((r) => r.id === "resultats_cerca");
      if (regionEntry) {
        regionHtml = regionEntry.html;
      } else {
        console.warn("APEX returned no region data", { regions: json.regions?.length });
        regionHtml = "";
      }
    } catch (e) {
      if ((e as Error).message.startsWith("APEX error:")) throw e;
    }
  }

  return parseParliamentTable(regionHtml);
}

// ─── Public: paginated fetch of ALL interventions for a person ────────────────
// Each page gets a fresh APEX session (new GET → new protected/salt) to avoid
// the P20_NUM_RESULTATS protection checksum mismatch on subsequent pages.

export async function fetchAllPersonInterventions(
  codiPersona: string,
  nomCerca: string,
): Promise<ParlamentIntervencio[]> {
  const PAGE_SIZE = 100;
  const allItems: ParlamentIntervencio[] = [];
  let offset = 0;

  while (true) {
    const apexSession = await initApexSession(codiPersona, nomCerca);
    const items = await fetchApexPage(apexSession, codiPersona, nomCerca, PAGE_SIZE, offset);
    allItems.push(...items);
    console.log(`APEX offset=${offset} → ${items.length} items (total: ${allItems.length})`);
    if (items.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }

  console.log(`fetchAllPersonInterventions codiPersona=${codiPersona}: ${allItems.length} total`);
  return allItems;
}
