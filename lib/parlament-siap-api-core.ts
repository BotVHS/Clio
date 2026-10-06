/**
 * API JSON «SIAP» del Parlament (`/api/siap/v1/<recurs>`), cercador
 * d'adscripcions (APEX 300 pàg. 50) i cercador del Canal Parlament per
 * expedient (APEX 700 pàg. 4) — part pura (sense BD ni xarxa).
 *
 *  - Analitzadors dels 5 recursos útils de l'API: parlamentaris (1.670 persones
 *    de totes les legislatures, inclòs el personal), entitats (òrgans), càrrecs,
 *    composicions (historial complet de pertinences amb dates) i tipus d'expedient.
 *  - Muntatge de la composició d'una legislatura (grups i diputats en format
 *    JSON v1 de lib/parlament-composicio.ts) a partir de les composicions.
 *  - Historial de pertinences: claus estables, fusió amb el cercador
 *    d'adscripcions (motius d'alta i baixa, personal adscrit) i cronologia per
 *    a la fitxa del diputat.
 *  - Cercador del Canal Parlament (vídeos per número d'expedient) i
 *    identificador del reproductor de Watchity de la pàgina de vídeo.
 *
 * Cada fila analitzada porta `raw` (el registre font complet) per desar-lo.
 * Tests amb mostres reals a __tests__/parlament-siap-api.test.ts.
 */

// ─── Utilitats ────────────────────────────────────────────────────────────────

export const SIAP_API_BASE = "https://www.parlament.cat/api/siap/v1";
export const RECURSOS_API_SIAP = ["parlamentaris", "entitats", "carrecs", "composicions", "tipus_expedients"] as const;
export type RecursApiSiap = (typeof RECURSOS_API_SIAP)[number];

/** URL d'un recurs amb totes les files en una sola pàgina. */
export function urlApiSiap(recurs: RecursApiSiap, limit = 40_000): string {
  return `${SIAP_API_BASE}/${recurs}?page_limit=${limit}`;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

function str(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/\s+/g, " ").trim();
  return s || null;
}

