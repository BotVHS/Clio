/**
 * Altaveu v2 — avaluació d'escena compartida (docs/altaveu/v2-pla.md §7).
 *
 * `avaluaEscena(edicio, t, format, recursos)` és una funció PURA que diu què es
 * veu a l'instant t: la pista principal (o la transició en curs), les
 * superposicions ordenades per z, el logo, els gràfics (text i rètols) amb
 * l'estat de les animacions, el subtítol actiu i la barra de progrés. La fan
 * servir la previsualització (Compositor WebGL2, paquet C) i, a través de les
 * mateixes primitives (`geometriaCapa`, `avaluaKeyframes`, `easing`), el
 * planificador del render (paquet B). CONTRACTE de la Fase 0.
 *
 * Unitats: píxels de sortida del format (FORMATS[format].w × h); `origen` en
 * píxels de la font (amplada × alcada del recurs, abans de la rotació).
 */

import { ENQUADRE_DEFECTE, FORMATS, escalaFormat, geometriaEncaixat, geometriaRetall, paraulaActiva, type FormatClip, type Rect, type TipusRecurs } from "./base";
import { ADHESIU_MIDA_BASE, ANIMACIONS, ANIMACIONS_CONTINUES, defEfecte, defTransicio, paramsAmbDefectes, type PropAnimacio } from "./cataleg";
import { midaCapa } from "./capes";
import { posicioLogo } from "./disposicio";
import { pistaPrincipal, type Animacio, type Clip, type ClipAdhesiu, type ClipCapa, type ClipRetol, type ClipText, type ClipVisual, type Edicio, type EfecteAplicat, type EfecteRef, type Keyframes, type LiniaSubtitolV2, type MarcaV2, type Mascara, type ModeFusio, type PistaVideo, type Transform, type TransicioRef, type ValorParam, type Vora } from "./edicio";
import { avaluaCorba, avaluaKeyframes, clipActiu, corbaDucking, dbALineal, duradaClip, duradaProjecte, liniesALaLiniaDeTemps, pistaAudible, pistaVisible, tRecursDe, valorAnimat } from "./temps";

export interface RecursMeta {
  id: string;
  tipus: TipusRecurs;
  amplada: number;
  alcada: number;
  fps: number | null;
  fitxerOffset: number;
  origenInici: number | null;
  origenFi: number | null;
  durada: number | null;
  /** Intervals amb veu (temps del recurs) per al ducking (VideoRecurs.parla) */
  parla?: Array<[number, number]> | null;
}

export interface CapaVisual {
  clipId: string;
  pistaId: string;
  z: number;
  font:
    | { tipus: "video"; recursId: string; tRecurs: number }
    | { tipus: "imatge"; recursId: string }
    | { tipus: "fotograma"; recursId: string; tRecurs: number }
    | { tipus: "color"; color: string; color2?: string | null }
    | { tipus: "adhesiu"; emoji: string }
    /** v3: capa del registre de capes (la pinta components/altaveu/motor/registre/capes) */
    | { tipus: "capa"; capa: string; clip: ClipCapa; tRel: number }
    /** v3 (B7): capa d'ajust: aplica `efectes` (i `mascares`) a tot el que té a sota */
    | { tipus: "ajust" }
    /** v3 (C4): seqüència niada a l'instant tSeq de la seqüència (el compositor l'avalua recursivament) */
    | { tipus: "sequencia"; sequenciaId: string; tSeq: number };
  /** retall en píxels de la font */
  origen: Rect;
  /** destí en píxels de sortida (abans de la rotació; la rotació és al voltant del centre) */
  desti: { cx: number; cy: number; w: number; h: number; rotacio: number };
  opacitat: number;
  mirallH: boolean;
  mirallV: boolean;
  /** encaix «difuminat»: retall de la font (px) que omple el quadre, difuminat, com a fons */
  fonsDifuminat?: { rect: Rect };
  /** encaix «encaixat»: color de les bandes */
  fonsColor?: string;
  /** amb fotogrames clau i valors per defecte ja avaluats (v3: també `bib:<id>`) */
  efectes: Array<{ efecte: EfecteRef; params: Record<string, ValorParam>; mascaraId?: string | null }>;
  /** ja avaluades (fotogrames clau `mask:*`) */
  mascares: Array<Mascara>;
  /** v3 (B6) */
  fusio?: ModeFusio;
  /** v3 (C14), amb "vora:gruix" i "vora:radi" avaluats; px de sortida */
  vora?: Vora;
}

