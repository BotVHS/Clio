"use client";

/**
 * Graella virtualitzada sobre canvas: un contenidor amb barres de desplaçament
 * natives i un canvas «sticky» que només dibuixa el que és visible (aguanta
 * centenars de milers de files). Gestiona la selecció amb el ratolí i el tacte,
 * capçaleres, redimensionament, ansa d'emplenar, botons de filtre i de llista,
 * notes emergents i gràfics flotants (moure/redimensionar).
 */

import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Filter, Pencil, Trash2 } from "lucide-react";
import { MAX_COLS, MAX_ROWS, parseRange, type ChartModel, type RangeAddr } from "@/lib/office/sheet/model";
import type { SheetStore } from "@/lib/office/sheet/store";
import { buildAxes, colAtScreen, headerSizes, rangeRect, rowAtScreen, screenX, screenY, type Geometry } from "./layout";
import { ACCENT, renderGrid, type RefHighlight, type Selection } from "./render";
import { ChartSvg, chartData } from "./ChartView";

export interface GridOverlayApi {
  geometry: Geometry;
  /** Rectangle (coordenades del visor) d'una cel·la, ampliat a la combinació */
  cellRect: (r: number, c: number) => { x: number; y: number; w: number; h: number };
}

export interface GridHandle {
  cellRect: (r: number, c: number) => { x: number; y: number; w: number; h: number } | null;
  scrollToCell: (r: number, c: number) => void;
  geometry: () => Geometry | null;
  measureCtx: () => CanvasRenderingContext2D | null;
  /** Nombre de files visibles (Re Pàg / Av Pàg) */
  pageRows: () => number;
  /** Rectangle en pantalla (client) del visor */
  clientRect: () => DOMRect | null;
}

export type ContextTarget = { kind: "cell" } | { kind: "row"; index: number } | { kind: "col"; index: number } | { kind: "corner" };

interface GridProps {
  store: SheetStore;
  sheet: number;
  version: number;
  zoom: number;
  selection: Selection;
  readOnly?: boolean;
  preview?: boolean;
  showGridlines: boolean;
  showHeadings: boolean;
  editingCell: { r: number; c: number } | null;
  refHighlights?: RefHighlight[];
  copyRange?: RangeAddr | null;
  /** Mode d'inserir referències en una fórmula */
  pointMode?: boolean;
  pointRange?: RangeAddr | null;
  onPoint?: (range: RangeAddr, phase: "start" | "move" | "end", additive: boolean) => void;
  onSelect: (sel: Selection) => void;
  onDoubleClickCell?: (r: number, c: number) => void;
  onContextMenu?: (pt: { x: number; y: number }, target: ContextTarget) => void;
  onFill?: (src: RangeAddr, target: RangeAddr, copy: boolean) => void;
  onFillDouble?: () => void;
  onResize?: (axis: "row" | "col", index: number, px: number) => void;
  onAutoFit?: (axis: "row" | "col", index: number) => void;
  onGrow?: (axis: "row" | "col") => void;
  onZoom?: (delta: number) => void;
  onFilterClick?: (col: number, rect: DOMRect) => void;
  onListClick?: (r: number, c: number, rect: DOMRect) => void;
  onChartsChange?: (charts: ChartModel[]) => void;
  onChartEdit?: (id: string) => void;
  onLinkOpen?: (link: string) => void;
  overlay?: (api: GridOverlayApi) => ReactNode;
  /** Focus al teclat (p. ex. reenfocar l'editor ocult després d'un clic) */
  onGridPointerDown?: (pointerType?: string) => void;
}

type Drag =
  | { kind: "select"; anchor: { r: number; c: number }; additive: boolean; base: RangeAddr[] }
  | { kind: "cols"; anchor: number; additive: boolean; base: RangeAddr[] }
  | { kind: "rows"; anchor: number; additive: boolean; base: RangeAddr[] }
  | { kind: "point"; anchor: { r: number; c: number }; additive: boolean }
  | { kind: "fill"; src: RangeAddr; target: RangeAddr | null; copy: boolean }
  | { kind: "resize"; axis: "row" | "col"; index: number; start: number; startSize: number; size: number };

const EDGE = 4;

