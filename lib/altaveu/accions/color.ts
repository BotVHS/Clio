/**
 * Accions d'edició del grup «color» — paquet P2 (B1-B12 color i imatge).
 * Reducers purs (vegeu ./comuns.ts). ./index.ts les reexporta.
 *
 *   - una instància per efecte de color (el panell «Color» edita la primera);
 *   - predefinits de color (B10) i copiar/enganxar atributs entre clips;
 *   - capa d'ajust (B7);
 *   - màscares Bézier i qualificador (B8/B9): punts, nanses, ploma, expansió,
 *     efectes limitats a una màscara.
 */

import { afegeixPista, insereixClip } from "../accions-edicio";
import { nouId } from "../base";
import { defEfecte, paramsAmbDefectes } from "../cataleg";
import { trobaClip, type Clip, type ClipAjust, type Edicio, type EfecteAplicat, type Keyframes, type Mascara, type ModeFusio, type PuntBezier, type ValorParam } from "../edicio";
import { duradaClip } from "../temps";
import { EXT_MASCARES, mascaraBezierNova, type ExtMascares } from "../color/mascares";
import { QUALIFICADOR_DEFECTE } from "../color/hsl";
import { clamp, clona, muta, r3 } from "./comuns";

/** Llista d'efectes visuals d'un clip (o null si no n'admet) */
function efectesVisuals(c: Clip, crea = false): EfecteAplicat[] | null {
  if (c.tipus === "capa") return crea ? (c.efectes ??= []) : c.efectes ?? null;
  if (c.tipus === "video" || c.tipus === "imatge" || c.tipus === "fotograma" || c.tipus === "sequencia" || c.tipus === "multicam" || c.tipus === "ajust") return c.efectes;
  return null;
}

function mascaresDe(c: Clip, crea = false): Mascara[] | null {
  if (c.tipus === "capa") return crea ? (c.mascares ??= []) : c.mascares ?? null;
  if (c.tipus === "video" || c.tipus === "imatge" || c.tipus === "fotograma" || c.tipus === "sequencia" || c.tipus === "multicam" || c.tipus === "ajust") return c.mascares;
  return null;
}

function tipusEfectes(c: Clip): "video" | "imatge" | "fotograma" | null {
  if (c.tipus === "video" || c.tipus === "sequencia" || c.tipus === "multicam" || c.tipus === "ajust") return "video";
  if (c.tipus === "imatge" || c.tipus === "capa") return "imatge";
  if (c.tipus === "fotograma") return "fotograma";
  return null;
}

/** Primera instància d'un efecte al clip */
export function instanciaColor(c: Clip, efecte: string): EfecteAplicat | null {
  return efectesVisuals(c)?.find((x) => x.efecte === efecte) ?? null;
}

/**
 * Canvia (o crea) la instància d'un efecte de color amb `params` (es fusionen).
 * Retorna l'edició i l'id d'instància (null si el clip no l'admet).
 */
export function posaParamsColor(e0: Edicio, clipId: string, efecte: string, params: Record<string, ValorParam>, opcions: { actiu?: boolean } = {}): { e: Edicio; instancia: string | null } {
  const f = trobaClip(e0, clipId);
  const def = defEfecte(efecte);
  if (!f || !def) return { e: e0, instancia: null };
  const t = tipusEfectes(f.clip);
  if (!t || !(def.aplicaA as string[]).includes(t)) return { e: e0, instancia: null };
  let instancia: string | null = null;
  const e = muta(e0, (x) => {
    const c = trobaClip(x, clipId)!.clip;
    const l = efectesVisuals(c, true)!;
    let ef = l.find((y) => y.efecte === efecte);
    if (!ef) {
      ef = { id: nouId("fx"), efecte: efecte as EfecteAplicat["efecte"], params: paramsAmbDefectes(efecte, {}), actiu: true };
      l.push(ef);
    }
    ef.params = { ...ef.params, ...params };
    if (opcions.actiu != null) ef.actiu = opcions.actiu;
    instancia = ef.id;
  });
  return { e, instancia };
}

/** B3: aplica els paràmetres d'«iguala-color» calculats (lib/altaveu/color/iguala.ts) */
export function aplicaIgualaColor(e0: Edicio, clipId: string, params: Record<string, number>): Edicio {
  return posaParamsColor(e0, clipId, "iguala-color", params, { actiu: true }).e;
}