export type Principal =
  | { tipus: "buit" }
  | { tipus: "simple"; capa: CapaVisual }
  | { tipus: "transicio"; a: CapaVisual; b: CapaVisual; transicio: TransicioRef; progres: number; params?: Record<string, ValorParam> };

/**
 * Estat d'animació d'un gràfic: opacitat, escala i rotació són valors FINALS
 * (transformació × fotogrames clau × animacions); dx i dy són desplaçaments (en
 * fracció de W i H) respecte de la posició base del format; revela és la
 * fracció de caràcters visibles; difuminat, sigma en px de sortida.
 */
export interface EstatGrafic {
  opacitat: number;
  escala: number;
  dx: number;
  dy: number;
  rotacio: number;
  revela: number;
  difuminat?: number;
}

export interface Escena {
  t: number;
  format: FormatClip;
  w: number;
  h: number;
  fons: string;
  principal: Principal;
  /** ordenades per z (de baix a dalt) */
  superposicions: CapaVisual[];
  logo: CapaVisual | null;
  grafics: Array<{ clip: ClipText | ClipRetol; estat: EstatGrafic }>;
  subtitol: { linia: LiniaSubtitolV2; paraulaActiva: number } | null;
  barra: { progres: number } | null;
}

export interface OpcionsEscena {
  /** Marca del projecte (logo). Sense marca no hi ha logo. */
  marca?: MarcaV2 | null;
}

/** Mida del PNG dels adhesius emoji (public/altaveu/adhesius/*.png): quadrats de 160 px */
export const ADHESIU_EMOJI_PX = 160;
/** Costat llarg del logo a escala 1, en px de referència (costat curt de 1080) */
export const LOGO_MIDA_BASE = 180;
/** Color de les ranures buides i dels recursos encara sense metadades */
export const COLOR_RANURA = "#334155";

// ─── Animacions ───────────────────────────────────────────────────────────────

const ESTAT_NEUTRE: EstatGrafic = { opacitat: 1, escala: 1, dx: 0, dy: 0, rotacio: 0, revela: 1 };

function aplicaAnimacio(estat: EstatGrafic, anim: NonNullable<Animacio>, p: number): void {
  const def = ANIMACIONS[anim.id];
  if (!def) return;
  for (const [prop, pistes] of Object.entries(def.pistes) as Array<[PropAnimacio, Array<{ p: number; v: number; interp: Keyframes[string][number]["interp"] }>]>) {
    const v = avaluaKeyframes(pistes.map((k) => ({ t: k.p, v: k.v, interp: k.interp })), p, 0);
    switch (prop) {
      case "opacitat":
        estat.opacitat *= v;
        break;
      case "escala":
        estat.escala *= v;
        break;
      case "dx":
        estat.dx += v;
        break;
      case "dy":
        estat.dy += v;
        break;
      case "rotacio":
        estat.rotacio += v;
        break;
      case "revela":
        estat.revela = Math.min(estat.revela, v);
        break;
      case "difuminat":
        estat.difuminat = Math.max(estat.difuminat ?? 0, v);
        break;
    }
  }
}

/**
 * Estat de les animacions d'entrada, sortida i contínua d'un element a tRel
 * (segons des de l'inici del clip) per a un clip de durada `dur`. L'entrada usa
 * p = tRel / durada; la sortida, p = (dur − tRel) / durada (la inversa).
 */
