/**
 * Altaveu — base compartida client/servidor (sense dependències de BD ni de Node):
 * formats, fonts, estils de text, plantilles de subtítols, geometria del retall,
 * generació de subtítols a partir de la transcripció i utilitats de presentació.
 *
 * Pla: docs/altaveu/v2-pla.md · Disseny: docs/altaveu/disseny.md
 * Contracte de l'edició: ./edicio.ts (Edicio) · DTO de l'API: ./api.ts
 *
 * Principis (els fan servir per igual la previsualització del navegador i el
 * render amb ffmpeg, perquè el resultat sigui idèntic):
 *   - Posicions normalitzades 0-1 del quadre de sortida.
 *   - Mides tipogràfiques en píxels de sortida sobre el costat curt del quadre
 *     (1080 px a tots els formats): vegeu escalaFormat().
 */

import { z } from "zod";

// ─── Formats ──────────────────────────────────────────────────────────────────

export type FormatClip = "9:16" | "1:1" | "4:5" | "16:9";
export const FORMAT_LIST: FormatClip[] = ["9:16", "1:1", "4:5", "16:9"];

export interface Marges {
  dalt: number;
  baix: number;
  esquerra: number;
  dreta: number;
}

export interface FormatInfo {
  w: number;
  h: number;
  label: string;
  curt: string;
  /** On es publica habitualment */
  us: string;
  /** Zona segura (fracció del quadre) que no tapa la interfície de les xarxes */
  safe: Marges;
  /** Caràcters per línia de subtítol per defecte */
  caracters: number;
}

export const FORMATS: Record<FormatClip, FormatInfo> = {
  "9:16": { w: 1080, h: 1920, label: "Mòbil · 9:16", curt: "9:16", us: "Reels, TikTok, Shorts, Stories", safe: { dalt: 0.1, baix: 0.2, esquerra: 0.06, dreta: 0.12 }, caracters: 26 },
  "1:1": { w: 1080, h: 1080, label: "Quadrat · 1:1", curt: "1:1", us: "Feed d'Instagram i Facebook", safe: { dalt: 0.05, baix: 0.05, esquerra: 0.05, dreta: 0.05 }, caracters: 32 },
  "4:5": { w: 1080, h: 1350, label: "Vertical · 4:5", curt: "4:5", us: "Feed d'Instagram", safe: { dalt: 0.05, baix: 0.08, esquerra: 0.05, dreta: 0.05 }, caracters: 32 },
  "16:9": { w: 1920, h: 1080, label: "Escriptori · 16:9", curt: "16:9", us: "X, YouTube, web", safe: { dalt: 0.05, baix: 0.08, esquerra: 0.05, dreta: 0.05 }, caracters: 42 },
};

export function esFormat(v: unknown): v is FormatClip {
  return typeof v === "string" && (FORMAT_LIST as string[]).includes(v);
}

/**
 * Factor per passar de mides de referència a píxels de sortida. Les mides es
 * defineixen sobre el costat curt del quadre (1080 px en tots els formats), de
 * manera que un subtítol fa la mateixa mida aparent en 9:16 i en 16:9.
 */
export function escalaFormat(format: FormatClip): number {
  return Math.min(FORMATS[format].w, FORMATS[format].h) / 1080;
}

/** Nom de fitxer segur: «9x16». */
export function formatFitxer(f: FormatClip): string {
  return f.replace(":", "x");
}

// ─── Límits ───────────────────────────────────────────────────────────────────

/** Segons per defecte abans i després d'una intervenció en crear un clip. */
export const MARGE_INTERVENCIO = 10;
/** Marge descarregat a cada costat del tall (recuperar context sense redescarregar). */
export const MARGE_FONT_DEFECTE = 60;
export const DURADA_MIN = 1;
export const DURADA_MAX = 600;
export const TRAM_MIN = 0.2;

// ─── Estats ───────────────────────────────────────────────────────────────────

export type ClipEstat = "PENDENT" | "DESCARREGANT" | "PREPARANT" | "LLEST" | "AMPLIANT" | "ERROR" | "CANCELLAT" | "ARXIVAT";
export type ExportEstat = "PENDENT" | "RENDERITZANT" | "COMPLETAT" | "ERROR" | "CANCELLAT";

