/**
 * Altaveu v2 — accions d'edició (reducers purs sobre EdicioV2).
 *
 * Cada acció rep una edició i en retorna una de NOVA i normalitzada
 * (`normalitzaEdicio`), o la mateixa referència si no hi ha res a fer (així
 * l'historial de l'editor pot ignorar els no-canvis). No muten mai l'entrada.
 *
 * Model (docs/altaveu/v2-pla.md §5.1, §11.1):
 *   - Pista principal magnètica: els `inici` es deriven; inserir, eliminar o
 *     retallar fa sempre ripple.
 *   - Pistes lliures: posicions explícites, sense solapaments dins la pista.
 *     Si un clip cauria sobre un altre, va a la pista compatible més propera
 *     que estigui lliure (o se'n crea una), com a CapCut.
 *   - Fotogrames clau relatius a l'inici del clip.
 *
 * Paquet C. Testos: __tests__/altaveu-accions-edicio.test.ts
 */

import { arrodoneix, nouId, type FormatClip } from "./base";
import { DISPOSICIONS, EFECTES, TRANSICIONS, paramsAmbDefectes, transformPerCaixa, type DisposicioId, type EfecteId, type TransicioId } from "./cataleg";
import {
  LIMITS_EDICIO,
  audioDeClipDefecte,
  normalitzaEdicio,
  pistaPrincipal,
  transformDefecte,
  trobaClip,
  type Clip,
  type ClipAudio,
  type ClipGrafic,
  type ClipImatge,
  type ClipVideo,
  type ClipVisual,
  type EdicioV2,
  type EfecteAplicat,
  type Interpolacio,
  type Keyframe,
  type Marcador,
  type Pista,
  type PistaAudio,
  type PistaGrafics,
  type PistaVideo,
  type ValorParam,
} from "./edicio";
import { avaluaKeyframes, duradaClip, fiClip } from "./temps";

// ─── Constants i utilitats ────────────────────────────────────────────────────

/** Durada mínima d'un clip a la línia de temps (s) */
export const DURADA_MIN_CLIP = 0.1;
/** Tolerància per considerar dos temps iguals (s) */
const EPS = 1e-3;

const r3 = (t: number) => arrodoneix(t, 3);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function clona<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** Interval disponible d'un recurs en temps del recurs (null = sense límit conegut). */
export type LimitsRecurs = { inici: number; fi: number };
export type LimitsDe = (recursId: string) => LimitsRecurs | null;
const senseLimits: LimitsDe = () => null;

export type TipusPista = Pista["tipus"];

/** Tipus de pista que accepta cada tipus de clip */
export function pistaPerClip(c: Pick<Clip, "tipus">): TipusPista {
  switch (c.tipus) {
    case "video":
    case "imatge":
    case "fotograma":
    case "color":
      return "video";
    case "audio":
      return "audio";
    default:
      return "grafics";
  }
}

export function esCompatible(p: Pista, c: Pick<Clip, "tipus">): boolean {
  return p.tipus === pistaPerClip(c);
}

function clipsDe(p: Pista): Clip[] {
  return p.clips as Clip[];
}

function setClips(p: Pista, clips: Clip[]): void {
  (p as { clips: Clip[] }).clips = clips;
}

function trobaPista(e: EdicioV2, id: string): Pista | null {
  return e.pistes.find((p) => p.id === id) ?? null;
}

function esMedia(c: Clip): c is ClipVideo | ClipAudio {
  return c.tipus === "video" || c.tipus === "audio";
}

/** Canvia la durada d'un clip a la línia de temps (mitjans: mou la sortida). */
function posaDurada(c: Clip, d: number): void {
  if (esMedia(c)) c.sortida = r3(c.entrada + d * (c.velocitat || 1));
  else c.durada = r3(d);
}

/** Clips del mateix grup (enllaçats), inclòs el mateix. */
function delGrup(e: EdicioV2, c: Clip): Clip[] {
  if (!c.grupId) return [c];
  const out: Clip[] = [];
  for (const p of e.pistes) for (const x of clipsDe(p)) if (x.grupId === c.grupId) out.push(x);
  return out;
}

function pistaDeClip(e: EdicioV2, id: string): Pista | null {
  for (const p of e.pistes) if (clipsDe(p).some((c) => c.id === id)) return p;
  return null;
}

/** Comptadors de pistes per tipus (límits de LIMITS_EDICIO) */
function potAfegirPista(e: EdicioV2, tipus: TipusPista): boolean {
  const n = e.pistes.filter((p) => p.tipus === tipus).length;
  if (tipus === "video") return n < LIMITS_EDICIO.pistesVideo;
  if (tipus === "audio") return n < LIMITS_EDICIO.pistesAudio;
  return n < LIMITS_EDICIO.pistesGrafics;
}

const NOMS_ROL: Record<PistaAudio["rol"], string> = { veu: "Veu", musica: "Música", efectes: "Efectes" };

function novaPista(e: EdicioV2, tipus: TipusPista, opcions: { rol?: PistaAudio["rol"]; nom?: string } = {}): Pista {
  if (tipus === "video") {
    const n = e.pistes.filter((p) => p.tipus === "video").length;
    return { id: nouId("p"), nom: opcions.nom ?? `Superposició ${n}`, tipus: "video", principal: false, clips: [] } satisfies PistaVideo;
  }
  if (tipus === "audio") {
    const rol = opcions.rol ?? "efectes";
    return { id: nouId("p"), nom: opcions.nom ?? NOMS_ROL[rol], tipus: "audio", rol, volum: 0, clips: [] } satisfies PistaAudio;
  }
  return { id: nouId("p"), nom: opcions.nom ?? "Text", tipus: "grafics", clips: [] } satisfies PistaGrafics;
}

/**
 * Insereix una pista nova (mutant `e`) a sobre de `despresDe` (o de l'última
 * del mateix tipus). Ordre de capes: vídeo → gràfics; l'àudio va al final.
 */
function inserirPista(e: EdicioV2, p: Pista, despresDe?: string | null): void {
  let idx = -1;
  if (despresDe) idx = e.pistes.findIndex((x) => x.id === despresDe);
  if (idx < 0) {
    for (let i = e.pistes.length - 1; i >= 0; i--) if (e.pistes[i].tipus === p.tipus) {
      idx = i;
      break;
    }
  }
  if (idx < 0) {
    if (p.tipus === "audio") idx = e.pistes.length - 1;
    else if (p.tipus === "video") idx = -1;
    else idx = e.pistes.reduce((acc, x, i) => (x.tipus === "video" ? i : acc), -1);
  }
  e.pistes.splice(idx + 1, 0, p);
}

/** Afegeix una pista buida. Retorna l'edició i l'id (null si s'ha arribat al límit). */
export function afegeixPista(e0: EdicioV2, tipus: TipusPista, opcions: { rol?: PistaAudio["rol"]; nom?: string; despresDe?: string | null } = {}): { e: EdicioV2; pistaId: string | null } {
  if (!potAfegirPista(e0, tipus)) return { e: e0, pistaId: null };
  const e = clona(e0);
  const p = novaPista(e, tipus, opcions);
  inserirPista(e, p, opcions.despresDe);
  return { e: normalitzaEdicio(e), pistaId: p.id };
}

