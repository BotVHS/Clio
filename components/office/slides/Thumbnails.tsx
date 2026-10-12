"use client";

/**
 * Miniatures de diapositives (panell lateral, tira inferior en mòbil o
 * classificador): selecció múltiple, arrossegar per reordenar, menú contextual.
 */

import { memo, useRef, useState } from "react";
import { EyeOff, Sparkles, Star, Layers } from "lucide-react";
import type { DeckModel, SlideModel } from "@/lib/office/slides/model";
import { slideTitle } from "@/lib/office/slides/model";
import { LazySlideView } from "./render";

interface Props {
  deck: DeckModel;
  current: number;
  selected: Set<string>;
  onSelect: (index: number, mods: { shift: boolean; ctrl: boolean }) => void;
  onMove?: (ids: string[], toIndex: number) => void;
  onContextMenu?: (p: { x: number; y: number }, index: number | null) => void;
  onActivate?: (index: number) => void;
  layout: "vertical" | "horizontal" | "grid";
  thumbWidth: number;
  readOnly?: boolean;
  onKeyDown?: (e: React.KeyboardEvent) => void;
}

const Thumb = memo(function Thumb({ deck, slide, index, width, active, selected }: { deck: DeckModel; slide: SlideModel; index: number; width: number; active: boolean; selected: boolean }) {
  return (
    <span className={`relative block rounded-[3px] overflow-hidden bg-white transition-shadow ${active ? "ring-2 ring-[#b7472a] ring-offset-1" : selected ? "ring-2 ring-[#b7472a]/45 ring-offset-1" : "ring-1 ring-border group-hover:ring-text-tertiary"}`}>
      <span className={slide.hidden ? "block opacity-45" : "block"}>
        <LazySlideView deck={deck} slide={slide} index={index} width={width} />
      </span>
      {slide.hidden && <span className="absolute inset-0 flex items-center justify-center"><EyeOff size={16} className="text-text-secondary" /></span>}
    </span>
  );
});

export function Thumbnails({ deck, current, selected, onSelect, onMove, onContextMenu, onActivate, layout, thumbWidth, readOnly, onKeyDown }: Props) {
  const [dropAt, setDropAt] = useState<number | null>(null);
  const dragIds = useRef<string[] | null>(null);
  const horizontal = layout !== "vertical";

  const onDragOver = (e: React.DragEvent, i: number) => {
    if (!dragIds.current) return;
    e.preventDefault();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const after = horizontal ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2;
    setDropAt(after ? i + 1 : i);
  };

  return (
    <div
      role="listbox"
      aria-label="Diapositives"
      aria-multiselectable="true"
      tabIndex={0}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); onContextMenu?.({ x: e.clientX, y: e.clientY }, null); } }}
      className={
        layout === "grid" ? "flex flex-wrap content-start gap-x-20 gap-y-24 p-20 outline-none"
          : layout === "horizontal" ? "flex items-center gap-10 px-10 py-8 outline-none"
            : "flex flex-col gap-10 py-10 pl-6 pr-10 outline-none"
      }
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropAt(null); }}
      onDrop={(e) => {
        e.preventDefault();
        if (dragIds.current && dropAt !== null) onMove?.(dragIds.current, dropAt);
        dragIds.current = null;
        setDropAt(null);
      }}
    >
      {deck.slides.map((s, i) => {
        const anim = s.elements.some((el) => el.animation);
        const tr = s.transition && s.transition.type !== "none";
        const indicator = dropAt === i;
        return (
          <div key={s.id} className={layout === "grid" ? "relative" : "relative"}>
            {s.section && layout !== "horizontal" && (
              <div className={`flex items-center gap-4 text-[10.5px] font-semibold text-text-secondary ${layout === "grid" ? "absolute -top-[18px] left-0" : "pl-[22px] pb-4"}`}>
                <Layers size={11} /> <span className="truncate max-w-[150px]">{s.section}</span>
              </div>
            )}
            {indicator && <span aria-hidden className={horizontal ? "absolute -left-[7px] top-0 bottom-0 w-[3px] rounded bg-[#b7472a]" : "absolute left-[18px] right-0 -top-[7px] h-[3px] rounded bg-[#b7472a]"} />}
            <button
              type="button"
              role="option"
              aria-selected={selected.has(s.id)}
              aria-label={`Diapositiva ${i + 1}${slideTitle(s) ? `: ${slideTitle(s)}` : ""}${s.hidden ? " (amagada)" : ""}`}
              data-slide-index={i}
              draggable={!readOnly}
              onDragStart={(e) => {
                dragIds.current = selected.has(s.id) ? deck.slides.filter((x) => selected.has(x.id)).map((x) => x.id) : [s.id];
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", "clio-slide");
              }}
              onDragEnd={() => { dragIds.current = null; setDropAt(null); }}
              onDragOver={(e) => onDragOver(e, i)}
              onClick={(e) => onSelect(i, { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey })}
              onDoubleClick={() => onActivate?.(i)}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!selected.has(s.id)) onSelect(i, { shift: false, ctrl: false });
                onContextMenu?.({ x: e.clientX, y: e.clientY }, i);
              }}
              className={`group flex ${layout === "grid" ? "flex-col items-center gap-6" : layout === "horizontal" ? "flex-col items-center gap-2" : "items-start gap-6"} text-left outline-none focus-visible:ring-2 focus-visible:ring-[#b7472a]/40 rounded-[4px]`}
            >
              {layout === "vertical" && (
                <span className="w-[16px] flex flex-col items-end gap-3 pt-1 shrink-0">
                  <span className={`text-[11px] tabular-nums ${i === current ? "text-[#b7472a] font-semibold" : "text-text-tertiary"} ${s.hidden ? "line-through" : ""}`}>{i + 1}</span>
                  {(anim || tr) && <span className="text-text-tertiary" title={anim ? "Té animacions" : "Té transició"}>{anim ? <Star size={9} /> : <Sparkles size={9} />}</span>}
                </span>
              )}
              <Thumb deck={deck} slide={s} index={i} width={thumbWidth} active={i === current} selected={selected.has(s.id)} />
              {layout === "grid" && (
                <span className="flex items-center gap-6 text-[11.5px] text-text-secondary">
                  <span className={`tabular-nums ${s.hidden ? "line-through" : ""}`}>{i + 1}</span>
                  {(anim || tr) && (anim ? <Star size={10} /> : <Sparkles size={10} />)}
                </span>
              )}
              {layout === "horizontal" && <span className="text-[10px] text-text-tertiary tabular-nums">{i + 1}</span>}
            </button>
          </div>
        );
      })}
      {dropAt === deck.slides.length && <span aria-hidden className={horizontal ? "w-[3px] self-stretch rounded bg-[#b7472a]" : "ml-[22px] h-[3px] rounded bg-[#b7472a]"} />}
      {/* Zona final per deixar-hi diapositives */}
      <div
        className={horizontal ? "w-[40px] self-stretch shrink-0" : "h-[40px] shrink-0"}
        onDragOver={(e) => { if (dragIds.current) { e.preventDefault(); setDropAt(deck.slides.length); } }}
      />
    </div>
  );
}
