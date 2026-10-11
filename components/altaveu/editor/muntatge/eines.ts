"use client";

/**
 * Eines de la línia de temps del paquet P3 (C3, C8):
 *   - «slide» (U): arrossega el clip i els veïns l'absorbeixen;
 *   - «tall J/L» (Maj+U): arrossega només el punt d'edició de l'àudio enllaçat
 *     (meitat esquerra del clip: J, l'àudio entra abans; dreta: L, continua després);
 *   - «reemplaça»: clic sobre un clip = reemplaça'l amb la font marcada.
 */

import { ArrowLeftRight, AudioLines, Replace } from "lucide-react";
import { slideClipMuntatge, tallJL } from "@/lib/altaveu/accions/muntatge";
import type { Edicio } from "@/lib/altaveu/edicio";
import { duradaClip } from "@/lib/altaveu/temps";
import type { CtxEinaClip, EinaTimeline } from "../registre/tipus";
import { reemplacaSeleccionat } from "./accions";

/** Arrossegament horitzontal amb increments (cada pas aplica el delta nou sobre l'estat actual) */
function arrossega(ctx: CtxEinaClip, etiqueta: string, aplica: (e: Edicio, delta: number) => Edicio): void {
  const el = ctx.ev.currentTarget as HTMLElement;
  const pps = el.getBoundingClientRect().width / Math.max(0.01, duradaClip(ctx.clip));
  const x0 = ctx.ev.clientX;
  let fet = 0;
  const clau = `${etiqueta}:${ctx.clip.id}:${Date.now()}`;
  const mou = (ev: PointerEvent) => {
    const delta = Math.round(((ev.clientX - x0) / pps) * 100) / 100;
    const d = delta - fet;
    if (Math.abs(d) < 0.01) return;
    fet = delta;
    ctx.c.ed.canvia(etiqueta, (x) => aplica(x, d), clau);
  };
  const acaba = () => {
    window.removeEventListener("pointermove", mou);
    window.removeEventListener("pointerup", acaba);
    window.removeEventListener("pointercancel", acaba);
    ctx.c.ed.tancaGrup();
  };
  window.addEventListener("pointermove", mou);
  window.addEventListener("pointerup", acaba);
  window.addEventListener("pointercancel", acaba);
}

export const EINES_P3: EinaTimeline[] = [
  {
    id: "p3.slide",
    nom: "Slide",
    icona: ArrowLeftRight,
    tecla: "U",
    ordre: 45,
    cursor: "cursor-ew-resize",
    clipPointerDown: (ctx) => {
      if (!ctx.c.editable || ctx.pista.bloquejada) return false;
      ctx.ev.stopPropagation();
      ctx.c.selecciona([ctx.clip.id]);
      arrossega(ctx, "Slide", (x, d) => slideClipMuntatge(x, ctx.clip.id, d, { limits: ctx.c.limits }));
      return true;
    },
  },
  {
    id: "p3.jl",
    nom: "Tall J/L",
    icona: AudioLines,
    tecla: "Maj+U",
    ordre: 46,
    cursor: "cursor-col-resize",
    clipPointerDown: (ctx) => {
      if (!ctx.c.editable || ctx.clip.tipus !== "video") return false;
      ctx.ev.stopPropagation();
      ctx.c.selecciona([ctx.clip.id]);
      const r = (ctx.ev.currentTarget as HTMLElement).getBoundingClientRect();
      const costat = ctx.ev.clientX - r.left < r.width / 2 ? "inici" : "fi";
      // L: arrossegar a la dreta allarga l'àudio; J: arrossegar a l'esquerra l'avança
      arrossega(ctx, costat === "fi" ? "Tall L" : "Tall J", (x, d) => tallJL(x, ctx.clip.id, costat, costat === "fi" ? d : -d, { limits: ctx.c.limits }));
      return true;
    },
  },
  {
    id: "p3.reemplaca",
    nom: "Reemplaça amb la font",
    icona: Replace,
    ordre: 47,
    cursor: "cursor-copy",
    clipPointerDown: ({ c, ev, clip }) => {
      if (!c.editable) return false;
      ev.stopPropagation();
      c.selecciona([clip.id]);
      // la selecció s'aplica al render següent: es passa per l'estat actual
      reemplacaSeleccionat({ ...c, seleccio: [clip.id] });
      return true;
    },
  },
];