export function eliminaPista(e0: EdicioV2, pistaId: string): EdicioV2 {
  const p = trobaPista(e0, pistaId);
  if (!p || (p.tipus === "video" && p.principal)) return e0;
  const e = clona(e0);
  e.pistes = e.pistes.filter((x) => x.id !== pistaId);
  return normalitzaEdicio(e);
}

export function actualitzaPista(e0: EdicioV2, pistaId: string, fn: (p: Pista) => void): EdicioV2 {
  if (!trobaPista(e0, pistaId)) return e0;
  const e = clona(e0);
  fn(trobaPista(e, pistaId)!);
  return normalitzaEdicio(e);
}

/** Interval [a, b) lliure a la pista (excloent els clips indicats) */
function lliure(p: Pista, a: number, b: number, excloure: Set<string>): boolean {
  return !clipsDe(p).some((c) => !excloure.has(c.id) && c.inici < b - EPS && fiClip(c) > a + EPS);
}

/**
 * Pista on col·locar un clip [a, b) a partir de la preferida: la mateixa si és
 * lliure; si no, la compatible lliure més propera per sobre; si no, una de nova
 * just a sobre de la preferida (o null si s'ha arribat al límit de pistes).
 */
function pistaPerCollocar(e: EdicioV2, preferida: Pista, a: number, b: number, excloure: Set<string>): Pista | null {
  if (!(preferida.tipus === "video" && preferida.principal) && lliure(preferida, a, b, excloure)) return preferida;
  const idx = e.pistes.indexOf(preferida);
  for (let i = idx + 1; i < e.pistes.length; i++) {
    const p = e.pistes[i];
    if (p.tipus === preferida.tipus && !(p.tipus === "video" && p.principal) && !p.bloquejada && lliure(p, a, b, excloure)) return p;
  }
  if (!potAfegirPista(e, preferida.tipus)) return null;
  const p = novaPista(e, preferida.tipus, preferida.tipus === "audio" ? { rol: preferida.rol } : {});
  inserirPista(e, p, preferida.id);
  return p;
}

/** Índex de la pista principal on s'insereix un clip deixat a t (punt de tall més proper). */
export function indexInsercio(principal: PistaVideo, t: number, excloure?: string): number {
  const clips = principal.clips.filter((c) => c.id !== excloure);
  let millor = clips.length;
  let dist = Infinity;
  let cursor = 0;
  for (let i = 0; i <= clips.length; i++) {
    const tall = i === 0 ? 0 : cursor;
    const d = Math.abs(t - tall);
    if (d < dist) {
      dist = d;
      millor = i;
    }
    if (i < clips.length) cursor += duradaClip(clips[i]);
  }
  return millor;
}

// ─── Clips nous a partir d'un recurs ──────────────────────────────────────────

export interface RecursPerClip {
  id: string;
  tipus: "VIDEO" | "AUDIO" | "IMATGE";
  durada: number | null;
  origenInici: number | null;
  origenFi: number | null;
  fitxerOffset: number;
  nom?: string;
}

/** Clip nou d'un recurs (temps del recurs: `entrada/sortida` opcionals). */
export function clipDeRecurs(
  r: RecursPerClip,
  opcions: { principal: boolean; entrada?: number; sortida?: number; rolAudio?: ClipAudio["audio"]["rol"]; nom?: string } = { principal: true },
): ClipVisual | ClipAudio {
  const ini = r.origenInici ?? r.fitxerOffset;
  const fi = r.origenFi ?? ini + (r.durada ?? 10);
  const entrada = r3(clamp(opcions.entrada ?? ini, ini, fi));
  const sortida = r3(clamp(opcions.sortida ?? fi, entrada + DURADA_MIN_CLIP, Math.max(fi, entrada + DURADA_MIN_CLIP)));
  const nom = opcions.nom ?? r.nom;
  if (r.tipus === "IMATGE") {
    const c: ClipImatge = {
      id: nouId("c"),
      tipus: "imatge",
      inici: 0,
      recursId: r.id,
      durada: 4,
      transform: transformDefecte(),
      efectes: [],
      mascares: [],
      ...(nom ? { nom } : {}),
    };
    if (opcions.principal) c.kenBurns = { de: { x: 0.5, y: 0.5, escala: 1 }, a: { x: 0.5, y: 0.5, escala: 1.08 }, interp: "suau" };
    else {
      c.ajust = "contenir";
      c.transform.escala = 0.6;
    }
    return c;
  }
  if (r.tipus === "AUDIO") {
    const rol = opcions.rolAudio ?? "musica";
    return { id: nouId("c"), tipus: "audio", inici: 0, recursId: r.id, entrada, sortida, velocitat: 1, audio: audioDeClipDefecte(rol), ...(nom ? { nom } : {}) };
  }
  const v: ClipVideo = {
    id: nouId("c"),
    tipus: "video",
    inici: 0,
    recursId: r.id,
    entrada,
    sortida,
    velocitat: 1,
    transform: transformDefecte(),
    efectes: [],
    mascares: [],
    audio: audioDeClipDefecte("veu"),
    ...(nom ? { nom } : {}),
  };
  if (!opcions.principal) {
    v.ajust = "contenir";
    v.transform.escala = 0.5;
  }
  return v;
}

// ─── Inserir, moure, duplicar, eliminar ───────────────────────────────────────

/**
 * Insereix un clip. A la pista principal, al punt de tall més proper a `t`
 * (ripple). A les lliures, a `t`; si cau sobre un altre clip, a la pista
 * compatible lliure més propera (o una de nova). `pistaId: null` crea una
 * pista nova del tipus del clip.
 */
export function insereixClip(e0: EdicioV2, clip: Clip, desti: { pistaId: string | null; t: number }): EdicioV2 {
  const e = clona(e0);
  const c = clona(clip);
  let pista = desti.pistaId ? trobaPista(e, desti.pistaId) : null;
  if (desti.pistaId && (!pista || !esCompatible(pista, c) || pista.bloquejada)) return e0;
  if (!pista) {
    if (!potAfegirPista(e, pistaPerClip(c))) return e0;
    pista = novaPista(e, pistaPerClip(c), c.tipus === "audio" ? { rol: c.audio.rol } : {});
    inserirPista(e, pista);
  }
  if (pista.tipus === "video" && pista.principal) {
    const idx = indexInsercio(pista, desti.t);
    pista.clips.splice(idx, 0, c as ClipVisual);
    return normalitzaEdicio(e);
  }
  c.inici = r3(Math.max(0, desti.t));
  const p = pistaPerCollocar(e, pista, c.inici, c.inici + duradaClip(c), new Set());
  if (!p) return e0;
  setClips(p, [...clipsDe(p), c]);
  return normalitzaEdicio(e);
}

/**
 * Mou un clip (i els del seu grup, que es desplacen el mateix temps) a una
 * pista compatible i a l'instant `t` (inici). A la principal, `t` tria el punt
 * de tall on es reinsereix.
 */
