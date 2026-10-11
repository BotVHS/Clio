/**
 * Altaveu v3 — PRE-RENDERS (camí alternatiu del render, contracte v3 §3.1).
 *
 * Abans de planificar el render, feina.ts crida `preparaPrerenders`: per a
 * cada clip que una implementació del registre gestiona en mode «prerender»
 * (seqüència niada, Lottie, document PDF, text ric per píxel…), genera un
 * fitxer al directori temporal. El planificador (pur) el fa servir com una
 * entrada de vídeo/imatge més a través de `EntornRender.prerender(clipId)`.
 *
 * Propietari: P3 (C4 `renderitzaSequencia`); P5 i P6 hi depenen (coordinar).
 */

import type { FormatClip } from "../base";
import { clipsDeTotesLesSequencies, type Edicio } from "../edicio";
import type { RecursMeta } from "../escena";
import { expandeixEdicio } from "../expansors";
import type { EntornRender } from "./planificador";
import { implClip } from "./registre";
import type { CtxPrerender, FitxerPrerender } from "./registre/tipus";

export interface OpcionsPrerender {
  dirTmp: string;
  format: FormatClip;
  escala: number;
  recursos: Map<string, RecursMeta>;
  entorn: EntornRender;
  signal?: AbortSignal;
  renderitzaSequencia?: CtxPrerender["renderitzaSequencia"];
}

/** Clips de l'edició (ja expandida per al render) que cal pre-renderitzar. */
export function clipsAPrerenderitzar(e: Edicio): string[] {
  return clipsDeTotesLesSequencies(e)
    .filter((c) => implClip(c)?.mode === "prerender")
    .map((c) => c.id);
}

/** Genera els pre-renders (en sèrie: el servidor no té GPU i el render ja fa servir tots els nuclis). */
export async function preparaPrerenders(e0: Edicio, op: OpcionsPrerender): Promise<Map<string, FitxerPrerender>> {
  const e = expandeixEdicio(e0, { ambit: "render", recursos: op.recursos });
  const out = new Map<string, FitxerPrerender>();
  const ctx: CtxPrerender = { dirTmp: op.dirTmp, format: op.format, fps: e.fps || 30, escala: op.escala, edicio: e, recursos: op.recursos, entorn: op.entorn, signal: op.signal, renderitzaSequencia: op.renderitzaSequencia };
  for (const c of clipsDeTotesLesSequencies(e)) {
    const impl = implClip(c);
    if (impl?.mode !== "prerender" || !impl.prerender) continue;
    if (op.signal?.aborted) break;
    out.set(c.id, await impl.prerender(c, ctx));
  }
  return out;
}
