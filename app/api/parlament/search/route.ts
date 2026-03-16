import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const APEX_BASE = "https://www.parlament.cat";
const APEX_PAGE_URL = `${APEX_BASE}/ext/r/pcat_portal/siap-cerca/cerca-intervencions`;
const APEX_AJAX_URL = `${APEX_BASE}/ext/wwv_flow.ajax`;
const REGION_ID = "1494990409355335836";

// ─── Hardcoded tracked persons ────────────────────────────────────────────────

export const PARLAMENT_PERSONS = [
  {
    id: "silvia-orriols",
    nom: "Sílvia Orriols Serra",
    codiPersona: "2510",
    nomCerca: "",
  },
  {
    id: "rosa-sobirana",
    nom: "Rosa Maria Sobirana",
    codiPersona: "",
    nomCerca: "Sobirana",
  },
] as const;

export type ParlamentPersonId = (typeof PARLAMENT_PERSONS)[number]["id"];

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ParlamentIntervencio {
  expedient: string;
  expedientUrl?: string;
  descripcio: string;
  organ: string;
  data: string; // "DD/MM/YYYY"
  intervinent: string;
  actuacio: string;
  dspc: string;
  dspcNum?: number;
  dspcStartPage?: number;
  dspcEndPage?: number;
  pdfUrl?: string;
  pdfDocId?: string;
  pdfType?: "committee" | "plenary";
}

export interface ParlamentSearchResult {
  personId: ParlamentPersonId;
  items: ParlamentIntervencio[];
  total: number;
  fetchedAt: string;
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
  // Node 18+ native fetch exposes getSetCookie() returning string[]
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const all: string[] = typeof (res.headers as any).getSetCookie === "function"
    ? (res.headers as any).getSetCookie() as string[]
    : (res.headers.get("set-cookie") ?? "").split(/,(?=\s*\w+=)/).map((s: string) => s.trim());

  const ora = all.find((c) => c.startsWith("ORA_WWV_APP_"));
  return ora ? ora.split(";")[0].trim() : "";
}

// ─── DSPC parsing ─────────────────────────────────────────────────────────────

function parseDspc(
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

// ─── Table parser ─────────────────────────────────────────────────────────────

function parseParliamentTable(html: string): ParlamentIntervencio[] {
  const results: ParlamentIntervencio[] = [];

  // Find tbody inside the specific report table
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

    const pdfLinkMatch = cells["DOCUMENTS"]?.match(
      /href="(https:\/\/www\.parlament\.cat\/document\/[^"]+)"/
    );
    const pdfUrl = pdfLinkMatch?.[1];

    let pdfDocId: string | undefined;
    let pdfType: "committee" | "plenary" | undefined;
    if (pdfUrl) {
      const pm = pdfUrl.match(/document\/(dspcc|dspcp)\/(\d+)\.pdf/);
      if (pm) {
        pdfType = pm[1] === "dspcc" ? "committee" : "plenary";
        pdfDocId = pm[2];
      }
    }

    const dspcText = htmlDecode(cells["DESC_DSPC"] ?? "");
    const dspcParsed = parseDspc(dspcText);

    results.push({
      expedient: htmlDecode(cells["NUM_EXPEDIENT"] ?? ""),
      expedientUrl,
      descripcio: htmlDecode(cells["TITOL_TRAMITACIO"] ?? ""),
      organ: htmlDecode(cells["ORGAN_SESSIO"] ?? ""),
      data: htmlDecode(cells["DATA_REUNIO"] ?? ""),
      intervinent: htmlDecode(cells["INTERVINENT"] ?? ""),
      actuacio: htmlDecode(cells["ACTUACIO"] ?? ""),
      dspc: dspcText,
      dspcNum: dspcParsed?.num,
      dspcStartPage: dspcParsed?.startPage,
      dspcEndPage: dspcParsed?.endPage,
      pdfUrl,
      pdfDocId,
      pdfType,
    });
  }

  return results;
}

// ─── Core fetch ───────────────────────────────────────────────────────────────

/**
 * Two-step APEX fetch:
 * 1. GET the page URL with search params → establishes APEX session with items set
 * 2. POST to wwv_flow.ajax (classic_report REPORT_REFRESH) with pageItems → returns HTML
 */