export function mouClip(e0: EdicioV2, clipId: string, desti: { pistaId: string | null; t: number }): EdicioV2 {
  const orig = trobaClip(e0, clipId);
  if (!orig || orig.pista.bloquejada) return e0;
  const e = clona(e0);
  const { clip: c, pista: pOrig } = trobaClip(e, clipId)!;
  let pDesti = desti.pistaId ? trobaPista(e, desti.pistaId) : null;
  if (desti.pistaId && (!pDesti || !esCompatible(pDesti, c) || pDesti.bloquejada)) return e0;
  const delta = r3(Math.max(0, desti.t) - c.inici);
  const germans = delGrup(e, c).filter((x) => x !== c);

  if (!pDesti) {
    if (!potAfegirPista(e, pistaPerClip(c))) return e0;
    pDesti = novaPista(e, pistaPerClip(c), c.tipus === "audio" ? { rol: c.audio.rol } : {});
    inserirPista(e, pDesti, pOrig.id);
  }

  const principalDesti = pDesti.tipus === "video" && pDesti.principal;
  const principalOrig = pOrig.tipus === "video" && pOrig.principal;
  if (principalDesti && principalOrig) {
    const clips = (pOrig as PistaVideo).clips;
    const i = clips.indexOf(c as ClipVisual);
    const idx = indexInsercio(pOrig as PistaVideo, Math.max(0, desti.t), c.id);
    if (idx === i) return e0;
    clips.splice(i, 1);
    clips.splice(idx, 0, c as ClipVisual);
    return normalitzaEdicio(e);
  }

  setClips(pOrig, clipsDe(pOrig).filter((x) => x !== c));
  if (principalDesti) {
    const idx = indexInsercio(pDesti as PistaVideo, Math.max(0, desti.t));
    (pDesti as PistaVideo).clips.splice(idx, 0, c as ClipVisual);
  } else {
    c.inici = r3(Math.max(0, desti.t));
    const excl = new Set([c.id]);
    const p = pistaPerCollocar(e, pDesti, c.inici, c.inici + duradaClip(c), excl);
    if (!p) return e0;
    setClips(p, [...clipsDe(p), c]);
  }

  // Els clips enllaçats es mouen el mateix temps (si són a pistes lliures)
  for (const g of germans) {
    const pg = pistaDeClip(e, g.id)!;
    if (pg.tipus === "video" && pg.principal) continue;
    const nou = r3(Math.max(0, g.inici + delta));
    setClips(pg, clipsDe(pg).filter((x) => x !== g));
    g.inici = nou;
    const p = pistaPerCollocar(e, pg, nou, nou + duradaClip(g), new Set([g.id])) ?? pg;
    setClips(p, [...clipsDe(p), g]);
  }
  return normalitzaEdicio(e);
}

/** Mou el clip a la pista compatible de sobre (+1) o de sota (−1). A dalt de tot en crea una. */
export function mouDePista(e0: EdicioV2, clipId: string, dir: 1 | -1): EdicioV2 {
  const f = trobaClip(e0, clipId);
  if (!f) return e0;
  const idx = e0.pistes.indexOf(f.pista);
  for (let i = idx + dir; i >= 0 && i < e0.pistes.length; i += dir) {
    const p = e0.pistes[i];
    if (esCompatible(p, f.clip) && !p.bloquejada) return mouClip(e0, clipId, { pistaId: p.id, t: f.clip.inici });
  }
  if (dir === 1) return mouClip(e0, clipId, { pistaId: null, t: f.clip.inici });
  return e0;
}

/** Duplica els clips just després de l'original (a la mateixa pista si hi cap). */
export function duplicaClips(e0: EdicioV2, ids: string[]): { e: EdicioV2; nous: string[] } {
  let e = e0;
  const nous: string[] = [];
  for (const id of ids) {
    const f = trobaClip(e, id);
    if (!f) continue;
    const copia = clona(f.clip);
    copia.id = nouId("c");
    copia.grupId = null;
    nous.push(copia.id);
    if (f.pista.tipus === "video" && f.pista.principal) {
      const e2 = clona(e);
      const p = pistaPrincipal(e2)!;
      p.clips.splice(f.index + 1, 0, copia as ClipVisual);
      e = normalitzaEdicio(e2);
    } else {
      e = insereixClip(e, copia, { pistaId: f.pista.id, t: fiClip(f.clip) });
    }
  }
  return { e, nous };
}

/**
 * Elimina clips (i els enllaçats). La pista principal sempre tanca el forat.
 * A les lliures, `ripple` desplaça cap a l'esquerra els clips posteriors de la
 * mateixa pista.
 */
export function eliminaClips(e0: EdicioV2, ids: string[], opcions: { ripple?: boolean } = {}): EdicioV2 {
  if (!ids.length) return e0;
  const e = clona(e0);
  const tots = new Set<string>();
  for (const id of ids) {
    const f = trobaClip(e, id);
    if (!f || f.pista.bloquejada) continue;
    for (const g of delGrup(e, f.clip)) tots.add(g.id);
  }
  if (!tots.size) return e0;
  for (const p of e.pistes) {
    const esPrincipal = p.tipus === "video" && p.principal;
    const treure = clipsDe(p).filter((c) => tots.has(c.id));
    if (!treure.length) continue;
    let resta = clipsDe(p).filter((c) => !tots.has(c.id));
    if (opcions.ripple && !esPrincipal) {
      resta = resta.map((c) => {
        const abans = treure.filter((x) => fiClip(x) <= c.inici + EPS).reduce((s, x) => s + duradaClip(x), 0);
        return abans ? { ...c, inici: r3(c.inici - abans) } : c;
      });
    }
    setClips(p, resta);
  }
  e.transicions = e.transicions.filter((t) => !tots.has(t.clipA) && !tots.has(t.clipB));
  return normalitzaEdicio(e);
}

// ─── Dividir ──────────────────────────────────────────────────────────────────

function partKeyframes(kfs: Keyframe[], tRel: number): { a: Keyframe[]; b: Keyframe[] } {
  const v = avaluaKeyframes(kfs, tRel, kfs[0]?.v ?? 0);
  let interp: Interpolacio = "lineal";
  for (const k of kfs) if (k.t <= tRel) interp = k.interp;
  const a = kfs.filter((k) => k.t < tRel - EPS);
  a.push({ t: r3(tRel), v, interp });
  const b: Keyframe[] = [{ t: 0, v, interp }];
  for (const k of kfs) if (k.t > tRel + EPS) b.push({ ...k, t: r3(k.t - tRel) });
  return { a, b };
}

