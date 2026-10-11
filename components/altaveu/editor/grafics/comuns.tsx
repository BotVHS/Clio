"use client";

/**
 * Peces comunes de la UI de títols i gràfics (P5): inserir capes, miniatures
 * pintades amb el mateix pintor que el visor i el render, i dades d'actius.
 */

import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ActiuResum } from "@/lib/altaveu/api";
import { afegeixGrafic, nouClipCapa } from "@/lib/altaveu/accions/grafics";
import { midaCapa } from "@/lib/altaveu/capes";
import { pintorCapa } from "@/lib/altaveu/capes/pintura";
import type { ClipCapa, ClipText } from "@/lib/altaveu/edicio";
import { altaveuFetch } from "../../useAltaveu";
import { ENTORN_NAVEGADOR, escoltaActius } from "../../motor/registre/capes/entorn";
import { useEditor, type EditorCtxValue } from "../EditorContext";
import { FOCUS } from "../ui";

export { altaveuFetch };

/** Insereix una capa (o un text) al capçal, en una pista de gràfics lliure, i la selecciona */
export function insereixGrafic(c: EditorCtxValue, clip: ClipCapa | ClipText, etiqueta = "Afegeix un gràfic"): void {
  if (!c.editable) return;
  c.ed.canvia(etiqueta, (e) => afegeixGrafic(e, clip));
  c.selecciona([clip.id]);
}

export function insereixCapa(c: EditorCtxValue, capa: string, props?: Record<string, unknown>, extra: { durada?: number; x?: number; y?: number; nom?: string } = {}): void {
  const clip = nouClipCapa(capa, c.format, c.rep.t, { props, ...extra });
  insereixGrafic(c, clip);
}

/** Miniatura d'una capa (pintor compartit) en un llenç petit */
export function MiniaturaCapa({ capa, props, t = 1.5, w = 88, h = 64, fons = "#141414" }: { capa: string; props: Record<string, unknown>; t?: number; w?: number; h?: number; fons?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { format } = useEditor();
  const clau = JSON.stringify(props);
  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    const pintor = pintorCapa(capa);
    if (!cv || !ctx || !pintor) return;
    const pinta = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = fons;
      ctx.fillRect(0, 0, cv.width, cv.height);
      const m = midaCapa(capa, props, format);
      const k = Math.min((cv.width * 0.86) / Math.max(1, m.w), (cv.height * 0.86) / Math.max(1, m.h));
      const lw = Math.max(2, Math.round(m.w * k));
      const lh = Math.max(2, Math.round(m.h * k));
      const off = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(lw, lh) : Object.assign(document.createElement("canvas"), { width: lw, height: lh });
      const octx = off.getContext("2d") as CanvasRenderingContext2D | null;
      if (!octx) return;
      pintor.pinta(octx, { props, durada: 5 }, { tRel: t, w: lw, h: lh, escala: k, durada: 5 }, ENTORN_NAVEGADOR);
      ctx.drawImage(off as CanvasImageSource, (cv.width - lw) / 2, (cv.height - lh) / 2);
    };
    pinta();
    return escoltaActius(pinta);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capa, clau, t, w, h, fons, format]);
  return <canvas ref={ref} aria-hidden style={{ width: w, height: h }} className="block rounded-[2px]" />;
}

/** Botó de galeria (miniatura + nom) */
export function BotoGaleria({ nom, onClick, children, title, disabled }: { nom: string; onClick: () => void; children: React.ReactNode; title?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title ?? nom}
      className={`flex flex-col items-center gap-4 p-4 rounded-[4px] hover:bg-studio-4 text-studio-text-2 hover:text-studio-text disabled:opacity-35 ${FOCUS}`}
    >
      {children}
      <span className="text-[11px] truncate max-w-full">{nom}</span>
    </button>
  );
}

/** Actius pujats visibles d'un tipus (FONT, LOTTIE) */
export function useActius(tipus: "FONT" | "LOTTIE", enabled = true) {
  return useQuery({
    queryKey: ["altaveu", "actius", tipus],
    queryFn: () => altaveuFetch<{ actius: ActiuResum[] }>(`/api/altaveu/actius?tipus=${tipus}`).then((r) => r.actius),
    enabled,
    staleTime: 60_000,
  });
}

/** Missatge d'error llegible */
export function missatge(err: unknown): string {
  return err instanceof Error ? err.message : "No s'ha pogut completar";
}
