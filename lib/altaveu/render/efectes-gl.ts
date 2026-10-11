/**
 * Altaveu v3 (P6) — EFECTES de la biblioteca amb el camí GL (altaveu-gl). NOMÉS servidor.
 *
 * Un efecte `bib:*` amb `render: ["gl"]` no té equivalent ffmpeg: abans de
 * planificar, el tram del recurs que fa servir el clip [entrada, sortida] es
 * renderitza amb el shader (al ritme del recurs, sense velocitat) i el clip es
 * re-apunta a aquest fitxer (un «recurs» sintètic `gl-<clip>` amb
 * fitxerOffset = entrada). Així la velocitat, les rampes, el revers, el retall i
 * les transformacions continuen funcionant igual, i l'efecte (que ja hi és) es
 * treu de la llista del clip. Sense altaveu-gl l'efecte s'omet (registre:
 * ../render/registre/biblioteca-efectes.ts el deixa passar) i es registra l'avís.
 */

import fs from "fs/promises";
import path from "path";
import { logger } from "../../logger";
import { entradaBiblioteca, esRenderGl } from "../cataleg/biblioteca";
import { fsRenderEntrada, valorsUniforms } from "../biblioteca/glsl";
import type { Clip, Edicio, EfecteAplicat } from "../edicio";
import type { RecursMeta } from "../escena";
import { glDisponible, renderitzaEfecteGl, timeoutGlMs } from "./gl";
import type { EntornRender } from "./planificador";
import { clipDinsFinestra, type FinestraTemps } from "./finestra-clips";

export const PREFIX_RECURS_GL = "gl-";

/** Efectes actius d'un clip que van pel camí GL */
export function efectesGlDe(c: Clip): EfecteAplicat[] {
  if (c.tipus !== "video" && c.tipus !== "imatge") return [];
  return (c.efectes ?? []).filter((x) => {
    if (!x.actiu) return false;
    const e = entradaBiblioteca(x.efecte);
    return !!e && e.tipus === "efecte" && esRenderGl(e);
  });
}

function parell(x: number): number {
  return Math.max(2, Math.round(x / 2) * 2);
}

function recorre(e: Edicio, f: (c: Clip) => Clip): Edicio {
  const pistes = (ps: Edicio["pistes"]) => ps.map((p) => ({ ...p, clips: (p.clips as Clip[]).map(f) })) as Edicio["pistes"];
  return { ...e, pistes: pistes(e.pistes), ...(e.sequencies ? { sequencies: e.sequencies.map((s) => ({ ...s, pistes: pistes(s.pistes) })) } : {}) };
}

/**
 * Inversa del re-apuntament (per a la procedència, G6): els clips que apunten a
 * un recurs sintètic `gl-<clip>` tornen a apuntar al recurs original del clip
 * (segons l'edició d'abans de `preparaEfectesGl`). Els temps no canvien: el clip
 * sintètic conserva entrada/sortida en temps del recurs original.
 */
export function desfesRecursosGl(e: Edicio, original: Edicio): Edicio {
  const mapa = new Map<string, string>();
  const visita = (ps: Edicio["pistes"]) =>
    ps.forEach((p) => (p.clips as Clip[]).forEach((c) => (c.tipus === "video" || c.tipus === "imatge") && c.recursId && mapa.set(`${PREFIX_RECURS_GL}${c.id}`, c.recursId)));
  visita(original.pistes);
  original.sequencies?.forEach((s) => visita(s.pistes));
  if (!mapa.size) return e;
  return recorre(e, (c) => ((c.tipus === "video" || c.tipus === "imatge") && c.recursId && mapa.has(c.recursId) ? ({ ...c, recursId: mapa.get(c.recursId)! } as Clip) : c));
}

export interface OpcionsEfectesGl {
  dirTmp: string;
  /** escala de la sortida (previsualització 1/3): el fitxer intermedi es fa a aquesta mida */
  escala: number;
  signal?: AbortSignal;
  /** Només els clips que toquen aquesta finestra (fotograma de comprovació) */
  finestra?: FinestraTemps | null;
}

/**
 * Pre-renderitza els clips amb efectes GL i retorna l'edició re-apuntada.
 * `recursos` i `entorn` s'amplien amb els recursos sintètics.
 */