export const CLIP_ESTATS_ACTIUS: ClipEstat[] = ["PENDENT", "DESCARREGANT", "PREPARANT", "AMPLIANT"];
export const EXPORT_ESTATS_ACTIUS: ExportEstat[] = ["PENDENT", "RENDERITZANT"];

export function clipActiu(estat: string): boolean {
  return (CLIP_ESTATS_ACTIUS as string[]).includes(estat);
}
export function exportActiu(estat: string): boolean {
  return (EXPORT_ESTATS_ACTIUS as string[]).includes(estat);
}

/** Etiquetes i tons (vegeu docs/altaveu/disseny.md, «Estats d'un clip»). */
export const CLIP_ESTAT_INFO: Record<ClipEstat, { label: string; to: "slate" | "sky" | "brand" | "indigo" | "emerald" | "red" | "amber" }> = {
  PENDENT: { label: "A la cua", to: "slate" },
  DESCARREGANT: { label: "Descarregant", to: "sky" },
  PREPARANT: { label: "Preparant", to: "sky" },
  LLEST: { label: "Llest per editar", to: "brand" },
  AMPLIANT: { label: "Ampliant la font", to: "sky" },
  ERROR: { label: "Error", to: "red" },
  CANCELLAT: { label: "Cancel·lat", to: "slate" },
  ARXIVAT: { label: "Arxivat", to: "slate" },
};

export const EXPORT_ESTAT_INFO: Record<ExportEstat, { label: string; to: "slate" | "indigo" | "emerald" | "red" }> = {
  PENDENT: { label: "A la cua", to: "slate" },
  RENDERITZANT: { label: "Renderitzant", to: "indigo" },
  COMPLETAT: { label: "Exportat", to: "emerald" },
  ERROR: { label: "Error", to: "red" },
  CANCELLAT: { label: "Cancel·lat", to: "slate" },
};

/** Estats d'un recurs (VideoRecurs.estat): els mateixos que els clips de la V1. */
export type RecursEstat = ClipEstat;
export const RECURS_ESTATS_ACTIUS: RecursEstat[] = CLIP_ESTATS_ACTIUS;
export const RECURS_ESTAT_INFO = CLIP_ESTAT_INFO;
export function recursActiu(estat: string): boolean {
  return clipActiu(estat);
}

// ─── Propietat, origen i tipus (columnes String de prisma/schema.prisma) ───────

/** Visibilitat d'un projecte o recurs (docs/altaveu/v2-pla.md §3.4) */
export type VisibilitatAltaveu = "PRIVAT" | "ESPAI" | "ORGANITZACIO";
export const VISIBILITATS: VisibilitatAltaveu[] = ["PRIVAT", "ESPAI", "ORGANITZACIO"];

export type TipusRecurs = "VIDEO" | "AUDIO" | "IMATGE";

/** Origen d'un recurs (VideoRecurs.origenTipus) */
/** v3: ARXIU_EXTERN = recursos d'arxiu de Pexels/Pixabay (E5, API gratuïta amb clau; atribució a origenMeta) */
export type OrigenRecursTipus = "PLE_MUNICIPAL" | "PLE_PARLAMENT" | "DRIVE" | "PUJADA" | "YOUTUBE" | "GRAVACIO" | "BIBLIOTECA" | "DERIVAT" | "ARXIU_EXTERN";

/** Origen d'un projecte (VideoProjecte.origenTipus) */
export type OrigenProjecteTipus = "TORN" | "SELECCIO" | "MOMENT_IA" | "CERCA" | "MANUAL" | "PLANTILLA" | "PARLAMENT" | "DRIVE" | "PUJADA" | "YOUTUBE" | "MCP";

/** v3 (G2): flux d'aprovació ESBORRANY → EN_REVISIO → APROVAT (o CANVIS_DEMANATS → ESBORRANY) */
export type ProjecteEstat = "ESBORRANY" | "EN_REVISIO" | "CANVIS_DEMANATS" | "APROVAT" | "ARXIVAT";

/** FINAL | PREVISUALITZACIO (360p, ultrafast, no es llista a la cua) */
export type ExportTipus = "FINAL" | "PREVISUALITZACIO";

/** Rol d'un membre explícit d'un projecte (VideoProjecteMembre.rol) */
export type RolMembre = "EDITOR" | "LECTOR";

// ─── Fonts ────────────────────────────────────────────────────────────────────