/** Divideix un clip (i els del seu grup) a l'instant t de la línia de temps. Retorna també els ids nous. */
export function divideixClip(e0: EdicioV2, clipId: string, t: number): { e: EdicioV2; nous: string[] } {
  const f0 = trobaClip(e0, clipId);
  if (!f0 || f0.pista.bloquejada) return { e: e0, nous: [] };
  const e = clona(e0);
  const f = trobaClip(e, clipId)!;
  const grups = delGrup(e, f.clip);
  const nouGrup = grups.length > 1 ? nouId("g") : null;
  const nous: string[] = [];
  for (const c of grups) {
    const tRel = t - c.inici;
    const d = duradaClip(c);
    if (tRel < DURADA_MIN_CLIP / 2 || d - tRel < DURADA_MIN_CLIP / 2) continue;
    const p = pistaDeClip(e, c.id)!;
    const b = clona(c);
    b.id = nouId("c");
    nous.push(b.id);
    if (nouGrup) b.grupId = nouGrup;
    let tRecursTall: number | null = null;
    if (esMedia(c) && esMedia(b)) {
      tRecursTall = r3(c.entrada + tRel * (c.velocitat || 1));
      c.sortida = tRecursTall;
      b.entrada = tRecursTall;
      b.inici = r3(t);
      c.audio = { ...c.audio, fosaSortida: 0 };
      b.audio = { ...b.audio, fosaEntrada: 0 };
    } else {
      posaDurada(c, tRel);
      posaDurada(b, d - tRel);
      b.inici = r3(t);
    }
    if (c.keyframes) {
      const ka: Record<string, Keyframe[]> = {};
      const kb: Record<string, Keyframe[]> = {};
      for (const [prop, llista] of Object.entries(c.keyframes)) {
        const { a, b: bb } = partKeyframes(llista, tRel);
        ka[prop] = a;
        kb[prop] = bb;
      }
      c.keyframes = ka;
      b.keyframes = kb;
    }
    // Animacions: l'entrada queda a la primera part i la sortida a la segona
    if ("animSortida" in c) (c as { animSortida?: unknown }).animSortida = null;
    if ("animEntrada" in b) (b as { animEntrada?: unknown }).animEntrada = null;
    const clips = clipsDe(p);
    clips.splice(clips.indexOf(c) + 1, 0, b);
    // Transició de sortida: ara surt de la segona part
    for (const tr of e.transicions) if (tr.clipA === c.id) tr.clipA = b.id;
    // Subtítols lligats (temps del recurs): les línies posteriors al tall passen a B; les que el creuen es dupliquen
    if (tRecursTall != null) {
      const noves: typeof e.subtitols.linies = [];
      for (const l of e.subtitols.linies) {
        if (l.clipId !== c.id) continue;
        if (l.inici >= tRecursTall - EPS) l.clipId = b.id;
        else if (l.fi > tRecursTall + EPS) noves.push({ ...clona(l), id: nouId("l"), clipId: b.id });
      }
      e.subtitols.linies.push(...noves);
      e.subtitols.linies.sort((x, y) => x.inici - y.inici);
    }
  }
  if (!nous.length) return { e: e0, nous };
  return { e: normalitzaEdicio(e), nous };
}

/**
 * Divideix al capçal: els clips indicats o, si no n'hi ha cap, tots els de les
 * pistes visibles i no bloquejades que hi són actius.
 */
export function divideixAlCapcal(e0: EdicioV2, t: number, ids: string[] = []): { e: EdicioV2; nous: string[] } {
  const objectiu = ids.length
    ? ids
    : e0.pistes.filter((p) => !p.bloquejada && !p.oculta).flatMap((p) => clipsDe(p).filter((c) => t > c.inici + EPS && t < fiClip(c) - EPS).map((c) => c.id));
  let e = e0;
  const nous: string[] = [];
  const fets = new Set<string>();
  for (const id of objectiu) {
    if (fets.has(id)) continue;
    const f = trobaClip(e, id);
    if (!f) continue;
    for (const g of delGrup(e, f.clip)) fets.add(g.id);
    const r = divideixClip(e, id, t);
    e = r.e;
    nous.push(...r.nous);
  }
  return { e, nous };
}

// ─── Retallar: vores, ripple, roll, slip ──────────────────────────────────────

/** Mínim i màxim de la vora d'un clip (temps de línia de temps) segons el recurs i la durada mínima */
function limitsVora(c: Clip, costat: "inici" | "fi", limits: LimitsDe): { min: number; max: number } {
  const fi = fiClip(c);
  if (esMedia(c)) {
    const lim = c.recursId ? limits(c.recursId) : null;
    const v = c.velocitat || 1;
    if (costat === "inici") {
      const min = lim ? c.inici - (c.entrada - lim.inici) / v : -Infinity;
      return { min, max: fi - DURADA_MIN_CLIP };
    }
    const max = lim ? c.inici + (lim.fi - c.entrada) / v : Infinity;
    return { min: c.inici + DURADA_MIN_CLIP, max };
  }
  return costat === "inici" ? { min: -Infinity, max: fi - DURADA_MIN_CLIP } : { min: c.inici + DURADA_MIN_CLIP, max: Infinity };
}

/**
 * Retalla una vora d'un clip fins a `nouT` (temps de línia de temps de la vora).
 *   - Principal: sempre ripple (l'inici del clip no es mou; la resta es desplaça).
 *   - Lliures sense ripple: la vora es mou, limitada pel veí.
 *   - Lliures amb ripple: com a la principal, desplaçant els clips posteriors de la pista.
 */
export function retallaClip(e0: EdicioV2, clipId: string, costat: "inici" | "fi", nouT: number, opcions: { ripple?: boolean; limits?: LimitsDe } = {}): EdicioV2 {
  const f0 = trobaClip(e0, clipId);
  if (!f0 || f0.pista.bloquejada) return e0;
  const limits = opcions.limits ?? senseLimits;
  const e = clona(e0);
  const { clip: c, pista: p } = trobaClip(e, clipId)!;
  const esPrincipal = p.tipus === "video" && p.principal;
  const ripple = esPrincipal || !!opcions.ripple;
  const lv = limitsVora(c, costat, limits);
  let min = lv.min;
  let max = lv.max;
  const clips = clipsDe(p);
  const i = clips.indexOf(c);
  if (!ripple) {
    if (costat === "inici") min = Math.max(min, i > 0 ? fiClip(clips[i - 1]) : 0);
    else {
      const seg = clips[i + 1];
      if (seg) max = Math.min(max, seg.inici);
    }
  }
  if (costat === "inici") min = Math.max(min, ripple ? -Infinity : 0);
  const t = r3(clamp(nouT, min, max));
  const fiAbans = fiClip(c);

  if (costat === "inici") {
    const delta = r3(t - c.inici);
    if (Math.abs(delta) < EPS) return e0;
    if (esMedia(c)) c.entrada = r3(c.entrada + delta * (c.velocitat || 1));
    else c.durada = r3(c.durada - delta);
    if (c.keyframes) {
      for (const llista of Object.values(c.keyframes)) for (const k of llista) k.t = r3(k.t - delta);
    }
    if (ripple) {
      // L'inici es manté i els posteriors es desplacen −delta (la principal ho fa sola en normalitzar)
      if (!esPrincipal) for (const x of clips.slice(i + 1)) x.inici = r3(x.inici - delta);
    } else c.inici = t;
  } else {
    const d = r3(t - c.inici);
    if (Math.abs(t - fiAbans) < EPS) return e0;
    posaDurada(c, d);
    if (ripple && !esPrincipal) {
      const delta = r3(t - fiAbans);
      for (const x of clips.slice(i + 1)) x.inici = r3(x.inici + delta);
    }
  }
  return normalitzaEdicio(e);
}

/** Clip adjacent (el següent) per a un roll: a la principal, el següent; a les lliures, el que comença on acaba. */
function seguentAdjacent(p: Pista, c: Clip): Clip | null {
  const clips = clipsDe(p);
  const s = clips[clips.indexOf(c) + 1];
  if (!s) return null;
  if (p.tipus === "video" && p.principal) return s;
  return Math.abs(s.inici - fiClip(c)) < 0.02 ? s : null;
}

/**
 * Roll: mou el punt d'edició entre `clipAId` i el clip següent `delta` segons
 * (A s'allarga i B s'escurça, o a l'inrevés). La durada total no canvia.
 */
