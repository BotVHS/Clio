/**
 * Altaveu v3 — PRE-RENDERS (camí alternatiu del render, contracte v3 §3.1).
 *
 * Abans de planificar el render, feina.ts crida `preparaPrerenders`: per a
 * cada clip que una implementació del registre gestiona en mode «prerender»
 * (seqüència niada, rampa de velocitat, revers, Lottie, document PDF, text ric
 * per píxel…), genera un fitxer al directori temporal (o el reprèn de la
 * memòria cau). El planificador (pur) el fa servir com una entrada de
 * vídeo/imatge més a través de `EntornRender.prerender(clipId)`.
 *
 * Ordre: primer els clips que no són seqüències (també els de dins de les
 * seqüències niades) i després les seqüències, de la més interior a la més
 * exterior, perquè el render d'una seqüència ja trobi fets els pre-renders
 * dels seus clips.
 *
 * Propietari: P3 (C4 `renderitzaSequencia`, C1/C2); P5 i P6 hi depenen.
 */

import fs from "node:fs/promises";
import path from "node:path";
import type { FormatClip } from "../base";
import { clipsDeTotesLesSequencies, trobaSequencia, vistaSequencia, type Clip, type Edicio, type MarcaV2 } from "../edicio";
import type { RecursMeta } from "../escena";
import { expandeixEdicio } from "../expansors";
import { argsRender, construeixFiltre } from "./filtres";
import { planificaRender, type EntornRender } from "./planificador";
import { implClip } from "./registre";
import { ambCache, executaFfmpeg, podaCache, posaDirCache, retemporitza } from "./registre/clips/retemps";
import type { CtxPrerender, FitxerPrerender } from "./registre/tipus";
import { clipDinsFinestra, type FinestraTemps } from "./finestra-clips";

export interface OpcionsPrerender {
  dirTmp: string;
  format: FormatClip;
  escala: number;
  recursos: Map<string, RecursMeta>;
  entorn: EntornRender;
  signal?: AbortSignal;
  renderitzaSequencia?: CtxPrerender["renderitzaSequencia"];
  /** v3 (P3): directori de memòria cau dels pre-renders (per projecte); sense, no n'hi ha */
  dirCache?: string | null;
  /** Només els clips que toquen aquesta finestra de la línia de temps (fotograma de comprovació) */
  finestra?: FinestraTemps | null;
}

/** Clips de l'edició (ja expandida per al render) que cal pre-renderitzar. */
export function clipsAPrerenderitzar(e: Edicio): string[] {
  // P5: els expansors de render poden crear clips que cal pre-renderitzar (text ric → capa «text-ric»)
  return clipsDeTotesLesSequencies(expandeixEdicio(e, { ambit: "render", recursos: new Map() }))
    .filter((c) => implClip(c)?.mode === "prerender")
    .map((c) => c.id);
}

/** Profunditat de niament d'una seqüència (0 = no conté cap seqüència niada) */
function profunditat(e: Edicio, id: string, vistes: Set<string> = new Set()): number {
  if (vistes.has(id)) return 0;
  const q = trobaSequencia(e, id);
  if (!q) return 0;
  vistes.add(id);
  let d = 0;
  for (const p of q.pistes) for (const c of p.clips as Clip[]) if (c.tipus === "sequencia") d = Math.max(d, 1 + profunditat(e, c.sequenciaId, vistes));
  vistes.delete(id);
  return d;
}

/** Ordre de pre-render: no-seqüències primer; seqüències de dins cap a fora. */
export function ordrePrerender(e: Edicio): Clip[] {
  const clips = clipsDeTotesLesSequencies(e).filter((c) => implClip(c)?.mode === "prerender");
  const prof = new Map<string, number>();
  const pes = (c: Clip) => {
    if (c.tipus !== "sequencia") return -1;
    if (!prof.has(c.sequenciaId)) prof.set(c.sequenciaId, profunditat(e, c.sequenciaId));
    return prof.get(c.sequenciaId)!;
  };
  return clips.map((c, i) => ({ c, i, p: pes(c) })).sort((a, b) => a.p - b.p || a.i - b.i).map((x) => x.c);
}