/**
 * Fonts dels subtítols i rètols. Han de ser les MATEIXES al navegador i a
 * libass: els fitxers TTF viuen a public/fonts/altaveu (vegeu
 * public/fonts/altaveu/fonts.css i ALTAVEU_FONTS_DIR) amb la família indicada.
 * `factorAss` corregeix la diferència de mida entre CSS (font-size = em) i
 * libass (Fontsize = alçada de línia) per a cada font.
 */
export type FontId = "inter" | "montserrat" | "archivo-black" | "atkinson";

export interface FontInfo {
  id: FontId;
  /** Família CSS i nom de família dins del TTF (el que fa servir libass) */
  familia: string;
  pes: number;
  label: string;
  /** Família de reserva al navegador si el TTF no carrega */
  reserva: string;
  factorAss: number;
}

export const FONTS: Record<FontId, FontInfo> = {
  // factorAss = (usWinAscent + usWinDescent) / unitsPerEm dels TTF de public/fonts/altaveu
  inter: { id: "inter", familia: "Inter", pes: 800, label: "Inter", reserva: "system-ui, sans-serif", factorAss: 1.21 },
  montserrat: { id: "montserrat", familia: "Montserrat", pes: 900, label: "Montserrat", reserva: "system-ui, sans-serif", factorAss: 1.562 },
  "archivo-black": { id: "archivo-black", familia: "Archivo Black", pes: 400, label: "Archivo Black", reserva: "Impact, sans-serif", factorAss: 1.347 },
  atkinson: { id: "atkinson", familia: "Atkinson Hyperlegible", pes: 700, label: "Atkinson (llegibilitat)", reserva: "system-ui, sans-serif", factorAss: 1.24 },
};

// ─── Intervals, enquadrament i estils ─────────────────────────────────────────

/** Interval de temps (segons). */
export interface Interval {
  inici: number;
  fi: number;
}

export type ModeEnquadre = "retall" | "encaixat" | "difuminat";

export interface Enquadre {
  /** retall: crop; encaixat: vídeo sencer amb bandes; difuminat: vídeo sencer sobre fons difuminat */
  mode: ModeEnquadre;
  /** Centre del retall en coordenades normalitzades del vídeo FONT (0-1) */
  cx: number;
  cy: number;
  /** 1 = el retall més gran possible; màxim 3 */
  zoom: number;
  /** Color de les bandes (mode encaixat), #rrggbb */
  fons?: string;
}

export interface EstilText {
  font: FontId;
  /** v3 (E11): id d'una font pujada (VideoActiu FONT); `font` és la de reserva */
  fontActiu?: string | null;
  /** px de sortida per a 1080 px d'ample */
  mida: number;
  color: string;
  /** Paraula activa (karaoke) */
  colorRessaltat?: string;
  /** px (0 = sense) */
  contorn: number;
  colorContorn: string;
  /** px */
  ombra: number;
  caixa?: { color: string; opacitat: number; farciment: number; radi: number } | null;
  majuscules: boolean;
  alineacio: "esquerra" | "centre" | "dreta";
  interlineat: number;
}

export type PlantillaSubtitolsId = "classic" | "ressaltat" | "paraula" | "caixa" | "editorial";

export interface LiniaSubtitol {
  id: string;
  /** segons del ple */
  inici: number;
  fi: number;
  /** «\n» = salt de línia explícit */
  text: string;
  /** Temps per paraula (paraules de `text` separades per espais); absent = proporcional */
  paraules?: Array<{ t: string; inici: number; fi: number }>;
  /** regidorId o speaker */
  parlant?: string | null;
  /** Editada a mà (no es sobreescriu en regenerar) */
  manual?: boolean;
}

export type PlantillaRetol = "barra" | "targeta";

export interface BarraProgres {
  activat: boolean;
  posicio: "dalt" | "baix";
  color: string;
  /** px de sortida */
  gruix: number;
}

export const ENQUADRE_DEFECTE: Enquadre = { mode: "retall", cx: 0.5, cy: 0.5, zoom: 1 };

// ─── Plantilles ───────────────────────────────────────────────────────────────

const BLANC = "#FFFFFF";
const NEGRE = "#000000";
const GROC = "#FACC15";