export function rollEdicio(e0: EdicioV2, clipAId: string, delta: number, opcions: { limits?: LimitsDe } = {}): EdicioV2 {
  const f0 = trobaClip(e0, clipAId);
  if (!f0 || f0.pista.bloquejada) return e0;
  const limits = opcions.limits ?? senseLimits;
  const e = clona(e0);
  const { clip: a, pista: p } = trobaClip(e, clipAId)!;
  const b = seguentAdjacent(p, a);
  if (!b) return e0;
  const la = limitsVora(a, "fi", limits);
  const lb = limitsVora(b, "inici", limits);
  const fiA = fiClip(a);
  // A la principal, B comença on acaba A (menys la transició); el roll el mesurem a la vora de A
  const dMin = Math.max(la.min - fiA, lb.min - b.inici);
  const dMax = Math.min(la.max - fiA, lb.max - b.inici);
  const d = r3(clamp(delta, dMin, dMax));
  if (Math.abs(d) < EPS) return e0;
  posaDurada(a, duradaClip(a) + d);
  if (esMedia(b)) b.entrada = r3(b.entrada + d * (b.velocitat || 1));
  else b.durada = r3(b.durada - d);
  if (b.keyframes) for (const llista of Object.values(b.keyframes)) for (const k of llista) k.t = r3(k.t - d);
  if (!(p.tipus === "video" && p.principal)) b.inici = r3(b.inici + d);
  return normalitzaEdicio(e);
}

/**
 * Slip: desplaça el contingut d'un clip de mitjà `delta` segons de RECURS sense
 * moure'l a la línia de temps (entrada i sortida es mouen junts). Als
 * fotogrames congelats, mou `tRecurs`.
 */
export function slipClip(e0: EdicioV2, clipId: string, delta: number, opcions: { limits?: LimitsDe } = {}): EdicioV2 {
  const f0 = trobaClip(e0, clipId);
  if (!f0 || f0.pista.bloquejada) return e0;
  const c0 = f0.clip;
  if (!esMedia(c0) && c0.tipus !== "fotograma") return e0;
  const limits = opcions.limits ?? senseLimits;
  const e = clona(e0);
  const c = trobaClip(e, clipId)!.clip;
  const lim = "recursId" in c && c.recursId ? limits(c.recursId) : null;
  if (c.tipus === "fotograma") {
    const v = lim ? clamp(c.tRecurs + delta, lim.inici, lim.fi) : Math.max(0, c.tRecurs + delta);
    if (Math.abs(v - c.tRecurs) < EPS) return e0;
    c.tRecurs = r3(v);
    return normalitzaEdicio(e);
  }
  if (!esMedia(c)) return e0;
  let d = delta;
  if (lim) d = clamp(d, lim.inici - c.entrada, lim.fi - c.sortida);
  d = r3(d);
  if (Math.abs(d) < EPS) return e0;
  c.entrada = r3(c.entrada + d);
  c.sortida = r3(c.sortida + d);
  return normalitzaEdicio(e);
}

// ─── Actualitzacions genèriques ───────────────────────────────────────────────

/** Aplica `fn` a una còpia del clip (per a l'Inspector). */
export function actualitzaClip(e0: EdicioV2, clipId: string, fn: (c: Clip) => void): EdicioV2 {
  if (!trobaClip(e0, clipId)) return e0;
  const e = clona(e0);
  fn(trobaClip(e, clipId)!.clip);
  return normalitzaEdicio(e);
}

/** Aplica `fn` a una còpia de l'edició (canvis de projecte). */
export function actualitzaEdicio(e0: EdicioV2, fn: (e: EdicioV2) => void): EdicioV2 {
  const e = clona(e0);
  fn(e);
  return normalitzaEdicio(e);
}

/** Canvia la velocitat mantenint l'entrada (la durada a la línia de temps canvia). */
export function canviaVelocitat(e0: EdicioV2, clipId: string, velocitat: number, opcions: { limits?: LimitsDe } = {}): EdicioV2 {
  const f = trobaClip(e0, clipId);
  if (!f || !esMedia(f.clip)) return e0;
  const v = clamp(velocitat, 0.25, 4);
  return actualitzaClip(e0, clipId, (c) => {
    if (!esMedia(c)) return;
    // Es manté el tros de recurs: el clip s'allarga o s'escurça a la línia de temps
    c.velocitat = r3(v);
    const lim = c.recursId ? opcions.limits?.(c.recursId) : null;
    if (lim && c.sortida > lim.fi) c.sortida = r3(lim.fi);
  });
}

/** Congela el fotograma del capçal: divideix el clip de vídeo i hi insereix un `fotograma` de `durada` s. */
export function congelaFotograma(e0: EdicioV2, clipId: string, t: number, durada = 2): { e: EdicioV2; nou: string | null } {
  const f = trobaClip(e0, clipId);
  if (!f || f.clip.tipus !== "video" || !f.clip.recursId) return { e: e0, nou: null };
  const c = f.clip;
  const tRecurs = r3(c.entrada + (t - c.inici) * (c.velocitat || 1));
  const fot = {
    id: nouId("c"),
    tipus: "fotograma" as const,
    inici: r3(t),
    recursId: c.recursId!,
    tRecurs,
    durada,
    transform: clona(c.transform),
    ...(c.encaix ? { encaix: clona(c.encaix) } : {}),
    efectes: clona(c.efectes),
    mascares: clona(c.mascares),
  };
  if (f.pista.tipus === "video" && f.pista.principal) {
    const { e: e1, nous } = divideixClip(e0, clipId, t);
    const e = clona(e1);
    const p = pistaPrincipal(e)!;
    const idx = nous.length ? p.clips.findIndex((x) => x.id === nous[0]) : p.clips.findIndex((x) => x.id === clipId) + 1;
    p.clips.splice(idx, 0, fot);
    return { e: normalitzaEdicio(e), nou: fot.id };
  }
  return { e: insereixClip(e0, fot, { pistaId: f.pista.id, t }), nou: fot.id };
}

// ─── Efectes ──────────────────────────────────────────────────────────────────

function llistaEfectes(c: Clip, audio: boolean): EfecteAplicat[] | null {
  if (audio) return c.tipus === "video" || c.tipus === "audio" ? c.audio.efectes : null;
  return c.tipus === "video" || c.tipus === "imatge" || c.tipus === "fotograma" ? c.efectes : null;
}

/** Aplica un efecte del catàleg al clip (visual o d'àudio segons la categoria). Retorna l'id d'instància. */
export function afegeixEfecte(e0: EdicioV2, clipId: string, efecte: EfecteId, params?: Record<string, ValorParam>): { e: EdicioV2; instancia: string | null } {
  const def = EFECTES[efecte];
  const f = trobaClip(e0, clipId);
  if (!def || !f) return { e: e0, instancia: null };
  const audio = def.categoria === "audio";
  if (!def.aplicaA.includes(audio ? "audio" : (f.clip.tipus as "video"))) return { e: e0, instancia: null };
  const instancia = nouId("fx");
  const e = actualitzaClip(e0, clipId, (c) => {
    const l = llistaEfectes(c, audio);
    l?.push({ id: instancia, efecte, params: paramsAmbDefectes(efecte, params), actiu: true });
  });
  return { e, instancia };
}