/** B6: mode de fusió d'una capa */
export function posaFusio(e0: Edicio, clipId: string, fusio: ModeFusio): Edicio {
  const f = trobaClip(e0, clipId);
  const t = f?.clip.tipus;
  if (!f || !(t === "video" || t === "imatge" || t === "fotograma" || t === "capa" || t === "sequencia" || t === "multicam")) return e0;
  const actual = (f.clip as { fusio?: ModeFusio }).fusio ?? "normal";
  if (actual === fusio) return e0;
  return muta(e0, (x) => {
    const c = trobaClip(x, clipId)!.clip as { fusio?: ModeFusio };
    if (fusio === "normal") delete c.fusio;
    else c.fusio = fusio;
  });
}

// ─── B10 · Predefinits i atributs ─────────────────────────────────────────────

export interface EfectePredefinit {
  efecte: string;
  params: Record<string, ValorParam>;
  actiu?: boolean;
}

/** Aplica un predefinit (llista d'efectes): substitueix els paràmetres de les instàncies existents o les crea */
export function aplicaPredefinitColor(e0: Edicio, clipIds: string[], efectes: EfectePredefinit[]): Edicio {
  let e = e0;
  for (const id of clipIds) for (const ef of efectes) if (defEfecte(ef.efecte)) e = posaParamsColor(e, id, ef.efecte, paramsAmbDefectes(ef.efecte, ef.params), { actiu: ef.actiu ?? true }).e;
  return e;
}

/** Predefinit a partir dels efectes de color d'un clip (per desar-lo com a VideoActiu PREDEFINIT_COLOR) */
export function predefinitDeClip(c: Clip): EfectePredefinit[] {
  return (efectesVisuals(c) ?? []).filter((x) => x.actiu && defEfecte(x.efecte) && !x.mascaraId).map((x) => ({ efecte: x.efecte, params: { ...x.params } }));
}

export interface AtributsClip {
  efectes: EfecteAplicat[];
  mascares: Mascara[];
  fusio: ModeFusio | null;
  /** fotogrames clau `fx:*` i `mask:*` */
  keyframes: Keyframes;
  /** extensió p2.mascares */
  extMascares: ExtMascares | null;
}

/** B10: copia els atributs de color i imatge d'un clip (efectes visuals, màscares, fusió i les seves animacions) */
export function copiaAtributs(e: Edicio, clipId: string): AtributsClip | null {
  const f = trobaClip(e, clipId);
  if (!f) return null;
  const efs = efectesVisuals(f.clip);
  if (!efs) return null;
  const kfs: Keyframes = {};
  for (const [k, v] of Object.entries(f.clip.keyframes ?? {})) if (k.startsWith("fx:") || k.startsWith("mask:")) kfs[k] = clona(v);
  return {
    efectes: clona(efs),
    mascares: clona(mascaresDe(f.clip) ?? []),
    fusio: (f.clip as { fusio?: ModeFusio }).fusio ?? null,
    keyframes: kfs,
    extMascares: (f.clip.ext?.[EXT_MASCARES] as ExtMascares | undefined) ? clona(f.clip.ext![EXT_MASCARES] as ExtMascares) : null,
  };
}

/**
 * B10: enganxa atributs a uns clips (ids d'instància i de màscara nous; les
 * animacions es reanomenen). Substitueix els efectes visuals i les màscares
 * dels clips de destí; els efectes que el clip no admet es descarten.
 */