/** "2024-07-30T00:00:00Z" | "30/07/2024" | "30.07.2024" → "2024-07-30" */
export function diaIso(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{2})\b/);
  if (m) return `20${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

/** Clau de cerca d'un nom de persona o d'òrgan: minúscules, sense accents ni signes. */
export function clauNom(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/l·l/g, "ll")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Decodifica les entitats HTML habituals de l'APEX. */
export function decodeEntitats(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

/** Text pla d'un fragment HTML (sense etiquetes ni caràcters de control: l'APEX hi deixa NUL). */
const textHtml = (s: string | null | undefined) =>
  // eslint-disable-next-line no-control-regex
  s ? decodeEntitats(s.replace(/<[^>]+>/g, " ")).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().normalize("NFC") : "";

/** FNV-1a de 32 bits (claus estables sense dependències). */
function hash32(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

// ─── Resposta genèrica de l'API ──────────────────────────────────────────────

export interface RespostaApiSiap {
  meta: { date: string | null; pageOffset: number | null; pageCount: number | null; totalCount: number | null };
  next: string | null;
  files: Obj[];
}

/**
 * `{meta, links, data: {<recurs>: [...]}}`. El nom de la llista no sempre és el
 * del recurs («entitas», «carrec»): es pren la primera llista de `data`.
 */
export function parseRespostaApi(input: unknown): RespostaApiSiap {
  const j = typeof input === "string" ? (JSON.parse(input) as unknown) : input;
  if (!isObj(j)) throw new Error("Resposta de l'API del Parlament il·legible");
  if (Array.isArray(j.errors) && j.errors.length) {
    const e = j.errors[0] as Obj;
    throw new Error(`API del Parlament: ${str(e.code) ?? ""} ${str(e.detail) ?? str(e.title) ?? ""}`.trim());
  }
  const meta = isObj(j.meta) ? j.meta : {};
  const links = isObj(j.links) ? j.links : {};
  const data = isObj(j.data) ? j.data : {};
  const llista = Object.values(data).find((v) => Array.isArray(v)) as unknown[] | undefined;
  const num = (v: unknown) => (typeof v === "number" ? v : Number.isFinite(Number(v)) && v !== null && v !== "" ? Number(v) : null);
  return {
    meta: { date: str(meta.date), pageOffset: num(meta.page_offset), pageCount: num(meta.page_count), totalCount: num(meta.total_count) },
    next: str(links.next),
    files: (llista ?? []).filter(isObj),
  };
}

export interface ParlamentariApi {
  codi: string;
  nom: string | null;
  cognoms: string | null;
  nomComplet: string;
  clauNom: string;
  raw: Obj;
}

export function parseParlamentaris(input: unknown): ParlamentariApi[] {
  const out: ParlamentariApi[] = [];
  const vistos = new Set<string>();
  for (const f of parseRespostaApi(input).files) {
    const codi = str(f.codi_parlamentari);
    if (!codi || vistos.has(codi)) continue;
    vistos.add(codi);
    const nom = str(f.nom);
    const cognoms = str(f.cognoms);
    const nomComplet = [nom, cognoms].filter(Boolean).join(" ") || `Persona ${codi}`;
    out.push({ codi, nom, cognoms, nomComplet, clauNom: clauNom(nomComplet), raw: f });
  }
  return out;
}

export interface EntitatApi {
  codi: string;
  descripcio: string;
  descCurta: string | null;
  tipus: string | null;
  raw: Obj;
}

export function parseEntitats(input: unknown): EntitatApi[] {
  const out: EntitatApi[] = [];
  const vistos = new Set<string>();
  for (const f of parseRespostaApi(input).files) {
    const codi = str(f.codi_entitat);
    if (!codi || vistos.has(codi)) continue;
    vistos.add(codi);
    out.push({ codi, descripcio: str(f.descripcio) ?? str(f.desc_curta) ?? `Entitat ${codi}`, descCurta: str(f.desc_curta), tipus: str(f.tipus_entitat), raw: f });
  }
  return out;
}

export interface CarrecApi {
  codi: string;
  descripcio: string;
  descCurta: string | null;
  raw: Obj;
}

export function parseCarrecs(input: unknown): CarrecApi[] {
  const out: CarrecApi[] = [];
  const vistos = new Set<string>();
  for (const f of parseRespostaApi(input).files) {
    const codi = str(f.codi_carrec);
    if (!codi || vistos.has(codi)) continue;
    vistos.add(codi);
    out.push({ codi, descripcio: str(f.descripcio) ?? str(f.descripcio_curta) ?? `Càrrec ${codi}`, descCurta: str(f.descripcio_curta), raw: f });
  }
  return out;
}

export interface TipusExpedientApi {
  tipologia: string;
  textPredefinit: string | null;
  raw: Obj;
}

export function parseTipusExpedients(input: unknown): TipusExpedientApi[] {
  const out: TipusExpedientApi[] = [];
  const vistos = new Set<string>();
  for (const f of parseRespostaApi(input).files) {
    const tipologia = str(f.tipologia_titol);
    if (!tipologia || vistos.has(tipologia)) continue;
    vistos.add(tipologia);
    out.push({ tipologia, textPredefinit: str(f.text_predefinit), raw: f });
  }
  return out;
}

export interface ComposicioApi {
  personaCodi: string;
  entitatCodi: string;
  carrecCodi: string | null;
  /** aaaa-mm-dd */
  dataAlta: string | null;
  dataBaixa: string | null;
  legislatura: number | null;
  raw: Obj;
}

export function parseComposicions(input: unknown): ComposicioApi[] {
  const out: ComposicioApi[] = [];
  for (const f of parseRespostaApi(input).files) {
    const personaCodi = str(f.codi_parlamentari);
    const entitatCodi = str(f.codi_entitat);
    if (!personaCodi || !entitatCodi) continue;
    const leg = Number(f.legislatura_entitat);
    out.push({
      personaCodi,
      entitatCodi,
      carrecCodi: str(f.codi_carrec),
      dataAlta: diaIso(f.data_alta),
      dataBaixa: diaIso(f.data_baixa),
      legislatura: Number.isFinite(leg) && leg > 0 ? leg : null,
      raw: f,
    });
  }
  return out;
}

/** Clau estable d'una pertinença de l'API (persona, entitat, càrrec, data d'alta). */
export function clauComposicio(c: Pick<ComposicioApi, "personaCodi" | "entitatCodi" | "carrecCodi" | "dataAlta">): string {
  return `a:${c.personaCodi}:${c.entitatCodi}:${c.carrecCodi ?? "-"}:${c.dataAlta ?? "-"}`;
}

// ─── Personal ─────────────────────────────────────────────────────────────────

/** Codis de càrrec de personal (no de representació) del catàleg /carrecs. */
const CARRECS_PERSONAL = new Set([
  "67", "68", "69", "70", "71", "72", "76", "77", "78", "79", "92", "94", "95", "97", "98", "99", "110", "111", "112", "113",
  "117", "119", "160", "186", "666", "667", "668", "669", "670", "671",
]);

/** Cert si el càrrec és de personal (lletrat, gestor, funcionari, gabinet…). */
export function esCarrecPersonal(codi: string | null | undefined, descripcio?: string | null): boolean {
  if (codi && CARRECS_PERSONAL.has(codi)) return true;
  const d = clauNom(descripcio);
  if (!d || /oposicio/.test(d)) return false;
  return /^(personal|funcionari|funcionaria|lletrat|lletrada|gestor|gestora|assessor|assessora|especialista|oficial|oficiala|caixer|gerent|coordinador|coordinadora|cap del|cap de la|cap$|adjunt a direccio|adjunta a direccio|tecnic|tecnica|administratiu|administrativa|auxiliar|uixer|eventual)\b/.test(d);
}

// ─── Composició d'una legislatura ────────────────────────────────────────────

export const CODI_ENTITAT_PLE = "46";

/** Sigles i colors orientatius dels grups (mateixos que lib/parlament-composicio-web.ts). */
const SIGLES_PER_NOM: Array<[RegExp, string]> = [
  [/socialistes/i, "PSC-Units"], [/\bjunts\b/i, "Junts"], [/esquerra republicana/i, "ERC"], [/partit popular/i, "PPC"],
  [/\bvox\b/i, "VOX"], [/comuns/i, "Comuns"], [/candidatura d.unitat popular/i, "CUP-DT"], [/grup mixt/i, "Mixt"],
];
const COLORS: Record<string, string> = {
  "PSC-Units": "#e73b39", Junts: "#00c3b2", ERC: "#ffb232", PPC: "#1d84ce", VOX: "#63be21", Comuns: "#c3113b", "CUP-DT": "#ffed00", Mixt: "#1e3a8a",
};

export function siglesGrup(nom: string, descCurta?: string | null): string | null {
  const s = SIGLES_PER_NOM.find(([re]) => re.test(nom))?.[1];
  if (s) return s;
  const c = (descCurta ?? "").replace(/^(GP|G|SP)\s+/i, "").trim();
  return c || null;
}

export interface CatalegsApi {
  parlamentaris: Map<string, Pick<ParlamentariApi, "codi" | "nom" | "cognoms" | "nomComplet"> & { raw?: Obj }>;
  entitats: Map<string, Pick<EntitatApi, "codi" | "descripcio" | "descCurta" | "tipus"> & { raw?: Obj }>;
  carrecs: Map<string, Pick<CarrecApi, "codi" | "descripcio" | "descCurta"> & { raw?: Obj }>;
}

export function catalegs(p: ParlamentariApi[], e: EntitatApi[], c: CarrecApi[]): CatalegsApi {
  return {
    parlamentaris: new Map(p.map((x) => [x.codi, x])),
    entitats: new Map(e.map((x) => [x.codi, x])),
    carrecs: new Map(c.map((x) => [x.codi, x])),
  };
}

export interface GrupApiV1 {
  codi: string;
  nom: string;
  sigles: string | null;
  color: string | null;
  tipus: "GRUP" | "MIXT" | "SUBGRUP";
  grupPareCodi: null;
  nDiputats: number;
  carrecs: Array<{ carrec: string; diputatCodi: string; nom: string }>;
  url: string;
  dataConstitucio: string | null;
}

export interface DiputatApiV1 {
  codi: string;
  nom: string | null;
  cognoms: string | null;
  nomComplet: string;
  grupCodi: string | null;
  circumscripcio: string | null;
  carrecGrup: string | null;
  carrecs: Array<{ organ: string; carrec: string; desde: string | null; fins: string | null }>;
  dataAlta: string | null;
  dataBaixa: string | null;
  url: string;
}

export interface ComposicioLegislatura {
  grups: GrupApiV1[];
  diputats: DiputatApiV1[];
  /** Files de la legislatura (per a estadístiques) */
  files: number;
}

const urlGrupWeb = (codi: string, leg: number) =>
  `https://www.parlament.cat/web/composicio/grups-parlamentaris/grup-parlamentari/index.html?p_codi=${codi}&p_legislatura=${leg}`;