export interface PlantillaSubtitols {
  id: PlantillaSubtitolsId;
  label: string;
  descripcio: string;
  estil: EstilText;
  maxLinies: 1 | 2 | 3;
  /** Karaoke: la paraula activa canvia de color */
  karaoke: boolean;
  paraulesPerGrup?: number;
  posicioY: number;
}

export const PLANTILLES_SUBTITOLS: Record<PlantillaSubtitolsId, PlantillaSubtitols> = {
  ressaltat: {
    id: "ressaltat",
    label: "Karaoke",
    descripcio: "Paraula activa ressaltada, contorn gruixut. El més vist a Reels i TikTok.",
    estil: { font: "montserrat", mida: 64, color: BLANC, colorRessaltat: GROC, contorn: 6, colorContorn: NEGRE, ombra: 0, caixa: null, majuscules: true, alineacio: "centre", interlineat: 1.1 },
    maxLinies: 2,
    karaoke: true,
    posicioY: 0.68,
  },
  caixa: {
    id: "caixa",
    label: "Caixa",
    descripcio: "Text sobre fons opac: màxima llegibilitat i accessibilitat.",
    estil: { font: "inter", mida: 52, color: BLANC, contorn: 0, colorContorn: NEGRE, ombra: 0, caixa: { color: "#0F172A", opacitat: 0.85, farciment: 14, radi: 10 }, majuscules: false, alineacio: "centre", interlineat: 1.25 },
    maxLinies: 2,
    karaoke: false,
    posicioY: 0.74,
  },
  classic: {
    id: "classic",
    label: "Contorn",
    descripcio: "Blanc amb contorn negre, dues línies. Sobri i universal.",
    estil: { font: "inter", mida: 54, color: BLANC, contorn: 4, colorContorn: NEGRE, ombra: 2, caixa: null, majuscules: false, alineacio: "centre", interlineat: 1.2 },
    maxLinies: 2,
    karaoke: false,
    posicioY: 0.8,
  },
  paraula: {
    id: "paraula",
    label: "Paraula a paraula",
    descripcio: "1-3 paraules grans al centre, molt dinàmic.",
    estil: { font: "archivo-black", mida: 96, color: BLANC, colorRessaltat: GROC, contorn: 8, colorContorn: NEGRE, ombra: 0, caixa: null, majuscules: true, alineacio: "centre", interlineat: 1 },
    maxLinies: 1,
    karaoke: true,
    paraulesPerGrup: 2,
    posicioY: 0.6,
  },
  editorial: {
    id: "editorial",
    label: "Editorial",
    descripcio: "Minúscules, ombra suau, aspecte de documental.",
    estil: { font: "atkinson", mida: 50, color: BLANC, contorn: 0, colorContorn: NEGRE, ombra: 4, caixa: null, majuscules: false, alineacio: "centre", interlineat: 1.3 },
    maxLinies: 2,
    karaoke: false,
    posicioY: 0.82,
  },
};

export const PLANTILLA_SUBTITOLS_LIST: PlantillaSubtitolsId[] = ["ressaltat", "caixa", "classic", "paraula", "editorial"];

export const ESTIL_GANXO: EstilText = {
  font: "archivo-black",
  mida: 70,
  color: NEGRE,
  contorn: 0,
  colorContorn: NEGRE,
  ombra: 0,
  caixa: { color: BLANC, opacitat: 1, farciment: 18, radi: 12 },
  majuscules: false,
  alineacio: "centre",
  interlineat: 1.15,
};

/** Durada per defecte d'un rètol de parlant (s) */
export const RETOL_DURADA = 4;

// ─── Temps: intervals de l'origen ↔ sortida ───────────────────────────────────

export function duradaSortida(trams: Interval[]): number {
  return trams.reduce((s, t) => s + Math.max(0, t.fi - t.inici), 0);
}

export function tallDe(trams: Interval[]): { inici: number; fi: number } {
  if (!trams.length) return { inici: 0, fi: 0 };
  return { inici: Math.min(...trams.map((t) => t.inici)), fi: Math.max(...trams.map((t) => t.fi)) };
}

/** Temps del ple → temps de sortida; null si cau en un buit entre trams. */
export function pleASortida(trams: Interval[], t: number): number | null {
  let off = 0;
  for (const tr of trams) {
    if (t >= tr.inici && t <= tr.fi) return off + (t - tr.inici);
    off += tr.fi - tr.inici;
  }
  return null;
}

