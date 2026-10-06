/**
 * SIAP del Parlament de Catalunya (parlament.cat) — part pura (sense xarxa ni BD).
 *
 * Analitzadors de les respostes del cercador SIAP (Oracle APEX, app 300) i de
 * l'API JSON `/api/siapcerca/v1/expedient`, i utilitats de números de tramitació,
 * dates, publicacions i terminis. El client HTTP és a lib/parlament-siap.ts.
 *
 * Tots els analitzadors són tolerants: columnes per capçalera (`headers="…"`),
 * mai llancen per un HTML inesperat (retornen llistes buides) i normalitzen
 * entitats HTML. Provats amb mostres reals a __tests__/fixtures/parlament-siap/.
 */

export const SIAP_BASE = "https://www.parlament.cat";

// ─── HTML ─────────────────────────────────────────────────────────────────────

const ENTITATS: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", middot: "·", rsquo: "’", lsquo: "‘",
  laquo: "«", raquo: "»", ndash: "–", mdash: "—", hellip: "…", euro: "€",
  agrave: "à", aacute: "á", egrave: "è", eacute: "é", iacute: "í", ograve: "ò", oacute: "ó", uacute: "ú",
  Agrave: "À", Aacute: "Á", Egrave: "È", Eacute: "É", Iacute: "Í", Ograve: "Ò", Oacute: "Ó", Uacute: "Ú",
  iuml: "ï", uuml: "ü", ccedil: "ç", Ccedil: "Ç", ntilde: "ñ", Ntilde: "Ñ", ordf: "ª", ordm: "º",
};

/** Descodifica les entitats HTML (numèriques i amb nom). */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[A-Za-z]+);/g, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return ENTITATS[e] ?? m;
  });
}

