/**
 * Altaveu v3 (P5, E3/E11) — actius pujats disponibles per al RENDER en aquest
 * procés: animacions Lottie (VideoActiu LOTTIE) ja llegides. Les fonts són a
 * ./fonts.ts (registre compartit). El servidor ho omple abans de renderitzar
 * (./actius-server.ts: preparaActiusRender); els pintors per CPU ho llegeixen
 * a través de l'entorn de pintura (render/registre/clips/canvas-node.ts).
 * Pur (sense Node): també el fan servir els tests.
 */

import type { AnimacioLottie } from "../capes/lottie/tipus";

const LOTTIES = new Map<string, AnimacioLottie>();

export function registraLottieActiu(id: string, anim: AnimacioLottie): void {
  LOTTIES.set(id, anim);
}

export function lottieActiu(id: string): AnimacioLottie | null {
  return LOTTIES.get(id) ?? null;
}

/** Ids d'actius LOTTIE que fa servir una edició */
export function lottiesDeEdicio(e: unknown): string[] {
  const out = new Set<string>();
  const visita = (v: unknown) => {
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) return v.forEach(visita);
    const o = v as Record<string, unknown>;
    if (o.tipus === "capa" && o.capa === "lottie") {
      const p = o.props as { origen?: string; ref?: string } | undefined;
      if (p?.origen === "actiu" && typeof p.ref === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(p.ref)) out.add(p.ref);
    }
    for (const x of Object.values(o)) if (x && typeof x === "object") visita(x);
  };
  visita(e);
  return Array.from(out);
}