async function fetchPersonInterventions(
  codiPersona: string,
  nomCerca: string,
  limit = 500
): Promise<ParlamentIntervencio[]> {
  // ── Step 1: GET page to establish session with search items ──
  // Build URL manually — URLSearchParams encodes commas (clear=RR%2C20)
  // but APEX requires the literal comma (clear=RR,20) to parse the clear cache list.
  const parts: string[] = [
    `p20_legislatura=-`,
    `p20_cerca_executada=S`,
    `p20_page_limit=${limit}`,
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

  const initHtml = await initRes.text();
  const cookie = extractCookie(initRes);
  const sessionId = extractHiddenField(initHtml, "p_instance");

  logger.info(
    {
      url: initUrl,
      status: initRes.status,
      hasCookie: !!cookie,
      cookiePrefix: cookie.substring(0, 40),
      sessionId,
      htmlLen: initHtml.length,
    },
    "APEX step 1 complete"
  );

  if (!cookie || !sessionId) {
    logger.error(
      { cookie, sessionId, htmlSnippet: initHtml.substring(0, 400) },
      "Missing APEX session data"
    );
    throw new Error(
      `No s'ha pogut establir sessió APEX (cookie=${!!cookie}, session=${!!sessionId})`
    );
  }

  // ── Step 2: AJAX classic_report REPORT_REFRESH ──
  const pageItems = [
    { n: "P20_CERCA_EXECUTADA", v: "S" },
    { n: "P20_LEGISLATURA", v: "-" },
    { n: "P20_PAGE_LIMIT", v: limit.toString() },
    { n: "P20_PAGE_OFFSET", v: "0" },
  ];
  if (codiPersona) pageItems.push({ n: "P20_CODI_PERSONA_INTERVINENT", v: codiPersona });
  if (nomCerca) pageItems.push({ n: "P20_PERSONA_INTERVINENT", v: nomCerca });
  if (!codiPersona && nomCerca) pageItems.push({ n: "P20_NOM_EXACTE", v: "N" });

  const ajaxBody = new URLSearchParams({
    p_flow_id: "300",
    p_flow_step_id: "20",
    p_instance: sessionId,
    p_widget_name: "classic_report",
    p_widget_mod: "ACTION",
    p_widget_action: "REPORT_REFRESH",
    p_widget_num_return: "R" + REGION_ID,
    p_json: JSON.stringify({ pageItems }),
  });

  const ajaxRes = await fetch(APEX_AJAX_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Cookie: cookie,
      "User-Agent": USER_AGENT,
      Referer: initUrl,
      "X-Requested-With": "XMLHttpRequest",
      Accept: "text/html, application/json, */*",
    },
    body: ajaxBody.toString(),
    signal: AbortSignal.timeout(30_000),
  });

  if (!ajaxRes.ok) throw new Error(`APEX AJAX returned ${ajaxRes.status}`);

  const responseText = await ajaxRes.text();

  logger.info(
    {
      ajaxStatus: ajaxRes.status,
      responseLen: responseText.length,
      responsePreview: responseText.substring(0, 200),
    },
    "APEX step 2 complete"
  );

  // Response is the region HTML wrapped in <div id="report_XXXX_catch">
  // or a JSON {"regions":[...]} — handle both
  let regionHtml = responseText;
  if (responseText.trim().startsWith("{")) {
    try {
      const json = JSON.parse(responseText) as {
        regions?: Array<{ id: string; html: string }>;
        item?: Array<{ id: string; value: string }>;
      };
      // {"regions":[{"id":"resultats_cerca","html":"..."}]}
      const regionEntry = json.regions?.find((r) => r.id === "resultats_cerca");
      if (regionEntry) {
        regionHtml = regionEntry.html;
      } else if (json.regions?.length === 0 || json.item) {
        // APEX returned empty regions or just item updates → session state not set
        // This happens when the DA call sets items but the region wasn't triggered.
        // regionHtml stays empty → 0 items returned
        logger.warn({ json }, "APEX returned no region data");
        regionHtml = "";
      }
    } catch {
      /* use raw text */
    }
  }

  const items = parseParliamentTable(regionHtml);
  logger.info(
    { count: items.length, codiPersona, nomCerca, regionHtmlLen: regionHtml.length },
    "Parliament items fetched"
  );
  return items;
}

// ─── Route handler ────────────────────────────────────────────────────────────

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const sp = new URL(req.url).searchParams;
  const personId = sp.get("personId") as ParlamentPersonId | null;

  // Determine which person(s) to fetch
  const personsToFetch = personId
    ? PARLAMENT_PERSONS.filter((p) => p.id === personId)
    : [...PARLAMENT_PERSONS];

  if (personsToFetch.length === 0) {
    return errorResponse("Persona no trobada", "NOT_FOUND", 404);
  }

  try {
    const results: ParlamentSearchResult[] = await Promise.all(
      personsToFetch.map(async (person) => {
        const items = await fetchPersonInterventions(
          person.codiPersona,
          person.nomCerca,
          500
        );
        return {
          personId: person.id,
          items,
          total: items.length,
          fetchedAt: new Date().toISOString(),
        };
      })
    );

    return NextResponse.json(results);
  } catch (err) {
    logger.error({ err }, "Error in parliament search");
    return errorResponse(
      err instanceof Error ? err.message : "Error de connexió amb parlament.cat",
      "PROXY_ERROR",
      502
    );
  }
}