/** Text d'un fragment HTML: sense etiquetes, entitats descodificades i espais col·lapsats. */
export function htmlText(s: string | null | undefined): string {
  if (!s) return "";
  return decodeEntities(s.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " "))
    .replace(/ /g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Enllaços (`href`) d'un fragment HTML, descodificats i absoluts. */
export function htmlLinks(s: string | null | undefined): string[] {
  if (!s) return [];
  return Array.from(s.matchAll(/href\s*=\s*"([^"]*)"|href\s*=\s*'([^']*)'/gi))
    .map((m) => decodeEntities(m[1] ?? m[2] ?? "").trim())
    .filter((u) => u && !u.startsWith("javascript:"))
    .map(absUrl);
}

export function absUrl(u: string): string {
  if (u.startsWith("//")) return `https:${u}`;
  if (u.startsWith("/")) return `${SIAP_BASE}${u}`;
  return u;
}

/** Desfà les seqüències \uXXXX que APEX posa dins de literals JavaScript. */
export function unescapeJs(s: string): string {
  return s.replace(/\\u([0-9a-fA-F]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
}

// ─── Pàgina APEX: identificadors de sessió i regions ──────────────────────────

export interface ApexRegionInfo {
  /** Identificador estàtic de la regió ("resultats_cerca", "R1732716361635110331") */
  staticId: string;
  /** Identificador AJAX del plugin (p_request=PLUGIN=…) */
  ajaxId: string;
  /** internalRegionId (x01) */
  regionId: string;
  /** Ítems de pàgina que s'envien amb la regió (sense '#') */
  items: string[];
}

export interface ApexPageInfo {
  flowId: string;
  stepId: string;
  instance: string;
  salt: string;
  protectedValue: string;
  regions: ApexRegionInfo[];
}

function hiddenInput(html: string, idOrName: string): string {
  const re = new RegExp(`<input[^>]*(?:id|name)="${idOrName}"[^>]*>`, "i");
  const tag = html.match(re)?.[0];
  if (!tag) return "";
  return decodeEntities(tag.match(/value="([^"]*)"/i)?.[1] ?? "");
}

/** Extreu els identificadors de sessió APEX i les regions d'informe d'una pàgina del SIAP. */
export function parseApexPage(html: string): ApexPageInfo {
  const regions: ApexRegionInfo[] = [];
  const re = /apex\.widget\.report\.init\(\s*"([^"]+)"\s*,\s*"([^"]+)"\s*,\s*(\{[\s\S]*?\})\s*\)\s*;/g;
  for (const m of Array.from(html.matchAll(re))) {
    let cfg: { pageItems?: string; internalRegionId?: string } = {};
    try {
      cfg = JSON.parse(m[3]);
    } catch {
      /* configuració il·legible: es dedueix el que es pugui */
    }
    const staticId = m[1];
    regions.push({
      staticId,
      ajaxId: unescapeJs(m[2]),
      regionId: cfg.internalRegionId ?? staticId.replace(/^R/, ""),
      items: (cfg.pageItems ?? "").split(",").map((s) => s.replace(/^#/, "").trim()).filter(Boolean),
    });
  }
  return {
    flowId: hiddenInput(html, "p_flow_id") || "300",
    stepId: hiddenInput(html, "p_flow_step_id"),
    instance: hiddenInput(html, "p_instance"),
    salt: hiddenInput(html, "pSalt"),
    protectedValue: hiddenInput(html, "pPageItemsProtected"),
    regions,
  };
}

/** Valor actual d'un ítem de pàgina (input o select) a l'HTML inicial. */
export function apexItemValue(html: string, name: string): string {
  const input = html.match(new RegExp(`<input[^>]*id="${name}"[^>]*>`, "i"))?.[0];
  if (input) return decodeEntities(input.match(/value="([^"]*)"/i)?.[1] ?? "");
  const select = html.match(new RegExp(`<select[^>]*id="${name}"[\\s\\S]*?</select>`, "i"))?.[0];
  if (select) {
    const opt = select.match(/<option[^>]*selected[^>]*value="([^"]*)"|<option[^>]*value="([^"]*)"[^>]*selected/i);
    if (opt) return decodeEntities(opt[1] ?? opt[2] ?? "");
  }
  const textarea = html.match(new RegExp(`<textarea[^>]*id="${name}"[^>]*>([\\s\\S]*?)</textarea>`, "i"));
  if (textarea) return decodeEntities(textarea[1]);
  return "";
}

/** HTML de la regió dins d'una resposta AJAX d'APEX ({regions:[{id,html}]}) o l'HTML tal qual. */
export function apexRegionHtml(responseText: string, staticId: string): { html: string; error?: string } {
  const t = responseText.trim();
  if (!t.startsWith("{")) return { html: responseText };
  try {
    const j = JSON.parse(t) as { regions?: Array<{ id: string; html: string }>; error?: string; errors?: Array<{ message?: string }> };
    if (j.error) return { html: "", error: String(j.error) };
    if (j.errors?.length) return { html: "", error: j.errors.map((e) => e.message ?? "").join("; ") || "Error APEX" };
    const r = j.regions?.find((x) => x.id === staticId) ?? j.regions?.[0];
    return { html: r?.html ?? "" };
  } catch {
    return { html: responseText };
  }
}

/** URL de l'exportació CSV («Descarregar resultats») que APEX incrusta al peu de l'informe. */
export function apexCsvAction(regionHtml: string): { ajaxId: string; action: string } | null {
  const m = regionHtml.match(/pluginUrl\("([^"]+)",\{"p_widget_action":"(FLOW_EXCEL_OUTPUT_[^"]+)"/);
  return m ? { ajaxId: unescapeJs(m[1]), action: m[2] } : null;
}

// ─── Informe APEX (taula) ─────────────────────────────────────────────────────

export interface ApexFila {
  /** Text de cada cel·la per id de columna (headers="…") */
  text: Record<string, string>;
  /** Enllaços de cada cel·la (absoluts) */
  links: Record<string, string[]>;
}

export interface ApexInforme {
  columnes: Array<{ id: string; label: string }>;
  files: ApexFila[];
}

/** Analitza una taula d'informe APEX (t-Report). Si n'hi ha diverses, la primera amb files. */
export function parseApexReport(html: string): ApexInforme {
  const columnes = Array.from(html.matchAll(/<th[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/th>/gi)).map((m) => ({ id: m[1], label: htmlText(m[2]) }));
  const tbody = html.match(/<tbody[^>]*>([\s\S]*?)<\/tbody>/i)?.[1] ?? "";
  const files: ApexFila[] = [];
  for (const tr of Array.from(tbody.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi))) {
    const fila: ApexFila = { text: {}, links: {} };
    let n = 0;
    for (const td of Array.from(tr[1].matchAll(/<td[^>]*\bheaders="([^"]+)"[^>]*>([\s\S]*?)<\/td>/gi))) {
      const col = td[1].split(/\s+/)[0];
      fila.text[col] = htmlText(td[2]);
      const links = htmlLinks(td[2]);
      if (links.length) fila.links[col] = links;
      n++;
    }
    if (n > 0) files.push(fila);
  }
  return { columnes, files };
}

/** Llista etiqueta → valor d'una regió de fitxa (t-AVPList, dt/dd). */
export function parseApexAvpList(html: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of Array.from(html.matchAll(/<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/gi))) {
    const k = htmlText(m[1]);
    if (k) out[k] = htmlText(m[2]);
  }
  return out;
}

// ─── CSV (exportació «Descarregar resultats») ────────────────────────────────

/** Analitza un CSV del SIAP (separador ';', cometes dobles). Retorna files amb la capçalera com a claus. */
export function parseSiapCsv(text: string, separador = ";"): Array<Record<string, string>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += c;
      continue;
    }
    if (c === '"') quoted = true;
    else if (c === separador) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x !== "")) rows.push(row);
  if (rows.length === 0) return [];
  const head = rows[0].map((h) => h.trim());
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])));
}