export function estatAnimacio(c: { animEntrada?: Animacio; animSortida?: Animacio; animContinua?: { id: "batec" | "flota" | null } | null }, tRel: number, dur: number): EstatGrafic {
  const estat: EstatGrafic = { ...ESTAT_NEUTRE };
  const ent = c.animEntrada;
  if (ent && ent.durada > 0 && tRel < ent.durada) aplicaAnimacio(estat, ent, Math.max(0, tRel / ent.durada));
  const sor = c.animSortida;
  if (sor && sor.durada > 0 && tRel > dur - sor.durada) aplicaAnimacio(estat, sor, Math.max(0, (dur - tRel) / sor.durada));
  const cont = c.animContinua?.id ? ANIMACIONS_CONTINUES[c.animContinua.id] : null;
  if (cont) {
    const s = cont.amplitud * Math.sin((2 * Math.PI * tRel) / cont.periode);
    if (cont.prop === "escala") estat.escala *= 1 + s;
    else estat.dy += s;
  }
  return estat;
}

// ─── Geometria ────────────────────────────────────────────────────────────────

/** Valors de transformació efectius (per format + fotogrames clau) a tRel. */
export function transformAvaluada(
  c: { transform: Partial<Transform> & Pick<Transform, "x" | "y" | "escala" | "rotacio" | "opacitat">; transformPerFormat?: Partial<Record<FormatClip, Partial<Pick<Transform, "x" | "y" | "escala">>>>; keyframes?: Keyframes },
  format: FormatClip,
  tRel: number,
): { x: number; y: number; escala: number; rotacio: number; opacitat: number } {
  const pf = c.transformPerFormat?.[format] ?? {};
  const kf = c.keyframes;
  return {
    x: valorAnimat(kf, "x", tRel, pf.x ?? c.transform.x),
    y: valorAnimat(kf, "y", tRel, pf.y ?? c.transform.y),
    escala: valorAnimat(kf, "escala", tRel, pf.escala ?? c.transform.escala),
    rotacio: valorAnimat(kf, "rotacio", tRel, c.transform.rotacio),
    opacitat: Math.min(1, Math.max(0, valorAnimat(kf, "opacitat", tRel, c.transform.opacitat))),
  };
}

function retallFont(sw: number, sh: number, r: Transform["retall"] | undefined): Rect {
  const rr = r ?? { dalt: 0, baix: 0, esquerra: 0, dreta: 0 };
  const x = sw * rr.esquerra;
  const y = sh * rr.dalt;
  return { x, y, w: Math.max(2, sw * (1 - rr.esquerra - rr.dreta)), h: Math.max(2, sh * (1 - rr.dalt - rr.baix)) };
}

/**
 * Geometria base d'una capa: rectangle d'origen (px de la font, amb el retall
 * de la transformació aplicat) i mida base al quadre de sortida abans de
 * l'escala de la transformació.
 *   - mode "encaix" (pista principal): retall/encaixat/difuminat del format;
 *   - mode "ajust" (superposicions): contenir / cobrir / original;
 *   - mode "costat": el costat llarg fa `costat` px de sortida (adhesius, logo).
 */