const urlFitxaWeb = (codi: string) => `https://www.parlament.cat/web/composicio/diputats-fitxa/index.html?p_codi=${codi}`;

const CARRECS_SENSE_INTERES_GRUP = /^(membre|diputat|diputada)$/i;

/**
 * Grups i diputats d'una legislatura a partir de les composicions:
 *  - diputats = persones amb una pertinença (no de personal) al Ple (46);
 *  - grup = pertinença vigent a un GP (o la darrera, si ja n'han sortit);
 *  - circumscripció = entitat CIR; càrrecs = la resta d'entitats de la legislatura.
 */
export function composicioDesDeApi(composicions: ComposicioApi[], cat: CatalegsApi, legislatura: number): ComposicioLegislatura {
  const files = composicions.filter((c) => c.legislatura === legislatura);
  const tipusDe = (e: string) => cat.entitats.get(e)?.tipus ?? null;
  const carrecDe = (c: string | null) => (c ? cat.carrecs.get(c)?.descripcio ?? null : null);
  const perPersona = new Map<string, ComposicioApi[]>();
  for (const f of files) {
    if (esCarrecPersonal(f.carrecCodi, carrecDe(f.carrecCodi))) continue;
    const l = perPersona.get(f.personaCodi) ?? [];
    l.push(f);
    perPersona.set(f.personaCodi, l);
  }
  const vigent = (f: ComposicioApi) => !f.dataBaixa;
  const perData = (a: ComposicioApi, b: ComposicioApi) => (a.dataAlta ?? "").localeCompare(b.dataAlta ?? "");

  const diputats: DiputatApiV1[] = [];
  for (const [codi, llista] of Array.from(perPersona)) {
    const ple = llista.filter((f) => f.entitatCodi === CODI_ENTITAT_PLE || tipusDe(f.entitatCodi) === "PLE");
    if (!ple.length) continue;
    const p = cat.parlamentaris.get(codi);
    const altes = ple.map((f) => f.dataAlta).filter((d): d is string => !!d).sort();
    const obert = ple.some(vigent);
    const baixes = ple.map((f) => f.dataBaixa).filter((d): d is string => !!d).sort();
    const gps = llista.filter((f) => tipusDe(f.entitatCodi) === "GP").sort(perData);
    const gp = gps.filter(vigent).pop() ?? gps[gps.length - 1] ?? null;
    const cir = llista.filter((f) => tipusDe(f.entitatCodi) === "CIR").sort(perData).pop();
    const cirNom = cir ? cat.entitats.get(cir.entitatCodi)?.descripcio ?? null : null;
    const cg = gp ? carrecDe(gp.carrecCodi) : null;
    diputats.push({
      codi,
      nom: p?.nom ?? null,
      cognoms: p?.cognoms ?? null,
      nomComplet: p?.nomComplet ?? `Diputat ${codi}`,
      grupCodi: gp?.entitatCodi ?? null,
      circumscripcio: cirNom ? cirNom.replace(/^Circumscripció electoral de\s*/i, "").trim() || cirNom : null,
      carrecGrup: cg && !CARRECS_SENSE_INTERES_GRUP.test(cg) ? cg : null,
      carrecs: llista
        .filter((f) => !["PLE", "CIR"].includes(tipusDe(f.entitatCodi) ?? ""))
        .sort(perData)
        .map((f) => ({
          organ: cat.entitats.get(f.entitatCodi)?.descripcio ?? `Òrgan ${f.entitatCodi}`,
          carrec: carrecDe(f.carrecCodi) ?? "Membre",
          desde: f.dataAlta,
          fins: f.dataBaixa,
        })),
      dataAlta: altes[0] ?? null,
      dataBaixa: obert ? null : baixes[baixes.length - 1] ?? null,
      url: urlFitxaWeb(codi),
    });
  }
  diputats.sort((a, b) => a.nomComplet.localeCompare(b.nomComplet, "ca"));

  // Només els grups amb algun diputat de la legislatura (n'hi ha d'històrics amb files buides)
  const codisGp = new Set(diputats.map((d) => d.grupCodi).filter((c): c is string => !!c));
  const grups: GrupApiV1[] = Array.from(codisGp).map((codi) => {
    const e = cat.entitats.get(codi);
    const nom = e?.descripcio ?? `Grup ${codi}`;
    const sigles = siglesGrup(nom, e?.descCurta);
    const actius = diputats.filter((d) => d.grupCodi === codi && !d.dataBaixa);
    const altes = files.filter((f) => f.entitatCodi === codi).map((f) => f.dataAlta).filter((d): d is string => !!d).sort();
    return {
      codi,
      nom,
      sigles,
      color: (sigles && COLORS[sigles]) || null,
      tipus: /^subgrup/i.test(nom) ? "SUBGRUP" : /mixt/i.test(nom) ? "MIXT" : "GRUP",
      grupPareCodi: null,
      nDiputats: actius.length,
      carrecs: actius.filter((d) => d.carrecGrup).map((d) => ({ carrec: d.carrecGrup as string, diputatCodi: d.codi, nom: d.nomComplet })),
      url: urlGrupWeb(codi, legislatura),
      dataConstitucio: altes[0] ?? null,
    };
  });
  grups.sort((a, b) => b.nDiputats - a.nDiputats || a.nom.localeCompare(b.nom, "ca"));
  return { grups, diputats, files: files.length };
}