// ─── Números de tramitació ────────────────────────────────────────────────────

const TRAM_RE = /\b(\d{3})-(\d{5})\/(\d{2})\b/;

/** "250-00700/15" (o "250-00700%2F15", "250-700/15") → "250-00700/15"; null si no ho és. */
export function normalitzaTram(v: string | null | undefined): string | null {
  if (!v) return null;
  const t = decodeURIComponent(String(v).replace(/%(?![0-9a-fA-F]{2})/g, "%25")).trim();
  const m = t.match(/(\d{3})-(\d{1,5})\/(\d{1,2})/);
  if (!m) return null;
  return `${m[1]}-${m[2].padStart(5, "0")}/${m[3].padStart(2, "0")}`;
}

export function esTram(v: string | null | undefined): boolean {
  return !!v && TRAM_RE.test(v) && normalitzaTram(v) === v.trim();
}

/** "250-00700/15" → "250-00700-15" (segment d'URL). */
export function tramASlug(tram: string): string {
  return tram.replace("/", "-");
}

/** "250-00700-15" → "250-00700/15"; null si no és vàlid. */
export function slugATram(slug: string): string | null {
  const m = slug.match(/^(\d{3})-(\d{5})-(\d{2})$/);
  return m ? `${m[1]}-${m[2]}/${m[3]}` : null;
}

/** Prefix de tipologia ("250"). */
export function tipologiaDeTram(tram: string): string {
  return tram.slice(0, 3);
}

/** Legislatura del tram ("15"). */
export function legislaturaDeTram(tram: string): string {
  return String(parseInt(tram.split("/")[1] ?? "", 10) || "");
}

/** URL pública de la fitxa de l'expedient. */
export function urlFitxaExpedient(tram: string): string {
  return `${SIAP_BASE}/ext/f?p=siap-cerca:expedient:::::p15_num_expedient:${tram}`;
}

// ─── Dates ────────────────────────────────────────────────────────────────────