export function geometriaCapa(
  sw: number,
  sh: number,
  format: FormatClip,
  mode: { tipus: "encaix"; encaix: { mode: "retall" | "encaixat" | "difuminat"; cx: number; cy: number; zoom: number; fons?: string } } | { tipus: "ajust"; ajust: "contenir" | "cobrir" | "original" } | { tipus: "costat"; costat: number },
  retall?: Transform["retall"],
): { origen: Rect; w: number; h: number; fonsDifuminat?: { rect: Rect }; fonsColor?: string } {
  const { w: W, h: H } = FORMATS[format];
  const rf = retallFont(sw, sh, retall);
  if (mode.tipus === "encaix") {
    const enc = mode.encaix;
    if (enc.mode === "retall") {
      const r = geometriaRetall(rf.w, rf.h, format, enc);
      return { origen: { x: rf.x + r.x, y: rf.y + r.y, w: r.w, h: r.h }, w: W, h: H };
    }
    const r = geometriaEncaixat(rf.w, rf.h, format);
    const out: { origen: Rect; w: number; h: number; fonsDifuminat?: { rect: Rect }; fonsColor?: string } = { origen: rf, w: r.w, h: r.h };
    if (enc.mode === "difuminat") {
      const f = geometriaRetall(rf.w, rf.h, format, { cx: 0.5, cy: 0.5, zoom: 1 });
      out.fonsDifuminat = { rect: { x: rf.x + f.x, y: rf.y + f.y, w: f.w, h: f.h } };
    } else out.fonsColor = enc.fons ?? "#000000";
    return out;
  }
  let k: number;
  if (mode.tipus === "costat") k = mode.costat / Math.max(rf.w, rf.h);
  else if (mode.ajust === "cobrir") k = Math.max(W / rf.w, H / rf.h);
  else if (mode.ajust === "original") k = 1;
  else k = Math.min(W / rf.w, H / rf.h);
  return { origen: rf, w: rf.w * k, h: rf.h * k };
}

function efectesAvaluats(efectes: EfecteAplicat[], tipus: "video" | "imatge" | "fotograma", kfs: Keyframes | undefined, tRel: number): CapaVisual["efectes"] {
  const out: CapaVisual["efectes"] = [];
  for (const ef of efectes) {
    const def = defEfecte(ef.efecte);
    if (!ef.actiu || !def || !def.aplicaA.includes(tipus)) continue;
    const params = paramsAmbDefectes(ef.efecte, ef.params);
    for (const p of def.params) {
      const v = params[p.id];
      if (typeof v === "number") params[p.id] = valorAnimat(kfs, `fx:${ef.id}:${p.id}`, tRel, v);
    }
    out.push(ef.mascaraId ? { efecte: ef.efecte, params, mascaraId: ef.mascaraId } : { efecte: ef.efecte, params });
  }
  return out;
}

function mascaresAvaluades(mascares: Mascara[], kfs: Keyframes | undefined, tRel: number): Mascara[] {
  return mascares.map((m) => ({
    ...m,
    cx: valorAnimat(kfs, `mask:${m.id}:cx`, tRel, m.cx),
    cy: valorAnimat(kfs, `mask:${m.id}:cy`, tRel, m.cy),
    w: valorAnimat(kfs, `mask:${m.id}:w`, tRel, m.w),
    h: valorAnimat(kfs, `mask:${m.id}:h`, tRel, m.h),
    rotacio: valorAnimat(kfs, `mask:${m.id}:rotacio`, tRel, m.rotacio),
  }));
}

function aplicaEstat(capa: CapaVisual, estat: EstatGrafic, W: number, H: number): CapaVisual {
  capa.desti = {
    cx: capa.desti.cx + estat.dx * W,
    cy: capa.desti.cy + estat.dy * H,
    w: capa.desti.w * estat.escala,
    h: capa.desti.h * estat.escala,
    rotacio: capa.desti.rotacio + estat.rotacio,
  };
  capa.opacitat *= estat.opacitat;
  if (estat.difuminat && estat.difuminat > 0.01) capa.efectes = [...capa.efectes, { efecte: "desenfocament", params: { sigma: estat.difuminat } }];
  return capa;
}

const TRANSFORM_NEUTRA: Transform = { x: 0.5, y: 0.5, escala: 1, rotacio: 0, opacitat: 1, retall: { dalt: 0, baix: 0, esquerra: 0, dreta: 0 }, mirallH: false, mirallV: false };

/**
 * Capa visual d'un clip a l'instant t (o null si no es pot dibuixar). A la
 * pista principal els clips fan servir l'encaix del format (llevat que tinguin
 * `ajust`); a les superposicions, l'ajust (per defecte «contenir»).
 */