export function enganxaAtributs(e0: Edicio, clipIds: string[], a: AtributsClip, opcions: { efectes?: boolean; mascares?: boolean; fusio?: boolean } = {}): Edicio {
  const { efectes = true, mascares = true, fusio = true } = opcions;
  const valids = clipIds.filter((id) => {
    const f = trobaClip(e0, id);
    return !!f && !!efectesVisuals(f.clip);
  });
  if (!valids.length) return e0;
  return muta(e0, (e) => {
    for (const id of valids) {
      const c = trobaClip(e, id)!.clip;
      const t = tipusEfectes(c)!;
      const mapaM = new Map<string, string>();
      const mapaF = new Map<string, string>();
      if (mascares) {
        const l = mascaresDe(c, true)!;
        if (c.keyframes) for (const k of Object.keys(c.keyframes)) if (k.startsWith("mask:")) delete c.keyframes[k];
        l.splice(0, l.length);
        for (const m of a.mascares) {
          const nou = nouId("m");
          mapaM.set(m.id, nou);
          l.push({ ...clona(m), id: nou });
        }
        const ext = { ...(c.ext ?? {}) };
        if (a.extMascares) {
          const em: ExtMascares = {};
          for (const [k, v] of Object.entries(a.extMascares)) if (mapaM.has(k)) em[mapaM.get(k)!] = { ...v };
          ext[EXT_MASCARES] = em;
        } else delete ext[EXT_MASCARES];
        c.ext = Object.keys(ext).length ? ext : undefined;
      }
      if (efectes) {
        const l = efectesVisuals(c, true)!;
        if (c.keyframes) for (const k of Object.keys(c.keyframes)) if (k.startsWith("fx:") && l.some((x) => k.startsWith(`fx:${x.id}:`))) delete c.keyframes[k];
        l.splice(0, l.length);
        for (const ef of a.efectes) {
          const def = defEfecte(ef.efecte);
          if (!def || !(def.aplicaA as string[]).includes(t)) continue;
          const nou = nouId("fx");
          mapaF.set(ef.id, nou);
          const mid = ef.mascaraId ? mapaM.get(ef.mascaraId) ?? (mascaresDe(c)?.some((m) => m.id === ef.mascaraId) ? ef.mascaraId : null) : null;
          l.push({ ...clona(ef), id: nou, mascaraId: mid ?? undefined });
          if (!mid) delete l[l.length - 1].mascaraId;
        }
      }
      for (const [k, v] of Object.entries(a.keyframes)) {
        const [tipus, idOrig, ...resta] = k.split(":");
        const mapa = tipus === "fx" ? mapaF : mapaM;
        if ((tipus === "fx" && !efectes) || (tipus === "mask" && !mascares) || !mapa.has(idOrig)) continue;
        // Les animacions es conserven en temps relatiu (retallades a la durada del clip)
        const d = duradaClip(c);
        const kf = clona(v).filter((x) => x.t <= d + 1e-6);
        if (kf.length) (c.keyframes ??= {})[`${tipus}:${mapa.get(idOrig)}:${resta.join(":")}`] = kf;
      }
      if (fusio && (c.tipus === "video" || c.tipus === "imatge" || c.tipus === "fotograma" || c.tipus === "capa" || c.tipus === "sequencia" || c.tipus === "multicam")) {
        const x = c as { fusio?: ModeFusio };
        if (a.fusio && a.fusio !== "normal") x.fusio = a.fusio;
        else delete x.fusio;
      }
    }
  });
}

// ─── B7 · Capa d'ajust ────────────────────────────────────────────────────────

/** Crea una capa d'ajust (pista de vídeo nova a dalt de tot) de `t` a `t + durada` */
export function creaCapaAjust(e0: Edicio, t: number, durada: number, efectes: EfectePredefinit[] = []): { e: Edicio; id: string | null } {
  const id = nouId("aj");
  const clip: ClipAjust = {
    id,
    tipus: "ajust",
    inici: r3(Math.max(0, t)),
    nom: "Capa d'ajust",
    durada: r3(Math.max(0.1, durada)),
    opacitat: 1,
    efectes: efectes.filter((x) => defEfecte(x.efecte)).map((x) => ({ id: nouId("fx"), efecte: x.efecte as EfecteAplicat["efecte"], params: paramsAmbDefectes(x.efecte, x.params), actiu: true })),
    mascares: [],
  };
  // Pista de vídeo nova a dalt de les altres pistes de vídeo
  const p = afegeixPista(e0, "video", { nom: "Ajust" });
  if (!p.pistaId) return { e: e0, id: null };
  const e = insereixClip(p.e, clip, { pistaId: p.pistaId, t: clip.inici });
  return trobaClip(e, id) ? { e, id } : { e: e0, id: null };
}

// ─── B8/B9 · Màscares de color ────────────────────────────────────────────────

export function afegeixMascaraColor(e0: Edicio, clipId: string, forma: "bezier" | "qualificador", base?: Partial<Mascara>): { e: Edicio; id: string | null } {
  const f = trobaClip(e0, clipId);
  if (!f || !mascaresDe(f.clip, false) && f.clip.tipus !== "capa") return { e: e0, id: null };
  if ((mascaresDe(f.clip) ?? []).length >= 10) return { e: e0, id: null };
  const id = nouId("m");
  const m: Mascara = forma === "bezier" ? mascaraBezierNova(id) : { id, forma: "qualificador", cx: 0.5, cy: 0.5, w: 1, h: 1, rotacio: 0, ploma: 0, efecte: "limita", intensitat: 0, invertida: false, qualificador: clona(QUALIFICADOR_DEFECTE) };
  const e = muta(e0, (x) => {
    mascaresDe(trobaClip(x, clipId)!.clip, true)!.push({ ...m, ...base, id });
  });
  return { e, id };
}

