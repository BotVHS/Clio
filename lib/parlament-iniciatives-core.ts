/**
 * Iniciatives parlamentàries (radar i tramitació) — part pura.
 *
 * Tipologies per prefix de tram, estat derivat (situació, cloenda, tràmits),
 * identificació dels proponents (grups i diputats de la composició de l'espai),
 * claus estables dels tràmits, terminis automàtics a partir de les observacions
 * («15 dies hàbils (del 01/10/2026 al 21/10/2026)») i filtres del radar.
 *
 * Sense BD ni xarxa: s'importa des del client (etiquetes, filtres) i des del
 * servidor (lib/parlament-iniciatives-sync.ts, -server.ts). Tests a
 * __tests__/parlament-iniciatives.test.ts.
 */

import { madridToUtc, type TerminiTipusKey } from "./terminis-core";
import type { TerminiTramit } from "./parlament-siap-core";

// ─── Tipologies ───────────────────────────────────────────────────────────────

export type CategoriaIniciativa = "LEGISLATIVA" | "IMPULS" | "CONTROL" | "INFORMACIO" | "ORGANITZACIO" | "ALTRE";

export const CATEGORIA_LABELS: Record<CategoriaIniciativa, string> = {
  LEGISLATIVA: "Legislativa",
  IMPULS: "Impuls",
  CONTROL: "Control",
  INFORMACIO: "Informació i compareixences",
  ORGANITZACIO: "Organització",
  ALTRE: "Altres",
};

export const TIPOLOGIES: Record<string, { nom: string; categoria: CategoriaIniciativa }> = {
  "125": { nom: "Dret de petició", categoria: "ALTRE" },
  "126": { nom: "Dret de petició", categoria: "ALTRE" },
  "200": { nom: "Projecte de llei", categoria: "LEGISLATIVA" },
  "204": { nom: "Qüestió de confiança", categoria: "CONTROL" },
  "202": { nom: "Proposició de llei", categoria: "LEGISLATIVA" },
  "203": { nom: "Decret llei", categoria: "LEGISLATIVA" },
  "250": { nom: "Proposta de resolució", categoria: "IMPULS" },
  "252": { nom: "Proposta de creació de comissió", categoria: "ORGANITZACIO" },
  "255": { nom: "Debat general", categoria: "IMPULS" },
  "270": { nom: "Proposició de llei davant les Corts", categoria: "LEGISLATIVA" },
  "280": { nom: "Designació", categoria: "ORGANITZACIO" },
  "284": { nom: "Procediment", categoria: "ALTRE" },
  "290": { nom: "Control del compliment de resolució", categoria: "CONTROL" },
  "295": { nom: "Control del principi de subsidiarietat", categoria: "LEGISLATIVA" },
  "300": { nom: "Interpel·lació", categoria: "CONTROL" },
  "302": { nom: "Moció subsegüent a interpel·lació", categoria: "IMPULS" },
  "310": { nom: "Pregunta oral al Govern en el Ple", categoria: "CONTROL" },
  "311": { nom: "Pregunta oral en comissió", categoria: "CONTROL" },
  "314": { nom: "Pregunta per escrit", categoria: "CONTROL" },
  "317": { nom: "Pregunta oral al president", categoria: "CONTROL" },
  "320": { nom: "Sol·licitud d'informació", categoria: "INFORMACIO" },
  "322": { nom: "Pregunta a la CCMA", categoria: "CONTROL" },
  "323": { nom: "Pregunta a la CCMA (director)", categoria: "CONTROL" },
  "330": { nom: "Suplència del president", categoria: "ORGANITZACIO" },
  "334": { nom: "Memòria d'oficina d'expresident", categoria: "ALTRE" },
  "336": { nom: "Declaració sobre la situació patrimonial", categoria: "ALTRE" },
  "343": { nom: "Aportació escrita en ponència", categoria: "LEGISLATIVA" },
  "350": { nom: "Compareixença del president", categoria: "INFORMACIO" },
  "352": { nom: "Proposta de compareixença", categoria: "INFORMACIO" },
  "353": { nom: "Compareixença en ponència", categoria: "INFORMACIO" },
  "354": { nom: "Sol·licitud de sessió informativa", categoria: "INFORMACIO" },
  "355": { nom: "Sessió informativa", categoria: "INFORMACIO" },
  "356": { nom: "Sol·licitud de compareixença", categoria: "INFORMACIO" },
  "357": { nom: "Compareixença", categoria: "INFORMACIO" },
  "359": { nom: "Sessió informativa", categoria: "INFORMACIO" },
  "361": { nom: "Sol·licitud de compareixença del president", categoria: "INFORMACIO" },
  "365": { nom: "Compareixença de testimoni (comissió d'investigació)", categoria: "INFORMACIO" },
  "390": { nom: "Control del compliment de moció", categoria: "CONTROL" },
  "394": { nom: "Pla de treball", categoria: "ORGANITZACIO" },
  "395": { nom: "Acords interns", categoria: "ORGANITZACIO" },
  "401": { nom: "Declaració institucional", categoria: "IMPULS" },
  "410": { nom: "Composició de comissió", categoria: "ORGANITZACIO" },
  "455": { nom: "Delegació de vot", categoria: "ORGANITZACIO" },
};