export function treuEfecte(e0: EdicioV2, clipId: string, instancia: string): EdicioV2 {
  return actualitzaClip(e0, clipId, (c) => {
    for (const audio of [false, true]) {
      const l = llistaEfectes(c, audio);
      if (!l) continue;
      const i = l.findIndex((x) => x.id === instancia);
      if (i >= 0) l.splice(i, 1);
    }
    if (c.keyframes) for (const k of Object.keys(c.keyframes)) if (k.startsWith(`fx:${instancia}:`)) delete c.keyframes[k];
  });
}

export function canviaEfecte(e0: EdicioV2, clipId: string, instancia: string, canvi: { params?: Record<string, ValorParam>; actiu?: boolean }): EdicioV2 {
  return actualitzaClip(e0, clipId, (c) => {
    for (const audio of [false, true]) {
      const ef = llistaEfectes(c, audio)?.find((x) => x.id === instancia);
      if (!ef) continue;
      if (canvi.params) ef.params = { ...ef.params, ...canvi.params };
      if (canvi.actiu != null) ef.actiu = canvi.actiu;
    }
  });
}

export function reordenaEfecte(e0: EdicioV2, clipId: string, instancia: string, dir: -1 | 1): EdicioV2 {
  return actualitzaClip(e0, clipId, (c) => {
    for (const audio of [false, true]) {
      const l = llistaEfectes(c, audio);
      if (!l) continue;
      const i = l.findIndex((x) => x.id === instancia);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= l.length) continue;
      [l[i], l[j]] = [l[j], l[i]];
    }
  });
}

// ─── Transicions ──────────────────────────────────────────────────────────────

/** Durada màxima d'una transició entre A i B (la meitat del més curt) */
export function duradaMaxTransicio(e: EdicioV2, clipA: string): number {
  const p = pistaPrincipal(e);
  if (!p) return 0;
  const i = p.clips.findIndex((c) => c.id === clipA);
  const a = p.clips[i];
  const b = p.clips[i + 1];
  if (!a || !b) return 0;
  return Math.min(duradaClip(a), duradaClip(b)) / 2;
}

/** Posa (o substitueix) la transició al tall entre `clipA` i el següent de la principal. */
export function posaTransicio(e0: EdicioV2, clipA: string, tipus: TransicioId, durada?: number): { e: EdicioV2; id: string | null } {
  const p = pistaPrincipal(e0);
  if (!p) return { e: e0, id: null };
  const i = p.clips.findIndex((c) => c.id === clipA);
  const b = p.clips[i + 1];
  if (i < 0 || !b) return { e: e0, id: null };
  const def = TRANSICIONS[tipus];
  const max = Math.min(def.duradaMax, duradaMaxTransicio(e0, clipA));
  const d = r3(clamp(durada ?? e0.transicions.find((t) => t.clipA === clipA)?.durada ?? def.duradaDefecte, Math.min(def.duradaMin, max), max));
  if (!(d > 0)) return { e: e0, id: null };
  const e = clona(e0);
  const existent = e.transicions.find((t) => t.clipA === clipA);
  const id = existent?.id ?? nouId("t");
  e.transicions = e.transicions.filter((t) => t.clipA !== clipA);
  e.transicions.push({ id, clipA, clipB: b.id, tipus, durada: d });
  return { e: normalitzaEdicio(e), id };
}

export function treuTransicio(e0: EdicioV2, id: string): EdicioV2 {
  if (!e0.transicions.some((t) => t.id === id)) return e0;
  const e = clona(e0);
  e.transicions = e.transicions.filter((t) => t.id !== id);
  return normalitzaEdicio(e);
}

export function duradaTransicio(e0: EdicioV2, id: string, durada: number): EdicioV2 {
  const t = e0.transicions.find((x) => x.id === id);
  if (!t) return e0;
  return posaTransicio(e0, t.clipA, t.tipus, durada).e;
}

// ─── Fotogrames clau ──────────────────────────────────────────────────────────

/** Propietats de transformació animables */
export const PROPS_TRANSFORM = ["x", "y", "escala", "rotacio", "opacitat"] as const;

/** Tolerància per trobar un fotograma clau al capçal (mig fotograma a 30 fps) */
export const TOL_KF = 1 / 60;

/** Valor base (sense animar) d'una propietat d'un clip */
export function valorBase(c: Clip, prop: string): number {
  if ((PROPS_TRANSFORM as readonly string[]).includes(prop)) {
    if ("transform" in c && c.transform) return (c.transform as unknown as Record<string, number>)[prop] ?? 0;
    return prop === "opacitat" || prop === "escala" ? 1 : prop === "rotacio" ? 0 : 0.5;
  }
  if (prop === "volum") return c.tipus === "video" || c.tipus === "audio" ? c.audio.volum : 0;
  if (prop.startsWith("fx:")) {
    const [, inst, param] = prop.split(":");
    const ef = [...(llistaEfectes(c, false) ?? []), ...(llistaEfectes(c, true) ?? [])].find((x) => x.id === inst);
    const v = ef ? paramsAmbDefectes(ef.efecte, ef.params)[param] : 0;
    return typeof v === "number" ? v : 0;
  }
  if (prop.startsWith("mask:")) {
    const [, id, camp] = prop.split(":");
    const m = "mascares" in c ? c.mascares.find((x) => x.id === id) : undefined;
    return m ? ((m as unknown as Record<string, number>)[camp] ?? 0) : 0;
  }
  return 0;
}

function assignaBase(c: Clip, prop: string, v: number): void {
  if ((PROPS_TRANSFORM as readonly string[]).includes(prop)) {
    if ("transform" in c && c.transform) (c.transform as unknown as Record<string, number>)[prop] = v;
    return;
  }
  if (prop === "volum") {
    if (c.tipus === "video" || c.tipus === "audio") c.audio.volum = v;
    return;
  }
  if (prop.startsWith("fx:")) {
    const [, inst, param] = prop.split(":");
    for (const audio of [false, true]) {
      const ef = llistaEfectes(c, audio)?.find((x) => x.id === inst);
      if (ef) ef.params = { ...ef.params, [param]: v };
    }
    return;
  }
  if (prop.startsWith("mask:")) {
    const [, id, camp] = prop.split(":");
    const m = "mascares" in c ? c.mascares.find((x) => x.id === id) : undefined;
    if (m) (m as unknown as Record<string, number>)[camp] = v;
  }
}

/** Valor efectiu d'una propietat al temps relatiu tRel (fotogrames clau o base) */
export function valorPropietat(c: Clip, prop: string, tRel: number): number {
  return avaluaKeyframes(c.keyframes?.[prop], tRel, valorBase(c, prop));
}

export function teKeyframe(c: Clip, prop: string, tRel: number, tol = TOL_KF): boolean {
  return !!c.keyframes?.[prop]?.some((k) => Math.abs(k.t - tRel) <= tol);
}