/** Legislatures de cada persona (totes i com a diputat/da). */
export function legislaturesPerPersona(composicions: ComposicioApi[], cat: Pick<CatalegsApi, "entitats">): Map<string, { totes: number[]; diputat: number[] }> {
  const out = new Map<string, { totes: Set<number>; diputat: Set<number> }>();
  for (const c of composicions) {
    if (!c.legislatura) continue;
    const e = out.get(c.personaCodi) ?? { totes: new Set<number>(), diputat: new Set<number>() };
    e.totes.add(c.legislatura);
    if ((c.entitatCodi === CODI_ENTITAT_PLE || cat.entitats.get(c.entitatCodi)?.tipus === "PLE") && !esCarrecPersonal(c.carrecCodi)) e.diputat.add(c.legislatura);
    out.set(c.personaCodi, e);
  }
  const ord = (s: Set<number>) => Array.from(s).sort((a, b) => a - b);
  return new Map(Array.from(out).map(([k, v]) => [k, { totes: ord(v.totes), diputat: ord(v.diputat) }]));
}

/** Legislatures en què ha tingut membres cada entitat. */
export function legislaturesPerEntitat(composicions: ComposicioApi[]): Map<string, number[]> {
  const out = new Map<string, Set<number>>();
  for (const c of composicions) {
    if (!c.legislatura) continue;
    const s = out.get(c.entitatCodi) ?? new Set<number>();
    s.add(c.legislatura);
    out.set(c.entitatCodi, s);
  }
  return new Map(Array.from(out).map(([k, v]) => [k, Array.from(v).sort((a, b) => a - b)]));
}