export const Grid = forwardRef<GridHandle, GridProps>(function Grid(props, ref) {
  const {
    store, sheet, version, zoom, selection, readOnly, preview, showGridlines, showHeadings, editingCell,
    refHighlights, copyRange, pointMode, pointRange,
  } = props;
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 600, h: 400 });
  const [scroll, setScroll] = useState({ left: 0, top: 0 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;
  const [cursor, setCursor] = useState("cell");
  const [hoverNote, setHoverNote] = useState<{ r: number; c: number; x: number; y: number } | null>(null);
  const [dashOffset, setDashOffset] = useState(0);
  const propsRef = useRef(props);
  propsRef.current = props;

  const sh = store.sheet(sheet);
  const rowCount = Math.max(sh.meta.rowCount, sh.usedRows + (preview ? 0 : 1), (sh.meta.freeze?.rows ?? 0) + 1);
  const colCount = Math.max(sh.meta.colCount, sh.usedCols + (preview ? 0 : 1), (sh.meta.freeze?.cols ?? 0) + 1);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const axes = useMemo(() => buildAxes(sh, zoom, rowCount, colCount), [sh, zoom, rowCount, colCount, version]);
  const { headerW, headerH } = headerSizes(rowCount, zoom, showHeadings);
  const fr = Math.min(sh.meta.freeze?.rows ?? 0, rowCount - 1), fc = Math.min(sh.meta.freeze?.cols ?? 0, colCount - 1);
  const g: Geometry = {
    rows: axes.rows, cols: axes.cols, zoom, headerW, headerH, fr, fc,
    frozenW: axes.cols.offset(fc), frozenH: axes.rows.offset(fr),
    viewW: size.w, viewH: size.h, scrollLeft: scroll.left, scrollTop: scroll.top,
  };
  const gRef = useRef(g);
  gRef.current = g;

  // Mida del visor
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Zoom amb Ctrl+roda (listener no passiu)
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      propsRef.current.onZoom?.(e.deltaY < 0 ? 10 : -10);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Animació del marc de copiar / punt
  useEffect(() => {
    if (!copyRange && !pointRange) return;
    const id = setInterval(() => setDashOffset((d) => (d + 1) % 16), 70);
    return () => clearInterval(id);
  }, [copyRange, pointRange]);

  // Filtre automàtic
  const filterHeader = useMemo(() => {
    const af = sh.meta.autoFilter ? parseRange(sh.meta.autoFilter) : null;
    return af ? { r: af.r1, c1: af.c1, c2: af.c2 } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sh, version]);
  const activeFilters = useMemo(() => new Set(Object.keys(sh.meta.filters ?? {}).map(Number)), [sh, version]); // eslint-disable-line react-hooks/exhaustive-deps

  const fillPreview = drag?.kind === "fill" ? drag.target : null;

  // Dibuix
  useLayoutEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    const W = Math.max(1, size.w), H = Math.max(1, size.h);
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      cv.style.width = W + "px"; cv.style.height = H + "px";
    }
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderGrid(ctx, {
      store, s: sheet, g, selection: preview && !selection ? null : selection, editingCell,
      refHighlights: refHighlights ?? [], copyRange: copyRange ?? null, dashOffset, fillPreview,
      showGridlines, showHeadings, showFillHandle: !readOnly && !preview && !editingCell,
      filterHeader, activeFilters, pointRange: pointRange ?? null,
    });
  });

  // ─── API imperativa ─────────────────────────────────────────────────────

  const cellRect = useCallback((r: number, c: number) => {
    const gg = gRef.current;
    const m = store.mergeAt(sheet, r, c);
    return m ? rangeRect(gg, m.r1, m.c1, m.r2, m.c2) : rangeRect(gg, r, c, r, c);
  }, [store, sheet]);

  const scrollToCell = useCallback((r: number, c: number) => {
    const el = scrollRef.current;
    const gg = gRef.current;
    if (!el) return;
    const m = store.mergeAt(sheet, r, c);
    const r1 = m?.r1 ?? r, c1 = m?.c1 ?? c;
    const r2 = m ? Math.min(m.r2, m.r1 + 3) : r, c2 = m ? Math.min(m.c2, m.c1 + 3) : c;
    const visH = gg.viewH - gg.headerH - gg.frozenH, visW = gg.viewW - gg.headerW - gg.frozenW;
    if (r1 >= gg.fr) {
      const y1 = gg.rows.offset(r1) - gg.frozenH, y2 = gg.rows.offset(r2 + 1) - gg.frozenH;
      if (y1 < el.scrollTop) el.scrollTop = y1;
      else if (y2 > el.scrollTop + visH) el.scrollTop = Math.min(y1, y2 - visH);
    }
    if (c1 >= gg.fc) {
      const x1 = gg.cols.offset(c1) - gg.frozenW, x2 = gg.cols.offset(c2 + 1) - gg.frozenW;
      if (x1 < el.scrollLeft) el.scrollLeft = x1;
      else if (x2 > el.scrollLeft + visW) el.scrollLeft = Math.min(x1, x2 - visW);
    }
    setScroll({ left: el.scrollLeft, top: el.scrollTop });
  }, [store, sheet]);

  useImperativeHandle(ref, () => ({
    cellRect,
    scrollToCell,
    geometry: () => gRef.current,
    measureCtx: () => canvasRef.current?.getContext("2d") ?? null,
    pageRows: () => Math.max(1, Math.floor((gRef.current.viewH - gRef.current.headerH - gRef.current.frozenH) / gRef.current.rows.def) - 1),
    clientRect: () => scrollRef.current?.getBoundingClientRect() ?? null,
  }), [cellRect, scrollToCell]);

  // ─── Proves de posició ──────────────────────────────────────────────────

  type Hit =
    | { kind: "cell"; r: number; c: number }
    | { kind: "col"; c: number; edge: number | null }
    | { kind: "row"; r: number; edge: number | null }
    | { kind: "corner" }
    | { kind: "fill" };

  const hitTest = useCallback((x: number, y: number): Hit => {
    const gg = gRef.current;
    const p = propsRef.current;
    if (!p.readOnly && !p.preview && !p.editingCell && p.selection.ranges.length) {
      const last = p.selection.ranges[p.selection.ranges.length - 1];
      if (last.r2 < MAX_ROWS - 1 || last.c2 < MAX_COLS - 1) {
        const rr = rangeRect(gg, last.r1, last.c1, Math.min(last.r2, gg.rows.count - 1), Math.min(last.c2, gg.cols.count - 1));
        const hx = rr.x + rr.w - 1, hy = rr.y + rr.h - 1;
        if (Math.abs(x - hx) <= 5 && Math.abs(y - hy) <= 5 && hx > gg.headerW && hy > gg.headerH) return { kind: "fill" };
      }
    }
    if (x < gg.headerW && y < gg.headerH) return { kind: "corner" };
    if (y < gg.headerH) {
      const c = colAtScreen(gg, x);
      // Vora de columna més propera
      const frozen = c < gg.fc;
      const right = screenX(gg, gg.cols.offset(c + 1), frozen);
      const left = screenX(gg, gg.cols.offset(c), frozen);
      let edge: number | null = null;
      if (Math.abs(x - right) <= EDGE) edge = c;
      else if (Math.abs(x - left) <= EDGE && c > 0) { edge = c - 1; while (edge > 0 && gg.cols.size(edge) === 0) edge--; }
      return { kind: "col", c, edge };
    }
    if (x < gg.headerW) {
      const r = rowAtScreen(gg, y);
      const frozen = r < gg.fr;
      const bottom = screenY(gg, gg.rows.offset(r + 1), frozen);
      const top = screenY(gg, gg.rows.offset(r), frozen);
      let edge: number | null = null;
      if (Math.abs(y - bottom) <= 3) edge = r;
      else if (Math.abs(y - top) <= 3 && r > 0) { edge = r - 1; while (edge > 0 && gg.rows.size(edge) === 0) edge--; }
      return { kind: "row", r, edge };
    }
    return { kind: "cell", r: rowAtScreen(gg, y), c: colAtScreen(gg, x) };
  }, []);

  const localPoint = (e: { clientX: number; clientY: number }) => {
    const rect = scrollRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const cellAt = (x: number, y: number) => {
    const gg = gRef.current;
    const cx = Math.max(gg.headerW + 1, Math.min(x, gg.viewW - 2));
    const cy = Math.max(gg.headerH + 1, Math.min(y, gg.viewH - 2));
    return { r: rowAtScreen(gg, cy), c: colAtScreen(gg, cx) };
  };

  const rangeOf = (a: { r: number; c: number }, b: { r: number; c: number }): RangeAddr =>
    store.expandToMerges(sheet, { r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c) });

  // ─── Autodesplaçament en arrossegar ─────────────────────────────────────

  const lastPt = useRef<{ x: number; y: number } | null>(null);
  const autoRef = useRef<number | null>(null);
  const updateDragAt = useRef<(x: number, y: number) => void>(() => {});

  const stopAuto = () => { if (autoRef.current) cancelAnimationFrame(autoRef.current); autoRef.current = null; };
  const autoScroll = () => {
    const el = scrollRef.current;
    const pt = lastPt.current;
    const gg = gRef.current;
    if (!el || !pt || !dragRef.current || dragRef.current.kind === "resize") { autoRef.current = null; return; }
    let dx = 0, dy = 0;
    if (pt.x > gg.viewW - 8) dx = Math.min(40, (pt.x - gg.viewW + 8) / 2 + 4);
    else if (pt.x < gg.headerW + gg.frozenW + 4 && dragRef.current.kind !== "rows") dx = -Math.min(40, (gg.headerW + gg.frozenW + 4 - pt.x) / 2 + 4);
    if (pt.y > gg.viewH - 8) dy = Math.min(40, (pt.y - gg.viewH + 8) / 2 + 4);
    else if (pt.y < gg.headerH + gg.frozenH + 4 && dragRef.current.kind !== "cols") dy = -Math.min(40, (gg.headerH + gg.frozenH + 4 - pt.y) / 2 + 4);
    if (dx || dy) {
      el.scrollLeft += dx;
      el.scrollTop += dy;
      setScroll({ left: el.scrollLeft, top: el.scrollTop });
      updateDragAt.current(pt.x, pt.y);
      autoRef.current = requestAnimationFrame(autoScroll);
    } else autoRef.current = null;
  };

  updateDragAt.current = (x: number, y: number) => {
    const d = dragRef.current;
    if (!d) return;
    const p = propsRef.current;
    const gg = gRef.current;
    if (d.kind === "select") {
      const cur = cellAt(x, y);
      const rg = rangeOf(d.anchor, cur);
      p.onSelect({ ranges: [...d.base, rg], active: p.selection.active, anchor: d.anchor });
    } else if (d.kind === "point") {
      const cur = cellAt(x, y);
      p.onPoint?.(rangeOf(d.anchor, cur), "move", d.additive);
    } else if (d.kind === "cols") {
      const c = colAtScreen(gg, Math.max(gg.headerW + 1, Math.min(x, gg.viewW - 2)));
      const rg = { r1: 0, c1: Math.min(d.anchor, c), r2: MAX_ROWS - 1, c2: Math.max(d.anchor, c) };
      p.onSelect({ ranges: [...d.base, rg], active: p.selection.active, anchor: { r: 0, c: d.anchor } });
    } else if (d.kind === "rows") {
      const r = rowAtScreen(gg, Math.max(gg.headerH + 1, Math.min(y, gg.viewH - 2)));
      const rg = { r1: Math.min(d.anchor, r), c1: 0, r2: Math.max(d.anchor, r), c2: MAX_COLS - 1 };
      p.onSelect({ ranges: [...d.base, rg], active: p.selection.active, anchor: { r: d.anchor, c: 0 } });
    } else if (d.kind === "fill") {
      const cur = cellAt(x, y);
      const s = d.src;
      let target: RangeAddr | null = null;
      const dDown = cur.r - s.r2, dUp = s.r1 - cur.r, dRight = cur.c - s.c2, dLeft = s.c1 - cur.c;
      const vert = Math.max(dDown, dUp), horiz = Math.max(dRight, dLeft);
      if (vert <= 0 && horiz <= 0) {
        // Dins l'origen: reduir (esborrar)
        target = cur.r < s.r2 && cur.r >= s.r1 && (s.r2 - cur.r) >= (s.c2 - cur.c) ? { ...s, r2: cur.r } : cur.c < s.c2 && cur.c >= s.c1 ? { ...s, c2: cur.c } : null;
      } else if (vert >= horiz) target = dDown > 0 ? { ...s, r2: cur.r } : { ...s, r1: cur.r };
      else target = dRight > 0 ? { ...s, c2: cur.c } : { ...s, c1: cur.c };
      setDrag({ ...d, target });
    } else if (d.kind === "resize") {
      const delta = (d.axis === "col" ? x : y) - d.start;
      setDrag({ ...d, size: Math.max(0, d.startSize + delta) });
    }
  };

  // ─── Interacció de tacte ────────────────────────────────────────────────

  const touch = useRef<{ x: number; y: number; t: number; moved: boolean; timer: ReturnType<typeof setTimeout> | null; id: number } | null>(null);
  const lastTap = useRef<{ t: number; r: number; c: number } | null>(null);

  const onPointerDown = (e: React.PointerEvent) => {
    const p = propsRef.current;
    p.onGridPointerDown?.(e.pointerType);
    const pt = localPoint(e);
    if (e.pointerType === "touch") {
      const t = { x: pt.x, y: pt.y, t: Date.now(), moved: false, timer: null as ReturnType<typeof setTimeout> | null, id: e.pointerId };
      t.timer = setTimeout(() => {
        if (!touch.current || touch.current.moved) return;
        const h = hitTest(pt.x, pt.y);
        if (h.kind === "cell") {
          const inSel = p.selection.ranges.some((rg) => h.r >= rg.r1 && h.r <= rg.r2 && h.c >= rg.c1 && h.c <= rg.c2);
          if (!inSel) p.onSelect({ ranges: [rangeOf(h, h)], active: h, anchor: h });
          p.onContextMenu?.({ x: e.clientX, y: e.clientY }, { kind: "cell" });
        }
        touch.current = null;
      }, 550);
      touch.current = t;
      return;
    }
    if (e.button !== 0 && e.button !== 2) return;
    const h = hitTest(pt.x, pt.y);
    if (e.button === 2) {
      // Clic dret: seleccionar si és fora de la selecció
      if (h.kind === "cell") {
        const inSel = p.selection.ranges.some((rg) => h.r >= rg.r1 && h.r <= rg.r2 && h.c >= rg.c1 && h.c <= rg.c2);
        if (!inSel && !p.pointMode) p.onSelect({ ranges: [rangeOf(h, h)], active: h, anchor: h });
      } else if (h.kind === "col") {
        const inSel = p.selection.ranges.some((rg) => rg.r1 === 0 && rg.r2 >= MAX_ROWS - 1 && h.c >= rg.c1 && h.c <= rg.c2);
        if (!inSel) p.onSelect({ ranges: [{ r1: 0, c1: h.c, r2: MAX_ROWS - 1, c2: h.c }], active: { r: 0, c: h.c }, anchor: { r: 0, c: h.c } });
      } else if (h.kind === "row") {
        const inSel = p.selection.ranges.some((rg) => rg.c1 === 0 && rg.c2 >= MAX_COLS - 1 && h.r >= rg.r1 && h.r <= rg.r2);
        if (!inSel) p.onSelect({ ranges: [{ r1: h.r, c1: 0, r2: h.r, c2: MAX_COLS - 1 }], active: { r: h.r, c: 0 }, anchor: { r: h.r, c: 0 } });
      }
      return;
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    lastPt.current = pt;
    const additive = e.ctrlKey || e.metaKey;
    const shift = e.shiftKey;
    const sel = p.selection;
    switch (h.kind) {
      case "fill": {
        const last = sel.ranges[sel.ranges.length - 1];
        setDrag({ kind: "fill", src: last, target: null, copy: e.ctrlKey || e.metaKey });
        break;
      }
      case "corner":
        p.onSelect({ ranges: [{ r1: 0, c1: 0, r2: MAX_ROWS - 1, c2: MAX_COLS - 1 }], active: { r: 0, c: 0 }, anchor: { r: 0, c: 0 } });
        break;
      case "col": {
        if (h.edge !== null && !p.preview && !p.readOnly) {
          setDrag({ kind: "resize", axis: "col", index: h.edge, start: pt.x, startSize: gRef.current.cols.size(h.edge), size: gRef.current.cols.size(h.edge) });
          break;
        }
        if (p.pointMode) {
          p.onPoint?.({ r1: 0, c1: h.c, r2: MAX_ROWS - 1, c2: h.c }, "end", additive);
          break;
        }
        const anchor = shift ? sel.anchor.c : h.c;
        const rg = { r1: 0, c1: Math.min(anchor, h.c), r2: MAX_ROWS - 1, c2: Math.max(anchor, h.c) };
        const base = additive ? sel.ranges : shift ? sel.ranges.slice(0, -1) : [];
        p.onSelect({ ranges: [...base, rg], active: shift ? sel.active : { r: gRef.current.rows.nextVisible(0, 1), c: h.c }, anchor: { r: 0, c: anchor } });
        setDrag({ kind: "cols", anchor, additive, base });
        break;
      }
      case "row": {
        if (h.edge !== null && !p.preview && !p.readOnly) {
          setDrag({ kind: "resize", axis: "row", index: h.edge, start: pt.y, startSize: gRef.current.rows.size(h.edge), size: gRef.current.rows.size(h.edge) });
          break;
        }
        if (p.pointMode) {
          p.onPoint?.({ r1: h.r, c1: 0, r2: h.r, c2: MAX_COLS - 1 }, "end", additive);
          break;
        }
        const anchor = shift ? sel.anchor.r : h.r;
        const rg = { r1: Math.min(anchor, h.r), c1: 0, r2: Math.max(anchor, h.r), c2: MAX_COLS - 1 };
        const base = additive ? sel.ranges : shift ? sel.ranges.slice(0, -1) : [];
        p.onSelect({ ranges: [...base, rg], active: shift ? sel.active : { r: h.r, c: gRef.current.cols.nextVisible(0, 1) }, anchor: { r: anchor, c: 0 } });
        setDrag({ kind: "rows", anchor, additive, base });
        break;
      }
      case "cell": {
        if (p.pointMode) {
          p.onPoint?.(rangeOf(h, h), "start", additive);
          setDrag({ kind: "point", anchor: { r: h.r, c: h.c }, additive });
          break;
        }
        // Ctrl+clic sobre un enllaç: obrir-lo
        const cell = store.sheet(sheet).get(h.r, h.c);
        if (additive && cell?.link && p.onLinkOpen) { p.onLinkOpen(cell.link); break; }
        if (shift) {
          const rg = rangeOf(sel.anchor, h);
          p.onSelect({ ranges: [...sel.ranges.slice(0, -1), rg], active: sel.active, anchor: sel.anchor });
          setDrag({ kind: "select", anchor: sel.anchor, additive: false, base: sel.ranges.slice(0, -1) });
        } else {
          const base = additive ? sel.ranges : [];
          p.onSelect({ ranges: [...base, rangeOf(h, h)], active: { r: h.r, c: h.c }, anchor: { r: h.r, c: h.c } });
          setDrag({ kind: "select", anchor: { r: h.r, c: h.c }, additive, base });
        }
        break;
      }
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const pt = localPoint(e);
    if (e.pointerType === "touch") {
      const t = touch.current;
      if (t && (Math.abs(pt.x - t.x) > 8 || Math.abs(pt.y - t.y) > 8)) { t.moved = true; if (t.timer) clearTimeout(t.timer); }
      return;
    }
    lastPt.current = pt;
    if (dragRef.current) {
      updateDragAt.current(pt.x, pt.y);
      if (!autoRef.current) autoRef.current = requestAnimationFrame(autoScroll);
      return;
    }
    const h = hitTest(pt.x, pt.y);
    const p = propsRef.current;
    let cur = "cell";
    if (h.kind === "fill") cur = "crosshair";
    else if (h.kind === "col") cur = h.edge !== null && !p.preview && !p.readOnly ? "col-resize" : "s-resize";
    else if (h.kind === "row") cur = h.edge !== null && !p.preview && !p.readOnly ? "row-resize" : "e-resize";
    else if (h.kind === "corner") cur = "default";
    if (cur !== cursor) setCursor(cur);
    if (h.kind === "cell") {
      const cell = store.sheet(sheet).get(h.r, h.c);
      if (cell?.note || cell?.link) {
        if (!hoverNote || hoverNote.r !== h.r || hoverNote.c !== h.c) setHoverNote({ r: h.r, c: h.c, x: pt.x, y: pt.y });
      } else if (hoverNote) setHoverNote(null);
    } else if (hoverNote) setHoverNote(null);
  };

  const endDrag = (e: React.PointerEvent) => {
    const pt = localPoint(e);
    const p = propsRef.current;
    if (e.pointerType === "touch") {
      const t = touch.current;
      touch.current = null;
      if (!t || t.moved) return;
      if (t.timer) clearTimeout(t.timer);
      const h = hitTest(pt.x, pt.y);
      if (h.kind === "cell") {
        const now = Date.now();
        const lt = lastTap.current;
        if (p.pointMode) { p.onPoint?.(rangeOf(h, h), "end", false); return; }
        if (lt && now - lt.t < 350 && lt.r === h.r && lt.c === h.c) { p.onDoubleClickCell?.(h.r, h.c); lastTap.current = null; return; }
        lastTap.current = { t: now, r: h.r, c: h.c };
        p.onSelect({ ranges: [rangeOf(h, h)], active: { r: h.r, c: h.c }, anchor: { r: h.r, c: h.c } });
      } else if (h.kind === "col") p.onSelect({ ranges: [{ r1: 0, c1: h.c, r2: MAX_ROWS - 1, c2: h.c }], active: { r: 0, c: h.c }, anchor: { r: 0, c: h.c } });
      else if (h.kind === "row") p.onSelect({ ranges: [{ r1: h.r, c1: 0, r2: h.r, c2: MAX_COLS - 1 }], active: { r: h.r, c: 0 }, anchor: { r: h.r, c: 0 } });
      else if (h.kind === "corner") p.onSelect({ ranges: [{ r1: 0, c1: 0, r2: MAX_ROWS - 1, c2: MAX_COLS - 1 }], active: { r: 0, c: 0 }, anchor: { r: 0, c: 0 } });
      return;
    }
    const d = dragRef.current;
    stopAuto();
    setDrag(null);
    if (!d) return;
    if (d.kind === "fill" && d.target) p.onFill?.(d.src, d.target, d.copy || e.ctrlKey || e.metaKey);
    else if (d.kind === "resize") p.onResize?.(d.axis, d.index, d.size / gRef.current.zoom);
    else if (d.kind === "point") p.onPoint?.(rangeOf(d.anchor, cellAt(pt.x, pt.y)), "end", d.additive);
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    const pt = localPoint(e);
    const h = hitTest(pt.x, pt.y);
    const p = propsRef.current;
    if (h.kind === "fill") p.onFillDouble?.();
    else if (h.kind === "col" && h.edge !== null) p.onAutoFit?.("col", h.edge);
    else if (h.kind === "row" && h.edge !== null) p.onAutoFit?.("row", h.edge);
    else if (h.kind === "cell" && !p.pointMode) p.onDoubleClickCell?.(h.r, h.c);
  };

  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const pt = localPoint(e);
    const h = hitTest(pt.x, pt.y);
    const p = propsRef.current;
    const target: ContextTarget = h.kind === "col" ? { kind: "col", index: h.c } : h.kind === "row" ? { kind: "row", index: h.r } : h.kind === "corner" ? { kind: "corner" } : { kind: "cell" };
    p.onContextMenu?.({ x: e.clientX, y: e.clientY }, target);
  };

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    setScroll({ left: el.scrollLeft, top: el.scrollTop });
    const p = propsRef.current;
    if (p.preview) return;
    if (el.scrollTop + el.clientHeight > el.scrollHeight - 300) p.onGrow?.("row");
    if (el.scrollLeft + el.clientWidth > el.scrollWidth - 200) p.onGrow?.("col");
  };

  const totalW = headerW + axes.cols.total;
  const totalH = headerH + axes.rows.total;
  const api: GridOverlayApi = { geometry: g, cellRect };

  // ─── Superposicions ─────────────────────────────────────────────────────

  const filterButtons: ReactNode[] = [];
  if (filterHeader && g.rows.size(filterHeader.r) > 0) {
    for (let c = filterHeader.c1; c <= filterHeader.c2; c++) {
      if (!g.cols.size(c)) continue;
      const rc = rangeRect(g, filterHeader.r, c, filterHeader.r, c);
      if (rc.x + rc.w < g.headerW || rc.x > g.viewW || rc.y + rc.h < g.headerH || rc.y > g.viewH) continue;
      if (filterHeader.r >= g.fr && rc.y < g.headerH + g.frozenH - 2) continue;
      if (c >= g.fc && rc.x + rc.w < g.headerW + g.frozenW + 4) continue;
      const bs = Math.min(18, rc.h - 3);
      const active = activeFilters.has(c);
      filterButtons.push(
        <button
          key={`f${c}`}
          type="button"
          title={active ? "Filtre actiu" : "Filtre i ordenació"}
          aria-label={`Filtre de la columna ${c + 1}`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => props.onFilterClick?.(c, (e.currentTarget as HTMLElement).getBoundingClientRect())}
          className={`absolute flex items-center justify-center rounded-[3px] border shadow-sm ${active ? "bg-[#217346] border-[#1a5c38] text-white" : "bg-white border-[#c8ccd0] text-[#444] hover:bg-[#f0f0f0]"}`}
          style={{ left: rc.x + rc.w - bs - 3, top: rc.y + (rc.h - bs) / 2, width: bs, height: bs }}
        >
          {active ? <Filter size={Math.max(9, bs - 8)} /> : <ChevronDown size={Math.max(9, bs - 6)} />}
        </button>,
      );
    }
  }

  let listButton: ReactNode = null;
  if (!readOnly && !preview && !editingCell && selection) {
    const { r, c } = selection.active;
    const dv = store.validationAt(sheet, r, c);
    if (dv?.type === "list" && dv.showDropdown !== false) {
      const rc = cellRect(r, c);
      if (rc.x + rc.w > g.headerW && rc.y + rc.h > g.headerH) {
        listButton = (
          <button
            type="button"
            title="Triar de la llista"
            aria-label="Triar de la llista"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => props.onListClick?.(r, c, (e.currentTarget as HTMLElement).getBoundingClientRect())}
            className="absolute flex items-center justify-center bg-white border border-[#c8ccd0] text-[#444] hover:bg-[#f0f0f0] rounded-[2px]"
            style={{ left: rc.x + rc.w + 1, top: rc.y + rc.h - 19, width: 18, height: 18 }}
          >
            <ChevronDown size={12} />
          </button>
        );
      }
    }
  }

  let noteTip: ReactNode = null;
  if (hoverNote && !drag) {
    const cell = store.sheet(sheet).get(hoverNote.r, hoverNote.c);
    if (cell?.note || cell?.link) {
      const rc = cellRect(hoverNote.r, hoverNote.c);
      const left = Math.min(rc.x + rc.w + 6, g.viewW - 230);
      noteTip = (
        <div className="absolute z-20 max-w-[240px] pointer-events-none rounded-[4px] border border-[#d6c46c] bg-[#FFFDE7] px-8 py-6 text-[12px] leading-snug text-[#3a3a3a] shadow-md whitespace-pre-wrap break-words" style={{ left: Math.max(4, left), top: Math.max(g.headerH + 2, rc.y) }}>
          {cell.note}
          {cell.link && <div className={`${cell.note ? "mt-4 pt-4 border-t border-[#e6d98a]" : ""} text-[#0563C1] break-all`}>{cell.link}<div className="text-[10.5px] text-[#777]">Ctrl+clic per obrir l&apos;enllaç</div></div>}
        </div>
      );
    }
  }

  const resizeGuide = drag?.kind === "resize" ? (() => {
    const d = drag;
    if (d.axis === "col") {
      const frozen = d.index < g.fc;
      const x = screenX(g, g.cols.offset(d.index), frozen) + d.size;
      return (
        <>
          <div className="absolute top-0 bottom-0 w-px bg-[#217346] pointer-events-none" style={{ left: x }} />
          <div className="absolute z-30 rounded bg-[#333] px-6 py-2 text-[11px] text-white pointer-events-none" style={{ left: x + 6, top: 2 }}>{`Amplada: ${Math.round(d.size / zoom)} px`}</div>
        </>
      );
    }
    const frozen = d.index < g.fr;
    const y = screenY(g, g.rows.offset(d.index), frozen) + d.size;
    return (
      <>
        <div className="absolute left-0 right-0 h-px bg-[#217346] pointer-events-none" style={{ top: y }} />
        <div className="absolute z-30 rounded bg-[#333] px-6 py-2 text-[11px] text-white pointer-events-none" style={{ left: 4, top: y + 4 }}>{`Alçada: ${Math.round(d.size / zoom)} px`}</div>
      </>
    );
  })() : null;

  return (
    <div
      ref={scrollRef}
      onScroll={onScroll}
      className="relative flex-1 min-h-0 min-w-0 overflow-auto bg-white overscroll-contain [scrollbar-width:thin]"
      style={{ touchAction: "pan-x pan-y" }}
    >
      <div style={{ width: totalW, height: totalH, position: "relative" }}>
        <div className="sticky top-0 left-0 overflow-hidden" style={{ width: size.w, height: size.h }}>
          <canvas
            ref={canvasRef}
            className="absolute inset-0 block select-none"
            style={{ cursor: pointMode && cursor === "cell" ? "crosshair" : cursor, touchAction: "pan-x pan-y" }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={(e) => { if (e.pointerType === "touch") { touch.current = null; return; } stopAuto(); setDrag(null); }}
            onPointerLeave={() => setHoverNote(null)}
            onDoubleClick={onDoubleClick}
            onContextMenu={onContextMenu}
          />
          <ChartsLayer
            store={store}
            sheet={sheet}
            version={version}
            g={g}
            readOnly={!!readOnly || !!preview}
            onChange={props.onChartsChange}
            onEdit={props.onChartEdit}
          />
          {filterButtons}
          {listButton}
          {noteTip}
          {resizeGuide}
          {props.overlay?.(api)}
        </div>
      </div>
    </div>
  );
});