/**
 * Text predefinit de cada tipologia segons el catàleg del SIAP
 * (/api/siap/v1/tipus_expedients, 39 tipologies; còpia estàtica per al client,
 * el catàleg sencer es desa a ParlamentTipusExpedient). És el prefix amb què
 * comença el títol de tramitació («Pregunta al Govern a respondre per escrit sobre…»).
 */
export const TEXT_PREDEFINIT_SIAP: Record<string, string> = {
  "125": "Escrit relatiu a", "126": "Escrit relatiu a", "200": "Projecte de llei", "202": "Proposició de llei", "203": "Decret llei",
  "204": "Qüestió de confiança", "250": "Proposta de resolució sobre", "252": "Proposta de resolució de creació d'una comissió de",
  "255": "Debat", "270": "Proposta per a presentar a la Mesa del Congrés dels Diputats la Proposició de llei", "284": "Procediment",
  "290": "Control del compliment de la Resolució", "295": "Control del principi de subsidiarietat amb relació a",
  "300": "Interpel·lació al Govern sobre", "302": "Moció subsegüent a la interpel·lació al Govern sobre",
  "310": "Pregunta al Govern a respondre oralment en el Ple sobre", "311": "Pregunta al Govern a respondre oralment en comissió sobre",
  "314": "Pregunta al Govern a respondre per escrit sobre", "317": "Pregunta al president de la Generalitat a respondre oralment en el Ple sobre",
  "320": "Sol·licitud", "336": "Declaració sobre la situació patrimonial", "350": "Compareixença del president de la Generalitat davant",
  "352": "Proposta d'audiència", "354": "Sol·licitud de sessió informativa de la Comissió", "355": "Sessió informativa de la Comissió",
  "356": "Sol·licitud de compareixença", "357": "Compareixença", "359": "Sessió informativa",
  "361": "Sol·licitud de compareixença del president de la Generalitat",
  "365": "Compareixença de XXX, en qualitat de testimoni, davant la Comissió d'Investigació XXX", "390": "Control del compliment de la Moció",
  "394": "Pla de treball",
};

/** Etiqueta a partir del text predefinit del SIAP («Interpel·lació al Govern sobre» → «Interpel·lació al Govern»). */
function etiquetaDePredefinit(t: string): string {
  return t.replace(/\s+(sobre|relatiu a|amb relació a|de|davant)$/i, "").replace(/\s*XXX.*$/, "").trim();
}