// ─── Cercador d'adscripcions (APEX 300 pàg. 50) ──────────────────────────────

export interface AdscripcioCerca {
  personaCodi: string | null;
  personaNom: string;
  tractament: string | null;
  carrec: string | null;
  carrecCalculat: string | null;
  entitatNom: string;
  /** p_codi de l'enllaç de l'entitat (comissions, grups) */
  entitatCodi: string | null;
  entitatUrl: string | null;
  dataAlta: string | null;
  legislaturaAlta: number | null;
  motiuAlta: string | null;
  dataBaixa: string | null;
  motiuBaixa: string | null;
  foto: string | null;
  raw: Record<string, string | null>;
}

const buit = (s: string | null | undefined) => (!s || s === "-" ? null : s);

/** Files de la regió «resultats_cerca» del cercador d'adscripcions. */
export function parseAdscripcions(html: string): AdscripcioCerca[] {
  const out: AdscripcioCerca[] = [];
  for (const tr of Array.from(html.matchAll(/<tr>\s*<td class="t-Report-cell"[\s\S]*?<\/tr>/g))) {
    const cel: Record<string, string> = {};
    for (const m of Array.from(tr[0].matchAll(/<td[^>]*headers="([A-Z_]+)"[^>]*>([\s\S]*?)<\/td>/g))) cel[m[1]] = m[2];
    if (!("NOM_CERCA_EXACTA" in cel) || !("ENTITAT" in cel)) continue;
    const href = (h: string | undefined) => {
      const v = h?.match(/href="([^"]+)"/)?.[1];
      return v ? decodeEntitats(v) : null;
    };
    const hMembre = href(cel.NOM_CERCA_EXACTA);
    const hEntitat = href(cel.ENTITAT);
    const foto = cel.FOTO?.match(/src="([^"]+)"/)?.[1]?.trim() ?? null;
    const raw: Record<string, string | null> = {};
    for (const [k, v] of Object.entries(cel)) raw[k] = k === "FOTO" ? foto : textHtml(v) || null;
    if (hMembre) raw.MEMBRE_URL = hMembre;
    if (hEntitat) raw.ENTITAT_URL = hEntitat;
    const leg = parseInt(textHtml(cel.LEGISLATURA_ALTA), 10);
    out.push({
      personaCodi: hMembre && /diputats-fitxa/.test(hMembre) ? hMembre.match(/p_codi=(\d+)/)?.[1] ?? null : null,
      personaNom: textHtml(cel.NOM_CERCA_EXACTA),
      tractament: buit(textHtml(cel.TRACTAMENT)),
      carrec: buit(textHtml(cel.CARREC)),
      carrecCalculat: buit(textHtml(cel.CARREC_CALCULAT)),
      entitatNom: textHtml(cel.ENTITAT),
      entitatCodi: hEntitat?.match(/[?&]p_codi=(\d+)/)?.[1] ?? null,
      entitatUrl: hEntitat,
      dataAlta: diaIso(textHtml(cel.DATA_ALTA)),
      legislaturaAlta: Number.isFinite(leg) ? leg : null,
      motiuAlta: buit(textHtml(cel.MOTIU_ALTA)),
      dataBaixa: diaIso(textHtml(cel.DATA_BAIXA)),
      motiuBaixa: buit(textHtml(cel.MOTIU_BAIXA)),
      foto: foto && !/img_repr_breu/.test(foto) ? foto : null,
      raw,
    });
  }
  return out;
}

/** Índex per resoldre noms d'entitat i de càrrec del cercador amb els codis de l'API. */
export interface IndexResolucio {
  entitatPerNom: Map<string, string>;
  carrecPerNom: Map<string, string>;
}

export function indexResolucio(entitats: Array<Pick<EntitatApi, "codi" | "descripcio">>, carrecs: Array<Pick<CarrecApi, "codi" | "descripcio">>, legislaturesEntitat?: Map<string, number[]>): IndexResolucio {
  const entitatPerNom = new Map<string, string>();
  // Si dues entitats comparteixen nom (comissions que es repeteixen per legislatura), guanya la més recent
  const recent = (codi: string) => Math.max(0, ...(legislaturesEntitat?.get(codi) ?? [0]));
  for (const e of entitats) {
    const k = clauNom(e.descripcio);
    const prev = entitatPerNom.get(k);
    if (!prev || recent(e.codi) > recent(prev)) entitatPerNom.set(k, e.codi);
  }
  return { entitatPerNom, carrecPerNom: new Map(carrecs.map((c) => [clauNom(c.descripcio), c.codi])) };
}

export interface PertinencaExistent {
  clau: string;
  personaCodi: string | null;
  entitatCodi: string | null;
  carrecCodi: string | null;
  dataAlta: string | null;
  dataBaixa: string | null;
  motiuAlta: string | null;
  motiuBaixa: string | null;
  deCerca: boolean;
}