// ─── Gràfics flotants ────────────────────────────────────────────────────────

function ChartsLayer({ store, sheet, version, g, readOnly, onChange, onEdit }: {
  store: SheetStore; sheet: number; version: number; g: Geometry; readOnly: boolean;
  onChange?: (charts: ChartModel[]) => void; onEdit?: (id: string) => void;
}) {
  const metaCharts = store.sheet(sheet).meta.charts;
  const charts = useMemo(() => metaCharts ?? [], [metaCharts]);
  const [selected, setSelected] = useState<string | null>(null);
  const [live, setLive] = useState<ChartModel | null>(null);
  const dragRef = useRef<{ id: string; mode: "move" | "resize"; sx: number; sy: number; orig: ChartModel } | null>(null);
  const dataCache = useMemo(() => new Map<string, ReturnType<typeof chartData>>(), [version]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!selected) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (!t.closest?.("[data-chart]")) setSelected(null);
    };
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (!t?.closest?.("[data-chart]")) return;
      if ((e.key === "Delete" || e.key === "Backspace") && !readOnly) {
        e.preventDefault();
        onChange?.(charts.filter((c) => c.id !== selected));
        setSelected(null);
      } else if (e.key === " ") e.preventDefault();
      else if (e.key.startsWith("Arrow")) {
        // Moure el gràfic amb el teclat (Maj: 10 px)
        e.preventDefault();
        if (readOnly) return;
        const d = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -d : e.key === "ArrowRight" ? d : 0, dy = e.key === "ArrowUp" ? -d : e.key === "ArrowDown" ? d : 0;
        onChange?.(charts.map((c) => (c.id === selected ? { ...c, x: Math.max(0, c.x + dx), y: Math.max(0, c.y + dy) } : c)));
      } else if (e.key === "Escape") { setSelected(null); (t as HTMLElement).blur(); }
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    return () => { document.removeEventListener("pointerdown", onDown, true); document.removeEventListener("keydown", onKey, true); };
  }, [selected, charts, onChange, readOnly]);

  if (!charts.length) return null;
  const z = g.zoom;
  const clipX = g.headerW + g.frozenW, clipY = g.headerH + g.frozenH;

  const start = (e: React.PointerEvent, ch: ChartModel, mode: "move" | "resize") => {
    e.stopPropagation();
    setSelected(ch.id);
    if (readOnly) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { id: ch.id, mode, sx: e.clientX, sy: e.clientY, orig: ch };
  };
  const move = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = (e.clientX - d.sx) / z, dy = (e.clientY - d.sy) / z;
    const o = d.orig;
    setLive(d.mode === "move"
      ? { ...o, x: Math.max(0, Math.round(o.x + dx)), y: Math.max(0, Math.round(o.y + dy)) }
      : { ...o, w: Math.max(160, Math.round(o.w + dx)), h: Math.max(110, Math.round(o.h + dy)) });
  };
  const end = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (d && live && (live.x !== d.orig.x || live.y !== d.orig.y || live.w !== d.orig.w || live.h !== d.orig.h)) {
      onChange?.(charts.map((c) => (c.id === d.id ? live : c)));
    }
    setLive(null);
  };

  return (
    <div className="absolute overflow-hidden pointer-events-none" style={{ left: clipX, top: clipY, right: 0, bottom: 0 }}>
      {charts.map((ch0) => {
        const ch = live && live.id === ch0.id ? live : ch0;
        let data = dataCache.get(ch.id + ch.range + ch.type + String(ch.byRows) + String(ch.headers));
        if (!data) { data = chartData(store, sheet, ch); dataCache.set(ch.id + ch.range + ch.type + String(ch.byRows) + String(ch.headers), data); }
        const x = g.headerW + ch.x * z - g.scrollLeft - clipX;
        const y = g.headerH + ch.y * z - g.scrollTop - clipY;
        const sel = selected === ch.id;
        return (
          <div
            key={ch.id}
            data-chart
            tabIndex={0}
            role="figure"
            aria-label={ch.title ?? "Gràfic"}
            className={`absolute pointer-events-auto bg-white outline-none ${sel ? "ring-2 ring-[#217346]" : "ring-1 ring-[#d9d9d9] hover:ring-[#a6a6a6]"} shadow-sm`}
            style={{ left: x, top: y, width: ch.w * z, height: ch.h * z, cursor: readOnly ? "default" : "move" }}
            onPointerDown={(e) => start(e, ch0, "move")}
            onPointerMove={move}
            onPointerUp={end}
            onDoubleClick={() => !readOnly && onEdit?.(ch.id)}
          >
            <div style={{ transform: `scale(${z})`, transformOrigin: "0 0", width: ch.w, height: ch.h }}>
              <ChartSvg chart={ch} data={data} width={ch.w} height={ch.h} />
            </div>
            {sel && !readOnly && (
              <>
                <div className="absolute -top-[30px] right-0 flex gap-2 bg-white border border-border rounded-[6px] shadow-md p-2" onPointerDown={(e) => e.stopPropagation()}>
                  <button type="button" title="Editar el gràfic" aria-label="Editar el gràfic" className="w-[24px] h-[24px] inline-flex items-center justify-center rounded hover:bg-background" onClick={() => onEdit?.(ch.id)}><Pencil size={13} /></button>
                  <button type="button" title="Eliminar el gràfic" aria-label="Eliminar el gràfic" className="w-[24px] h-[24px] inline-flex items-center justify-center rounded hover:bg-red-50 text-red-600" onClick={() => { onChange?.(charts.filter((c) => c.id !== ch.id)); setSelected(null); }}><Trash2 size={13} /></button>
                </div>
                <div
                  className="absolute -right-[5px] -bottom-[5px] w-[10px] h-[10px] bg-white border-2 border-[#217346] rounded-[2px]"
                  style={{ cursor: "nwse-resize" }}
                  onPointerDown={(e) => start(e, ch0, "resize")}
                  onPointerMove={move}
                  onPointerUp={end}
                />
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

export { ACCENT };