export function nomTipologia(codi: string | null | undefined, nomSiap?: string | null, cataleg?: Record<string, string | null> | null): string {
  if (nomSiap) return nomSiap;
  if (codi && TIPOLOGIES[codi]) return TIPOLOGIES[codi].nom;
  const pred = codi ? cataleg?.[codi] ?? TEXT_PREDEFINIT_SIAP[codi] : null;
  if (pred) return etiquetaDePredefinit(pred);
  return codi ? `Tipologia ${codi}` : "—";
}

/**
 * Títol sense el text predefinit de la tipologia («Pregunta al Govern a
 * respondre per escrit sobre l'habitatge» → «l'habitatge»), per a llistes
 * compactes on la tipologia ja es mostra amb una icona. Si no comença pel
 * prefix, el retorna igual.
 */
export function titolSensePrefix(titol: string, codi: string | null | undefined, cataleg?: Record<string, string | null> | null): string {
  const pred = codi ? cataleg?.[codi] ?? TEXT_PREDEFINIT_SIAP[codi] : null;
  if (!pred || /XXX/.test(pred)) return titol;
  const t = titol.trim();
  if (t.toLowerCase().startsWith(pred.toLowerCase()) && t.length > pred.length + 3) {
    const resta = t.slice(pred.length).replace(/^[\s,:.-]+/, "");
    return resta ? resta.charAt(0).toUpperCase() + resta.slice(1) : t;
  }
  return t;
}

export function categoriaTipologia(codi: string | null | undefined): CategoriaIniciativa {
  return (codi && TIPOLOGIES[codi]?.categoria) || "ALTRE";
}

/**
 * Codis del SIAP verificats (situació / cloenda / procediment). L'API no en
 * publica el diccionari: la resta s'aprèn creuant l'API amb la fitxa HTML
 * (ParlamentCodiSiap, lib/parlament-siap-api.ts aprenCodisSiap) i es passa com
 * a `apresos` a etiquetaCodiSiap. Si no se'n sap res, es mostra el codi.
 */
export const SITUACIO_CODIS: Record<string, string> = { CP: "Cloenda política" };
export const CLOENDA_CODIS: Record<string, string> = { "11": "Aprovació", "14": "Resposta" };
export const PROCEDIMENT_CODIS: Record<string, string> = { L: "Lectura única", O: "Ordinari", U: "Urgència" };

export type TipusCodiSiap = "SITUACIO" | "CLOENDA" | "PROCEDIMENT";
const CODIS_VERIFICATS: Record<TipusCodiSiap, Record<string, string>> = { SITUACIO: SITUACIO_CODIS, CLOENDA: CLOENDA_CODIS, PROCEDIMENT: PROCEDIMENT_CODIS };

/** Text d'un codi opac del SIAP: verificat → après → null. */
export function etiquetaCodiSiap(tipus: TipusCodiSiap, codi: string | null | undefined, apresos?: Record<string, Record<string, string>> | null): string | null {
  if (!codi) return null;
  return CODIS_VERIFICATS[tipus][codi] ?? apresos?.[tipus]?.[codi] ?? null;
}

// ─── Estat ────────────────────────────────────────────────────────────────────

export type EstatIniciativaKey = "TRAMITACIO" | "APROVADA" | "RESPOSTA" | "REBUTJADA" | "RETIRADA" | "DECAIGUDA" | "TANCADA" | "SENSE_DETALL";
export type ToEstat = "neutral" | "brand" | "success" | "warning" | "danger" | "info" | "progress";

export const ESTATS_INICIATIVA: Record<EstatIniciativaKey, { label: string; tone: ToEstat; obert: boolean }> = {
  TRAMITACIO: { label: "En tramitació", tone: "progress", obert: true },
  APROVADA: { label: "Aprovada", tone: "success", obert: false },
  RESPOSTA: { label: "Resposta", tone: "success", obert: false },
  REBUTJADA: { label: "Rebutjada", tone: "danger", obert: false },
  RETIRADA: { label: "Retirada", tone: "neutral", obert: false },
  DECAIGUDA: { label: "Decaiguda", tone: "neutral", obert: false },
  TANCADA: { label: "Tancada", tone: "neutral", obert: false },
  SENSE_DETALL: { label: "Pendent de detall", tone: "neutral", obert: true },
};