export type AccioAdscripcio =
  | { tipus: "ACTUALITZA"; clau: string; motiuAlta: string | null; motiuBaixa: string | null; dataBaixa: string | null; canvia: boolean }
  | { tipus: "NOVA"; clau: string; entitatCodi: string | null; carrecCodi: string | null; personal: boolean };

/** Clau d'una fila que només surt al cercador (personal sense codi, entitats sense codi…). */
export function clauCerca(a: Pick<AdscripcioCerca, "personaCodi" | "personaNom" | "entitatNom" | "carrec" | "dataAlta">): string {
  return `c:${hash32([a.personaCodi ?? clauNom(a.personaNom), clauNom(a.entitatNom), clauNom(a.carrec), a.dataAlta ?? ""].join("|"))}`;
}

/**
 * Emparella una fila del cercador amb una pertinença de l'API (mateixa
 * persona, entitat i data d'alta; el càrrec, si coincideix, desempata) per
 * afegir-hi els motius; si no n'hi ha, és una pertinença nova (personal,
 * òrgans sense codi…).
 */
export function emparellaAdscripcio(
  a: AdscripcioCerca,
  idx: IndexResolucio,
  perPersona: Map<string, PertinencaExistent[]>,
  perClau: Map<string, PertinencaExistent>
): AccioAdscripcio {
  const entitatCodi = a.entitatCodi ?? idx.entitatPerNom.get(clauNom(a.entitatNom)) ?? null;
  const carrecCodi = idx.carrecPerNom.get(clauNom(a.carrec)) ?? idx.carrecPerNom.get(clauNom(a.carrecCalculat)) ?? null;
  const decideix = (p: PertinencaExistent): AccioAdscripcio => {
    const dataBaixa = a.dataBaixa ?? p.dataBaixa;
    const canvia = p.motiuAlta !== a.motiuAlta || p.motiuBaixa !== a.motiuBaixa || p.dataBaixa !== dataBaixa || !p.deCerca;
    return { tipus: "ACTUALITZA", clau: p.clau, motiuAlta: a.motiuAlta, motiuBaixa: a.motiuBaixa, dataBaixa, canvia };
  };
  if (a.personaCodi && entitatCodi) {
    const cands = (perPersona.get(a.personaCodi) ?? []).filter((p) => p.entitatCodi === entitatCodi && p.dataAlta === a.dataAlta);
    const p = cands.find((c) => carrecCodi && c.carrecCodi === carrecCodi) ?? (cands.length === 1 ? cands[0] : cands[0]);
    if (p) return decideix(p);
  }
  const clau = clauCerca(a);
  const ja = perClau.get(clau);
  if (ja) return decideix(ja);
  return { tipus: "NOVA", clau, entitatCodi, carrecCodi, personal: esCarrecPersonal(carrecCodi, a.carrec) || !a.personaCodi };
}

// ─── Cronologia del diputat ───────────────────────────────────────────────────

export interface PertinencaFitxa {
  entitatCodi: string | null;
  entitatNom: string | null;
  entitatTipus: string | null;
  carrec: string | null;
  legislatura: number | null;
  dataAlta: string | null;
  dataBaixa: string | null;
  motiuAlta: string | null;
  motiuBaixa: string | null;
}

export interface EsdevenimentCronologia {
  tipus: "ALTA" | "BAIXA";
  data: string | null;
  entitatCodi: string | null;
  entitat: string;
  entitatTipus: string | null;
  carrec: string | null;
  motiu: string | null;
  legislatura: number | null;
}

/** Tipus d'entitat que es mostren primer (grup, Ple, Mesa, comissions…). */
const PES_TIPUS: Record<string, number> = { GP: 0, PLE: 1, MEP: 2, JUP: 3, DIP: 4, COM: 5, MCO: 6, PON: 7, SCO: 8, IG: 9, REP: 10 };

/**
 * Esdeveniments d'alta i baixa ordenats del més recent al més antic. Les
 * circumscripcions (CIR) s'ometen (no aporten informació a la cronologia).
 */
export function cronologia(pertinences: PertinencaFitxa[]): EsdevenimentCronologia[] {
  const out: EsdevenimentCronologia[] = [];
  for (const p of pertinences) {
    if (p.entitatTipus === "CIR") continue;
    const base = { entitatCodi: p.entitatCodi, entitat: p.entitatNom ?? "Òrgan", entitatTipus: p.entitatTipus, carrec: p.carrec, legislatura: p.legislatura };
    out.push({ ...base, tipus: "ALTA", data: p.dataAlta, motiu: p.motiuAlta });
    if (p.dataBaixa) out.push({ ...base, tipus: "BAIXA", data: p.dataBaixa, motiu: p.motiuBaixa });
  }
  return out.sort(
    (a, b) =>
      (b.data ?? "").localeCompare(a.data ?? "") ||
      (a.tipus === b.tipus ? 0 : a.tipus === "BAIXA" ? -1 : 1) ||
      (PES_TIPUS[a.entitatTipus ?? ""] ?? 50) - (PES_TIPUS[b.entitatTipus ?? ""] ?? 50) ||
      a.entitat.localeCompare(b.entitat, "ca")
  );
}

