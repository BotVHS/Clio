/**
 * Cercador del Parlament — part pura (sense BD, sense xarxa): s'importa des del
 * servidor (indexació i consulta) i des del client (etiquetes, filtres).
 *
 *  - Fragmentació amb solapament (`trossejaText`, `fragmentaPagines`).
 *  - (Hashos i pla incremental: lib/parlament-cerca-pla.ts, només servidor.)
 *  - Permisos: àrees de contingut → acció de veure i àmbit (òrgans/tipologies)
 *    → restriccions (`restriccionsCerca`) → filtre de Meilisearch, filtre de
 *    Prisma o predicat en memòria. Mai es retorna res fora de l'abast del membre.
 *  - Combinació de puntuacions i extractes amb ressaltat.
 */

import type { AmbitEfectiu } from "./parlament-permisos-contracte";

// ─── Tipus de contingut ──────────────────────────────────────────────────────

export const TIPUS_CHUNK = [
  "INICIATIVA", "TRAMIT", "DOCUMENT", "SESSIO", "PUNT", "ACORD", "TORN",
  "INTERVENCIO_VIDEO", "INTERVENCIO_GOVERN", "VIDEO", "DIPUTAT", "GRUP", "ORGAN", "ANALISI",
] as const;
export type TipusChunk = (typeof TIPUS_CHUNK)[number];

export const AREES = ["INICIATIVES", "PLENS", "COMISSIONS", "COMPOSICIO"] as const;
export type AreaChunk = (typeof AREES)[number];

export const TIPUS_CHUNK_INFO: Record<TipusChunk, { label: string; plural: string; icona: string }> = {
  INICIATIVA: { label: "Iniciativa", plural: "Iniciatives", icona: "FileText" },
  TRAMIT: { label: "Tràmit", plural: "Tràmits", icona: "Route" },
  DOCUMENT: { label: "Document", plural: "Documents (BOPC/DSPC)", icona: "FileType" },
  SESSIO: { label: "Sessió", plural: "Sessions", icona: "CalendarDays" },
  PUNT: { label: "Punt de l'ordre del dia", plural: "Ordre del dia", icona: "ListOrdered" },
  ACORD: { label: "Acord", plural: "Acords", icona: "Gavel" },
  TORN: { label: "Intervenció (transcripció)", plural: "Transcripcions", icona: "MessageSquareQuote" },
  INTERVENCIO_VIDEO: { label: "Intervenció (vídeo)", plural: "Intervencions en vídeo", icona: "Video" },
  INTERVENCIO_GOVERN: { label: "Intervenció del Govern", plural: "Intervencions del Govern", icona: "Building2" },
  VIDEO: { label: "Vídeo", plural: "Vídeos", icona: "Clapperboard" },
  DIPUTAT: { label: "Diputat/da", plural: "Diputats", icona: "User" },
  GRUP: { label: "Grup parlamentari", plural: "Grups", icona: "Users" },
  ORGAN: { label: "Òrgan", plural: "Òrgans i comissions", icona: "UsersRound" },
  ANALISI: { label: "Anàlisi IA", plural: "Anàlisis IA i compromisos", icona: "Sparkles" },
};

export function esTipusChunk(v: unknown): v is TipusChunk {
  return typeof v === "string" && (TIPUS_CHUNK as readonly string[]).includes(v);
}

// ─── Fragmentació ────────────────────────────────────────────────────────────

export interface OpcionsTros {
  /** Mida objectiu en caràcters */
  objectiu?: number;
  /** Mida màxima d'un fragment */
  maxim?: number;
  /** Caràcters repetits del final del fragment anterior */
  solapament?: number;
  /** Fragments màxims per text */
  maxFragments?: number;
}

const DEF: Required<OpcionsTros> = { objectiu: 900, maxim: 1400, solapament: 150, maxFragments: 400 };

/** Treu els guionets de tall de línia dels PDF i normalitza els espais. */
export function netejaText(text: string): string {
  return text
    .replace(/(\w)-\s*[\r\n]+\s*(\w)/g, "$1$2")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\s*\n\s*\n\s*/g, "\n\n")
    .replace(/\s*\n\s*/g, (m) => (m.includes("\n\n") ? "\n\n" : " "))
    .trim();
}