/** Temps de sortida → temps del ple. */
export function sortidaAPle(trams: Interval[], s: number): number {
  let off = 0;
  for (const tr of trams) {
    const d = tr.fi - tr.inici;
    if (s <= off + d) return tr.inici + Math.max(0, s - off);
    off += d;
  }
  const last = trams[trams.length - 1];
  return last ? last.fi : 0;
}

/**
 * Talla un interval del ple [a, b] als trams i el retorna en temps de sortida
 * (pot quedar dividit en diversos trossos si travessa un buit).
 */
export function intervalASortida(trams: Interval[], a: number, b: number): Array<{ inici: number; fi: number }> {
  const out: Array<{ inici: number; fi: number }> = [];
  let off = 0;
  for (const tr of trams) {
    const i = Math.max(a, tr.inici);
    const f = Math.min(b, tr.fi);
    if (f > i) out.push({ inici: off + (i - tr.inici), fi: off + (f - tr.inici) });
    off += tr.fi - tr.inici;
  }
  return out;
}

/** Ordena, fusiona solapaments i descarta trams massa curts. */
export function normalitzaTrams<T extends Interval>(trams: T[]): T[] {
  const ord = trams.filter((t) => t.fi - t.inici >= TRAM_MIN).sort((a, b) => a.inici - b.inici);
  const out: T[] = [];
  for (const t of ord) {
    const last = out[out.length - 1];
    if (last && t.inici <= last.fi) last.fi = Math.max(last.fi, t.fi);
    else out.push({ ...t });
  }
  return out;
}

export function arrodoneix(t: number, decimals = 3): number {
  const f = 10 ** decimals;
  return Math.round(t * f) / f;
}

// ─── Geometria del retall (idèntica al client i al servidor) ──────────────────

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function parell(n: number): number {
  return Math.max(2, Math.round(n / 2) * 2);
}

/**
 * Rectangle de la font (en píxels de la font) que es mostra en un format amb un
 * enquadrament en mode «retall». Per a «encaixat»/«difuminat» el vídeo sencer
 * es veu dins del quadre: vegeu `geometriaEncaixat`.
 */
export function geometriaRetall(sw: number, sh: number, format: FormatClip, e: Pick<Enquadre, "cx" | "cy" | "zoom">): Rect {
  const { w: W, h: H } = FORMATS[format];
  const A = W / H;
  const S = sw / sh;
  let cw: number;
  let ch: number;
  if (A < S) {
    ch = sh;
    cw = sh * A;
  } else {
    cw = sw;
    ch = sw / A;
  }
  const z = Math.min(3, Math.max(1, e.zoom || 1));
  cw = Math.min(sw, parell(cw / z));
  ch = Math.min(sh, parell(ch / z));
  const x = Math.round(Math.min(Math.max(e.cx * sw - cw / 2, 0), sw - cw));
  const y = Math.round(Math.min(Math.max(e.cy * sh - ch / 2, 0), sh - ch));
  return { x, y, w: cw, h: ch };
}

/** Rectangle (en píxels de sortida) on va el vídeo sencer en mode encaixat/difuminat. */
export function geometriaEncaixat(sw: number, sh: number, format: FormatClip): Rect {
  const { w: W, h: H } = FORMATS[format];
  const k = Math.min(W / sw, H / sh);
  const w = parell(sw * k);
  const h = parell(sh * k);
  return { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w, h };
}

/** Centre (cx) que correspon a una fracció de recorregut 0-1 del retall dins la font. */
export function cxDesDeRecorregut(sw: number, sh: number, format: FormatClip, zoom: number, f: number): number {
  const r = geometriaRetall(sw, sh, format, { cx: 0.5, cy: 0.5, zoom });
  const lliure = sw - r.w;
  return (r.w / 2 + Math.min(1, Math.max(0, f)) * lliure) / sw;
}

// ─── Transcripció → subtítols ─────────────────────────────────────────────────

/** Segment de la transcripció amb el parlant efectiu (regidorId o speaker). */
export interface SegmentContext {
  idx: number;
  start: number;
  end: number;
  text: string;
  speaker: string | null;
  regidorId: string | null;
  /** Temps per paraula, si n'hi ha */
  paraules?: Array<[number, number, string]> | null;
}

