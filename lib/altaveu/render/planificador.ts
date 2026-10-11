/**
 * Altaveu v2 — planificador del render (docs/altaveu/v2-pla.md §9.2). PUR.
 *
 *   EdicioV2 + format + RecursMeta  →  GrafRender
 *
 * Decideix QUÈ es renderitza (entrades d'ffmpeg, segments de la pista
 * principal i transicions, capes de superposició, logo, parts d'àudio, ASS) i
 * amb quina geometria. No avalua fotograma a fotograma: fa servir les mateixes
 * primitives que la previsualització (`geometriaCapa`, `capaDeClip`,
 * `avaluaKeyframes`, `estatAnimacio`, `corbaDucking`) i `filtres.ts` en genera
 * expressions d'ffmpeg equivalents.
 *
 * Temps: cada cadena de clip té el seu temps local τ (0 = primer fotograma del
 * clip que surt al render). τ + `skip` = temps relatiu a l'inici del clip
 * (tRel). La sortida comença a `T0` de la línia de temps (0 sense finestra).
 */

import { ENQUADRE_DEFECTE, FORMATS, escalaFormat, type FormatClip, type Rect } from "../base";
import { EFECTES, TRANSICIONS, type TransicioId } from "../cataleg";
import { normalitzaEdicio, pistaPrincipal, recursDeClip, transformDefecte, audioDeClipDefecte, type ClipAdhesiu, type ClipAudio, type ClipVideo, type ClipVisual, type EdicioV2, type MarcaV2, type Pista, type PistaAudio, type PistaVideo } from "../edicio";
import { ADHESIU_EMOJI_PX, COLOR_RANURA, LOGO_MIDA_BASE, geometriaCapa, type RecursMeta } from "../escena";
import { ADHESIU_MIDA_BASE } from "../cataleg";
import { clipActiu, duradaClip, duradaProjecte, fiClip, pistaAudible } from "../temps";
import { generarAssV2, teGraficsAss } from "./ass";

// ─── Límits (§9.4, configurables per entorn) ──────────────────────────────────

function numEnv(nom: string, def: number, min: number, max: number): number {
  const raw = typeof process !== "undefined" ? process.env?.[nom] : undefined;
  const v = Number(raw ?? "");
  return raw?.trim() && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
}

export interface LimitsRender {
  duradaMax: number;
  capesSimultanies: number;
  entrades: number;
  /** Σ(cost dels efectes actius × segons) */
  cost: number;
}

export function limitsRender(): LimitsRender {
  return {
    duradaMax: numEnv("ALTAVEU_MAX_DURADA", 600, 10, 3600),
    capesSimultanies: Math.round(numEnv("ALTAVEU_MAX_CAPES", 6, 2, 20)),
    entrades: Math.round(numEnv("ALTAVEU_MAX_ENTRADES", 40, 4, 200)),
    cost: numEnv("ALTAVEU_MAX_COST", 6000, 100, 1_000_000),
  };
}

/** Error de planificació amb missatge per a l'usuari. */
export class ErrorRender extends Error {
  constructor(
    message: string,
    readonly codi: "DURADA" | "CAPES" | "ENTRADES" | "COST" | "RECURS" | "BUIT" = "RECURS",
  ) {
    super(message);
  }
}

// ─── Entorn i opcions ─────────────────────────────────────────────────────────

export interface EntornRender {
  /** Camí absolut del fitxer d'un recurs (mezzanine, àudio o imatge), o null si no hi és */
  fitxer: (recursId: string) => string | null;
  /** El recurs de vídeo té pista d'àudio (per defecte sí: el mezzanine sempre en té) */
  teAudio?: (recursId: string) => boolean;
  /** Camí absolut del PNG d'un adhesiu emoji (public/altaveu/adhesius/<codi>.png), o null */
  fitxerAdhesiu: (emoji: string) => string | null;
  /** Directori absolut de les LUTs (public/altaveu/luts) */
  lutsDir: string;
  /** Directori de les fonts per a libass (public/fonts/altaveu) */
  fontsDir: string | null;
  /** Directori temporal on es desaran els fitxers auxiliars (ASS, sendcmd, ffmetadata) */
  dirTmp: string;
}