/** Crea o actualitza un fotograma clau (v per defecte: el valor actual al capçal). */
export function posaKeyframe(e0: EdicioV2, clipId: string, prop: string, tRel: number, v?: number, interp?: Interpolacio): EdicioV2 {
  const f = trobaClip(e0, clipId);
  if (!f) return e0;
  const t = r3(clamp(tRel, 0, duradaClip(f.clip)));
  const valor = v ?? valorPropietat(f.clip, prop, t);
  return actualitzaClip(e0, clipId, (c) => {
    const kfs = { ...(c.keyframes ?? {}) };
    const llista = (kfs[prop] ?? []).slice();
    const i = llista.findIndex((k) => Math.abs(k.t - t) <= TOL_KF);
    if (i >= 0) llista[i] = { ...llista[i], v: valor, ...(interp ? { interp } : {}) };
    else {
      if (llista.length >= LIMITS_EDICIO.keyframesPerPropietat) return;
      // La interpolació per defecte hereta la del fotograma anterior
      const ant = llista.filter((k) => k.t < t).pop();
      llista.push({ t, v: valor, interp: interp ?? ant?.interp ?? "lineal" });
    }
    llista.sort((a, b) => a.t - b.t);
    kfs[prop] = llista;
    c.keyframes = kfs;
  });
}

/** Treu el fotograma clau al capçal. Si era l'últim, la propietat deixa d'estar animada (conserva el valor). */
export function treuKeyframe(e0: EdicioV2, clipId: string, prop: string, tRel: number): EdicioV2 {
  const f = trobaClip(e0, clipId);
  if (!f || !teKeyframe(f.clip, prop, tRel)) return e0;
  return actualitzaClip(e0, clipId, (c) => {
    const llista = (c.keyframes?.[prop] ?? []).filter((k) => Math.abs(k.t - tRel) > TOL_KF);
    if (llista.length) c.keyframes![prop] = llista;
    else {
      const ultim = c.keyframes![prop][0];
      assignaBase(c, prop, ultim.v);
      delete c.keyframes![prop];
    }
  });
}

/** ◆ d'una propietat al capçal: afegeix o treu el fotograma clau. */
export function alternaKeyframe(e0: EdicioV2, clipId: string, prop: string, tRel: number): EdicioV2 {
  const f = trobaClip(e0, clipId);
  if (!f) return e0;
  return teKeyframe(f.clip, prop, tRel) ? treuKeyframe(e0, clipId, prop, tRel) : posaKeyframe(e0, clipId, prop, tRel);
}

/** Activa (primer fotograma al capçal) o desactiva (fixa el valor del capçal) l'animació d'una propietat. */
export function alternaAnimacio(e0: EdicioV2, clipId: string, prop: string, tRel: number): EdicioV2 {
  const f = trobaClip(e0, clipId);
  if (!f) return e0;
  if (f.clip.keyframes?.[prop]?.length) {
    const v = valorPropietat(f.clip, prop, tRel);
    return actualitzaClip(e0, clipId, (c) => {
      assignaBase(c, prop, v);
      delete c.keyframes![prop];
    });
  }
  return posaKeyframe(e0, clipId, prop, tRel);
}

/**
 * Canvia una propietat (model CapCut): si està animada, crea o actualitza el
 * fotograma clau al capçal (auto-key); si no, canvia el valor base.
 */
export function canviaPropietat(e0: EdicioV2, clipId: string, prop: string, v: number, tRel: number): EdicioV2 {
  const f = trobaClip(e0, clipId);
  if (!f) return e0;
  if (f.clip.keyframes?.[prop]?.length) return posaKeyframe(e0, clipId, prop, tRel, v);
  if (Math.abs(valorBase(f.clip, prop) - v) < 1e-9) return e0;
  return actualitzaClip(e0, clipId, (c) => assignaBase(c, prop, v));
}

/** Mou un fotograma clau de tDe a tA (relatius). Si n'hi ha un a tA, el substitueix. */
export function mouKeyframe(e0: EdicioV2, clipId: string, prop: string, tDe: number, tA: number): EdicioV2 {
  const f = trobaClip(e0, clipId);
  if (!f || !teKeyframe(f.clip, prop, tDe)) return e0;
  const t = r3(clamp(tA, 0, duradaClip(f.clip)));
  return actualitzaClip(e0, clipId, (c) => {
    const llista = c.keyframes![prop];
    const k = llista.find((x) => Math.abs(x.t - tDe) <= TOL_KF)!;
    const resta = llista.filter((x) => x !== k && Math.abs(x.t - t) > TOL_KF);
    c.keyframes![prop] = [...resta, { ...k, t }].sort((a, b) => a.t - b.t);
  });
}

export function interpolacioKeyframe(e0: EdicioV2, clipId: string, prop: string, tRel: number, interp: Interpolacio): EdicioV2 {
  const f = trobaClip(e0, clipId);
  if (!f || !teKeyframe(f.clip, prop, tRel)) return e0;
  return actualitzaClip(e0, clipId, (c) => {
    for (const k of c.keyframes![prop]) if (Math.abs(k.t - tRel) <= TOL_KF) k.interp = interp;
  });
}

/** Temps (relatius) dels fotogrames clau anterior i següent al capçal, entre totes les propietats o una */
export function keyframesVeins(c: Clip, tRel: number, prop?: string): { anterior: number | null; seguent: number | null } {
  let anterior: number | null = null;
  let seguent: number | null = null;
  const llistes = prop ? [c.keyframes?.[prop] ?? []] : Object.values(c.keyframes ?? {});
  for (const l of llistes) for (const k of l) {
    if (k.t < tRel - TOL_KF && (anterior == null || k.t > anterior)) anterior = k.t;
    if (k.t > tRel + TOL_KF && (seguent == null || k.t < seguent)) seguent = k.t;
  }
  return { anterior, seguent };
}

/** Propietats animables per defecte d'un clip (◆ global del mòbil) */
export function propsAnimables(c: Clip): string[] {
  if (c.tipus === "audio") return ["volum"];
  if (c.tipus === "retol" || c.tipus === "color") return ["opacitat"];
  const out: string[] = [...PROPS_TRANSFORM];
  if (c.tipus === "video") out.push("volum");
  return out;
}

/**
 * ◆ al capçal per a totes les propietats (mòbil): si hi ha algun fotograma clau
 * al capçal, els treu tots; si no, n'afegeix a les propietats ja animades o,
 * si no n'hi ha cap, a totes les de transformació.
 */
export function alternaKeyframesAlCapcal(e0: EdicioV2, clipId: string, tRel: number): EdicioV2 {
  const f = trobaClip(e0, clipId);
  if (!f) return e0;
  const c = f.clip;
  const animades = Object.keys(c.keyframes ?? {});
  const alCapcal = animades.filter((p) => teKeyframe(c, p, tRel));
  let e = e0;
  if (alCapcal.length) {
    for (const p of alCapcal) e = treuKeyframe(e, clipId, p, tRel);
    return e;
  }
  const props = animades.length ? animades : propsAnimables(c).filter((p) => p !== "volum");
  for (const p of props) e = posaKeyframe(e, clipId, p, tRel);
  return e;
}

// ─── Ducking, marcadors ───────────────────────────────────────────────────────

/** Ajust manual de la corba de ducking (dB que se sumen a l'instant t) */
export function posaAjustDucking(e0: EdicioV2, t: number, db: number): EdicioV2 {
  return actualitzaEdicio(e0, (e) => {
    const l = (e.ducking.ajustos ?? []).filter((a) => Math.abs(a.t - t) > 0.05);
    l.push({ t: r3(Math.max(0, t)), db: Math.round(clamp(db, -30, 12) * 10) / 10 });
    e.ducking.ajustos = l.sort((a, b) => a.t - b.t);
  });
}