// ─── Diccionari de codis opacs (situació, cloenda…) ─────────────────────────

/**
 * Aprèn el text de cada codi a partir de parelles (codi, text) vistes a les
 * iniciatives (API + fitxa). Ignora els textos que són el mateix codi. Retorna
 * el text majoritari i el nombre de mostres.
 */
export function aprenCodis(parelles: Array<{ codi: string | null; text: string | null; n?: number }>): Map<string, { text: string; mostres: number }> {
  const compte = new Map<string, Map<string, number>>();
  for (const p of parelles) {
    const codi = p.codi?.trim();
    const text = p.text?.replace(/\s+/g, " ").trim();
    if (!codi || !text || text === codi) continue;
    const m = compte.get(codi) ?? new Map<string, number>();
    m.set(text, (m.get(text) ?? 0) + (p.n ?? 1));
    compte.set(codi, m);
  }
  const out = new Map<string, { text: string; mostres: number }>();
  for (const [codi, m] of Array.from(compte)) {
    const [text, n] = Array.from(m).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    out.set(codi, { text, mostres: n });
  }
  return out;
}

// ─── Canal Parlament: cercador (pàg. 4) i pàgina de vídeo ────────────────────

export const CANAL_REGIO_CERCA = "R1299871550939629213";
export const urlCanalCerca = () => "https://www.parlament.cat/ext/f?p=700:4:0";
export const urlCanalVideoPagina = (videoId: string, agrupacio: string | null) =>
  `https://www.parlament.cat/ext/f?p=700:15:0:::15:P15_ID_VIDEO,P15_ID_AGRUPACIO:${videoId},${agrupacio ?? ""}`;

export interface VideoCercaCanal {
  videoId: string;
  agrupacio: string | null;
  titol: string;
  categoria: string | null;
  descripcio: string | null;
  /** aaaa-mm-dd */
  dataIso: string | null;
  hora: string | null;
  duradaSeg: number | null;
  keyframe: string | null;
  signes: boolean;
  raw: Record<string, string | null>;
}