export async function preparaEfectesGl(e: Edicio, recursos: Map<string, RecursMeta>, entorn: EntornRender, op: OpcionsEfectesGl): Promise<Edicio> {
  const clips: Clip[] = [];
  const dins = op.finestra ? clipDinsFinestra(e, op.finestra) : () => true;
  const visita = (ps: Edicio["pistes"]) => ps.forEach((p) => (p.clips as Clip[]).forEach((c) => efectesGlDe(c).length && dins(c) && clips.push(c)));
  visita(e.pistes);
  e.sequencies?.forEach((s) => visita(s.pistes));
  if (!clips.length) return e;
  if (!(await glDisponible())) {
    logger.warn({ clips: clips.length }, "[altaveu] altaveu-gl no és disponible: els efectes GL de la biblioteca s'ometen");
    return e;
  }
  await fs.mkdir(op.dirTmp, { recursive: true });
  const fps = e.fps || 30;
  const fets = new Map<string, { id: string; cami: string; meta: RecursMeta; efectes: Set<string>; original: string }>();
  for (const c of clips) {
    if (op.signal?.aborted) break;
    if (c.tipus !== "video" && c.tipus !== "imatge") continue;
    const r = c.recursId ? recursos.get(c.recursId) : undefined;
    const font = c.recursId ? entorn.fitxer(c.recursId) : null;
    if (!r || !font || !r.amplada || !r.alcada) continue;
    const k = Math.min(1, Math.max(op.escala, 0.25));
    const w = parell(r.amplada * k);
    const h = parell(r.alcada * k);
    const efs = efectesGlDe(c);
    try {
      let cami = font;
      let entrada: string[];
      let durada: number;
      if (c.tipus === "video") {
        const de = Math.max(0, c.entrada - r.fitxerOffset);
        durada = Math.max(1 / fps, c.sortida - c.entrada);
        entrada = ["-ss", de.toFixed(3), "-t", (durada + 0.1).toFixed(3), "-i", font];
      } else {
        durada = 1 / fps;
        entrada = ["-i", font];
      }
      for (let i = 0; i < efs.length; i++) {
        const ef = efs[i];
        const b = entradaBiblioteca(ef.efecte)!;
        const ext = c.tipus === "imatge" ? "png" : "mkv";
        const sortida = path.join(op.dirTmp, `${c.id.replace(/[^\w-]/g, "_")}-${i}.${ext}`);
        await renderitzaEfecteGl({
          frag: fsRenderEntrada(b),
          uniforms: valorsUniforms(b, ef.params),
          entrada: i === 0 ? entrada : ["-i", cami],
          w,
          h,
          fps,
          durada,
          dirTmp: op.dirTmp,
          sortida,
          ambAudio: c.tipus === "video" && i === efs.length - 1,
          signal: op.signal,
          timeoutMs: timeoutGlMs(),
        });
        cami = sortida;
        if (c.tipus === "video" && i < efs.length - 1) entrada = ["-i", cami];
      }
      const id = `${PREFIX_RECURS_GL}${c.id}`;
      const meta: RecursMeta =
        c.tipus === "video"
          ? { ...r, id, amplada: w, alcada: h, fps, fitxerOffset: c.entrada, origenInici: c.entrada, origenFi: c.sortida, durada }
          : { ...r, id, amplada: w, alcada: h };
      fets.set(c.id, { id, cami, meta, efectes: new Set(efs.map((x) => x.id)), original: r.id });
    } catch (err) {
      if (op.signal?.aborted) throw err;
      logger.warn({ err: String(err), clip: c.id }, "[altaveu] No s'ha pogut aplicar l'efecte GL: s'omet");
    }
  }
  if (!fets.size) return e;
  for (const f of Array.from(fets.values())) recursos.set(f.id, f.meta);
  const fitxer = entorn.fitxer;
  const teAudio = entorn.teAudio;
  const perId = new Map(Array.from(fets.values()).map((f) => [f.id, f]));
  entorn.fitxer = (id) => perId.get(id)?.cami ?? fitxer(id);
  entorn.teAudio = (id) => teAudio?.(perId.get(id)?.original ?? id) ?? true;
  return recorre(e, (c) => {
    const f = fets.get(c.id);
    if (!f || (c.tipus !== "video" && c.tipus !== "imatge")) return c;
    return { ...c, recursId: f.id, efectes: c.efectes.filter((x) => !f.efectes.has(x.id)) } as Clip;
  });
}