export interface OpcionsPla {
  format: FormatClip;
  /** Escala de la sortida respecte de FORMATS (previsualització 360p: 1/3). Per defecte 1. */
  escala?: number;
  /** Marca del projecte (logo, intro i outro segons `edicio.marca`) */
  marca?: MarcaV2 | null;
  /** Només una finestra de la línia de temps (fotograma de comprovació) */
  finestra?: { de: number; a: number } | null;
  /** Sense àudio (fotograma) */
  senseAudio?: boolean;
  /** Títol per a l'ASS */
  titol?: string;
}

// ─── Tipus del graf ───────────────────────────────────────────────────────────

export interface EntradaFfmpeg {
  /** Arguments d'entrada (`-ss … -t … -i camí`) */
  args: string[];
  cami: string;
}

export type FontCapa =
  | { tipus: "video"; entrada: number; velocitat: number }
  | { tipus: "imatge"; entrada: number }
  | { tipus: "fotograma"; entrada: number }
  | { tipus: "color"; color: string; color2?: string | null };

export interface GeoCapa {
  /** Retall de la font (px de la font) */
  origen: Rect;
  /** Mida base al quadre de sortida (px de referència) abans de l'escala de la transformació */
  w: number;
  h: number;
  fonsDifuminat?: { rect: Rect };
  fonsColor?: string;
}

/** Capa visual d'un clip (pista principal, superposició, adhesiu o logo). */
export interface CapaPla {
  id: string;
  /** null = logo de la marca */
  clip: ClipVisual | ClipAdhesiu | null;
  pistaId: string;
  z: number;
  principal: boolean;
  font: FontCapa;
  /** Mida de la font (px) */
  sw: number;
  sh: number;
  geo: GeoCapa;
  /** Inici i durada del clip sencer a la línia de temps */
  inici: number;
  durada: number;
  /** Segons del principi del clip que no surten (finestra) */
  skip: number;
  /** Inici (temps de sortida) i durada de la part que surt */
  sortidaInici: number;
  sortidaDurada: number;
  /** Logo: posició, escala i opacitat fixes */
  logo?: { x: number; y: number; escala: number; opacitat: number };
}

export interface SegmentPrincipal {
  capa: CapaPla | null;
  /** Durada a la sortida (segment buit = color de fons) */
  durada: number;
  /** Transició amb el segment anterior */
  transicio?: { tipus: TransicioId; durada: number; offset: number };
}

export interface PartAudio {
  id: string;
  entrada: number;
  clip: ClipVideo | ClipAudio;
  pista: Pista;
  rol: "veu" | "musica" | "efectes";
  principal: boolean;
  inici: number;
  durada: number;
  skip: number;
  sortidaInici: number;
  sortidaDurada: number;
  velocitat: number;
}

export interface GrafRender {
  format: FormatClip;
  /** Mida de sortida (px) i de referència */
  W: number;
  H: number;
  Wref: number;
  Href: number;
  /** Escala de sortida (W / Wref) */
  k: number;
  fps: number;
  /** Edició efectiva (amb intro/outro de la marca) */
  edicio: EdicioV2;
  recursos: Map<string, RecursMeta>;
  /** Primer instant de la línia de temps que es renderitza i durada renderitzada */
  T0: number;
  durada: number;
  /** Retall final (finestra): [de, a) de la línia de temps */
  finestra: { de: number; a: number } | null;
  entrades: EntradaFfmpeg[];
  principal: SegmentPrincipal[];
  /** Superposicions (ordenades per z), adhesius i, al final, el logo */
  capes: CapaPla[];
  audio: PartAudio[];
  ass: string | null;
  /** Cost (Σ cost dels efectes × segons) */
  cost: number;
}

// ─── Marca: intro i outro ─────────────────────────────────────────────────────

/**
 * Edició efectiva amb la intro i l'outro de la marca (si `edicio.marca` ho
 * demana i el recurs existeix): la intro s'insereix al principi de la pista
 * principal (i tota la resta es desplaça la seva durada) i l'outro, al final.
 * Pur: la previsualització (C) ha de fer servir aquesta mateixa funció.
 */