function segons(t: string | null | undefined): number | null {
  const m = (t ?? "").trim().match(/^(\d+):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  return m[3] !== undefined ? +m[1] * 3600 + +m[2] * 60 + +m[3] : +m[1] * 60 + +m[2];
}

/** Resultats del cercador del Canal (llista «t-MediaList») i total de files. */
export function parseCercaCanal(html: string): { videos: VideoCercaCanal[]; total: number | null } {
  const videos: VideoCercaCanal[] = [];
  for (const li of Array.from(html.matchAll(/<li class="t-MediaList-item[\s\S]*?<\/li>/g))) {
    const it = li[0];
    const v = it.match(/P15_ID_VIDEO,P15_ID_AGRUPACIO:(\d+),(\d*)/);
    if (!v || videos.some((x) => x.videoId === v[1])) continue;
    const titol = textHtml(it.match(/MediaList-title">([\s\S]*?)<\/h3>/)?.[1]);
    const desc = it.match(/MediaList-desc">([\s\S]*?)<\/p>\s*(?:<\/p>)?\s*<span/)?.[1] ?? it.match(/MediaList-desc">([\s\S]*?)<\/p>/)?.[1] ?? "";
    const categoria = textHtml(desc.match(/<strong>([\s\S]*?)<\/strong>/)?.[1]) || null;
    const descripcio = textHtml(desc.replace(/<strong>[\s\S]*?<\/strong>/, "")) || null;
    const badge = textHtml(it.match(/MediaList-badge">([\s\S]*?)<\/span>/)?.[1]);
    const durada = textHtml(it.match(/cp19-duration">([\s\S]*?)<\/span>/)?.[1]);
    const img = it.match(/<img src="([^"]+)"/)?.[1];
    const keyframe = img ? decodeEntitats(img) : null;
    videos.push({
      videoId: v[1],
      agrupacio: v[2] || null,
      titol,
      categoria,
      descripcio,
      dataIso: diaIso(badge),
      hora: badge.match(/(\d{1,2}:\d{2})/)?.[1] ?? null,
      duradaSeg: segons(durada),
      keyframe,
      signes: /llengua de signes/i.test(`${titol} ${descripcio ?? ""}`),
      raw: { videoId: v[1], agrupacio: v[2] || null, titol, categoria, descripcio, data: badge || null, durada: durada || null, keyframe },
    });
  }
  const t = html.match(/de\s+(\d[\d.]*)\s*<\/span>/) ?? html.match(/fila\(es\)\s*\d+\s*-\s*\d+\s*de\s*(\d[\d.]*)/);
  return { videos, total: t ? parseInt(t[1].replace(/\./g, ""), 10) : videos.length ? null : 0 };
}

export interface ReproductorWatchity {
  id: string;
  /** MEDIA_ITEM (vídeo a la carta) o WATCHIT (emissió contínua) */
  tipus: "MEDIA_ITEM" | "WATCHIT";
}

/** Identificador del reproductor de Watchity de la pàgina de vídeo (iframe o ítems ocults). */
export function reproductorWatchity(html: string): ReproductorWatchity | null {
  const src = html.match(/player\.watchity\.com[^"']*?[?&](?:amp;)?(wctMediaItem|wctWatchit)=([0-9a-f-]{36})/i);
  if (src) return { id: src[2], tipus: /media/i.test(src[1]) ? "MEDIA_ITEM" : "WATCHIT" };
  const item = (n: string) => html.match(new RegExp(`id="${n}"[^>]*value="([0-9a-f-]{36})"`, "i"))?.[1] ?? null;
  const media = item("P15_UUID_EXTERN");
  if (media) return { id: media, tipus: "MEDIA_ITEM" };
  const em = item("P15_UUID_EXTERN_EMISSIO");
  return em ? { id: em, tipus: "WATCHIT" } : null;
}

/** URL del reproductor de Watchity (incrustable) amb el segon d'inici. */
export function urlWatchity(r: ReproductorWatchity, t = 0): string {
  return `https://player.watchity.com?${r.tipus === "MEDIA_ITEM" ? "wctMediaItem" : "wctWatchit"}=${r.id}&t=${Math.max(0, Math.floor(t))}&disabledFeatures=captions`;
}

/** Rang (segons) del punt d'una iniciativa dins dels punts del vídeo (ParlamentSessioVideo.puntsVideo). */
export function rangPuntVideo(punts: unknown, numTram: string): { iniciSeg: number | null; fiSeg: number | null } | null {
  if (!Array.isArray(punts)) return null;
  const t = numTram.replace(/\s+/g, "");
  for (const p of punts) {
    if (!isObj(p)) continue;
    const nt = str(p.numTram)?.replace(/\s+/g, "");
    if (!nt || (nt !== t && !nt.split(/[,;]/).includes(t))) continue;
    const ini = typeof p.iniciSeg === "number" ? p.iniciSeg : null;
    const fi = typeof p.fiSeg === "number" ? p.fiSeg : null;
    return { iniciSeg: ini, fiSeg: fi };
  }
  return null;
}

// ─── Composició dels òrgans (ParlamentOrganMembre) ───────────────────────────

export interface FilaPertinencaOrgan {
  clau: string;
  personaCodi: string | null;
  personaNom: string | null;
  entitatCodi: string | null;
  carrec: string | null;
  dataAlta: string | null;
  dataBaixa: string | null;
  motiuAlta: string | null;
  motiuBaixa: string | null;
  personal: boolean;
}

export interface MembreOrganApi {
  codi: string;
  nom: string;
  /** Text del càrrec («Vicepresidenta primera», «Membre», «Diputada») */
  carrecText: string;
  desde: string | null;
  fins: string | null;
  /** Claus de les pertinences d'origen */
  claus: string[];
}

/** Entitat de la Mesa d'una comissió («Mesa de la Comissió de Cultura») a partir del nom de la comissió. */
export function codiMesaComissio(nomComissio: string, entitats: Array<{ codi: string; descripcio: string; tipus: string | null }>): string | null {
  const k = clauNom(nomComissio);
  const m = entitats.find((e) => e.tipus === "MCO" && clauNom(e.descripcio.replace(/^Mesa\s+(de\s+la|del|de)\s+/i, "")) === k.replace(/^(de la|del|de) /, ""));
  return m?.codi ?? null;
}

/**
 * Membres d'un òrgan a partir de l'historial: una entrada per persona i text de
 * càrrec (la pertinença més recent), sense el personal. `mesa` són les files de
 * la Mesa de la comissió (president/a, vicepresident/a, secretari/ària), que
 * l'API desa com a entitat a part.
 */
export function membresOrganDesDeHistorial(files: FilaPertinencaOrgan[], mesa: FilaPertinencaOrgan[] = []): MembreOrganApi[] {
  const perClau = new Map<string, MembreOrganApi>();
  const totes = [...files, ...mesa.filter((f) => !/^(membre|vocal)$/i.test(f.carrec ?? ""))];
  for (const f of totes) {
    if (f.personal || !f.personaCodi) continue;
    const carrecText = f.carrec ?? "Membre";
    const k = `${f.personaCodi}|${clauNom(carrecText)}`;
    const prev = perClau.get(k);
    if (prev && (prev.fins === null || (f.dataBaixa !== null && (prev.desde ?? "") >= (f.dataAlta ?? "")))) {
      prev.claus.push(f.clau);
      continue;
    }
    perClau.set(k, { codi: f.personaCodi, nom: f.personaNom ?? `Diputat ${f.personaCodi}`, carrecText, desde: f.dataAlta, fins: f.dataBaixa, claus: [...(prev?.claus ?? []), f.clau] });
  }
  return Array.from(perClau.values());
}
