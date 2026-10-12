"use client";

/**
 * Llenç d'edició d'una diapositiva: selecció (clic, Maj/Ctrl, rectangle), moure,
 * redimensionar (8 nanses, Maj = proporció), girar (Maj = 15°), guies intel·ligents i
 * ajust magnètic a la diapositiva i a la resta d'elements, quadrícula, regles,
 * edició de text in situ i arrossegar fitxers.
 */

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Lock } from "lucide-react";
import { round2, type DeckModel, type SlideElement, type SlideModel, type TableElement } from "@/lib/office/slides/model";
import { isLineGeometry } from "@/lib/office/slides/geometry";
import { bbox, expandGroups, tableHeight } from "@/lib/office/slides/ops";
import { ElementView, SlideContent, type CellEditing } from "./render";

export const ACCENT = "#b7472a";

export interface EditingTarget {
  id: string;
  cell?: [number, number];
  initial?: "all" | "end" | "replace" | { x: number; y: number };
}

export interface CellSel { id: string; r0: number; c0: number; r1: number; c1: number }

interface Props {
  deck: DeckModel;
  slide: SlideModel;
  index: number;
  zoom: number;
  selection: Set<string>;
  setSelection: (s: Set<string>) => void;
  editing: EditingTarget | null;
  onStartEdit: (t: EditingTarget) => void;
  onStopEdit: () => void;
  /** Editor de text per a l'element (o cel·la) en edició */
  renderEditor: (el: SlideElement, cell?: [number, number]) => ReactNode;
  updateElements: (fn: (els: SlideElement[]) => SlideElement[], coalesce?: string) => void;
  readOnly?: boolean;
  showGrid?: boolean;
  showGuides?: boolean;
  showRuler?: boolean;
  snap?: boolean;
  cellSel: CellSel | null;
  setCellSel: (c: CellSel | null) => void;
  onFitScale?: (id: string, s: number) => void;
  onContextMenu?: (p: { x: number; y: number }, elId: string | null) => void;
  onDropFiles?: (files: File[], at: { x: number; y: number }) => void;
  onImageDoubleClick?: (id: string) => void;
  /** Mode de dibuix: la propera arrossegada crea un element */
  drawMode?: { kind: string; label: string } | null;
  onDraw?: (rect: { x: number; y: number; w: number; h: number }, shift: boolean) => void;
}

type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
const HANDLES: { h: Handle; x: number; y: number; cursor: string }[] = [
  { h: "nw", x: -1, y: -1, cursor: "nwse-resize" }, { h: "n", x: 0, y: -1, cursor: "ns-resize" }, { h: "ne", x: 1, y: -1, cursor: "nesw-resize" },
  { h: "e", x: 1, y: 0, cursor: "ew-resize" }, { h: "se", x: 1, y: 1, cursor: "nwse-resize" }, { h: "s", x: 0, y: 1, cursor: "ns-resize" },
  { h: "sw", x: -1, y: 1, cursor: "nesw-resize" }, { h: "w", x: -1, y: 0, cursor: "ew-resize" },
];

interface Guide { axis: "x" | "y"; pos: number; from: number; to: number }

type Drag =
  | { mode: "move"; start: { x: number; y: number }; orig: Map<string, SlideElement>; moved: boolean; key: string; clone?: boolean }
  | { mode: "resize"; start: { x: number; y: number }; orig: Map<string, SlideElement>; handle: { x: number; y: number }; key: string; box: { x: number; y: number; w: number; h: number } }
  | { mode: "rotate"; center: { x: number; y: number }; orig: SlideElement; key: string; startAngle: number }
  | { mode: "marquee"; start: { x: number; y: number }; additive: boolean; base: Set<string> }
  | { mode: "draw"; start: { x: number; y: number } }
  | { mode: "cells"; id: string; r: number; c: number };

let dragCounter = 0;