export function aplicaMarcaEdicio(entrada: EdicioV2, marca: MarcaV2 | null | undefined, recursos: Map<string, RecursMeta>): EdicioV2 {
  const intro = entrada.marca.intro && marca?.introRecursId ? recursos.get(marca.introRecursId) : undefined;
  const outro = entrada.marca.outro && marca?.outroRecursId ? recursos.get(marca.outroRecursId) : undefined;
  const valid = (r: RecursMeta | undefined) => !!r && r.tipus === "VIDEO" && !!r.durada && r.durada > 0.05;
  if (!valid(intro) && !valid(outro)) return entrada;
  const e = JSON.parse(JSON.stringify(entrada)) as EdicioV2;
  const principal = pistaPrincipal(e);
  if (!principal) return entrada;
  const clipMarca = (r: RecursMeta, id: string): ClipVideo => ({
    id,
    tipus: "video",
    inici: 0,
    nom: id === "marca-intro" ? "Intro" : "Outro",
    recursId: r.id,
    entrada: r.fitxerOffset,
    sortida: Math.round((r.fitxerOffset + (r.durada ?? 0)) * 1000) / 1000,
    velocitat: 1,
    transform: transformDefecte(),
    encaix: { [e.formatPrincipal]: { ...ENQUADRE_DEFECTE } },
    efectes: [],
    mascares: [],
    audio: { ...audioDeClipDefecte("efectes"), fosaEntrada: 0, fosaSortida: 0 },
  });
  if (valid(intro)) {
    const c = clipMarca(intro!, "marca-intro");
    const d = duradaClip(c);
    for (const p of e.pistes) {
      if (p === principal) continue;
      for (const x of p.clips) x.inici = Math.round((x.inici + d) * 1000) / 1000;
    }
    for (const l of e.subtitols.linies) {
      if (l.clipId) continue;
      l.inici += d;
      l.fi += d;
      l.paraules = l.paraules?.map((w) => ({ ...w, inici: w.inici + d, fi: w.fi + d }));
    }
    e.marcadors = e.marcadors.map((m) => ({ ...m, t: m.t + d }));
    if (e.ducking.ajustos) e.ducking.ajustos = e.ducking.ajustos.map((a) => ({ ...a, t: a.t + d }));
    principal.clips.unshift(c);
  }
  if (valid(outro)) principal.clips.push(clipMarca(outro!, "marca-outro"));
  return normalitzaEdicio(e);
}

// ─── Geometria ────────────────────────────────────────────────────────────────

/** Geometria base d'un clip (la mateixa elecció de mode que `capaDeClip` a escena.ts). */
export function geoDeClip(c: ClipVisual | ClipAdhesiu, format: FormatClip, sw: number, sh: number, principal: boolean): GeoCapa {
  const { w: W, h: H } = FORMATS[format];
  if (c.tipus === "color") return { origen: { x: 0, y: 0, w: W, h: H }, w: W, h: H };
  if (c.tipus === "adhesiu") return geometriaCapa(sw, sh, format, { tipus: "costat", costat: ADHESIU_MIDA_BASE * escalaFormat(format) }, c.transform.retall);
  const ajust = c.tipus === "fotograma" ? undefined : c.ajust;
  if (principal && !ajust) return geometriaCapa(sw, sh, format, { tipus: "encaix", encaix: c.encaix?.[format] ?? ENQUADRE_DEFECTE }, c.transform.retall);
  return geometriaCapa(sw, sh, format, { tipus: "ajust", ajust: ajust ?? "contenir" }, c.transform.retall);
}

// ─── Planificació ─────────────────────────────────────────────────────────────

function r3(x: number): number {
  return Math.round(x * 1000) / 1000;
}

/** Finestra efectiva: s'amplia perquè no talli cap transició de la pista principal. */
function finestraEfectiva(e: EdicioV2, f: { de: number; a: number }): { T0: number; T1: number } {
  let T0 = f.de;
  let T1 = f.a;
  const p = pistaPrincipal(e);
  if (p) {
    for (let i = 1; i < p.clips.length; i++) {
      const b = p.clips[i];
      const tr = e.transicions.find((x) => x.clipA === p.clips[i - 1].id && x.clipB === b.id);
      if (!tr) continue;
      const a0 = b.inici;
      const a1 = b.inici + tr.durada;
      if (T0 > a0 && T0 < a1) T0 = a0;
      if (T1 > a0 && T1 < a1) T1 = a1;
    }
  }
  return { T0: Math.max(0, T0), T1 };
}

/**
 * Planifica el render d'una edició en un format. Llança ErrorRender si supera
 * els límits (§9.4) o si falta el fitxer d'algun recurs.
 */