/** Genera els pre-renders (en sèrie: el servidor no té GPU i el render ja fa servir tots els nuclis). */
export async function preparaPrerenders(e0: Edicio, op: OpcionsPrerender): Promise<Map<string, FitxerPrerender>> {
  const e = expandeixEdicio(e0, { ambit: "render", recursos: op.recursos });
  const out = new Map<string, FitxerPrerender>();
  // L'entorn dels renders interns (seqüències) ja veu els pre-renders fets fins ara
  const entornIntern: EntornRender = { ...op.entorn, prerender: (id) => out.get(id) ?? op.entorn.prerender?.(id) ?? null };
  const ctx: CtxPrerender = { dirTmp: op.dirTmp, format: op.format, fps: e.fps || 30, escala: op.escala, edicio: e, recursos: op.recursos, entorn: entornIntern, signal: op.signal, renderitzaSequencia: op.renderitzaSequencia };
  ctx.renderitzaSequencia ??= renderitzadorSequencies(ctx);
  posaDirCache(ctx, op.dirCache);
  const dins = op.finestra ? clipDinsFinestra(e, op.finestra) : null;
  for (const c of ordrePrerender(e)) {
    if (dins && !dins(c)) continue;
    const impl = implClip(c);
    if (impl?.mode !== "prerender" || !impl.prerender) continue;
    if (op.signal?.aborted) break;
    out.set(c.id, await impl.prerender(c, ctx));
  }
  await podaCache(op.dirCache);
  return out;
}

/**
 * Renderitzador de seqüències niades (C4) per a `CtxPrerender.renderitzaSequencia`:
 * renderitza la seqüència SENCERA un cop (vídeo + àudio, sense marca ni
 * normalització del màster, que ja farà la seqüència de fora) amb el mateix
 * planificador i filtres que l'exportació, i en retorna el tram demanat
 * (sencer, si `de = 0` i `a` arriba al final). Memòria cau per contingut.
 */
export function renderitzadorSequencies(ctx: CtxPrerender, marca?: MarcaV2 | null): NonNullable<CtxPrerender["renderitzaSequencia"]> {
  const fetes = new Map<string, Promise<FitxerPrerender>>();
  const sencera = (id: string): Promise<FitxerPrerender> => {
    let p = fetes.get(id);
    if (!p) {
      p = renderitzaSencera(ctx, id, marca);
      fetes.set(id, p);
    }
    return p;
  };
  return async (id, { de, a }) => {
    const f = await sencera(id);
    if (de <= 1e-3 && a >= f.durada - 1e-3) return f;
    const ss = Math.max(0, de);
    const tram = Math.min(f.durada, a) - ss;
    return retemporitza(ctx, { cami: f.cami, ss, tram, teVideo: true, teAudio: f.teAudio, w: f.amplada, h: f.alcada }, { velocitat: 1 }, { etiqueta: `${id}-${ss.toFixed(3)}` });
  };
}

let comptador = 0;

async function renderitzaSencera(ctx: CtxPrerender, id: string, marca?: MarcaV2 | null): Promise<FitxerPrerender> {
  const vista0 = vistaSequencia(ctx.edicio, id);
  const vista: Edicio = { ...vista0, audioMaster: { ...vista0.audioMaster, normalitzar: false, limitador: false } };
  const dir = path.join(ctx.dirTmp, `seq-${id}-${comptador++}`);
  await fs.mkdir(dir, { recursive: true });
  const entorn: EntornRender = { ...ctx.entorn, dirTmp: dir };
  // Clau de contingut: la seqüència (i les que conté), els fitxers dels recursos i el format
  const recursosUsats = Array.from(new Set(clipsDeTotesLesSequencies(vista).flatMap((c) => ("recursId" in c && c.recursId ? [c.recursId] : [])))).sort();
  const fitxers = recursosUsats.map((r) => ctx.entorn.fitxer(r));
  const clau = { v: 1, seq: id, pistes: vista.pistes, transicions: vista.transicions, subtitols: vista.subtitols, sequencies: vista.sequencies, seguiments: vista.seguiments, format: ctx.format, escala: ctx.escala, fps: ctx.fps, fitxers };
  let durada = 0;
  let W = 0;
  let H = 0;
  const gr = planificaRender(vista, ctx.recursos, entorn, { format: ctx.format, escala: ctx.escala, marca: marca ?? null });
  durada = gr.durada;
  W = gr.W;
  H = gr.H;
  const cami = await ambCache(ctx, clau, ".mp4", async (sortida) => {
    const f = construeixFiltre(gr, entorn);
    for (const x of f.auxiliars) await fs.writeFile(x.cami, x.contingut, "utf8");
    const script = path.join(dir, "filtre.txt");
    await fs.writeFile(script, f.filtre, "utf8");
    const rapid = ctx.escala < 0.99;
    const args = argsRender(gr, f, { sortida, mode: "mp4", preset: rapid ? "ultrafast" : "veryfast", crf: rapid ? 24 : 16, audioKbps: 192, filtreScript: script }).filter((x, i, arr) => !(x === "-progress" || arr[i - 1] === "-progress"));
    await executaFfmpeg(args, { signal: ctx.signal, timeoutMs: Math.round((15 * durada + 120) * 1000) });
  });
  return { cami, amplada: W, alcada: H, durada, teAudio: true };
}