export function canviaMascara(e0: Edicio, clipId: string, mascaraId: string, canvi: Partial<Omit<Mascara, "id">>): Edicio {
  const f = trobaClip(e0, clipId);
  if (!f || !mascaresDe(f.clip)?.some((m) => m.id === mascaraId)) return e0;
  return muta(e0, (x) => {
    const m = mascaresDe(trobaClip(x, clipId)!.clip)!.find((y) => y.id === mascaraId)!;
    Object.assign(m, clona(canvi));
  });
}

export function treuMascara(e0: Edicio, clipId: string, mascaraId: string): Edicio {
  const f = trobaClip(e0, clipId);
  if (!f || !mascaresDe(f.clip)?.some((m) => m.id === mascaraId)) return e0;
  return muta(e0, (x) => {
    const c = trobaClip(x, clipId)!.clip;
    const l = mascaresDe(c)!;
    l.splice(l.findIndex((m) => m.id === mascaraId), 1);
    if (c.keyframes) for (const k of Object.keys(c.keyframes)) if (k.startsWith(`mask:${mascaraId}:`)) delete c.keyframes[k];
    for (const ef of efectesVisuals(c) ?? []) if (ef.mascaraId === mascaraId) delete ef.mascaraId;
    const em = c.ext?.[EXT_MASCARES] as ExtMascares | undefined;
    if (em?.[mascaraId]) {
      delete em[mascaraId];
      if (!Object.keys(em).length) delete c.ext![EXT_MASCARES];
      if (c.ext && !Object.keys(c.ext).length) delete c.ext;
    }
  });
}

/** B9: expansió de la vora (px de referència) */
export function posaExpansioMascara(e0: Edicio, clipId: string, mascaraId: string, expansio: number): Edicio {
  const f = trobaClip(e0, clipId);
  if (!f || !mascaresDe(f.clip)?.some((m) => m.id === mascaraId)) return e0;
  const v = r3(clamp(expansio, -200, 200));
  return muta(e0, (x) => {
    const c = trobaClip(x, clipId)!.clip;
    const ext = { ...(c.ext ?? {}) };
    const em: ExtMascares = { ...((ext[EXT_MASCARES] as ExtMascares | undefined) ?? {}) };
    if (Math.abs(v) < 1e-6) delete em[mascaraId];
    else em[mascaraId] = { expansio: v };
    if (Object.keys(em).length) ext[EXT_MASCARES] = em;
    else delete ext[EXT_MASCARES];
    c.ext = Object.keys(ext).length ? ext : undefined;
  });
}

/**
 * B9: mou un punt (o una nansa) de la Bézier. Si el punt està animat
 * (`mask:<id>:p<i>x|y`), posa un fotograma clau a `tRel`; si no, canvia la base.
 */
export function mouPuntMascara(e0: Edicio, clipId: string, mascaraId: string, i: number, canvi: Partial<PuntBezier>, tRel = 0): Edicio {
  const f = trobaClip(e0, clipId);
  const m = f ? mascaresDe(f.clip)?.find((x) => x.id === mascaraId) : null;
  if (!f || !m?.punts?.[i]) return e0;
  return muta(e0, (x) => {
    const c = trobaClip(x, clipId)!.clip;
    const p = mascaresDe(c)!.find((y) => y.id === mascaraId)!.punts![i];
    for (const eix of ["x", "y"] as const) {
      const v = canvi[eix];
      if (v == null) continue;
      const k = `mask:${mascaraId}:p${i}${eix}`;
      const kfs = c.keyframes?.[k];
      if (kfs?.length) {
        const tt = r3(Math.max(0, tRel));
        const j = kfs.findIndex((y) => Math.abs(y.t - tt) < 1e-3);
        if (j >= 0) kfs[j].v = v;
        else {
          kfs.push({ t: tt, v, interp: kfs[kfs.length - 1]?.interp ?? "lineal" });
          kfs.sort((a, b) => a.t - b.t);
        }
      } else p[eix] = v;
    }
    if (canvi.ent !== undefined) p.ent = canvi.ent;
    if (canvi.sor !== undefined) p.sor = canvi.sor;
  });
}