export function capaDeClip(c: ClipVisual | ClipAdhesiu | ClipCapa, pistaId: string, z: number, t: number, format: FormatClip, recursos: Map<string, RecursMeta>, principal: boolean): CapaVisual | null {
  const { w: W, h: H } = FORMATS[format];
  const tRel = t - c.inici;
  const dur = duradaClip(c);
  // v3: capa d'ajust i capes del registre
  if (c.tipus === "ajust") {
    return {
      clipId: c.id,
      pistaId,
      z,
      font: { tipus: "ajust" },
      origen: { x: 0, y: 0, w: W, h: H },
      desti: { cx: W / 2, cy: H / 2, w: W, h: H, rotacio: 0 },
      opacitat: Math.min(1, Math.max(0, valorAnimat(c.keyframes, "opacitat", tRel, c.opacitat))),
      mirallH: false,
      mirallV: false,
      efectes: efectesAvaluats(c.efectes, "video", c.keyframes, tRel),
      mascares: mascaresAvaluades(c.mascares, c.keyframes, tRel),
    };
  }
  if (c.tipus === "capa") {
    const m = midaCapa(c.capa, c.props, format);
    const k = escalaFormat(format);
    const tv = transformAvaluada(c, format, tRel);
    const capa: CapaVisual = {
      clipId: c.id,
      pistaId,
      z,
      font: { tipus: "capa", capa: c.capa, clip: c, tRel },
      origen: { x: 0, y: 0, w: m.w, h: m.h },
      desti: { cx: tv.x * W, cy: tv.y * H, w: m.w * k * tv.escala, h: m.h * k * tv.escala, rotacio: tv.rotacio },
      opacitat: tv.opacitat,
      mirallH: c.transform.mirallH,
      mirallV: c.transform.mirallV,
      efectes: efectesAvaluats(c.efectes ?? [], "imatge", c.keyframes, tRel),
      mascares: mascaresAvaluades(c.mascares ?? [], c.keyframes, tRel),
      ...extresV3(c, tRel, format),
    };
    if (!principal) aplicaEstat(capa, estatAnimacio(c, tRel, dur), W, H);
    return capa;
  }

  let font: CapaVisual["font"];
  let sw: number;
  let sh: number;
  const recurs = "recursId" in c && c.recursId ? recursos.get(c.recursId) : undefined;
  if (c.tipus === "sequencia") {
    font = { tipus: "sequencia", sequenciaId: c.sequenciaId, tSeq: tRecursDe(c, t) };
    sw = W;
    sh = H;
  } else if (c.tipus === "color") {
    font = { tipus: "color", color: c.color, color2: c.color2 ?? null };
    sw = W;
    sh = H;
  } else if (c.tipus === "adhesiu" && !c.recursId) {
    if (!c.emoji) return null;
    font = { tipus: "adhesiu", emoji: c.emoji };
    sw = ADHESIU_EMOJI_PX;
    sh = ADHESIU_EMOJI_PX;
  } else if (!recurs || !recurs.amplada || !recurs.alcada) {
    // Ranura buida o recurs encara sense metadades: marcador de color
    font = { tipus: "color", color: COLOR_RANURA };
    sw = W;
    sh = H;
  } else if (c.tipus === "video" || c.tipus === "multicam") {
    font = { tipus: "video", recursId: recurs.id, tRecurs: tRecursDe(c, t) };
    sw = recurs.amplada;
    sh = recurs.alcada;
  } else if (c.tipus === "fotograma") {
    font = { tipus: "fotograma", recursId: recurs.id, tRecurs: c.tRecurs };
    sw = recurs.amplada;
    sh = recurs.alcada;
  } else {
    font = { tipus: "imatge", recursId: recurs.id };
    sw = recurs.amplada;
    sh = recurs.alcada;
  }

  const transform: Transform = c.tipus === "color" ? TRANSFORM_NEUTRA : c.transform;
  const tipusEfectes: "video" | "imatge" | "fotograma" = c.tipus === "sequencia" || c.tipus === "multicam" ? "video" : c.tipus === "color" || c.tipus === "adhesiu" ? "imatge" : c.tipus;
  const tv = c.tipus === "color" ? { ...TRANSFORM_NEUTRA, opacitat: valorAnimat(c.keyframes, "opacitat", tRel, 1) } : transformAvaluada(c as ClipVisual & { transform: Transform }, format, tRel);

  let geo: ReturnType<typeof geometriaCapa>;
  if (c.tipus === "color") geo = { origen: { x: 0, y: 0, w: W, h: H }, w: W, h: H };
  else if (c.tipus === "adhesiu") geo = geometriaCapa(sw, sh, format, { tipus: "costat", costat: ADHESIU_MIDA_BASE * escalaFormat(format) }, transform.retall);
  else {
    const ajust = c.tipus === "fotograma" ? undefined : c.ajust;
    if (principal && !ajust) geo = geometriaCapa(sw, sh, format, { tipus: "encaix", encaix: c.encaix?.[format] ?? ENQUADRE_DEFECTE }, transform.retall);
    else geo = geometriaCapa(sw, sh, format, { tipus: "ajust", ajust: ajust ?? "contenir" }, transform.retall);
  }

  const capa: CapaVisual = {
    clipId: c.id,
    pistaId,
    z,
    font,
    origen: geo.origen,
    desti: { cx: tv.x * W, cy: tv.y * H, w: geo.w * tv.escala, h: geo.h * tv.escala, rotacio: tv.rotacio },
    opacitat: tv.opacitat,
    mirallH: transform.mirallH,
    mirallV: transform.mirallV,
    efectes: c.tipus === "color" || c.tipus === "adhesiu" ? [] : efectesAvaluats(c.efectes, tipusEfectes, c.keyframes, tRel),
    mascares: c.tipus === "color" || c.tipus === "adhesiu" ? [] : mascaresAvaluades(c.mascares, c.keyframes, tRel),
    ...(c.tipus === "color" || c.tipus === "adhesiu" ? {} : extresV3(c, tRel, format)),
  };
  if (geo.fonsDifuminat) capa.fonsDifuminat = geo.fonsDifuminat;
  if (geo.fonsColor) capa.fonsColor = geo.fonsColor;
  if (!principal && (c.tipus === "video" || c.tipus === "imatge" || c.tipus === "adhesiu" || c.tipus === "sequencia" || c.tipus === "multicam")) aplicaEstat(capa, estatAnimacio(c, tRel, dur), W, H);
  return capa;
}