export function planificaRender(edicioEntrada: EdicioV2, recursos: Map<string, RecursMeta>, entorn: EntornRender, op: OpcionsPla): GrafRender {
  const limits = limitsRender();
  const format = op.format;
  const { w: Wref, h: Href } = FORMATS[format];
  const k = op.escala && op.escala > 0 && op.escala <= 1 ? op.escala : 1;
  const W = Math.max(2, Math.round((Wref * k) / 2) * 2);
  const H = Math.max(2, Math.round((Href * k) / 2) * 2);
  const e = aplicaMarcaEdicio(edicioEntrada, op.marca, recursos);
  const fps = e.fps || 30;
  const D = duradaProjecte(e);
  if (D <= 0.01) throw new ErrorRender("El projecte és buit: no hi ha res a renderitzar", "BUIT");
  if (D > limits.duradaMax + 1e-6) throw new ErrorRender(`El vídeo fa ${Math.round(D)} s i el màxim és ${limits.duradaMax} s`, "DURADA");

  let T0 = 0;
  let T1 = D;
  let finestra: GrafRender["finestra"] = null;
  if (op.finestra) {
    const de = Math.max(0, Math.min(op.finestra.de, D - 1 / fps));
    const a = Math.min(D, Math.max(op.finestra.a, de + 1 / fps));
    finestra = { de, a };
    ({ T0, T1 } = finestraEfectiva(e, finestra));
  }
  const dins = (inici: number, fi: number) => inici < T1 - 1e-6 && fi > T0 + 1e-6;

  const entrades: EntradaFfmpeg[] = [];
  const nouInput = (args: string[], cami: string) => {
    entrades.push({ args: [...args, "-i", cami], cami });
    return entrades.length - 1;
  };
  const camiDe = (rid: string): string => {
    const c = entorn.fitxer(rid);
    if (!c) throw new ErrorRender(`El fitxer del recurs ${rid} no és disponible (cal preparar-lo o restaurar-lo)`, "RECURS");
    return c;
  };

  /** Capa visual d'un clip dins de la finestra (o null si no es pot dibuixar). */
  const capaDe = (c: ClipVisual | ClipAdhesiu, pista: { id: string }, z: number, principal: boolean): CapaPla | null => {
    const inici = c.inici;
    const durada = duradaClip(c);
    const fi = inici + durada;
    const skip = Math.max(0, T0 - inici);
    const sortidaInici = Math.max(inici, T0) - T0;
    const sortidaDurada = Math.min(fi, T1) - Math.max(inici, T0);
    if (sortidaDurada <= 1e-6) return null;
    const base = { id: c.id, clip: c, pistaId: pista.id, z, principal, inici, durada, skip: r3(skip), sortidaInici: r3(sortidaInici), sortidaDurada: r3(sortidaDurada) };
    const marge = 0.2;
    if (c.tipus === "color") {
      return { ...base, font: { tipus: "color", color: c.color, color2: c.color2 ?? null }, sw: Wref, sh: Href, geo: geoDeClip(c, format, Wref, Href, principal) };
    }
    if (c.tipus === "adhesiu" && !c.recursId) {
      if (!c.emoji) return null;
      const cami = entorn.fitxerAdhesiu(c.emoji);
      if (!cami) return null;
      const idx = nouInput(["-loop", "1", "-framerate", String(fps), "-t", (sortidaDurada + marge).toFixed(3)], cami);
      return { ...base, font: { tipus: "imatge", entrada: idx }, sw: ADHESIU_EMOJI_PX, sh: ADHESIU_EMOJI_PX, geo: geoDeClip(c, format, ADHESIU_EMOJI_PX, ADHESIU_EMOJI_PX, principal) };
    }
    const rid = recursDeClip(c);
    const r = rid ? recursos.get(rid) : undefined;
    if (!rid || !r || !r.amplada || !r.alcada) {
      // Ranura buida o recurs sense metadades: marcador de color (com a l'escena)
      return { ...base, font: { tipus: "color", color: COLOR_RANURA }, sw: Wref, sh: Href, geo: { origen: { x: 0, y: 0, w: Wref, h: Href }, w: Wref, h: Href } };
    }
    const geo = geoDeClip(c, format, r.amplada, r.alcada, principal);
    if (c.tipus === "video") {
      const v = c.velocitat || 1;
      const ss = c.entrada - r.fitxerOffset + skip * v;
      const idx = nouInput(["-ss", Math.max(0, ss).toFixed(3), "-t", (sortidaDurada * v + marge).toFixed(3)], camiDe(rid));
      return { ...base, font: { tipus: "video", entrada: idx, velocitat: v }, sw: r.amplada, sh: r.alcada, geo };
    }
    if (c.tipus === "fotograma") {
      const idx = nouInput(["-ss", Math.max(0, c.tRecurs - r.fitxerOffset).toFixed(3), "-t", "1"], camiDe(rid));
      return { ...base, font: { tipus: "fotograma", entrada: idx }, sw: r.amplada, sh: r.alcada, geo };
    }
    const idx = nouInput(["-loop", "1", "-framerate", String(fps), "-t", (sortidaDurada + marge).toFixed(3)], camiDe(rid));
    return { ...base, font: { tipus: "imatge", entrada: idx }, sw: r.amplada, sh: r.alcada, geo };
  };

  // ── Pista principal ──
  const pp = pistaPrincipal(e);
  const principal: SegmentPrincipal[] = [];
  let finsA = T0;
  if (pp && !pp.oculta) {
    const z = e.pistes.indexOf(pp);
    let anterior: ClipVisual | null = null;
    for (const c of pp.clips) {
      const fi = fiClip(c);
      if (!dins(c.inici, fi)) {
        anterior = c;
        continue;
      }
      const capa = capaDe(c, pp, z, true);
      const tr = anterior ? e.transicions.find((x) => x.clipA === anterior!.id && x.clipB === c.id) : undefined;
      const seg: SegmentPrincipal = { capa, durada: capa ? capa.sortidaDurada : r3(Math.min(fi, T1) - Math.max(c.inici, T0)) };
      if (tr && principal.length && c.inici >= T0 - 1e-6) seg.transicio = { tipus: tr.tipus, durada: tr.durada, offset: r3(c.inici - T0) };
      principal.push(seg);
      finsA = Math.max(finsA, Math.min(fi, T1));
      anterior = c;
    }
  }
  if (T1 - finsA > 1e-3) principal.push({ capa: null, durada: r3(T1 - finsA) });

  // ── Superposicions i adhesius (ordre de pistes = z) ──
  const capes: CapaPla[] = [];
  e.pistes.forEach((pista, z) => {
    if (pista === pp || pista.oculta) return;
    if (pista.tipus === "video") {
      for (const c of pista.clips) if (dins(c.inici, fiClip(c))) {
        const capa = capaDe(c, pista, z, false);
        if (capa) capes.push(capa);
      }
    } else if (pista.tipus === "grafics") {
      for (const c of pista.clips) if (c.tipus === "adhesiu" && dins(c.inici, fiClip(c))) {
        const capa = capaDe(c, pista, z, false);
        if (capa) capes.push(capa);
      }
    }
  });

  // ── Logo ──
  const marca = op.marca;
  if (e.marca.logo && marca?.logoRecursId) {
    const r = recursos.get(marca.logoRecursId);
    const cami = r ? entorn.fitxer(r.id) : null;
    if (r && r.amplada && r.alcada && cami) {
      const pos = marca.logoPosicio[format] ?? { x: 0.88, y: 0.08, escala: 1 };
      const geo = geometriaCapa(r.amplada, r.alcada, format, { tipus: "costat", costat: LOGO_MIDA_BASE * escalaFormat(format) });
      const durSortida = r3(T1 - T0);
      const idx = nouInput(["-loop", "1", "-framerate", String(fps), "-t", (durSortida + 0.2).toFixed(3)], cami);
      capes.push({
        id: "logo",
        clip: null,
        pistaId: "marca",
        z: e.pistes.length,
        principal: false,
        font: { tipus: "imatge", entrada: idx },
        sw: r.amplada,
        sh: r.alcada,
        geo,
        inici: 0,
        durada: D,
        skip: r3(T0),
        sortidaInici: 0,
        sortidaDurada: durSortida,
        logo: { x: pos.x, y: pos.y, escala: pos.escala, opacitat: marca.logoOpacitat },
      });
    }
  }

  // ── Capes simultànies ──
  const mostres = new Set<number>([T0]);
  for (const c of capes) mostres.add(c.sortidaInici + T0);
  let maxCapes = 0;
  for (const t of Array.from(mostres)) {
    const n = capes.filter((c) => c.sortidaInici + T0 <= t + 1e-6 && t < c.sortidaInici + T0 + c.sortidaDurada - 1e-6).length + 1;
    maxCapes = Math.max(maxCapes, n);
  }
  if (maxCapes > limits.capesSimultanies) throw new ErrorRender(`Hi ha ${maxCapes} capes visuals alhora i el màxim és ${limits.capesSimultanies}`, "CAPES");

  // ── Àudio ──
  const audio: PartAudio[] = [];
  if (!op.senseAudio) {
    for (const pista of e.pistes) {
      if (pista.tipus === "grafics" || !pistaAudible(e, pista)) continue;
      for (const c of pista.clips) {
        if (c.tipus !== "video" && c.tipus !== "audio") continue;
        if (!c.recursId || c.audio.silenciat) continue;
        const r = recursos.get(c.recursId);
        if (!r) continue;
        if (c.tipus === "video" && entorn.teAudio && !entorn.teAudio(c.recursId)) continue;
        const durada = duradaClip(c);
        if (!dins(c.inici, c.inici + durada)) continue;
        const skip = Math.max(0, T0 - c.inici);
        const sortidaDurada = Math.min(c.inici + durada, T1) - Math.max(c.inici, T0);
        if (sortidaDurada <= 1e-3) continue;
        const v = c.velocitat || 1;
        const ss = c.entrada - r.fitxerOffset + skip * v;
        // El vídeo de la mateixa capa ja té una entrada: es reaprofita
        const capa = capes.find((x) => x.id === c.id) ?? principal.find((s) => s.capa?.id === c.id)?.capa;
        const entrada = capa && capa.font.tipus === "video" ? capa.font.entrada : nouInput(["-ss", Math.max(0, ss).toFixed(3), "-t", (sortidaDurada * v + 0.2).toFixed(3)], camiDe(c.recursId));
        audio.push({
          id: c.id,
          entrada,
          clip: c,
          pista,
          rol: pista.tipus === "audio" ? (pista as PistaAudio).rol : c.audio.rol,
          principal: pista === pp,
          inici: c.inici,
          durada,
          skip: r3(skip),
          sortidaInici: r3(Math.max(c.inici, T0) - T0),
          sortidaDurada: r3(sortidaDurada),
          velocitat: v,
        });
      }
    }
  }

  if (entrades.length > limits.entrades) throw new ErrorRender(`El render necessita ${entrades.length} fonts i el màxim és ${limits.entrades}`, "ENTRADES");

  // ── Cost ──
  let cost = 0;
  for (const c of [...principal.map((s) => s.capa), ...capes]) {
    if (!c?.clip || !("efectes" in c.clip)) continue;
    const efs = (c.clip.efectes ?? []).filter((x) => x.actiu && EFECTES[x.efecte]);
    cost += efs.reduce((s, x) => s + EFECTES[x.efecte].cost, 0) * c.sortidaDurada;
    if ("mascares" in c.clip) cost += c.clip.mascares.length * 3 * c.sortidaDurada;
  }
  if (cost > limits.cost) throw new ErrorRender(`Els efectes són massa costosos per a aquesta durada (${Math.round(cost)} de ${limits.cost}): treu-ne algun o escurça el vídeo`, "COST");

  return {
    format,
    W,
    H,
    Wref,
    Href,
    k: W / Wref,
    fps,
    edicio: e,
    recursos,
    T0: r3(T0),
    durada: r3(T1 - T0),
    finestra,
    entrades,
    principal,
    capes,
    audio,
    ass: teGraficsAss(e) ? generarAssV2(e, format, { titol: op.titol }) : null,
    cost: Math.round(cost),
  };
}

/** Transicions de la pista principal que comencen dins de la sortida (per als tests i la UI). */
export function transicionsPrincipal(g: GrafRender): Array<{ tipus: TransicioId; durada: number; offset: number; audio: "acrossfade" | "tall" }> {
  return g.principal.filter((s) => s.transicio).map((s) => ({ ...s.transicio!, audio: TRANSICIONS[s.transicio!.tipus].audio }));
}

/** Clips actius a l'instant t (útil per a diagnòstics). */
export function clipsActius(e: EdicioV2, t: number): string[] {
  return e.pistes.flatMap((p) => (p.clips as Array<ClipVisual | ClipAudio | ClipAdhesiu>).filter((c) => clipActiu(c as never, t)).map((c) => c.id));
}

export type { PistaVideo };