/** B9: anima (o deixa d'animar) tots els punts de la màscara amb un fotograma clau a `tRel` */
export function alternaAnimacioMascara(e0: Edicio, clipId: string, mascaraId: string, tRel: number): Edicio {
  const f = trobaClip(e0, clipId);
  const m = f ? mascaresDe(f.clip)?.find((x) => x.id === mascaraId) : null;
  if (!f || !m?.punts?.length) return e0;
  const animada = Object.keys(f.clip.keyframes ?? {}).some((k) => k.startsWith(`mask:${mascaraId}:p`));
  return muta(e0, (x) => {
    const c = trobaClip(x, clipId)!.clip;
    if (animada) {
      for (const k of Object.keys(c.keyframes ?? {})) if (k.startsWith(`mask:${mascaraId}:p`)) delete c.keyframes![k];
      return;
    }
    c.keyframes ??= {};
    m.punts!.forEach((p, i) => {
      c.keyframes![`mask:${mascaraId}:p${i}x`] = [{ t: r3(Math.max(0, tRel)), v: p.x, interp: "suau" }];
      c.keyframes![`mask:${mascaraId}:p${i}y`] = [{ t: r3(Math.max(0, tRel)), v: p.y, interp: "suau" }];
    });
  });
}

/** B9: insereix un punt després de l'índex `i` (al mig del tram) */
export function afegeixPuntMascara(e0: Edicio, clipId: string, mascaraId: string, i: number, punt?: PuntBezier): Edicio {
  const f = trobaClip(e0, clipId);
  const m = f ? mascaresDe(f.clip)?.find((x) => x.id === mascaraId) : null;
  if (!f || !m?.punts || m.punts.length >= 64) return e0;
  const a = m.punts[i] ?? m.punts[m.punts.length - 1];
  const b = m.punts[(i + 1) % m.punts.length] ?? a;
  const nou: PuntBezier = punt ?? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, ent: null, sor: null };
  return muta(e0, (x) => {
    const c = trobaClip(x, clipId)!.clip;
    mascaresDe(c)!.find((y) => y.id === mascaraId)!.punts!.splice(i + 1, 0, nou);
    reindexaPuntsAnimats(c, mascaraId, (j) => (j > i ? j + 1 : j));
  });
}

export function treuPuntMascara(e0: Edicio, clipId: string, mascaraId: string, i: number): Edicio {
  const f = trobaClip(e0, clipId);
  const m = f ? mascaresDe(f.clip)?.find((x) => x.id === mascaraId) : null;
  if (!f || !m?.punts || m.punts.length <= 3 || !m.punts[i]) return e0;
  return muta(e0, (x) => {
    const c = trobaClip(x, clipId)!.clip;
    mascaresDe(c)!.find((y) => y.id === mascaraId)!.punts!.splice(i, 1);
    if (c.keyframes) {
      delete c.keyframes[`mask:${mascaraId}:p${i}x`];
      delete c.keyframes[`mask:${mascaraId}:p${i}y`];
    }
    reindexaPuntsAnimats(c, mascaraId, (j) => (j > i ? j - 1 : j));
  });
}

function reindexaPuntsAnimats(c: Clip, mascaraId: string, mapa: (i: number) => number): void {
  if (!c.keyframes) return;
  const pref = `mask:${mascaraId}:p`;
  const nous: Keyframes = {};
  for (const [k, v] of Object.entries(c.keyframes)) {
    const m = k.startsWith(pref) ? /^(\d+)([xy])$/.exec(k.slice(pref.length)) : null;
    if (!m) continue;
    nous[`${pref}${mapa(Number(m[1]))}${m[2]}`] = v;
    delete c.keyframes[k];
  }
  Object.assign(c.keyframes, nous);
}

/** B8/B9: limita una instància d'efecte a una màscara del clip (null = a tot el clip) */
export function limitaEfecteAMascara(e0: Edicio, clipId: string, instancia: string, mascaraId: string | null): Edicio {
  const f = trobaClip(e0, clipId);
  const ef = f ? efectesVisuals(f.clip)?.find((x) => x.id === instancia) : null;
  if (!f || !ef) return e0;
  if (mascaraId && !mascaresDe(f.clip)?.some((m) => m.id === mascaraId)) return e0;
  if ((ef.mascaraId ?? null) === mascaraId) return e0;
  return muta(e0, (x) => {
    const y = efectesVisuals(trobaClip(x, clipId)!.clip)!.find((z) => z.id === instancia)!;
    if (mascaraId) y.mascaraId = mascaraId;
    else delete y.mascaraId;
  });
}