export function treuAjustDucking(e0: EdicioV2, t: number): EdicioV2 {
  if (!(e0.ducking.ajustos ?? []).some((a) => Math.abs(a.t - t) <= 0.05)) return e0;
  return actualitzaEdicio(e0, (e) => {
    e.ducking.ajustos = (e.ducking.ajustos ?? []).filter((a) => Math.abs(a.t - t) > 0.05);
  });
}

export function afegeixMarcador(e0: EdicioV2, t: number, opcions: Partial<Omit<Marcador, "id" | "t">> = {}): { e: EdicioV2; id: string } {
  const id = nouId("m");
  const e = actualitzaEdicio(e0, (e) => {
    const n = e.marcadors.length + 1;
    e.marcadors.push({ id, t: r3(Math.max(0, t)), nom: opcions.nom ?? `Marcador ${n}`, color: opcions.color ?? "#E2B93B", tipus: opcions.tipus ?? "nota" });
  });
  return { e, id };
}

export function actualitzaMarcador(e0: EdicioV2, id: string, canvi: Partial<Omit<Marcador, "id">>): EdicioV2 {
  if (!e0.marcadors.some((m) => m.id === id)) return e0;
  return actualitzaEdicio(e0, (e) => {
    const m = e.marcadors.find((x) => x.id === id)!;
    Object.assign(m, canvi);
  });
}

export function eliminaMarcador(e0: EdicioV2, id: string): EdicioV2 {
  if (!e0.marcadors.some((m) => m.id === id)) return e0;
  return actualitzaEdicio(e0, (e) => {
    e.marcadors = e.marcadors.filter((m) => m.id !== id);
  });
}

/** Text de capítols per a YouTube («0:00 Títol») a partir dels marcadors de tipus capítol */
export function textCapitols(e: EdicioV2): string {
  const caps = e.marcadors.filter((m) => m.tipus === "capitol").sort((a, b) => a.t - b.t);
  if (!caps.length) return "";
  if (caps[0].t > 0.5) caps.unshift({ id: "_", t: 0, nom: "Inici", color: "", tipus: "capitol" });
  return caps
    .map((m) => {
      const s = Math.floor(m.t);
      const h = Math.floor(s / 3600);
      const mm = Math.floor((s % 3600) / 60);
      const ss = String(s % 60).padStart(2, "0");
      return `${h ? `${h}:${String(mm).padStart(2, "0")}` : mm}:${ss} ${m.nom}`;
    })
    .join("\n");
}

// ─── Disposicions (pantalla dividida, PiP) ────────────────────────────────────

/**
 * Aplica una disposició a dos clips visuals: el primer queda a sota (o a la
 * principal) i el segon en una superposició que comença al mateix instant. Cada
 * clip rep la transformació que omple la seva caixa (`transformPerCaixa`).
 */
export function aplicaDisposicio(
  e0: EdicioV2,
  ids: [string, string],
  disposicio: DisposicioId,
  format: FormatClip,
  midaRecurs: (recursId: string | null) => { w: number; h: number },
  opcio?: string,
): EdicioV2 {
  const def = DISPOSICIONS[disposicio];
  const fa = trobaClip(e0, ids[0]);
  const fb = trobaClip(e0, ids[1]);
  if (!def || !fa || !fb || pistaPerClip(fa.clip) !== "video" || pistaPerClip(fb.clip) !== "video") return e0;
  let e = e0;
  // El segon, en una superposició al mateix inici que el primer
  if (fb.pista === fa.pista || (fb.pista.tipus === "video" && fb.pista.principal)) {
    const sobre = e.pistes.find((p, i) => i > e.pistes.indexOf(fa.pista) && p.tipus === "video" && !p.bloquejada);
    e = mouClip(e, ids[1], { pistaId: sobre?.id ?? null, t: fa.clip.inici });
  } else e = mouClip(e, ids[1], { pistaId: fb.pista.id, t: trobaClip(e, ids[0])!.clip.inici });
  if (def.mode === "alterna") return e;
  const caixes = def.caixes(format, opcio);
  ids.forEach((id, i) => {
    const c = trobaClip(e, id)?.clip;
    if (!c || !("transform" in c) || c.tipus === "color") return;
    const mida = midaRecurs("recursId" in c ? (c.recursId as string | null) : null);
    const t = transformPerCaixa(caixes[Math.min(i, caixes.length - 1)], mida.w, mida.h, format);
    e = actualitzaClip(e, id, (x) => {
      if (x.tipus !== "video" && x.tipus !== "imatge" && x.tipus !== "fotograma") return;
      x.transform = { ...x.transform, ...t };
      if (x.tipus !== "fotograma") x.ajust = "contenir";
      if (x.keyframes) for (const p of ["x", "y", "escala"]) delete x.keyframes[p];
    });
  });
  return e;
}

// ─── Imantació ────────────────────────────────────────────────────────────────

/** Punts d'imantació: vores dels clips (excepte els exclosos), capçal, marcadors i 0. */
export function puntsImantacio(e: EdicioV2, opcions: { excloure?: Set<string>; capcal?: number | null } = {}): number[] {
  const s = new Set<number>([0]);
  for (const p of e.pistes) for (const c of clipsDe(p)) {
    if (opcions.excloure?.has(c.id)) continue;
    s.add(r3(c.inici));
    s.add(r3(fiClip(c)));
  }
  for (const m of e.marcadors) s.add(m.t);
  if (opcions.capcal != null) s.add(r3(opcions.capcal));
  return Array.from(s).sort((a, b) => a - b);
}

/** Imanta t al punt més proper dins de `tol` segons. */
export function imanta(t: number, punts: number[], tol: number): { t: number; punt: number | null } {
  let millor: number | null = null;
  let d = tol;
  for (const p of punts) {
    const dd = Math.abs(p - t);
    if (dd <= d) {
      d = dd;
      millor = p;
    }
  }
  return millor == null ? { t, punt: null } : { t: millor, punt: millor };
}

/** Desplaçament imantat per a un bloc [a, b): imanta la vora que quedi més a prop. */
export function imantaBloc(a: number, b: number, punts: number[], tol: number): { delta: number; punt: number | null } {
  const ia = imanta(a, punts, tol);
  const ib = imanta(b, punts, tol);
  const da = ia.punt == null ? Infinity : Math.abs(ia.t - a);
  const db = ib.punt == null ? Infinity : Math.abs(ib.t - b);
  if (da === Infinity && db === Infinity) return { delta: 0, punt: null };
  return da <= db ? { delta: ia.t - a, punt: ia.punt } : { delta: ib.t - b, punt: ib.punt };
}

/** Assignació de carrils per intervals (per pintar blocs que es trepitgen, p. ex. a la vista compacta del mòbil). */
export function carrils<T extends { inici: number; fi: number }>(items: T[]): Array<T & { carril: number }> {
  const fins: number[] = [];
  return items
    .slice()
    .sort((a, b) => a.inici - b.inici)
    .map((it) => {
      let k = fins.findIndex((f) => f <= it.inici + EPS);
      if (k < 0) {
        k = fins.length;
        fins.push(it.fi);
      } else fins[k] = it.fi;
      return { ...it, carril: k };
    });
}

/** Tots els clips gràfics (per a la galeria i el mòbil) */
export function clipsGrafics(e: EdicioV2): ClipGrafic[] {
  return e.pistes.flatMap((p) => (p.tipus === "grafics" ? p.clips : []));
}