/** v3: fusió (B6) i vora (C14, px de sortida, animable) d'una capa */
function extresV3(c: { fusio?: ModeFusio; vora?: Vora | null; keyframes?: Keyframes }, tRel: number, format: FormatClip): Pick<CapaVisual, "fusio" | "vora"> {
  const out: Pick<CapaVisual, "fusio" | "vora"> = {};
  if (c.fusio && c.fusio !== "normal") out.fusio = c.fusio;
  if (c.vora) {
    const k = escalaFormat(format);
    out.vora = { color: c.vora.color, gruix: valorAnimat(c.keyframes, "vora:gruix", tRel, c.vora.gruix) * k, radi: valorAnimat(c.keyframes, "vora:radi", tRel, c.vora.radi) * k };
  }
  return out;
}

// ─── Escena ───────────────────────────────────────────────────────────────────

function avaluaPrincipal(e: Edicio, pista: PistaVideo, z: number, t: number, format: FormatClip, recursos: Map<string, RecursMeta>): Principal {
  if (!pistaVisible(e, pista)) return { tipus: "buit" };
  const clips = pista.clips;
  const i = clips.findIndex((c) => clipActiu(c, t));
  if (i < 0) return { tipus: "buit" };
  const a = clips[i];
  const b = clips[i + 1];
  const tr = b ? e.transicions.find((x) => x.clipA === a.id && x.clipB === b.id) : undefined;
  const capaA = capaDeClip(a, pista.id, z, t, format, recursos, true);
  if (tr && b && t >= b.inici && tr.durada > 0) {
    const capaB = capaDeClip(b, pista.id, z, t, format, recursos, true);
    if (capaA && capaB) {
      const progres = Math.min(1, Math.max(0, (t - b.inici) / tr.durada));
      return { tipus: "transicio", a: capaA, b: capaB, transicio: tr.tipus, progres, ...(tr.params ? { params: tr.params } : {}) };
    }
  }
  return capaA ? { tipus: "simple", capa: capaA } : { tipus: "buit" };
}