/** "05/10/2026", "5.10.2026", "2026-10-05T00:00:00Z" → "2026-10-05"; null si no és una data. */
export function dataIso(v: string | null | undefined): string | null {
  if (!v) return null;
  const t = v.trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (!m) return null;
  const d = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return null;
  return `${m[3]}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** "2026-10-05" → Date a les 00:00 UTC (dates sense hora del Parlament). */
export function dataUtc(iso: string | null): Date | null {
  return iso ? new Date(`${iso}T00:00:00.000Z`) : null;
}

// ─── Publicacions i documents ─────────────────────────────────────────────────

export interface RefPublicacio {
  /** BOPC | DSPC-P | DSPC-C | DSPC-D | DOGC | BOE | altre */
  tipus: string;
  numero: string | null;
  /** Sèrie del BOPC (P preguntes, T tramitacions) */
  serie: string | null;
  pagina: number | null;
  text: string;
}

/** "BOPC 590 T", "DSPC-P 049", "DOGC 9467,1", "BOE 195 pàg.110750" → referència estructurada. */
export function parsePublicacio(text: string | null | undefined): RefPublicacio | null {
  const t = (text ?? "").trim();
  if (!t) return null;
  const m = t.match(/^(BOPC|DSPC-[PCD]|DOGC|BOE)\s+([\d.,]+)(?:\s+([A-Z])(?![\w.]))?(?:\s*pàg\.?\s*(\d+))?/);
  if (!m) return { tipus: "altre", numero: null, serie: null, pagina: null, text: t };
  return {
    tipus: m[1].toUpperCase(),
    numero: m[2].replace(/[.,]$/, ""),
    serie: m[3] ?? null,
    pagina: m[4] ? parseInt(m[4], 10) : null,
    text: t,
  };
}

export interface RefDocument {
  url: string;
  /** id_document (API) o id del PDF (/document/bopc/<id>.pdf) */
  id: string | null;
  /** bopc | dspcp | dspcc | api | altre */
  font: string;
  pagina: number | null;
}

/**
 * Enllaç a un document del Parlament, en qualsevol dels formats coneguts:
 *  - https://www.parlament.cat/document/bopc/454479452.pdf#page=13
 *  - https://www.parlament.cat/document/dspcp/123456.pdf (format antic)
 *  - https://www.parlament.cat/api/siapcerca/v1/document?id_document=3508751#page=107 (format actual)
 */
export function parseDocumentUrl(url: string | null | undefined): RefDocument | null {
  if (!url) return null;
  const u = absUrl(decodeEntities(url.trim()));
  const pagina = u.match(/#page=(\d+)/)?.[1];
  const api = u.match(/\/api\/siapcerca\/v1\/document\?(?:[^#]*&)?id_document=(\d+)/);
  if (api) return { url: u, id: api[1], font: "api", pagina: pagina ? parseInt(pagina, 10) : null };
  const doc = u.match(/\/document\/([a-z]+)\/(\d+)\.pdf/i);
  if (doc) return { url: u, id: doc[2], font: doc[1].toLowerCase(), pagina: pagina ? parseInt(pagina, 10) : null };
  if (!/^https?:\/\//.test(u)) return null;
  return { url: u, id: null, font: "altre", pagina: pagina ? parseInt(pagina, 10) : null };
}

// ─── Terminis ("15 dies hàbils (del 21.10.2024 al 11.11.2024)") ─────────────

export interface TerminiTramit {
  /** Nombre de dies (null si el text no el diu) */
  dies: number | null;
  habils: boolean;
  /** aaaa-mm-dd */
  inici: string | null;
  /** aaaa-mm-dd — darrer dia del termini */
  fi: string | null;
  /** «i última» pròrroga */
  ultima: boolean;
  text: string;
}

/**
 * Extreu el termini de les observacions d'un tràmit. Accepta dates amb punts o
 * barres, «dia/dies», «hàbil/hàbils/naturals» i el rang «(del … al …)».
 * Retorna null si el text no parla de cap termini.
 */
export function parseTermini(text: string | null | undefined): TerminiTramit | null {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  if (!t) return null;
  const dies = t.match(/(\d{1,3})\s*di(?:a|es)\s*(h[àa]bils?|naturals?)?/i);
  const rang = t.match(/del?\s+(\d{1,2}[./]\d{1,2}[./]\d{4})\s+al?\s+(\d{1,2}[./]\d{1,2}[./]\d{4})/i);
  const fins = !rang ? t.match(/(?:fins\s+(?:al?|el)|termini\s*:?)\s*(\d{1,2}[./]\d{1,2}[./]\d{4})/i) : null;
  if (!dies && !rang && !fins) return null;
  return {
    dies: dies ? parseInt(dies[1], 10) : null,
    habils: dies ? !/natural/i.test(dies[2] ?? "") : true,
    inici: rang ? dataIso(rang[1]) : null,
    fi: rang ? dataIso(rang[2]) : fins ? dataIso(fins[1]) : null,
    ultima: /(?:^|[^a-zà-ÿ])últim/i.test(t),
    text: t,
  };
}

// ─── API JSON /api/siapcerca/v1/expedient ────────────────────────────────────

export interface ExpedientApi {
  numTram: string;
  legislatura: string | null;
  titol: string | null;
  tipologia: string | null;
  dataObertura: string | null;
  proponentsLlarg: string | null;
  proponentsBreu: string | null;
  situacioCodi: string | null;
  cloendaCodi: string | null;
  dataCloenda: string | null;
  descriptors: string[];
  titolDefinitiu: string | null;
  procedimentCodi: string | null;
  numDefinitiu: string | null;
  dataPromulgacio: string | null;
  tipologiaFinalitzacio: string | null;
  numEntrada: string | null;
  /** Registre complet de l'API tal com ha arribat (no es perd cap camp) */
  raw?: Record<string, unknown>;
}

const str = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : String(v).trim() || null);

/** Normalitza la resposta de l'API (o null si no conté cap expedient). Llança si l'API retorna errors. */
export function parseExpedientApi(json: unknown): ExpedientApi | null {
  const j = (json ?? {}) as { errors?: Array<{ status?: string; code?: string; detail?: string }>; data?: { expedients?: unknown[] } };
  if (Array.isArray(j.errors) && j.errors.length) {
    const e = j.errors[0];
    if (e.code === "ERROR_NO_TROBAT" || e.status === "404") return null;
    throw new Error(`API SIAP: ${e.code ?? e.status ?? "error"}${e.detail ? ` (${e.detail})` : ""}`);
  }
  const e = (j.data?.expedients?.[0] ?? null) as Record<string, unknown> | null;
  if (!e) return null;
  const numTram = normalitzaTram(str(e.num_expedient));
  if (!numTram) return null;
  return {
    numTram,
    legislatura: str(e.legislatura),
    titol: str(e.titol_tramitacio),
    tipologia: str(e.codi_tipologia),
    dataObertura: dataIso(str(e.data_obertura)),
    proponentsLlarg: str(e.proponents_llarg),
    proponentsBreu: str(e.proponents_breu),
    situacioCodi: str(e.codi_situacio_expedient),
    cloendaCodi: str(e.codi_cloenda_politica),
    dataCloenda: dataIso(str(e.data_cloenda)),
    descriptors: (str(e.descriptors) ?? "").split("|").map((s) => s.trim()).filter(Boolean),
    titolDefinitiu: str(e.titol_definitiu),
    procedimentCodi: str(e.codi_procediment),
    numDefinitiu: str(e.num_expedient_definitiu),
    dataPromulgacio: dataIso(str(e.data_promulgacio_llei)),
    tipologiaFinalitzacio: str(e.codi_tipologia_finalitzacio),
    numEntrada: str(e.num_entrada),
    raw: e,
  };
}

// ─── Cercador d'expedients (pàg. 10) ─────────────────────────────────────────

export interface ExpedientLlista {
  numTram: string;
  dataObertura: string | null;
  titol: string;
  /** Sigla de la comissió tramitadora (CTE, CSPGG…) */
  comissio: string | null;
  proponents: string | null;
  url: string | null;
}

/** Files del cercador d'expedients (HTML de la regió `resultats_cerca`). */
export function parseCercaExpedients(html: string): ExpedientLlista[] {
  const out: ExpedientLlista[] = [];
  for (const f of parseApexReport(html).files) {
    const numTram = normalitzaTram(f.text.NUM_EXPEDIENT);
    if (!numTram) continue;
    out.push({
      numTram,
      dataObertura: dataIso(f.text.DATA_OBERTURA),
      titol: f.text.TITOL_TRAMITACIO ?? "",
      comissio: f.text.ENTITAT_COM_TRAMITADORA_CURTA || null,
      proponents: f.text.PROPONENTS_BREU || null,
      url: f.links.NUM_EXPEDIENT?.[0] ?? null,
    });
  }
  return out;
}

/** Files de l'exportació CSV del cercador d'expedients (capçaleres en català). */
export function parseCercaExpedientsCsv(text: string): ExpedientLlista[] {
  const out: ExpedientLlista[] = [];
  for (const r of parseSiapCsv(text)) {
    const get = (...keys: string[]) => {
      for (const k of Object.keys(r)) {
        const nk = k.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
        if (keys.some((x) => nk.startsWith(x))) return r[k];
      }
      return "";
    };
    const numTram = normalitzaTram(get("expedient"));
    if (!numTram) continue;
    out.push({
      numTram,
      dataObertura: dataIso(get("obertura")),
      titol: get("titol"),
      comissio: get("comissio") || null,
      proponents: get("proponent") || null,
      url: null,
    });
  }
  return out;
}

// ─── Fitxa i tràmits d'un expedient (pàg. 15) ────────────────────────────────

export interface FitxaExpedient {
  numTram: string | null;
  titol: string | null;
  tipologia: string | null;
  tipologiaNom: string | null;
  tipologiaFinalitzacio: string | null;
  dataObertura: string | null;
  numEntrada: string | null;
  proponents: string | null;
  comissio: string | null;
  situacio: string | null;
  cloenda: string | null;
  dataCloenda: string | null;
  descriptors: string[];
  numDefinitiu: string | null;
  titolDefinitiu: string | null;
  dataPromulgacio: string | null;
  procediment: string | null;
  associats: string[];
}

/** Fitxa d'un expedient (regió dt/dd). */
export function parseFitxaExpedient(html: string): FitxaExpedient {
  const kv = parseApexAvpList(html);
  const g = (k: string) => kv[k]?.trim() || null;
  const tip = g("Tipologia de tramitació");
  const tipM = tip?.match(/^(\d{3})\s*-\s*(.+)$/);
  return {
    numTram: normalitzaTram(g("Núm. expedient")),
    titol: g("Títol de tramitació"),
    tipologia: tipM?.[1] ?? null,
    tipologiaNom: tipM?.[2]?.trim() ?? tip,
    tipologiaFinalitzacio: g("Tipologia de finalització"),
    dataObertura: dataIso(g("Data d'obertura")),
    numEntrada: g("Núm. entrada"),
    proponents: g("Proponents"),
    comissio: g("Comissió tramitadora"),
    situacio: g("Situació"),
    cloenda: g("Tipus de cloenda"),
    dataCloenda: dataIso(g("Data de cloenda")),
    descriptors: (g("Descriptors") ?? "").split(/\s*[|;]\s*|,\s+(?=[a-zà-ú])/).map((s) => s.trim()).filter(Boolean),
    numDefinitiu: g("Núm. expedient definitiu"),
    titolDefinitiu: g("Títol definitiu"),
    dataPromulgacio: dataIso(g("Data de promulgació de la llei")),
    procediment: g("Procediment"),
    associats: Array.from((g("Expedients associats") ?? "").matchAll(/\d{3}-\d{5}\/\d{2}/g)).map((m) => m[0]),
  };
}

export interface TramitExpedient {
  /** Posició a la llista (0 = primer) */
  ordre: number;
  descripcio: string;
  data: string | null;
  observacions: string | null;
  termini: TerminiTramit | null;
  organ: string | null;
  numSessio: string | null;
  numReunio: string | null;
  publicacio: RefPublicacio | null;
  document: RefDocument | null;
}

/** Tràmits d'un expedient (informe DESC_LLARGA / DATA_TRAMIT / RECORDATORI / … / PUBLICACIO). */
export function parseTramitsExpedient(html: string): TramitExpedient[] {
  return parseApexReport(html)
    .files.filter((f) => f.text.DESC_LLARGA)
    .map((f, i) => ({
      ordre: i,
      descripcio: f.text.DESC_LLARGA,
      data: dataIso(f.text.DATA_TRAMIT),
      observacions: f.text.RECORDATORI || null,
      termini: parseTermini(f.text.RECORDATORI),
      organ: f.text.ORGAN_SESSIO || null,
      numSessio: f.text.NUM_SESSIO_TINGUDA || null,
      numReunio: f.text.NUM_REUNIO || null,
      publicacio: parsePublicacio(f.text.PUBLICACIO),
      document: parseDocumentUrl(f.links.DOCUMENTS?.[0] ?? f.links.PUBLICACIO?.[0]),
    }));
}

// ─── Proponents ("Ester Capella i Farré (GP ERC), …") ───────────────────────

export interface Proponent {
  nom: string;
  /** Òrgan o grup entre parèntesis ("GP ERC", "Govern") */
  organ: string | null;
}

/**
 * Separa el text de proponents en persones/òrgans: «Nom (GP X)» porta l'òrgan;
 * els trossos sense parèntesi («Grup Parlamentari de Junts») van sense òrgan.
 * Les comes dins dels noms de comissió poden partir el nom (només per mostrar).
 */
export function parseProponents(text: string | null | undefined): Proponent[] {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  if (!t) return [];
  const out: Proponent[] = [];
  const solts = (tros: string) => {
    for (const p of tros.split(/\s*[,;]\s*/)) {
      const nom = p.trim();
      if (nom) out.push({ nom, organ: null });
    }
  };
  let last = 0;
  for (const m of Array.from(t.matchAll(/([^,;()]+?)\s*\(([^()]+)\)/g))) {
    solts(t.slice(last, m.index ?? 0));
    out.push({ nom: m[1].trim(), organ: m[2].trim() });
    last = (m.index ?? 0) + m[0].length;
  }
  solts(t.slice(last));
  return out;
}

/** Nom curt del grup a partir de l'òrgan del proponent ("GP PSC-Units" → "PSC-Units", "G. Mixt" → "Mixt"). */
export function siglesOrgan(organ: string | null | undefined): string | null {
  const o = (organ ?? "").trim();
  if (!o) return null;
  const m = o.match(/^(?:GP|G\.\s*P\.|G\.?|Grup Parlamentari|Grup)\s+(?:de(?:l|ls)?\s+|d['’])?(.+)$/i);
  return (m ? m[1] : o).trim();
}