const sa = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export interface DadesEstat {
  situacio?: string | null;
  situacioCodi?: string | null;
  cloenda?: string | null;
  cloendaCodi?: string | null;
  dataCloenda?: Date | string | null;
  detallAt?: Date | string | null;
  /** Descripció del darrer tràmit (si se'n tenen) */
  darrerTramit?: string | null;
}

export function estatIniciativa(d: DadesEstat): EstatIniciativaKey {
  const cl = sa(d.cloenda);
  const tancada = !!d.dataCloenda || d.situacioCodi === "CP" || /cloenda|tancad|finalitz/.test(sa(d.situacio)) || !!cl || !!d.cloendaCodi;
  const darrer = sa(d.darrerTramit);
  if (/retirada/.test(cl) || /retirada/.test(darrer)) return "RETIRADA";
  if (!tancada) {
    if (!d.detallAt && !d.situacio && !d.darrerTramit) return "SENSE_DETALL";
    return "TRAMITACIO";
  }
  if (/aprovaci|aprovad|adopci|convalid/.test(cl) || d.cloendaCodi === "11") return "APROVADA";
  if (/respost/.test(cl) || d.cloendaCodi === "14") return "RESPOSTA";
  if (/rebuig|rebutj|derogaci|no convalid/.test(cl)) return "REBUTJADA";
  if (/decaiment|decaigu|caducitat|fi de legislatura/.test(cl)) return "DECAIGUDA";
  return "TANCADA";
}

// ─── Proponents ───────────────────────────────────────────────────────────────

export interface GrupRef {
  codi: string;
  nom: string;
  sigles: string | null;
  propi?: boolean;
}

export interface DiputatRef {
  codi: string;
  nomComplet: string;
  grupCodi?: string | null;
}