/**
 * Nom visible del parlant d'un segment: el regidor identificat (pel context del
 * projecte); si no, el `speaker` llevat de les etiquetes crues de diarització
 * («SPEAKER_04» → «Parlant 4»).
 */
export function nomParlant(s: Pick<SegmentContext, "speaker" | "regidorId">, regidors: ReadonlyArray<{ id: string; nom: string }>): string {
  const r = s.regidorId ? regidors.find((x) => x.id === s.regidorId) : undefined;
  if (r?.nom) return r.nom;
  const sp = s.speaker?.trim();
  if (!sp) return "Parlant";
  const m = /^SPEAKER_(\d+)$/i.exec(sp);
  return m ? `Parlant ${Number(m[1])}` : sp;
}

/** Temps per paraula del ple sencer (MunicipiPleParaules.dades). */
export interface ParaulesPle {
  versio: 1;
  /** Mateix índex que transcripcio.segments; null si el segment no en té */
  segments: Array<Array<[number, number, string]> | null>;
}

export interface ParaulaTemps {
  t: string;
  inici: number;
  fi: number;
  parlant: string | null;
}

function pesParaula(w: string): number {
  const alfa = w.replace(/[^0-9A-Za-z\u00C0-\u024F]/g, "").length;
  return Math.max(2, alfa) + (/[.,;:!?…]$/.test(w) ? 3 : 0);
}

/** Reparteix el temps d'un segment entre les seves paraules segons la llargada. */
export function paraulesProporcionals(start: number, end: number, text: string): Array<{ t: string; inici: number; fi: number }> {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const pesos = words.map(pesParaula);
  const total = pesos.reduce((a, b) => a + b, 0);
  const d = Math.max(0, end - start);
  let acc = start;
  return words.map((t, i) => {
    const ini = acc;
    acc += (d * pesos[i]) / total;
    return { t, inici: arrodoneix(ini), fi: arrodoneix(i === words.length - 1 ? end : acc) };
  });
}

/** Paraules amb temps dels segments que intersequen [a, b]. */
export function paraulesDelRang(segments: SegmentContext[], a: number, b: number): { paraules: ParaulaTemps[]; reals: boolean } {
  const out: ParaulaTemps[] = [];
  let reals = true;
  for (const s of segments) {
    if (s.end < a || s.start > b) continue;
    const parlant = s.regidorId ?? s.speaker ?? null;
    let ws: Array<{ t: string; inici: number; fi: number }>;
    if (s.paraules && s.paraules.length) {
      ws = s.paraules.map(([i, f, t]) => ({ t, inici: i, fi: f }));
    } else {
      reals = false;
      ws = paraulesProporcionals(s.start, s.end, s.text);
    }
    for (const w of ws) {
      const mig = (w.inici + w.fi) / 2;
      if (mig >= a && mig <= b) out.push({ ...w, parlant });
    }
  }
  return { paraules: out, reals: reals && out.length > 0 };
}

