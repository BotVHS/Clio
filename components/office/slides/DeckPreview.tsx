"use client";

/**
 * Visor de presentacions (previsualització del Drive): diapositiva gran fidel,
 * miniatures (columna a l'esquerra o tira inferior en panells estrets), navegació
 * amb fletxes, comptador i botó «Presentar» a pantalla completa.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Play, AlertTriangle, EyeOff, StickyNote } from "lucide-react";
import type { DeckModel } from "@/lib/office/slides/model";
import { slideTitle } from "@/lib/office/slides/model";
import { LazySlideView, SlideStyles, SlideView } from "./render";
import { Presenter } from "./Presenter";

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

export function DeckPreview({ deck, truncated, warnings }: { deck: DeckModel; truncated: boolean; warnings?: string[] }) {
  const [rootRef, root] = useSize<HTMLDivElement>();
  const [stageRef, stage] = useSize<HTMLDivElement>();
  const [index, setIndex] = useState(0);
  const [presenting, setPresenting] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [showWarn, setShowWarn] = useState(true);
  const thumbsRef = useRef<HTMLDivElement>(null);
  const n = deck.slides.length;
  const narrow = root.w > 0 && root.w < 640;

  const go = useCallback((i: number) => setIndex(Math.max(0, Math.min(n - 1, i))), [n]);

  useEffect(() => {
    const el = thumbsRef.current?.querySelector<HTMLElement>(`[data-thumb="${index}"]`);
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [index]);

  // Navegació amb el teclat (si el focus és dins el visor o enlloc en concret)
  useEffect(() => {
    if (presenting) return;
    const onKey = (e: KeyboardEvent) => {
      const a = document.activeElement as HTMLElement | null;
      const inside = !!rootRef.current && !!a && rootRef.current.contains(a);
      if (!inside && a && a !== document.body) return;
      if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "PageDown" || (e.key === " " && inside)) { e.preventDefault(); setIndex((i) => Math.min(n - 1, i + 1)); }
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp" || e.key === "PageUp") { e.preventDefault(); setIndex((i) => Math.max(0, i - 1)); }
      else if (e.key === "Home") { e.preventDefault(); setIndex(0); }
      else if (e.key === "End") { e.preventDefault(); setIndex(n - 1); }
      else if (e.key === "F5") { e.preventDefault(); setPresenting(true); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [presenting, n, rootRef]);

  if (!n) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-8 text-text-tertiary text-[13px] p-24">
        <SlideStyles />
        Presentació sense diapositives
      </div>
    );
  }

  const slide = deck.slides[Math.min(index, n - 1)];
  const notesH = showNotes && slide.notes ? Math.min(160, Math.max(70, stage.h * 0.25)) : 0;
  const pad = narrow ? 12 : 24;
  const availW = Math.max(100, stage.w - pad * 2);
  const availH = Math.max(80, stage.h - pad * 2 - notesH);
  const slideW = Math.min(availW, availH * (deck.widthPt / deck.heightPt));
  const thumbW = narrow ? 104 : Math.max(120, Math.min(176, root.w * 0.16));
  const warn = warnings ?? [];

  return (
    <div ref={rootRef} className="flex flex-col h-full min-h-0 bg-[#e9ecef] outline-none" tabIndex={-1} aria-label="Previsualització de la presentació">
      <SlideStyles />
      {(truncated || (warn.length > 0 && showWarn)) && (
        <div className="shrink-0 flex items-start gap-8 px-12 py-6 bg-amber-50 border-b border-amber-100 text-[11.5px] text-amber-900">
          <AlertTriangle size={13} className="mt-[2px] shrink-0" />
          <div className="flex-1 min-w-0">
            {truncated && <div>Només es mostren les primeres {n} diapositives.</div>}
            {showWarn && warn.slice(0, 3).map((w, i) => <div key={i} className="truncate" title={w}>{w}</div>)}
          </div>
          {warn.length > 0 && <button type="button" className="text-amber-800 hover:underline shrink-0" onClick={() => setShowWarn(false)}>Amagar</button>}
        </div>
      )}
      <div className={`flex-1 min-h-0 flex ${narrow ? "flex-col" : "flex-row"}`}>
        {!narrow && (
          <div ref={thumbsRef} className="shrink-0 overflow-y-auto py-10 px-10 space-y-10 bg-surface border-r border-border" style={{ width: thumbW + 40 }} role="listbox" aria-label="Diapositives">
            {deck.slides.map((s, i) => (
              <button
                key={s.id}
                type="button"
                data-thumb={i}
                role="option"
                aria-selected={i === index}
                onClick={() => go(i)}
                className="flex items-start gap-6 w-full text-left group"
                title={slideTitle(s) || `Diapositiva ${i + 1}`}
              >
                <span className="w-[16px] text-right text-[10.5px] text-text-tertiary tabular-nums pt-2 shrink-0">{i + 1}</span>
                <span className={`relative block rounded-[3px] overflow-hidden ring-offset-1 ${i === index ? "ring-2 ring-[#b7472a]" : "ring-1 ring-border group-hover:ring-text-tertiary"} ${s.hidden ? "opacity-50" : ""}`}>
                  <LazySlideView deck={deck} slide={s} index={i} width={thumbW} />
                  {s.hidden && <EyeOff size={12} className="absolute right-3 top-3 text-text-secondary" />}
                </span>
              </button>
            ))}
          </div>
        )}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col">
          <div ref={stageRef} className="relative flex-1 min-h-0 flex flex-col items-center justify-center overflow-hidden" style={{ padding: pad }}>
            {stage.w > 0 && (
              <div className="shadow-[0_4px_18px_rgba(13,27,42,0.18)] rounded-[2px] overflow-hidden bg-white" onDoubleClick={() => setPresenting(true)}>
                <SlideView deck={deck} slide={slide} index={index} width={slideW} links />
              </div>
            )}
            {notesH > 0 && (
              <div className="mt-10 w-full overflow-auto bg-surface rounded-[6px] border border-border p-10 text-[12.5px] text-text-primary whitespace-pre-wrap" style={{ maxWidth: slideW, height: notesH - 10 }}>
                {slide.notes}
              </div>
            )}
            <button type="button" onClick={() => go(index - 1)} disabled={index === 0} aria-label="Diapositiva anterior" className="absolute left-6 top-1/2 -translate-y-1/2 w-[34px] h-[34px] rounded-full bg-white/85 shadow-card flex items-center justify-center text-text-secondary hover:text-text-primary disabled:opacity-0 transition-opacity">
              <ChevronLeft size={18} />
            </button>
            <button type="button" onClick={() => go(index + 1)} disabled={index >= n - 1} aria-label="Diapositiva següent" className="absolute right-6 top-1/2 -translate-y-1/2 w-[34px] h-[34px] rounded-full bg-white/85 shadow-card flex items-center justify-center text-text-secondary hover:text-text-primary disabled:opacity-0 transition-opacity">
              <ChevronRight size={18} />
            </button>
          </div>
          <div className="shrink-0 flex items-center gap-8 px-12 h-[40px] bg-surface border-t border-border">
            <span className="text-[12px] text-text-secondary tabular-nums whitespace-nowrap">Diapositiva {index + 1} de {n}</span>
            <span className="hidden sm:block text-[12px] text-text-tertiary truncate min-w-0">{slideTitle(slide)}</span>
            <span className="flex-1" />
            {deck.slides.some((s) => s.notes) && (
              <button type="button" onClick={() => setShowNotes((v) => !v)} aria-pressed={showNotes} className={`inline-flex items-center gap-5 h-[28px] px-8 rounded-small text-[12px] ${showNotes ? "bg-[#b7472a]/10 text-[#b7472a]" : "text-text-secondary hover:bg-background"}`}>
                <StickyNote size={13} /> Notes
              </button>
            )}
            <button type="button" onClick={() => setPresenting(true)} className="inline-flex items-center gap-6 h-[28px] px-10 rounded-small text-[12px] font-medium text-white bg-[#b7472a] hover:bg-[#9c3c23]" title="Presentar a pantalla completa (F5)">
              <Play size={12} fill="currentColor" /> Presentar
            </button>
          </div>
          {narrow && (
            <div ref={thumbsRef} className="shrink-0 flex gap-8 overflow-x-auto px-10 py-8 bg-surface border-t border-border" role="listbox" aria-label="Diapositives">
              {deck.slides.map((s, i) => (
                <button key={s.id} type="button" data-thumb={i} role="option" aria-selected={i === index} onClick={() => go(i)} className={`relative shrink-0 rounded-[3px] overflow-hidden ${i === index ? "ring-2 ring-[#b7472a]" : "ring-1 ring-border"} ${s.hidden ? "opacity-50" : ""}`}>
                  <LazySlideView deck={deck} slide={s} index={i} width={thumbW} />
                  <span className="absolute left-2 bottom-2 px-3 rounded-[2px] bg-black/50 text-white text-[9px] tabular-nums">{i + 1}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {presenting && <Presenter deck={deck} startIndex={index} onExit={(i) => { setPresenting(false); setIndex(i); }} />}
    </div>
  );
}