function subtitolA(e: Edicio, t: number): Escena["subtitol"] {
  if (!e.subtitols.activat) return null;
  const linies = liniesALaLiniaDeTemps(e);
  // Darrera línia amb inici ≤ t (cerca binària) i, cap enrere, la primera que encara no ha acabat
  let lo = 0;
  let hi = linies.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (linies[mid].inici <= t) {
      idx = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  for (let i = idx; i >= 0 && i > idx - 12; i--) {
    const l = linies[i];
    if (t >= l.inici && t < l.fi) return { linia: l, paraulaActiva: paraulaActiva({ ...l, paraules: l.paraules }, t) };
  }
  return null;
}

/** Què es veu a l'instant t (segons de la línia de temps) en un format. */
export function avaluaEscena(e: Edicio, t: number, format: FormatClip, recursos: Map<string, RecursMeta>, opcions: OpcionsEscena = {}): Escena {
  const { w: W, h: H } = FORMATS[format];
  const principalPista = pistaPrincipal(e);
  let principal: Principal = { tipus: "buit" };
  const superposicions: CapaVisual[] = [];
  const grafics: Escena["grafics"] = [];

  e.pistes.forEach((pista, z) => {
    if (pista.tipus === "audio" || (pista !== principalPista && !pistaVisible(e, pista))) return;
    if (pista === principalPista) {
      principal = avaluaPrincipal(e, pista, z, t, format, recursos);
      return;
    }
    for (const c of pista.clips as Clip[]) {
      if (!clipActiu(c, t)) continue;
      if (c.tipus === "text" || c.tipus === "retol") {
        grafics.push({ clip: c, estat: estatGrafic(c, t, format) });
      } else if (c.tipus !== "audio") {
        const capa = capaDeClip(c as ClipVisual | ClipAdhesiu | ClipCapa, pista.id, z, t, format, recursos, false);
        if (capa) superposicions.push(capa);
      }
    }
  });
  superposicions.sort((a, b) => a.z - b.z);

  let logo: CapaVisual | null = null;
  const marca = opcions.marca;
  if (e.marca.logo && marca?.logoRecursId) {
    const r = recursos.get(marca.logoRecursId);
    if (r && r.amplada && r.alcada) {
      const pos = posicioLogo(e, marca, format);
      const geo = geometriaCapa(r.amplada, r.alcada, format, { tipus: "costat", costat: LOGO_MIDA_BASE * escalaFormat(format) });
      logo = {
        clipId: "logo",
        pistaId: "marca",
        z: e.pistes.length,
        font: { tipus: "imatge", recursId: r.id },
        origen: geo.origen,
        desti: { cx: pos.x * W, cy: pos.y * H, w: geo.w * pos.escala, h: geo.h * pos.escala, rotacio: 0 },
        opacitat: marca.logoOpacitat,
        mirallH: false,
        mirallV: false,
        efectes: [],
        mascares: [],
      };
    }
  }

  const durada = duradaProjecte(e);
  return {
    t,
    format,
    w: W,
    h: H,
    fons: e.fons,
    principal,
    superposicions,
    logo,
    grafics,
    subtitol: subtitolA(e, t),
    barra: e.barraProgres.activat ? { progres: durada > 0 ? Math.min(1, Math.max(0, t / durada)) : 0 } : null,
  };
}

/** Estat (posició relativa, escala, opacitat, animació) d'un text o rètol a t. */
export function estatGrafic(c: ClipText | ClipRetol, t: number, format: FormatClip): EstatGrafic {
  const tRel = t - c.inici;
  if (c.tipus === "retol") {
    return { ...ESTAT_NEUTRE, opacitat: Math.min(1, Math.max(0, valorAnimat(c.keyframes, "opacitat", tRel, 1))) };
  }
  const anim = estatAnimacio(c, tRel, c.durada);
  const tv = transformAvaluada(c, format, tRel);
  const pf = c.transformPerFormat?.[format] ?? {};
  const out: EstatGrafic = {
    opacitat: tv.opacitat * anim.opacitat,
    escala: tv.escala * anim.escala,
    dx: tv.x - (pf.x ?? c.transform.x) + anim.dx,
    dy: tv.y - (pf.y ?? c.transform.y) + anim.dy,
    rotacio: tv.rotacio + anim.rotacio,
    revela: anim.revela,
  };
  if (anim.difuminat) out.difuminat = anim.difuminat;
  return out;
}

// ─── Àudio ────────────────────────────────────────────────────────────────────

export interface EscenaAudio {
  clipId: string;
  recursId: string;
  tRecurs: number;
  guanyLineal: number;
  velocitat: number;
  rol: "veu" | "musica" | "efectes";
}

/**
 * Fonts d'àudio que sonen a l'instant t, amb el guany lineal final: volum del
 * clip (fotogrames clau «volum») + bus de la pista + ducking (bus de música) en
 * dB, × foses d'entrada/sortida (lineals, com afade) × encadenat de la
 * transició de la principal (acrossfade lineal, o tall a la meitat).
 */
export function avaluaAudio(e: Edicio, t: number, recursos: Map<string, RecursMeta>): EscenaAudio[] {
  const out: EscenaAudio[] = [];
  const principal = pistaPrincipal(e);
  let corba: ReturnType<typeof corbaDucking> | null = null;
  for (const pista of e.pistes) {
    if (pista.tipus === "grafics" || !pistaAudible(e, pista)) continue;
    const clips = pista.clips as Clip[];
    clips.forEach((c, i) => {
      if ((c.tipus !== "video" && c.tipus !== "audio") || !c.recursId || c.audio.silenciat || !clipActiu(c, t)) return;
      const tRel = t - c.inici;
      const dur = duradaClip(c);
      const rol = pista.tipus === "audio" ? pista.rol : c.audio.rol;
      let db = valorAnimat(c.keyframes, "volum", tRel, c.audio.volum) + (pista.tipus === "audio" ? pista.volum : 0);
      if (rol === "musica" && e.ducking.activat) {
        corba ??= corbaDucking(e, recursos);
        db += avaluaCorba(corba, t);
      }
      let factor = 1;
      if (c.audio.fosaEntrada > 0) factor *= Math.min(1, Math.max(0, tRel / c.audio.fosaEntrada));
      if (c.audio.fosaSortida > 0) factor *= Math.min(1, Math.max(0, (dur - tRel) / c.audio.fosaSortida));
      if (pista === principal) {
        const seg = clips[i + 1];
        const ant = clips[i - 1];
        const trSortida = seg ? e.transicions.find((x) => x.clipA === c.id && x.clipB === seg.id) : undefined;
        const trEntrada = ant ? e.transicions.find((x) => x.clipA === ant.id && x.clipB === c.id) : undefined;
        if (trSortida && seg && t >= seg.inici && trSortida.durada > 0) {
          const p = Math.min(1, (t - seg.inici) / trSortida.durada);
          factor *= defTransicio(trSortida.tipus)?.audio === "tall" ? (p < 0.5 ? 1 : 0) : 1 - p;
        }
        if (trEntrada && trEntrada.durada > 0 && tRel < trEntrada.durada) {
          const p = Math.max(0, tRel / trEntrada.durada);
          factor *= defTransicio(trEntrada.tipus)?.audio === "tall" ? (p < 0.5 ? 0 : 1) : p;
        }
        if (factor === 0 && (trSortida || trEntrada)) return;
      }
      out.push({ clipId: c.id, recursId: c.recursId, tRecurs: tRecursDe(c, t), guanyLineal: dbALineal(db) * factor, velocitat: c.velocitat, rol });
    });
  }
  return out;
}