/** Neteja tipogràfica per als subtítols. */
export function netejaText(t: string): string {
  return t
    .replace(/\bl\.l\b/gi, (m) => (m[0] === "L" ? "L·L" : "l·l"))
    .replace(/l\.l/g, "l·l")
    .replace(/[\uD83C-\uD83E][\uDC00-\uDFFF]|[\u2600-\u27BF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function trencaLinies(words: string[], maxCar: number, maxLinies: number): string {
  if (maxLinies <= 1) return words.join(" ");
  const text = words.join(" ");
  if (text.length <= maxCar) return text;
  // Equilibra dues (o tres) línies: tria el tall que minimitza la línia més llarga
  if (maxLinies === 2 || words.length < 3) {
    let millor = text;
    let cost = Infinity;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(" ");
      const b = words.slice(i).join(" ");
      const c = Math.max(a.length, b.length);
      if (c < cost) {
        cost = c;
        millor = `${a}\n${b}`;
      }
    }
    return millor;
  }
  const out: string[] = [];
  let cur: string[] = [];
  const objectiu = Math.ceil(text.length / maxLinies);
  for (const w of words) {
    if (cur.length && [...cur, w].join(" ").length > objectiu && out.length < maxLinies - 1) {
      out.push(cur.join(" "));
      cur = [];
    }
    cur.push(w);
  }
  if (cur.length) out.push(cur.join(" "));
  return out.join("\n");
}

let comptadorId = 0;
/** Identificador curt i estable per a elements de l'edició. */
export function nouId(prefix = "e"): string {
  comptadorId = (comptadorId + 1) % 1_000_000;
  return `${prefix}${Date.now().toString(36)}${comptadorId.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export interface OpcionsLinies {
  maxCaractersLinia: number;
  maxLinies: number;
  /** Plantilla paraula a paraula: paraules per grup */
  paraulesPerGrup?: number;
}

/**
 * Agrupa paraules amb temps en línies de subtítols. Nova línia si se supera la
 * llargada (maxCaractersLinia × maxLinies), si hi ha una pausa > 0,6 s, si
 * canvia el parlant o en acabar una frase.
 */
export function generarLinies(paraules: ParaulaTemps[], trams: Interval[], op: OpcionsLinies): LiniaSubtitol[] {
  const dins = paraules.filter((w) => trams.some((t) => (w.inici + w.fi) / 2 >= t.inici && (w.inici + w.fi) / 2 <= t.fi));
  const limit = op.paraulesPerGrup ? Infinity : op.maxCaractersLinia * op.maxLinies;
  const linies: LiniaSubtitol[] = [];
  let grup: ParaulaTemps[] = [];
  const tanca = () => {
    if (!grup.length) return;
    const words = grup.map((w) => netejaText(w.t)).filter(Boolean);
    if (words.length) {
      linies.push({
        id: nouId("l"),
        inici: arrodoneix(grup[0].inici),
        fi: arrodoneix(Math.max(grup[grup.length - 1].fi, grup[0].inici + 0.8)),
        text: trencaLinies(words, op.maxCaractersLinia, op.maxLinies),
        paraules: grup.map((w) => ({ t: netejaText(w.t), inici: arrodoneix(w.inici), fi: arrodoneix(w.fi) })).filter((w) => w.t),
        parlant: grup[0].parlant,
      });
    }
    grup = [];
  };
  for (const w of dins) {
    const prev = grup[grup.length - 1];
    if (prev) {
      const llarg = [...grup, w].map((x) => x.t).join(" ").length > limit;
      const pausa = w.inici - prev.fi > 0.6;
      const parlant = w.parlant !== grup[0].parlant;
      const salt = !trams.some((t) => prev.fi >= t.inici - 0.01 && w.inici <= t.fi + 0.01 && prev.inici >= t.inici - 0.01);
      const ple = op.paraulesPerGrup ? grup.length >= op.paraulesPerGrup : false;
      if (llarg || pausa || parlant || salt || ple) tanca();
    }
    grup.push(w);
    const g = grup.map((x) => x.t).join(" ");
    if (!op.paraulesPerGrup && (/[.?!…]$/.test(w.t) || (/[,;:]$/.test(w.t) && g.length >= limit * 0.6))) tanca();
  }
  tanca();
  // Durades: mínim 0,8 s, màxim 6 s, sense solapar la següent
  for (let i = 0; i < linies.length; i++) {
    const l = linies[i];
    const seg = linies[i + 1];
    l.fi = Math.min(l.fi, l.inici + 6);
    if (seg && l.fi > seg.inici - 0.04) l.fi = Math.max(l.inici + 0.2, seg.inici - 0.04);
  }
  return linies;
}

/** Paraula activa d'una línia en un temps del ple (karaoke); -1 si cap. */
export function paraulaActiva(l: LiniaSubtitol, t: number): number {
  const ws = l.paraules?.length ? l.paraules : paraulesProporcionals(l.inici, l.fi, l.text.replace(/\n/g, " "));
  for (let i = ws.length - 1; i >= 0; i--) if (t >= ws[i].inici) return i;
  return -1;
}

export interface RegidorRetol {
  id: string;
  nom: string;
  linia2?: string;
  color: string;
}

/**
 * Canvis de parlant identificat dins dels trams: un element per a cada vegada
 * que comença a parlar un regidor conegut (base dels rètols automàtics). Temps
 * de l'origen; cada rètol s'acaba quan n'apareix un altre (mai dos alhora).
 */
export function canvisDeParlant(segments: SegmentContext[], trams: Interval[], regidors: RegidorRetol[]): Array<{ inici: number; fi: number; regidor: RegidorRetol }> {
  const { inici, fi } = tallDe(trams);
  const out: Array<{ inici: number; fi: number; regidor: RegidorRetol }> = [];
  let anterior: string | null = null;
  for (const s of segments) {
    if (s.end < inici || s.start > fi) continue;
    if (!s.regidorId || s.regidorId === anterior) {
      anterior = s.regidorId ?? anterior;
      continue;
    }
    anterior = s.regidorId;
    const r = regidors.find((x) => x.id === s.regidorId);
    if (!r) continue;
    const t0 = Math.max(inici, s.start);
    const prev = out[out.length - 1];
    if (prev && prev.fi > t0 + 0.3) prev.fi = arrodoneix(Math.max(prev.inici + 0.5, t0 + 0.2));
    out.push({ inici: arrodoneix(t0 + 0.3), fi: arrodoneix(Math.min(fi, t0 + 0.3 + RETOL_DURADA)), regidor: r });
  }
  return out;
}

export function posicioRetolDefecte(format: FormatClip): { x: number; y: number } {
  const s = FORMATS[format].safe;
  return format === "9:16" ? { x: s.esquerra, y: 0.56 } : { x: s.esquerra + 0.01, y: 1 - s.baix - 0.02 };
}

export function posicioGanxoDefecte(format: FormatClip): { x: number; y: number } {
  const s = FORMATS[format].safe;
  return { x: 0.5, y: s.dalt + (format === "9:16" ? 0.06 : 0.08) };
}

// ─── Validació (zod) ──────────────────────────────────────────────────────────

export const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const color = colorSchema;

/** Fonts incloses (els kits de marca poden afegir fonts pujades amb `EstilText.fontActiu`, v3 E11) */
export const fontRefSchema = z.enum(["inter", "montserrat", "archivo-black", "atkinson"]);

export const estilTextSchema = z.object({
  font: fontRefSchema,
  /** v3 (E11): font pujada (VideoActiu de tipus FONT); si no es pot carregar, s'usa `font` */
  fontActiu: z.string().min(1).max(60).nullable().optional(),
  mida: z.number().min(12).max(240),
  color,
  colorRessaltat: color.optional(),
  contorn: z.number().min(0).max(30),
  colorContorn: color,
  ombra: z.number().min(0).max(30),
  caixa: z.object({ color, opacitat: z.number().min(0).max(1), farciment: z.number().min(0).max(80), radi: z.number().min(0).max(80) }).nullable().optional(),
  majuscules: z.boolean(),
  alineacio: z.enum(["esquerra", "centre", "dreta"]),
  interlineat: z.number().min(0.8).max(2),
});

/** Serialització canònica (claus ordenades, sense `undefined`): base dels hash de render. */
export function canonic(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonic).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v as Record<string, unknown>)
      .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonic((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}

// ─── Utilitats de presentació ─────────────────────────────────────────────────

export function formatDurada(s: number): string {
  const t = Math.max(0, s);
  const m = Math.floor(t / 60);
  const sec = t - m * 60;
  return m ? `${m}:${sec.toFixed(0).padStart(2, "0")}` : `${sec.toFixed(1)} s`;
}

/** «1:02:03.4» per als temps del ple. */
export function formatTempsPrecis(s: number): string {
  const t = Math.max(0, s);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  const ss = sec.toFixed(1).padStart(4, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Enllaç públic al moment del ple a YouTube. */
export function enllacYoutube(youtubeId: string, t: number): string {
  return `https://youtu.be/${youtubeId}?t=${Math.max(0, Math.floor(t))}`;
}

/** «2026-09-30-maria-puig-aixo-no-es-cert-9x16.mp4» */
export function nomFitxerExport(parts: { data?: string | null; regidor?: string | null; titol?: string | null; format: FormatClip }): string {
  const slug = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/·/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/g, "");
  const trossos = [parts.data?.slice(0, 10), parts.regidor && slug(parts.regidor), parts.titol && slug(parts.titol), formatFitxer(parts.format)].filter(Boolean);
  return `${trossos.join("-") || "clip"}.mp4`;
}

// ─── Miniatures ───────────────────────────────────────────────────────────────

export interface SpriteMeta {
  /** URL relativa servida per l'API */
  columnes: number;
  files: number;
  /** segons entre fotogrames */
  interval: number;
  /** mida d'una cel·la en px */
  cw: number;
  ch: number;
  /** nombre de fotogrames */
  n: number;
}