/** Divideix en frases (aprox.) sense trencar abreviatures habituals. */
function frases(paragraf: string): string[] {
  return paragraf
    .replace(/\b(Sr|Sra|núm|art|pàg|cf|p|pp|ap)\.\s/gi, "$1. ")
    .split(/(?<=[.!?…;:])\s+(?=[A-ZÀ-ÚÇ«"(\d])/)
    .map((f) => f.replace(/ /g, " ").trim())
    .filter(Boolean);
}

/** Talla un text en fragments de ~objectiu caràcters amb solapament (respectant paràgrafs i frases). */
export function trossejaText(text: string, opts: OpcionsTros = {}): string[] {
  const o = { ...DEF, ...opts };
  const net = netejaText(text);
  if (!net) return [];
  if (net.length <= o.maxim) return [net];

  // Unitats: frases (les massa llargues es tallen per paraules)
  const unitats: string[] = [];
  for (const p of net.split(/\n\n+/)) {
    for (const f of frases(p)) {
      if (f.length <= o.maxim) unitats.push(f);
      else {
        const paraules = f.split(/\s+/);
        let cur = "";
        for (const w of paraules) {
          if (cur && cur.length + w.length + 1 > o.objectiu) {
            unitats.push(cur);
            cur = w;
          } else cur = cur ? `${cur} ${w}` : w;
        }
        if (cur) unitats.push(cur);
      }
    }
  }

  const out: string[] = [];
  let cur = "";
  for (const u of unitats) {
    if (cur && cur.length + u.length + 1 > o.objectiu) {
      out.push(cur);
      if (out.length >= o.maxFragments) return out;
      // Solapament: cua del fragment anterior (des d'un inici de paraula)
      const cua = cur.slice(-o.solapament);
      const tall = cua.indexOf(" ");
      const solap = o.solapament > 0 ? (tall >= 0 ? cua.slice(tall + 1) : cua) : "";
      cur = solap ? `${solap} ${u}` : u;
    } else cur = cur ? `${cur} ${u}` : u;
  }
  if (cur && out.length < o.maxFragments) out.push(cur);
  return out;
}

/** Fragments d'un document per pàgines: cada fragment recorda la pàgina on comença. */
export function fragmentaPagines(pagines: string[], opts: OpcionsTros = {}): Array<{ text: string; pagina: number }> {
  const out: Array<{ text: string; pagina: number }> = [];
  const max = opts.maxFragments ?? DEF.maxFragments;
  for (let i = 0; i < pagines.length && out.length < max; i++) {
    for (const t of trossejaText(pagines[i] ?? "", { ...opts, maxFragments: max - out.length })) {
      if (t.length < 25) continue; // capçaleres i números de pàgina
      out.push({ text: t, pagina: i + 1 });
    }
  }
  return out;
}

export interface ChunkNou {
  origen: string;
  ordre: number;
  tipus: TipusChunk;
  area: AreaChunk;
  titol: string;
  text: string;
  legislatura: string | null;
  data: Date | null;
  organ: string | null;
  tipologia: string | null;
  numTram: string | null;
  grupCodi: string | null;
  diputatCodi: string | null;
  ruta: string | null;
  url: string | null;
  meta: Record<string, unknown> | null;
}

/** Text que s'embeddeix: títol (context) + fragment. */
export function textEmbedding(titol: string, text: string): string {
  return `${titol}\n${text}`.slice(0, 4000);
}

// ─── Permisos → restriccions ─────────────────────────────────────────────────

/** Acció de veure que dona accés a cada àrea de contingut. */
export const ACCIO_AREA: Record<AreaChunk, string> = {
  INICIATIVES: "iniciatives.veure",
  PLENS: "plens.veure",
  COMISSIONS: "comissions.veure",
  COMPOSICIO: "composicio.veure",
};

export interface RestriccioArea {
  area: AreaChunk;
  /** null = tots */
  organs: string[] | null;
  tipologies: string[] | null;
  organsExclosos: string[];
  tipologiesExcloses: string[];
}

/** Expandeix prefixos de tipologia ("2", "25") a les tipologies conegudes que hi encaixen. */
export function expandeixTipologies(prefixos: string[], conegudes: string[]): string[] {
  const out = new Set<string>();
  for (const p of prefixos) {
    const m = conegudes.filter((t) => t === p || t.startsWith(p));
    if (m.length) m.forEach((t) => out.add(t));
    else out.add(p);
  }
  return Array.from(out);
}

/**
 * Restriccions de la cerca per a un membre: una per àrea permesa, amb l'àmbit
 * efectiu de l'acció de veure corresponent. `organClaus(codi)` retorna les
 * claus equivalents d'un òrgan (codi, sigla) perquè els fragments en guarden
 * una o l'altra. Llista buida = no pot veure res.
 */
export function restriccionsCerca(
  permeses: Iterable<string>,
  ambits: Record<string, AmbitEfectiu | null | undefined>,
  organClaus: (codi: string) => string[] = (c) => [c],
  tipologiesConegudes: string[] = []
): RestriccioArea[] {
  const set = new Set(permeses);
  const exp = (codis: string[]) => Array.from(new Set(codis.flatMap((c) => [c, ...organClaus(c)])));
  const out: RestriccioArea[] = [];
  for (const area of AREES) {
    const accio = ACCIO_AREA[area];
    if (!set.has(accio)) continue;
    const a = ambits[accio] ?? null;
    const usaTipologia = area === "INICIATIVES";
    const usaOrgan = area === "INICIATIVES" || area === "COMISSIONS";
    out.push({
      area,
      organs: a && usaOrgan && a.organs !== null ? exp(a.organs) : null,
      tipologies: a && usaTipologia && a.tipologies !== null ? expandeixTipologies(a.tipologies, tipologiesConegudes) : null,
      organsExclosos: a && usaOrgan ? exp(a.organsExclosos) : [],
      tipologiesExcloses: a && usaTipologia ? expandeixTipologies(a.tipologiesExcloses, tipologiesConegudes) : [],
    });
  }
  return out;
}

// ─── Filtres de l'usuari ─────────────────────────────────────────────────────

export interface FiltresCerca {
  tipus?: TipusChunk[];
  legislatura?: string | null;
  grupCodi?: string | null;
  diputatCodi?: string | null;
  /** Codis o sigles d'òrgan */
  organs?: string[];
  tipologies?: string[];
  /** YYYY-MM-DD (inclòs) */
  desde?: string | null;
  fins?: string | null;
  /** Restringeix a aquestes iniciatives (només pròpies / seguides) */
  numTrams?: string[] | null;
  /**
   * Inclou la transcripció oficial del Parlament (torns del DSPC/transcripció i
   * documents DSPC). Per defecte no: la cerca fa servir la transcripció pròpia
   * (WhisperX / Qwen) i l'oficial queda «aparcada».
   */
  inclouOficial?: boolean;
}

/** Valor de `fontText` dels fragments de la transcripció oficial del Parlament. */
export const FONT_TEXT_OFICIAL = "OFICIAL";

/**
 * Font del text d'un fragment: OFICIAL (torns del DSPC/transcripció, documents
 * DSPC o transcripció), IA (transcripció pròpia) o null (la resta de contingut).
 */
export function fontTextChunk(tipus: string, origen: string, meta: Record<string, unknown> | null | undefined): "OFICIAL" | "IA" | null {
  if (tipus === "TORN") return FONT_TEXT_OFICIAL;
  if (tipus === "DOCUMENT" && (meta?.tipusDocument === "DSPC" || meta?.tipusDocument === "TRANSCRIPCIO")) return FONT_TEXT_OFICIAL;
  if (origen.startsWith("videoia:")) return "IA";
  return null;
}

export type ModeCerca = "hibrid" | "semantic" | "text";
export const MODES_CERCA: readonly ModeCerca[] = ["hibrid", "semantic", "text"];

/** Text segur per a un valor de filtre de Meilisearch. */
function q(v: string): string {
  return JSON.stringify(v);
}
function llista(vs: string[]): string {
  return `[${vs.map(q).join(", ")}]`;
}

function dataTs(d: string, finalDia: boolean): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const t = Date.parse(`${d}T${finalDia ? "23:59:59" : "00:00:00"}Z`);
  return Number.isFinite(t) ? Math.floor(t / 1000) : null;
}

/** Clàusula d'una restricció d'àrea (Meilisearch). */
function clausulaRestriccio(r: RestriccioArea): string {
  const parts = [`area = ${q(r.area)}`];
  if (r.organs !== null) parts.push(r.organs.length ? `organ IN ${llista(r.organs)}` : "organ IN [\"\u0000\"]");
  if (r.tipologies !== null) parts.push(r.tipologies.length ? `tipologia IN ${llista(r.tipologies)}` : "tipologia IN [\"\u0000\"]");
  if (r.organsExclosos.length) parts.push(`NOT organ IN ${llista(r.organsExclosos)}`);
  if (r.tipologiesExcloses.length) parts.push(`NOT tipologia IN ${llista(r.tipologiesExcloses)}`);
  return `(${parts.join(" AND ")})`;
}

/**
 * Filtre de Meilisearch: espai + (unió de les restriccions de permisos) +
 * filtres de l'usuari. Null si no hi ha cap àrea permesa (no s'ha de cercar).
 */
export function filtreMeili(espaiId: string, restriccions: RestriccioArea[], f: FiltresCerca = {}): string | null {
  if (!restriccions.length) return null;
  const and: string[] = [`espaiId = ${q(espaiId)}`, `(${restriccions.map(clausulaRestriccio).join(" OR ")})`];
  if (f.tipus?.length) and.push(`tipus IN ${llista(f.tipus)}`);
  if (f.legislatura) and.push(`legislatura = ${q(f.legislatura)}`);
  if (f.grupCodi) and.push(`grupCodi = ${q(f.grupCodi)}`);
  if (f.diputatCodi) and.push(`diputatCodi = ${q(f.diputatCodi)}`);
  if (f.organs?.length) and.push(`organ IN ${llista(f.organs)}`);
  if (f.tipologies?.length) and.push(`tipologia IN ${llista(f.tipologies)}`);
  if (f.numTrams) and.push(f.numTrams.length ? `numTram IN ${llista(f.numTrams)}` : "numTram IN [\"\u0000\"]");
  if (!f.inclouOficial) and.push(`NOT fontText = ${q(FONT_TEXT_OFICIAL)}`);
  const d = f.desde ? dataTs(f.desde, false) : null;
  const h = f.fins ? dataTs(f.fins, true) : null;
  if (d !== null) and.push(`data >= ${d}`);
  if (h !== null) and.push(`data <= ${h}`);
  return and.join(" AND ");
}

/** Mateixa lògica com a filtre de Prisma (ParlamentChunkWhereInput) per al camí sense Meilisearch. */
export function wherePrisma(espaiId: string, restriccions: RestriccioArea[], f: FiltresCerca = {}): Record<string, unknown> | null {
  if (!restriccions.length) return null;
  const or = restriccions.map((r) => {
    const and: Record<string, unknown>[] = [{ area: r.area }];
    if (r.organs !== null) and.push({ organ: { in: r.organs } });
    if (r.tipologies !== null) and.push({ tipologia: { in: r.tipologies } });
    if (r.organsExclosos.length) and.push({ NOT: { organ: { in: r.organsExclosos } } });
    if (r.tipologiesExcloses.length) and.push({ NOT: { tipologia: { in: r.tipologiesExcloses } } });
    return { AND: and };
  });
  const and: Record<string, unknown>[] = [{ espaiId }, { OR: or }];
  if (f.tipus?.length) and.push({ tipus: { in: f.tipus } });
  if (f.legislatura) and.push({ legislatura: f.legislatura });
  if (f.grupCodi) and.push({ grupCodi: f.grupCodi });
  if (f.diputatCodi) and.push({ diputatCodi: f.diputatCodi });
  if (f.organs?.length) and.push({ organ: { in: f.organs } });
  if (f.tipologies?.length) and.push({ tipologia: { in: f.tipologies } });
  if (f.numTrams) and.push({ numTram: { in: f.numTrams } });
  if (!f.inclouOficial) {
    // Transcripció oficial aparcada: fora els torns i els documents DSPC/transcripció
    and.push({ NOT: { tipus: "TORN" } });
    for (const td of ["DSPC", "TRANSCRIPCIO"]) and.push({ NOT: { AND: [{ tipus: "DOCUMENT" }, { meta: { path: ["tipusDocument"], equals: td } }] } });
  }
  const d = f.desde ? dataTs(f.desde, false) : null;
  const h = f.fins ? dataTs(f.fins, true) : null;
  if (d !== null || h !== null) and.push({ data: { ...(d !== null ? { gte: new Date(d * 1000) } : {}), ...(h !== null ? { lte: new Date(h * 1000) } : {}) } });
  return { AND: and };
}

export interface ChunkFiltrable {
  area: string;
  tipus: string;
  organ: string | null;
  tipologia: string | null;
  legislatura: string | null;
  grupCodi: string | null;
  diputatCodi: string | null;
  numTram: string | null;
  data: Date | null;
  /** fontTextChunk() del fragment */
  fontText?: string | null;
}

/** Mateixa lògica en memòria (puntuació semàntica sobre vectors carregats). */
export function encaixaChunk(c: ChunkFiltrable, restriccions: RestriccioArea[], f: FiltresCerca = {}): boolean {
  const permes = restriccions.some((r) => {
    if (c.area !== r.area) return false;
    if (r.organs !== null && (!c.organ || !r.organs.includes(c.organ))) return false;
    if (r.tipologies !== null && (!c.tipologia || !r.tipologies.includes(c.tipologia))) return false;
    if (c.organ && r.organsExclosos.includes(c.organ)) return false;
    if (c.tipologia && r.tipologiesExcloses.includes(c.tipologia)) return false;
    return true;
  });
  if (!permes) return false;
  if (f.tipus?.length && !f.tipus.includes(c.tipus as TipusChunk)) return false;
  if (f.legislatura && c.legislatura !== f.legislatura) return false;
  if (f.grupCodi && c.grupCodi !== f.grupCodi) return false;
  if (f.diputatCodi && c.diputatCodi !== f.diputatCodi) return false;
  if (f.organs?.length && (!c.organ || !f.organs.includes(c.organ))) return false;
  if (f.tipologies?.length && (!c.tipologia || !f.tipologies.includes(c.tipologia))) return false;
  if (f.numTrams && (!c.numTram || !f.numTrams.includes(c.numTram))) return false;
  if (!f.inclouOficial && c.fontText === FONT_TEXT_OFICIAL) return false;
  const d = f.desde ? dataTs(f.desde, false) : null;
  const h = f.fins ? dataTs(f.fins, true) : null;
  if (d !== null || h !== null) {
    if (!c.data) return false;
    const t = Math.floor(c.data.getTime() / 1000);
    if (d !== null && t < d) return false;
    if (h !== null && t > h) return false;
  }
  return true;
}

// ─── Puntuació i extractes ───────────────────────────────────────────────────

/** Marques de ressaltat (es converteixen en <mark> al client, sense HTML del servidor). */
export const MARCA_INICI = "\u0001";
export const MARCA_FI = "\u0002";

export function normalitza(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

const PARAULES_BUIDES = new Set(["de", "la", "el", "els", "les", "i", "a", "en", "per", "que", "amb", "del", "dels", "al", "als", "un", "una", "o", "es", "se", "lo", "los", "las", "y", "the"]);

/** Termes significatius de la consulta (sense paraules buides ni duplicats). */
export function termesConsulta(q: string): string[] {
  const out: string[] = [];
  for (const t of q.split(/[\s,.;:!?¿¡()«»"']+/)) {
    const n = t.trim();
    if (n.length < 2 || PARAULES_BUIDES.has(normalitza(n))) continue;
    if (!out.some((x) => normalitza(x) === normalitza(n))) out.push(n);
  }
  return out.slice(0, 12);
}

/** Puntuació literal 0..1 (proporció de termes trobats + bonus de frase exacta). */
export function puntuacioLiteral(text: string, termes: string[], frase: string): number {
  if (!termes.length) return 0;
  const t = normalitza(text);
  let trobats = 0;
  for (const x of termes) if (t.includes(normalitza(x))) trobats++;
  if (!trobats) return 0;
  const bonus = frase.length >= 6 && t.includes(normalitza(frase)) ? 0.25 : 0;
  return Math.min(1, 0.55 * (trobats / termes.length) + bonus + (trobats === termes.length ? 0.2 : 0));
}

/**
 * Puntuació híbrida d'un resultat (mateixa fórmula que la Cerca IA de Clio):
 * 0,35 × posició al rànquing de text + 0,65 × similitud semàntica.
 */
export function puntuacioHibrida(posicio: number | null, total: number, semantica: number | null): number {
  const rank = posicio === null || total <= 0 ? 0 : 1 - posicio / total;
  if (semantica === null) return 0.35 * rank * 0.5;
  return 0.35 * rank + 0.65 * semantica;
}

/** Extracte al voltant del primer terme trobat, amb els termes marcats. */
export function extracte(text: string, termes: string[], mida = 280): string {
  const net = text.replace(/\s+/g, " ").trim();
  const n = normalitza(net);
  let pos = -1;
  for (const t of termes) {
    const i = n.indexOf(normalitza(t));
    if (i >= 0 && (pos < 0 || i < pos)) pos = i;
  }
  const inici = pos < 0 ? 0 : Math.max(0, pos - Math.floor(mida / 3));
  let tros = net.slice(inici, inici + mida);
  if (inici > 0) tros = `…${tros.replace(/^\S*\s/, "")}`;
  if (inici + mida < net.length) tros = `${tros.replace(/\s\S*$/, "")}…`;
  return marca(tros, termes);
}

/** Envolta les aparicions dels termes (sense accents ni majúscules) amb les marques. */
export function marca(text: string, termes: string[]): string {
  if (!termes.length) return text;
  const n = normalitza(text);
  const rangs: Array<[number, number]> = [];
  for (const t of termes) {
    const nt = normalitza(t);
    if (!nt) continue;
    let i = n.indexOf(nt);
    while (i >= 0) {
      rangs.push([i, i + nt.length]);
      i = n.indexOf(nt, i + nt.length);
    }
  }
  if (!rangs.length) return text;
  rangs.sort((a, b) => a[0] - b[0]);
  const fusionats: Array<[number, number]> = [];
  for (const r of rangs) {
    const l = fusionats[fusionats.length - 1];
    if (l && r[0] <= l[1]) l[1] = Math.max(l[1], r[1]);
    else fusionats.push([...r]);
  }
  // La normalització NFD pot canviar longituds: només és segura si coincideixen
  if (n.length !== text.length) return text;
  let out = "";
  let p = 0;
  for (const [a, b] of fusionats) {
    out += text.slice(p, a) + MARCA_INICI + text.slice(a, b) + MARCA_FI;
    p = b;
  }
  return out + text.slice(p);
}

/** Converteix el ressaltat de Meilisearch (amb les marques com a tags) en segments. */
export function segmentsRessaltat(text: string): Array<{ text: string; marcat: boolean }> {
  const out: Array<{ text: string; marcat: boolean }> = [];
  let marcat = false;
  let cur = "";
  for (const ch of text) {
    if (ch === MARCA_INICI || ch === MARCA_FI) {
      if (cur) out.push({ text: cur, marcat });
      cur = "";
      marcat = ch === MARCA_INICI;
    } else cur += ch;
  }
  if (cur) out.push({ text: cur, marcat });
  return out;
}

// ─── Format de l'índex (Meilisearch) ─────────────────────────────────────────

export const INDEX_CERCA = "parlament_chunks";
export const EMBEDDER = "parlament";

export const ATRIBUTS_FILTRABLES = [
  "espaiId", "tipus", "area", "legislatura", "organ", "tipologia", "numTram", "grupCodi", "diputatCodi", "data", "origen", "fontText",
];
export const ATRIBUTS_CERCABLES = ["titol", "text", "numTram", "orador", "grupNom", "organNom"];
export const ATRIBUTS_ORDENABLES = ["data"];

export interface DocumentIndex {
  id: string;
  espaiId: string;
  origen: string;
  tipus: string;
  area: string;
  titol: string;
  text: string;
  legislatura: string | null;
  data: number | null;
  organ: string | null;
  organNom: string | null;
  tipologia: string | null;
  numTram: string | null;
  grupCodi: string | null;
  grupNom: string | null;
  diputatCodi: string | null;
  orador: string | null;
  ruta: string | null;
  url: string | null;
  pagina: number | null;
  segons: number | null;
  /** OFICIAL | IA | null (fontTextChunk) */
  fontText: string | null;
  _vectors?: Record<string, number[] | null>;
}

/** Document de l'índex a partir d'una fila de ParlamentChunk. */
export function aDocumentIndex(
  c: ChunkNou & { id: string; espaiId: string },
  vector: number[] | null | undefined,
  ambVectors: boolean
): DocumentIndex {
  const m = c.meta ?? {};
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  return {
    id: c.id,
    espaiId: c.espaiId,
    origen: c.origen,
    tipus: c.tipus,
    area: c.area,
    titol: c.titol,
    text: c.text,
    legislatura: c.legislatura,
    data: c.data ? Math.floor(c.data.getTime() / 1000) : null,
    organ: c.organ,
    organNom: str(m.organNom),
    tipologia: c.tipologia,
    numTram: c.numTram,
    grupCodi: c.grupCodi,
    grupNom: str(m.grupNom),
    diputatCodi: c.diputatCodi,
    orador: str(m.orador),
    ruta: c.ruta,
    url: c.url,
    pagina: num(m.pagina),
    segons: num(m.segons),
    fontText: fontTextChunk(c.tipus, c.origen, m),
    ...(ambVectors ? { _vectors: { [EMBEDDER]: vector && vector.length ? vector : null } } : {}),
  };
}

// ─── Resultat ────────────────────────────────────────────────────────────────

export interface ResultatCerca {
  id: string;
  tipus: TipusChunk;
  titol: string;
  /** Extracte amb marques MARCA_INICI/MARCA_FI */
  extracte: string;
  data: string | null;
  legislatura: string | null;
  organ: string | null;
  organNom: string | null;
  numTram: string | null;
  tipologia: string | null;
  grupCodi: string | null;
  grupNom: string | null;
  diputatCodi: string | null;
  orador: string | null;
  /** Ruta interna (relativa a l'espai) i enllaç extern */
  ruta: string | null;
  url: string | null;
  pagina: number | null;
  segons: number | null;
  puntuacio: number;
  coincidencia: "text" | "semantica" | "ambdues";
}

export interface FacetaValor {
  valor: string;
  n: number;
}

export interface RespostaCerca {
  q: string;
  mode: ModeCerca;
  /** Mode efectiu (p. ex. "text" si no hi ha embeddings) */
  modeEfectiu: ModeCerca;
  motor: "meilisearch" | "meilisearch+rerank" | "postgres";
  total: number;
  resultats: ResultatCerca[];
  facetes: Record<string, FacetaValor[]>;
  durada: number;
  avisos: string[];
  /** Noms llegibles dels valors de les facetes (grupCodi → sigles, organ → nom, diputatCodi → nom) */
  etiquetes: Record<string, Record<string, string>>;
}

/** Facetes que es demanen i es mostren al cercador. */
export const FACETES = ["tipus", "legislatura", "grupCodi", "diputatCodi", "organ", "tipologia"] as const;