function claveNom(s: string): string {
  return sa(s).replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * Identifica els grups i diputats proponents a partir del text del SIAP:
 *  - «Ester Capella i Farré (GP ERC)» → diputat + grup per sigles
 *  - «Grup Parlamentari de Junts, …» → grup pel nom complet
 *  - «… (G Mixt)» → grup mixt
 */
export function identificaProponents(text: string | null | undefined, grups: GrupRef[], diputats: DiputatRef[]): { grups: string[]; diputats: string[] } {
  const t = text ?? "";
  if (!t.trim()) return { grups: [], diputats: [] };
  const tn = ` ${claveNom(t)} `;
  const outG = new Set<string>();
  const outD = new Set<string>();

  // Grups pel nom complet
  for (const g of grups) {
    const n = claveNom(g.nom);
    if (n.length >= 8 && tn.includes(` ${n} `)) outG.add(g.codi);
  }
  // Grups per sigles entre parèntesis: (GP ERC), (G Mixt), (GP PSC-Units)
  for (const m of Array.from(t.matchAll(/\(\s*(?:GP|G\.?\s*P\.?|G\.?)\s+([^()]+?)\s*\)/g))) {
    const sig = claveNom(m[1]);
    const g = grups.find((x) => (x.sigles && claveNom(x.sigles) === sig) || claveNom(x.nom).endsWith(` ${sig}`) || (sig === "mixt" && /mixt/.test(sa(x.nom))));
    if (g) outG.add(g.codi);
  }
  // Diputats pel nom complet (abans del parèntesi)
  const perNom = new Map(diputats.map((d) => [claveNom(d.nomComplet), d]));
  for (const m of Array.from(t.matchAll(/([^,;()]+?)\s*\(([^()]+)\)/g))) {
    const d = perNom.get(claveNom(m[1]));
    if (d) {
      outD.add(d.codi);
      if (d.grupCodi) outG.add(d.grupCodi);
    }
  }
  return { grups: Array.from(outG).sort(), diputats: Array.from(outD).sort() };
}

// ─── Tràmits ──────────────────────────────────────────────────────────────────

/** FNV-1a de 32 bits en hexadecimal (estable, sense dependències). */
export function hash32(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export interface TramitBase {
  data: string | null;
  descripcio: string;
  publicacio?: { text: string } | null;
  observacions?: string | null;
}

/**
 * Claus estables dels tràmits d'un expedient (no tenen id al SIAP):
 * hash(data|descripció|publicació) + núm. d'ocurrència d'aquesta mateixa combinació.
 */
export function clausTramits(tramits: TramitBase[]): string[] {
  const vistos = new Map<string, number>();
  return tramits.map((t) => {
    const base = `${t.data ?? ""}|${t.descripcio.trim()}|${t.publicacio?.text ?? ""}`;
    const n = vistos.get(base) ?? 0;
    vistos.set(base, n + 1);
    return `${hash32(base)}${n ? `-${n}` : ""}`;
  });
}

/** Hash del conjunt de tràmits (detecta si ha canviat alguna cosa). */
export function hashTramits(tramits: TramitBase[]): string {
  return hash32(tramits.map((t) => `${t.data}|${t.descripcio}|${t.publicacio?.text ?? ""}|${t.observacions ?? ""}`).join("\n"));
}

// ─── Terminis automàtics ──────────────────────────────────────────────────────

export interface TramitAmbTermini extends TramitBase {
  termini: TerminiTramit | null;
}

export interface TerminiAuto {
  /** Ordinal del termini dins l'expedient (1, 2, 3...) → externalId "parl:<espai>:<tram>:<n>" */
  n: number;
  tipus: TerminiTipusKey;
  titol: string;
  descripcio: string;
  /** Final del termini: darrer dia a les 23:59 (hora de Madrid) */
  data: Date;
}

export const PREFIX_EXTERNAL = "parl";

export function externalIdTermini(espaiId: string, numTram: string, n: number): string {
  return `${PREFIX_EXTERNAL}:${espaiId}:${numTram}:${n}`;
}

export function prefixExternalIniciativa(espaiId: string, numTram: string): string {
  return `${PREFIX_EXTERNAL}:${espaiId}:${numTram}:`;
}

const TIPUS_TERMINI_LABEL: Record<TerminiTipusKey, string> = {
  ESMENES: "Esmenes",
  SESSIO_PLE: "Ple",
  COMISSIO: "Comissió",
  RESPOSTA_GOVERN: "Resposta del Govern",
  PRORROGA: "Pròrroga",
  ALTRE: "Termini",
};

export function tipusTermini(descripcio: string, tipologia: string): TerminiTipusKey {
  const d = sa(descripcio);
  if (/prorroga/.test(d)) return "PRORROGA";
  if (/esmen/.test(d)) return "ESMENES";
  if (tipologia === "314" || tipologia === "320" || /respost/.test(d)) return "RESPOSTA_GOVERN";
  return "ALTRE";
}

/**
 * Terminis a partir dels tràmits que en porten un amb data final. L'ordinal
 * segueix l'ordre dels tràmits (estable: els tràmits només s'afegeixen).
 */
export function terminisDeTramits(ini: { numTram: string; titol: string; tipologia: string }, tramits: TramitAmbTermini[]): TerminiAuto[] {
  const out: TerminiAuto[] = [];
  let n = 0;
  for (const t of tramits) {
    if (!t.termini?.fi) continue;
    n++;
    const [y, m, d] = t.termini.fi.split("-").map((x) => parseInt(x, 10));
    const tipus = tipusTermini(t.descripcio, ini.tipologia);
    const titol = `${TIPUS_TERMINI_LABEL[tipus]} · ${ini.numTram} · ${ini.titol}`.replace(/\s+/g, " ").trim();
    out.push({
      n,
      tipus,
      titol: titol.length > 300 ? `${titol.slice(0, 299)}…` : titol,
      descripcio: [
        `${t.descripcio}${t.data ? ` (${t.data.split("-").reverse().join("/")})` : ""}`,
        t.termini.text,
        "Termini creat automàticament a partir de la tramitació publicada a parlament.cat.",
      ].join("\n").slice(0, 5000),
      data: madridToUtc(y, m, d, 23, 59),
    });
  }
  return out;
}

// ─── Publicacions ─────────────────────────────────────────────────────────────

export interface PublicacioIniciativa {
  text: string;
  url: string | null;
  data: string | null;
}

export function publicacionsDeTramits(
  tramits: Array<{ data: string | null; publicacio: { text: string; tipus: string } | null; document: { url: string } | null }>
): PublicacioIniciativa[] {
  const out: PublicacioIniciativa[] = [];
  const vistos = new Set<string>();
  for (const t of tramits) {
    if (!t.publicacio || t.publicacio.tipus === "altre") continue;
    const k = `${t.publicacio.text}|${t.document?.url ?? ""}`;
    if (vistos.has(k)) continue;
    vistos.add(k);
    out.push({ text: t.publicacio.text, url: t.document?.url ?? null, data: t.data });
  }
  return out;
}

// ─── Filtres del radar ────────────────────────────────────────────────────────

export const ORDRES_RADAR = ["recents", "antigues", "tram", "actualitzades"] as const;
export type OrdreRadar = (typeof ORDRES_RADAR)[number];

export interface FiltresRadar {
  q: string | null;
  tipologia: string[];
  categoria: CategoriaIniciativa | null;
  grup: string | null;
  estat: "OBERTES" | "TANCADES" | EstatIniciativaKey | null;
  organ: string | null;
  propies: boolean;
  seguides: boolean;
  ordre: OrdreRadar;
  pagina: number;
  mida: number;
}

const MIDA_MAX = 100;

export function llegeixFiltresRadar(sp: URLSearchParams): FiltresRadar {
  const tip = (sp.get("tipologia") ?? "").split(",").map((s) => s.trim()).filter((s) => /^\d{3}$/.test(s)).slice(0, 20);
  const cat = sp.get("categoria");
  const estat = sp.get("estat");
  const ordre = sp.get("ordre");
  const pagina = Math.max(1, Math.min(10_000, parseInt(sp.get("pagina") ?? "1", 10) || 1));
  const mida = Math.max(10, Math.min(MIDA_MAX, parseInt(sp.get("mida") ?? "50", 10) || 50));
  const curt = (v: string | null, max: number) => (v && v.trim() ? v.trim().slice(0, max) : null);
  return {
    q: curt(sp.get("q"), 200),
    tipologia: tip,
    categoria: cat && cat in CATEGORIA_LABELS ? (cat as CategoriaIniciativa) : null,
    grup: curt(sp.get("grup"), 64),
    estat: estat === "OBERTES" || estat === "TANCADES" || (estat && estat in ESTATS_INICIATIVA) ? (estat as FiltresRadar["estat"]) : null,
    organ: curt(sp.get("organ"), 120),
    propies: sp.get("propies") === "1",
    seguides: sp.get("seguides") === "1",
    ordre: (ORDRES_RADAR as readonly string[]).includes(ordre ?? "") ? (ordre as OrdreRadar) : "recents",
    pagina,
    mida,
  };
}

/** Tipologies d'una categoria (per filtrar per categoria a la BD). */
export function tipologiesDeCategoria(cat: CategoriaIniciativa): string[] {
  return Object.entries(TIPOLOGIES).filter(([, v]) => v.categoria === cat).map(([k]) => k);
}