export function Canvas(props: Props) {
  const {
    deck, slide, index, zoom, selection, setSelection, editing, onStartEdit, onStopEdit, renderEditor, updateElements, readOnly,
    showGrid, showGuides, showRuler, snap = true, cellSel, setCellSel, onFitScale, onContextMenu, onDropFiles, onImageDoubleClick, drawMode, onDraw,
  } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [drop, setDrop] = useState(false);
  const slideRef = useRef(slide);
  slideRef.current = slide;
  const W = deck.widthPt, H = deck.heightPt;

  const toSlide = useCallback((cx: number, cy: number) => {
    const r = wrapRef.current!.getBoundingClientRect();
    return { x: (cx - r.left) / zoom, y: (cy - r.top) / zoom };
  }, [zoom]);

  const selectable = (el: SlideElement | undefined) => !!el && !el.hidden && !el.locked;

  const findEl = (target: EventTarget | null): SlideElement | undefined => {
    const node = (target as HTMLElement | null)?.closest?.("[data-el-id]") as HTMLElement | null;
    if (!node) return undefined;
    // Elements dins la previsualització d'un SmartArt: es selecciona el contenidor
    let top: HTMLElement | null = node;
    while (top?.parentElement?.closest("[data-el-id]")) top = top.parentElement.closest("[data-el-id]") as HTMLElement;
    const id = top?.dataset.elId;
    return slideRef.current.elements.find((e) => e.id === id);
  };

  // ─── Snapping ──────────────────────────────────────────────────────────────
  const snapTargets = useCallback((exclude: Set<string>) => {
    const xs: { v: number; from: number; to: number }[] = [{ v: 0, from: 0, to: H }, { v: W / 2, from: 0, to: H }, { v: W, from: 0, to: H }];
    const ys: { v: number; from: number; to: number }[] = [{ v: 0, from: 0, to: W }, { v: H / 2, from: 0, to: W }, { v: H, from: 0, to: W }];
    for (const e of slideRef.current.elements) {
      if (exclude.has(e.id) || e.hidden || e.rotation) continue;
      if (e.inherited && e.w >= W * 0.95) continue;
      for (const v of [e.x, e.x + e.w / 2, e.x + e.w]) xs.push({ v, from: e.y, to: e.y + e.h });
      for (const v of [e.y, e.y + e.h / 2, e.y + e.h]) ys.push({ v, from: e.x, to: e.x + e.w });
    }
    return { xs, ys };
  }, [W, H]);

  const computeSnap = (box: { x: number; y: number; w: number; h: number }, exclude: Set<string>, edges: { x: number[]; y: number[] } | null = null) => {
    const thr = 6 / zoom;
    const { xs, ys } = snapTargets(exclude);
    const cand = edges ?? { x: [box.x, box.x + box.w / 2, box.x + box.w], y: [box.y, box.y + box.h / 2, box.y + box.h] };
    let dx = 0, dy = 0, bx = thr + 1, by = thr + 1;
    const gs: Guide[] = [];
    for (const c of cand.x) for (const t of xs) { const d = t.v - c; if (Math.abs(d) < Math.abs(bx) && Math.abs(d) <= thr) { bx = d; dx = d; } }
    for (const c of cand.y) for (const t of ys) { const d = t.v - c; if (Math.abs(d) < Math.abs(by) && Math.abs(d) <= thr) { by = d; dy = d; } }
    if (Math.abs(bx) <= thr) {
      for (const c of cand.x) for (const t of xs) if (Math.abs(t.v - (c + dx)) < 0.01) gs.push({ axis: "x", pos: t.v, from: Math.min(t.from, box.y + dy), to: Math.max(t.to, box.y + dy + box.h) });
    }
    if (Math.abs(by) <= thr) {
      for (const c of cand.y) for (const t of ys) if (Math.abs(t.v - (c + dy)) < 0.01) gs.push({ axis: "y", pos: t.v, from: Math.min(t.from, box.x + dx), to: Math.max(t.to, box.x + dx + box.w) });
    }
    return { dx: Math.abs(bx) <= thr ? dx : 0, dy: Math.abs(by) <= thr ? dy : 0, guides: gs };
  };

  // ─── Arrossegar ────────────────────────────────────────────────────────────
  useEffect(() => {
    const onMove = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d || !wrapRef.current) return;
      const p = toSlide(ev.clientX, ev.clientY);
      if (d.mode === "move") {
        let dx = p.x - d.start.x, dy = p.y - d.start.y;
        if (!d.moved && Math.hypot(dx * zoom, dy * zoom) < 3) return;
        d.moved = true;
        if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        const origs = [...d.orig.values()];
        const box0 = bbox(origs);
        let gs: Guide[] = [];
        if (snap && !ev.altKey) {
          const s = computeSnap({ ...box0, x: box0.x + dx, y: box0.y + dy }, new Set(d.orig.keys()));
          dx += s.dx; dy += s.dy; gs = s.guides;
        }
        setGuides(gs);
        updateElements((els) => els.map((e) => {
          const o = d.orig.get(e.id);
          return o ? { ...e, x: round2(o.x + dx), y: round2(o.y + dy) } as SlideElement : e;
        }), d.key);
      } else if (d.mode === "resize") {
        const origs = [...d.orig.values()];
        if (origs.length === 1 && origs[0].rotation) {
          const o = origs[0];
          const t = ((o.rotation ?? 0) * Math.PI) / 180;
          const ddx = p.x - d.start.x, ddy = p.y - d.start.y;
          const lx = ddx * Math.cos(t) + ddy * Math.sin(t), ly = -ddx * Math.sin(t) + ddy * Math.cos(t);
          let w = o.w + d.handle.x * lx, h = o.h + d.handle.y * ly;
          if (ev.shiftKey && d.handle.x && d.handle.y) { const k = Math.max(w / o.w, h / o.h); w = o.w * k; h = o.h * k; }
          w = Math.max(4, w); h = Math.max(4, h);
          const cx0 = o.x + o.w / 2, cy0 = o.y + o.h / 2;
          const ncx = d.handle.x ? d.handle.x * (w - o.w) / 2 : 0, ncy = d.handle.y ? d.handle.y * (h - o.h) / 2 : 0;
          const cx = cx0 + ncx * Math.cos(t) - ncy * Math.sin(t), cy = cy0 + ncx * Math.sin(t) + ncy * Math.cos(t);
          updateElements((els) => els.map((e) => (e.id === o.id ? resized(o, cx - w / 2, cy - h / 2, w, h) : e)), d.key);
          return;
        }
        const b = d.box;
        let x0 = b.x, y0 = b.y, x1 = b.x + b.w, y1 = b.y + b.h;
        if (d.handle.x < 0) x0 = Math.min(p.x, x1 - 4); else if (d.handle.x > 0) x1 = Math.max(p.x, x0 + 4);
        if (d.handle.y < 0) y0 = Math.min(p.y, y1 - 4); else if (d.handle.y > 0) y1 = Math.max(p.y, y0 + 4);
        const lineOnly = origs.length === 1 && origs[0].type === "shape" && isLineGeometry(origs[0].geometry);
        if (ev.shiftKey && d.handle.x && d.handle.y && b.w && b.h) {
          const k = Math.max((x1 - x0) / b.w, (y1 - y0) / b.h);
          const nw = b.w * k, nh = b.h * k;
          if (d.handle.x < 0) x0 = x1 - nw; else x1 = x0 + nw;
          if (d.handle.y < 0) y0 = y1 - nh; else y1 = y0 + nh;
        }
        let gs: Guide[] = [];
        if (snap && !ev.altKey && !(ev.shiftKey && d.handle.x && d.handle.y)) {
          const ex = d.handle.x < 0 ? [x0] : d.handle.x > 0 ? [x1] : [];
          const ey = d.handle.y < 0 ? [y0] : d.handle.y > 0 ? [y1] : [];
          const s = computeSnap({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, new Set(d.orig.keys()), { x: ex, y: ey });
          if (d.handle.x < 0) x0 += s.dx; else if (d.handle.x > 0) x1 += s.dx;
          if (d.handle.y < 0) y0 += s.dy; else if (d.handle.y > 0) y1 += s.dy;
          gs = s.guides;
        }
        setGuides(gs);
        const kx = b.w ? (x1 - x0) / b.w : 1, ky = b.h ? (y1 - y0) / b.h : 1;
        updateElements((els) => els.map((e) => {
          const o = d.orig.get(e.id);
          if (!o) return e;
          const w = lineOnly ? o.w * kx : Math.max(2, o.w * kx), h = lineOnly ? o.h * ky : Math.max(2, o.h * ky);
          return resized(o, x0 + (o.x - b.x) * kx, y0 + (o.y - b.y) * ky, w, h);
        }), d.key);
      } else if (d.mode === "rotate") {
        const ang = (Math.atan2(p.y - d.center.y, p.x - d.center.x) * 180) / Math.PI + 90;
        let rot = ((ang % 360) + 360) % 360;
        if (ev.shiftKey) rot = Math.round(rot / 15) * 15 % 360;
        else for (const s of [0, 90, 180, 270, 360]) if (Math.abs(rot - s) < 3) rot = s % 360;
        updateElements((els) => els.map((e) => (e.id === d.orig.id ? { ...e, rotation: round2(rot) || undefined } as SlideElement : e)), d.key);
      } else if (d.mode === "marquee" || d.mode === "draw") {
        const x = Math.min(d.start.x, p.x), y = Math.min(d.start.y, p.y);
        let w = Math.abs(p.x - d.start.x), h = Math.abs(p.y - d.start.y);
        if (d.mode === "draw" && ev.shiftKey) { const m = Math.max(w, h); w = m; h = m; }
        setMarquee({ x, y, w, h });
        if (d.mode === "marquee") {
          const hit = new Set(d.additive ? d.base : []);
          for (const e of slideRef.current.elements) {
            if (!selectable(e)) continue;
            if (e.x >= x && e.y >= y && e.x + e.w <= x + w && e.y + e.h <= y + h) hit.add(e.id);
          }
          setSelection(expandGroups(slideRef.current, hit));
        }
      } else if (d.mode === "cells") {
        const cell = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest?.("[data-cell]") as HTMLElement | null;
        const tbl = cell?.closest("[data-table-id]") as HTMLElement | null;
        if (cell && tbl?.dataset.tableId === d.id) {
          const [r, c] = cell.dataset.cell!.split(":").map(Number);
          setCellSel({ id: d.id, r0: d.r, c0: d.c, r1: r, c1: c });
        }
      }
    };
    const onUp = (ev: PointerEvent) => {
      const d = dragRef.current;
      dragRef.current = null;
      setGuides([]);
      if (d?.mode === "draw") {
        const p = toSlide(ev.clientX, ev.clientY);
        const x = Math.min(d.start.x, p.x), y = Math.min(d.start.y, p.y);
        let w = Math.abs(p.x - d.start.x), h = Math.abs(p.y - d.start.y);
        if (ev.shiftKey) { const m = Math.max(w, h); w = m; h = m; }
        onDraw?.({ x, y, w, h }, ev.shiftKey);
      }
      setMarquee(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toSlide, zoom, snap, updateElements, setSelection, setCellSel, onDraw]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button === 2) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const p = toSlide(e.clientX, e.clientY);
    if (drawMode && !readOnly) {
      e.preventDefault();
      dragRef.current = { mode: "draw", start: p };
      setMarquee({ x: p.x, y: p.y, w: 0, h: 0 });
      return;
    }
    const el = findEl(e.target);
    if (editing && el?.id === editing.id && !editing.cell) return;
    if (!selectable(el)) {
      if (editing) onStopEdit();
      setCellSel(null);
      const additive = e.shiftKey || e.ctrlKey || e.metaKey;
      dragRef.current = { mode: "marquee", start: p, additive, base: new Set(selection) };
      if (!additive) setSelection(new Set());
      return;
    }
    e.preventDefault();
    const target = el!;
    // Taules: clic a una cel·la
    if (target.type === "table" && selection.has(target.id) && !e.shiftKey) {
      const cell = (e.target as HTMLElement).closest("[data-cell]") as HTMLElement | null;
      if (cell) {
        const [r, c] = cell.dataset.cell!.split(":").map(Number);
        if (editing?.id === target.id && editing.cell && editing.cell[0] === r && editing.cell[1] === c) return;
        if (editing) onStopEdit();
        setCellSel({ id: target.id, r0: r, c0: c, r1: r, c1: c });
        if (!readOnly) dragRef.current = { mode: "cells", id: target.id, r, c };
        return;
      }
    }
    if (editing) onStopEdit();
    setCellSel(null);
    let sel: Set<string>;
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      sel = new Set(selection);
      const group = expandGroups(slide, [target.id]);
      const on = selection.has(target.id);
      group.forEach((id) => (on ? sel.delete(id) : sel.add(id)));
      setSelection(sel);
      if (on) return;
    } else if (!selection.has(target.id)) {
      sel = expandGroups(slide, [target.id]);
      setSelection(sel);
    } else sel = selection;
    if (readOnly) return;
    const orig = new Map<string, SlideElement>();
    for (const x of slide.elements) if (sel.has(x.id) && !x.locked) orig.set(x.id, x);
    if (!orig.size) return;
    dragRef.current = { mode: "move", start: p, orig, moved: false, key: `drag-${++dragCounter}` };
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if (readOnly) return;
    const el = findEl(e.target);
    if (!selectable(el)) return;
    const target = el!;
    if (target.type === "text" || target.type === "shape") {
      if (target.type === "shape" && isLineGeometry(target.geometry)) return;
      setSelection(new Set([target.id]));
      onStartEdit({ id: target.id, initial: { x: e.clientX, y: e.clientY } });
    } else if (target.type === "table") {
      const cell = (e.target as HTMLElement).closest("[data-cell]") as HTMLElement | null;
      if (cell) {
        const [r, c] = cell.dataset.cell!.split(":").map(Number);
        setSelection(new Set([target.id]));
        setCellSel({ id: target.id, r0: r, c0: c, r1: r, c1: c });
        onStartEdit({ id: target.id, cell: [r, c], initial: { x: e.clientX, y: e.clientY } });
      }
    } else if (target.type === "image") onImageDoubleClick?.(target.id);
  };

  const startResize = (e: React.PointerEvent, h: { x: number; y: number }) => {
    e.stopPropagation();
    e.preventDefault();
    if (readOnly) return;
    if (editing) onStopEdit();
    const orig = new Map<string, SlideElement>();
    for (const x of slide.elements) if (selection.has(x.id) && !x.locked) orig.set(x.id, x);
    if (!orig.size) return;
    dragRef.current = { mode: "resize", start: toSlide(e.clientX, e.clientY), orig, handle: h, key: `drag-${++dragCounter}`, box: bbox([...orig.values()]) };
  };

  const startRotate = (e: React.PointerEvent, el: SlideElement) => {
    e.stopPropagation();
    e.preventDefault();
    if (readOnly || el.locked) return;
    dragRef.current = { mode: "rotate", center: { x: el.x + el.w / 2, y: el.y + el.h / 2 }, orig: el, key: `drag-${++dragCounter}`, startAngle: el.rotation ?? 0 };
  };

  const selected = slide.elements.filter((e) => selection.has(e.id));
  const single = selected.length === 1 ? selected[0] : null;
  const groupBox = selected.length > 1 ? bbox(selected) : null;

  const renderElement = (el: SlideElement, node: ReactNode): ReactNode => {
    if (editing && editing.id === el.id) {
      if (el.type === "table" && editing.cell) {
        const cellEditing: CellEditing = { r: editing.cell[0], c: editing.cell[1], overlay: renderEditor(el, editing.cell) };
        return <ElementView key={el.id} el={el} opts={{ ctx: { slideNo: index + 1, prompts: true }, cellEditing, cellSel: cellSel?.id === el.id ? cellSel : undefined }} />;
      }
      if (el.type === "text" || el.type === "shape") {
        return <ElementView key={el.id} el={{ ...el, text: el.text ?? { paragraphs: [{ runs: [] }] } }} opts={{ ctx: { slideNo: index + 1, prompts: true }, editing: true, textOverlay: renderEditor(el) }} />;
      }
    }
    if (el.type === "table" && cellSel?.id === el.id) {
      return <ElementView key={el.id} el={el} opts={{ ctx: { slideNo: index + 1, prompts: true }, cellSel }} />;
    }
    return node;
  };

  const hb = 8; // mida de nansa (px)
  const handleStyle = (x: number, y: number, cursor: string): CSSProperties => ({
    position: "absolute",
    left: `calc(${(x + 1) * 50}% - ${hb / 2}px)`,
    top: `calc(${(y + 1) * 50}% - ${hb / 2}px)`,
    width: hb, height: hb,
    background: "#fff",
    border: `1.5px solid ${ACCENT}`,
    borderRadius: x && y ? 2 : 1,
    cursor,
    pointerEvents: "auto",
    touchAction: "none",
  });

  // Nanses grans al tacte
  const isTouch = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  const handleExtra = isTouch ? { boxShadow: "0 0 0 8px rgba(183,71,42,0.001)" } : {};

  const rulerTicks = (len: number, vertical: boolean) => {
    const cm = 72 / 2.54;
    const ticks: ReactNode[] = [];
    for (let i = 0; i * cm <= len + 0.1; i++) {
      const pos = i * cm * zoom;
      ticks.push(
        <div key={i} style={vertical ? { position: "absolute", top: pos, left: 0, right: 0, borderTop: "1px solid #b9c2cc" } : { position: "absolute", left: pos, top: 0, bottom: 0, borderLeft: "1px solid #b9c2cc" }}>
          {i > 0 && zoom * cm > 18 && (
            <span style={{ position: "absolute", fontSize: 9, color: "#7b8794", ...(vertical ? { left: 2, top: 1 } : { left: 2, top: 1 }) }}>{i}</span>
          )}
        </div>,
      );
    }
    return ticks;
  };

  return (
    <div className="relative" style={{ width: W * zoom, height: H * zoom }}>
      {showRuler && (
        <>
          <div aria-hidden className="absolute bg-surface border border-border overflow-hidden" style={{ left: 0, top: -20, width: W * zoom, height: 16 }}>{rulerTicks(W, false)}</div>
          <div aria-hidden className="absolute bg-surface border border-border overflow-hidden" style={{ left: -20, top: 0, width: 16, height: H * zoom }}>{rulerTicks(H, true)}</div>
        </>
      )}
      <div
        ref={wrapRef}
        data-slide-canvas=""
        className="absolute inset-0 shadow-[0_2px_10px_rgba(13,27,42,0.12),0_0_0_1px_rgba(13,27,42,0.06)] bg-white"
        style={{ touchAction: "none", cursor: drawMode ? "crosshair" : undefined }}
        onPointerDown={onPointerDown}
        onDoubleClick={onDoubleClick}
        onContextMenu={(e) => {
          e.preventDefault();
          const el = findEl(e.target);
          const id = selectable(el) ? el!.id : null;
          if (id && !selection.has(id)) setSelection(expandGroups(slide, [id]));
          onContextMenu?.({ x: e.clientX, y: e.clientY }, id);
        }}
        onDragOver={(e) => { if (onDropFiles && e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDrop(true); } }}
        onDragLeave={() => setDrop(false)}
        onDrop={(e) => {
          setDrop(false);
          if (!onDropFiles || !e.dataTransfer.files.length) return;
          e.preventDefault();
          onDropFiles(Array.from(e.dataTransfer.files), toSlide(e.clientX, e.clientY));
        }}
      >
        <div style={{ position: "absolute", left: 0, top: 0, transform: `scale(${zoom})`, transformOrigin: "0 0" }}>
          <SlideContent deck={deck} slide={slide} index={index} prompts renderElement={renderElement} onFitScale={onFitScale} />
        </div>
        {showGrid && (
          <div aria-hidden className="absolute inset-0 pointer-events-none" style={{
            backgroundImage: `linear-gradient(to right, rgba(0,0,0,0.09) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,0,0,0.09) 1px, transparent 1px)`,
            backgroundSize: `${18 * zoom}px ${18 * zoom}px`,
          }} />
        )}
        {showGuides && (
          <>
            <div aria-hidden className="absolute pointer-events-none" style={{ left: (W / 2) * zoom, top: 0, bottom: 0, borderLeft: "1px dashed rgba(120,120,120,0.6)" }} />
            <div aria-hidden className="absolute pointer-events-none" style={{ top: (H / 2) * zoom, left: 0, right: 0, borderTop: "1px dashed rgba(120,120,120,0.6)" }} />
          </>
        )}
        {drop && <div className="absolute inset-0 pointer-events-none border-2 border-dashed" style={{ borderColor: ACCENT, background: "rgba(183,71,42,0.06)" }} />}

        {/* Selecció */}
        <div className="absolute inset-0 pointer-events-none">
          {selected.map((el) => {
            const isEditing = editing?.id === el.id && !editing.cell;
            const h = el.type === "table" ? Math.max(el.h, tableHeight(el as TableElement)) : el.h;
            return (
              <div
                key={el.id}
                style={{
                  position: "absolute",
                  left: el.x * zoom, top: el.y * zoom, width: Math.max(1, el.w * zoom), height: Math.max(1, h * zoom),
                  transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
                  outline: `${isEditing ? "1px dashed" : "1.5px solid"} ${ACCENT}`,
                  outlineOffset: 0,
                }}
              >
                {el.locked && (
                  <span className="absolute -top-[18px] left-0 inline-flex items-center gap-2 px-4 rounded-[3px] text-[10px] text-white" style={{ background: ACCENT }}>
                    <Lock size={9} /> Bloquejat
                  </span>
                )}
                {single === el && !readOnly && !el.locked && (
                  <>
                    {HANDLES.filter((hd) => !(el.type === "shape" && isLineGeometry(el.geometry)) || hd.h === "nw" || hd.h === "se" || hd.h === "ne" || hd.h === "sw").map((hd) => (
                      <div key={hd.h} style={{ ...handleStyle(hd.x, hd.y, hd.cursor), ...handleExtra }} onPointerDown={(e) => startResize(e, { x: hd.x, y: hd.y })} />
                    ))}
                    {!(el.type === "shape" && isLineGeometry(el.geometry)) && el.type !== "table" && (
                      <>
                        <div style={{ position: "absolute", left: "50%", top: -22, height: 14, borderLeft: `1px solid ${ACCENT}` }} />
                        <div
                          title="Girar (Maj: passos de 15°)"
                          style={{ position: "absolute", left: `calc(50% - 6px)`, top: -30, width: 12, height: 12, borderRadius: 6, background: "#fff", border: `1.5px solid ${ACCENT}`, cursor: "grab", pointerEvents: "auto", touchAction: "none", ...handleExtra }}
                          onPointerDown={(e) => startRotate(e, el)}
                        />
                      </>
                    )}
                  </>
                )}
              </div>
            );
          })}
          {groupBox && !readOnly && (
            <div style={{ position: "absolute", left: groupBox.x * zoom, top: groupBox.y * zoom, width: groupBox.w * zoom, height: groupBox.h * zoom, outline: `1px dashed ${ACCENT}` }}>
              {HANDLES.map((hd) => (
                <div key={hd.h} style={{ ...handleStyle(hd.x, hd.y, hd.cursor), ...handleExtra }} onPointerDown={(e) => startResize(e, { x: hd.x, y: hd.y })} />
              ))}
            </div>
          )}
          {guides.map((g, i) => (
            <div key={i} style={g.axis === "x"
              ? { position: "absolute", left: g.pos * zoom, top: g.from * zoom, height: (g.to - g.from) * zoom, borderLeft: "1px solid #E5484D" }
              : { position: "absolute", top: g.pos * zoom, left: g.from * zoom, width: (g.to - g.from) * zoom, borderTop: "1px solid #E5484D" }} />
          ))}
          {marquee && (
            <div style={{ position: "absolute", left: marquee.x * zoom, top: marquee.y * zoom, width: marquee.w * zoom, height: marquee.h * zoom, border: `1px ${drawMode ? "solid" : "dashed"} ${ACCENT}`, background: "rgba(183,71,42,0.07)" }} />
          )}
        </div>
      </div>
    </div>
  );
}

/** Element redimensionat (les taules reparteixen columnes i files proporcionalment) */
function resized(o: SlideElement, x: number, y: number, w: number, h: number): SlideElement {
  if (o.type === "table") {
    const kx = o.w ? w / o.w : 1;
    const th = tableHeight(o) || o.h;
    const ky = th ? h / th : 1;
    return { ...o, x: round2(x), y: round2(y), w: round2(w), h: round2(h), cols: o.cols.map((c) => round2(c * kx)), rows: o.rows.map((r) => ({ ...r, h: round2(Math.max(8, r.h * ky)) })) };
  }
  let flipH = o.flipH, flipV = o.flipV;
  let nx = x, ny = y, nw = w, nh = h;
  if (nw < 0) { nx += nw; nw = -nw; flipH = !flipH; }
  if (nh < 0) { ny += nh; nh = -nh; flipV = !flipV; }
  return { ...o, x: round2(nx), y: round2(ny), w: round2(nw), h: round2(nh), flipH: flipH || undefined, flipV: flipV || undefined } as SlideElement;
}
