"use client";

/**
 * Editor de presentacions (PPTX/ODP) del Drive, estil PowerPoint: miniatures,
 * llenç d'edició, notes del ponent, cinta d'opcions completa, mode presentació,
 * desfer/refer, dreceres de teclat, exportació i revisió ortogràfica.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Save, Loader2, Play, ChevronDown, StickyNote, LayoutGrid, Square, BookOpen, Presentation, Maximize, Eye, EyeOff, Lock, Unlock,
  ArrowUp, ArrowDown, X, Info, Type, Image as ImageIcon, Table2, Shapes, Box, Copy, Scissors, ClipboardPaste, Trash2, Plus,
  Link2, Group, Ungroup, BringToFront, SendToBack, PaintBucket, EyeOff as HideIcon, Layers, Pencil, CopyPlus,
} from "lucide-react";
import { useDriveEditorSave, useUnsavedChangesWarning } from "@/components/drive/useUnsavedChangesWarning";
import { SaveStatus } from "@/components/drive/preview/ui";
import { Popover, MenuItem, MenuSep, StatusBar, ZoomControl, downloadBlob, baseName, RDropdown } from "@/components/office/common/ribbon";
import { DialegOrtografiaTextos, type TextRevisable } from "@/components/office/common/ortografia/OrtografiaUI";
import { idiomaDesat, desaIdioma } from "@/components/office/common/ortografia/client";
import { IDIOMES_ORTOGRAFIA, type IdiomaOrtografia } from "@/lib/office/ortografia-core";
import {
  clampSlidePt, clone, elementPlainText, newId, resizeDeck, round2, textBody,
  type DeckModel, type Fill, type LineStyle, type Shadow, type Paragraph, type RunStyle, type SlideElement, type SlideModel, type TableElement, type TextBody,
} from "@/lib/office/slides/model";
import {
  applyParaProps, applyRunStyle, changeCase as changeCaseOp, findInParagraphs, fullRange, insertText, paraText, replaceParagraphText,
  styleInRange, normRange, type CaseMode, type RunPatch, type TextRange,
} from "@/lib/office/slides/text-ops";
import {
  alignElements, applyHeaderFooter, cloneElements, cloneSlide, createImage, createShape, createTable, createTextBox, distributeElements,
  groupElements, foreignSafeElements, foreignSafeSlide, reorder, ungroupElements, type AlignMode, type ZOrder,
} from "@/lib/office/slides/ops";
import { applyColorVariant, applyTheme as applyThemeOp, layoutElements, newSlide as makeSlide, themeDecor, isDecor, THEMES, type LayoutId } from "@/lib/office/slides/templates";
import { isLineGeometry, shapeLabel } from "@/lib/office/slides/geometry";
import { useDeckHistory } from "./useDeckHistory";
import { Canvas, ACCENT, type CellSel, type EditingTarget } from "./Canvas";
import { TextEditor, type TextEditorApi } from "./TextEditor";
import { Thumbnails } from "./Thumbnails";
import { Presenter } from "./Presenter";
import { SlideStyles, SlideView } from "./render";
import { SlideRibbon } from "./SlideRibbon";
import { exportPdf, exportPngZip, exportSlidePng, printDeck } from "./exporters";
import {
  AltTextDialog, BackgroundDialog, ChartDialog, CropDialog, FindReplaceDialog, HeaderFooterDialog, ImageUrlDialog, InsertTableDialog,
  LinkDialog, ShortcutsDialog, SlideSizeDialog, prepareImageFile, type FindHit,
} from "./dialogs";

export interface SlideEditorProps {
  nodeId: string;
  nom: string;
  format: "pptx" | "odp";
  initialDeck: DeckModel;
  warnings?: string[];
  onSaved?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

export type DialogKind =
  | { kind: "find"; replace?: boolean } | { kind: "table" } | { kind: "imageUrl"; replace?: boolean } | { kind: "chart" } | { kind: "size" }
  | { kind: "background" } | { kind: "headerFooter" } | { kind: "link" } | { kind: "crop" } | { kind: "alt" } | { kind: "shortcuts" } | { kind: "spell" };

export type ViewMode = "normal" | "sorter" | "notes";

interface Painter { run?: RunStyle; para?: Partial<Paragraph>; fill?: Fill; line?: LineStyle; shadow?: Shadow }

/** API que l'editor exposa a la cinta d'opcions */
export interface Ed {
  deck: DeckModel;
  slide: SlideModel;
  index: number;
  readOnly: boolean;
  format: "pptx" | "odp";
  selected: SlideElement[];
  single: SlideElement | null;
  editing: EditingTarget | null;
  runStyle: RunStyle;
  para: Paragraph | undefined;
  body: TextBody | undefined;
  hasText: boolean;
  table: TableElement | null;
  cellSel: CellSel | null;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  setDeck: (fn: (d: DeckModel) => DeckModel, key?: string) => void;
  updateSlide: (fn: (s: SlideModel) => SlideModel, key?: string) => void;
  updateSelected: (fn: (el: SlideElement) => SlideElement, key?: string) => void;
  addElements: (els: SlideElement[], opts?: { edit?: boolean }) => void;
  deleteSelection: () => void;
  applyRun: (patch: RunPatch) => void;
  applyPara: (patch: Partial<Paragraph> | ((p: Paragraph, i: number) => Partial<Paragraph>)) => void;
  applyBody: (patch: Partial<TextBody>) => void;
  changeCase: (m: CaseMode) => void;
  clearFormat: () => void;
  cut: () => void;
  copy: () => void;
  paste: () => void;
  duplicate: () => void;
  selectAll: () => void;
  painter: boolean;
  togglePainter: () => void;
  newSlide: (layout?: LayoutId) => void;
  duplicateSlides: () => void;
  deleteSlides: () => void;
  toggleHideSlides: () => void;
  setLayout: (l: LayoutId) => void;
  resetSlide: () => void;
  addSection: () => void;
  align: (m: AlignMode) => void;
  distribute: (axis: "h" | "v") => void;
  arrange: (z: ZOrder) => void;
  group: () => void;
  ungroup: () => void;
  toggleLock: () => void;
  startDraw: (kind: string) => void;
  drawMode: string | null;
  recentShapes: string[];
  insertImageFiles: (files: File[]) => void;
  pickImage: (replace?: boolean) => void;
  insertTable: (r: number, c: number) => void;
  insertIcon: (svg: string, name: string) => void;
  insertSymbol: (s: string) => void;
  insertField: (kind: "slidenum" | "datetime") => void;
  openDialog: (d: DialogKind) => void;
  applyTheme: (id: string) => void;
  applyVariant: (accents: string[]) => void;
  setSlideSize: (w: number, h: number, mode: "fit" | "scale" | "none") => void;
  present: (from: "start" | "current", presenter?: boolean) => void;
  view: ViewMode;
  setView: (v: ViewMode) => void;
  reading: () => void;
  showRuler: boolean; setShowRuler: (v: boolean) => void;
  showGrid: boolean; setShowGrid: (v: boolean) => void;
  showGuides: boolean; setShowGuides: (v: boolean) => void;
  snap: boolean; setSnap: (v: boolean) => void;
  notesOpen: boolean; setNotesOpen: (v: boolean) => void;
  thumbsOpen: boolean; setThumbsOpen: (v: boolean) => void;
  selPane: boolean; setSelPane: (v: boolean) => void;
  zoom: number;
  setZoom: (z: number | null) => void;
  lang: IdiomaOrtografia;
  setLang: (l: IdiomaOrtografia) => void;
  save: () => void;
  saving: boolean;
  autosave: boolean;
  setAutosave: (v: boolean) => void;
  exportAs: (kind: "pdf" | "png-all" | "png-slide") => void;
  print: (mode: "slides" | "notes" | "handout") => void;
  downloadPptx: () => void;
  saveAsPptx?: () => void;
  busy: string | null;
  setTab: (t: string) => void;
}

const LANG_TAG: Record<IdiomaOrtografia, string> = { ca: "ca-ES", "ca-valencia": "ca-ES-valencia", es: "es-ES", "en-US": "en-US", "en-GB": "en-GB" };

/** Model a desar: les imatges originals sense canvis s'envien buides (el servidor les copia de l'original) */
export function deckForSave(deck: DeckModel, opts: { keepSrc?: boolean } = {}): DeckModel {
  // keepSrc: s'envien també les dades de les imatges originals (si el servidor no troba alguna referència)
  if (opts.keepSrc) {
    // Les imatges sense dades al navegador i sense original ja no es poden recuperar: es desen com a marcador
    return { ...deck, slides: deck.slides.map((s) => ({ ...s, elements: s.elements.map((e) => (e.type === "image" && !e.src ? { ...e, mediaRef: undefined, svgRef: undefined } : e)) as SlideElement[] })) };
  }
  const fixFill = (f: Fill | undefined): Fill | undefined => (f && f.type === "image" && f.mediaRef ? { ...f, src: "" } : f);
  return {
    ...deck,
    slides: deck.slides.map((s) => ({
      ...s,
      background: fixFill(s.background),
      elements: s.elements.map((e) => {
        if (e.type === "image" && e.mediaRef) return { ...e, src: "" };
        if ((e.type === "shape" || e.type === "text") && e.fill?.type === "image") return { ...e, fill: fixFill(e.fill) };
        if (e.type === "unsupported" && e.raw) { const { preview: _p, previewSrc: _s, ...rest } = e; void _p; void _s; return rest; }
        return e;
      }) as SlideElement[],
    })),
  };
}

function emptyBodyFor(el: SlideElement, deck: DeckModel): TextBody {
  const shape = el.type === "shape";
  const st: RunStyle = { font: deck.theme?.fonts.body ?? "Calibri", size: 18, color: shape ? "#FFFFFF" : deck.theme?.colors.dk1 ?? "#000000" };
  return textBody([{ runs: [], align: shape ? "center" : "left", bullet: "none", defaults: st }], { vAlign: shape ? "middle" : "top" });
}

const textCapable = (e: SlideElement | null | undefined): boolean => !!e && ((e.type === "text") || (e.type === "shape" && !isLineGeometry(e.geometry)));

let clipboard: { kind: "elements"; els: SlideElement[]; deckKey: string } | { kind: "slides"; slides: SlideModel[]; deckKey: string } | null = null;

export function SlideEditor({ nodeId, nom, format, initialDeck, warnings, onSaved, onDirtyChange }: SlideEditorProps) {
  const { save: saveContent, readOnly, saveAs } = useDriveEditorSave();
  const hist = useDeckHistory<DeckModel>(useMemo(() => {
    const d = initialDeck.slides.length ? initialDeck : { ...initialDeck, slides: [makeSlide(initialDeck, "title")] };
    return { ...d, lang: d.lang ?? "ca-ES" };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []));
  const deck = hist.present;
  const deckRef = hist.presentRef;
  const [index, setIndexRaw] = useState(0);
  const idx = Math.max(0, Math.min(index, deck.slides.length - 1));
  const slide = deck.slides[idx];
  const indexRef = useRef(idx);
  indexRef.current = idx;
  const [selection, setSelectionRaw] = useState<Set<string>>(new Set());
  const [slideSel, setSlideSel] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<EditingTarget | null>(null);
  const [textSel, setTextSel] = useState<TextRange | null>(null);
  const [cellSel, setCellSel] = useState<CellSel | null>(null);
  const [view, setView] = useState<ViewMode>("normal");
  const [zoomPref, setZoomPref] = useState<number | null>(null);
  const [showRuler, setShowRuler] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [showGuides, setShowGuides] = useState(false);
  const [snap, setSnap] = useState(true);
  const [notesOpen, setNotesOpen] = useState(true);
  const [notesH, setNotesH] = useState(96);
  const [thumbsOpen, setThumbsOpen] = useState(true);
  const [selPane, setSelPane] = useState(false);
  const [presenting, setPresenting] = useState<{ start: number; presenter: boolean; windowed?: boolean } | null>(null);
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; kind: "canvas" | "thumbs"; elId?: string | null; index?: number | null } | null>(null);
  const [drawMode, setDrawMode] = useState<{ kind: string; label: string } | null>(null);
  const [recentShapes, setRecentShapes] = useState<string[]>([]);
  const [painter, setPainter] = useState<Painter | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autosave, setAutosaveRaw] = useState(false);
  const [lang, setLangRaw] = useState<IdiomaOrtografia>("ca");
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState("inici");
  const [toast, setToast] = useState<string | null>(null);
  const [areaSize, setAreaSize] = useState({ w: 800, h: 500 });
  const [isMobile, setIsMobile] = useState(false);
  const areaRef = useRef<HTMLDivElement>(null);
  const textApi = useRef<TextEditorApi | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const savingRef = useRef(false);
  const savedRevRef = useRef(0);
  const [, setSavedTick] = useState(0);
  const findRef = useRef<number>(-1);
  const dirty = hist.revRef.current !== savedRevRef.current;
  useUnsavedChangesWarning(dirty);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);

  useEffect(() => {
    setLangRaw(idiomaDesat());
    try { setAutosaveRaw(localStorage.getItem("clio-slides-autosave") === "1"); } catch { /* sense storage */ }
    const mq = window.matchMedia("(max-width: 767px)");
    const upd = () => setIsMobile(mq.matches);
    upd();
    mq.addEventListener("change", upd);
    return () => mq.removeEventListener("change", upd);
  }, []);
  useEffect(() => { if (isMobile) { setNotesOpen(false); } }, [isMobile]);

  const showToast = useCallback((m: string) => { setToast(m); setTimeout(() => setToast(null), 2600); }, []);

  // ─── Actualitzacions del model ─────────────────────────────────────────────
  const setDeck = useCallback((fn: (d: DeckModel) => DeckModel, key?: string) => {
    if (readOnly) return;
    hist.set(fn, { coalesce: key });
    setSaved(false);
  }, [hist, readOnly]);

  const updateSlideAt = useCallback((i: number, fn: (s: SlideModel) => SlideModel, key?: string) => {
    setDeck((d) => ({ ...d, slides: d.slides.map((s, k) => (k === i ? fn(s) : s)) }), key);
  }, [setDeck]);

  const updateSlide = useCallback((fn: (s: SlideModel) => SlideModel, key?: string) => updateSlideAt(indexRef.current, fn, key), [updateSlideAt]);

  const updateElements = useCallback((fn: (els: SlideElement[]) => SlideElement[], key?: string) => {
    updateSlide((s) => ({ ...s, elements: fn(s.elements) }), key);
  }, [updateSlide]);

  const selRef = useRef(selection);
  selRef.current = selection;
  const updateSelected = useCallback((fn: (el: SlideElement) => SlideElement, key?: string) => {
    const sel = selRef.current;
    if (!sel.size) return;
    updateElements((els) => els.map((e) => (sel.has(e.id) ? fn(e) : e)), key);
  }, [updateElements]);

  const setIndex = useCallback((i: number) => {
    setIndexRaw(i);
    setSelectionRaw(new Set());
    setEditing(null);
    setCellSel(null);
    const s = deckRef.current.slides[i];
    if (s) setSlideSel(new Set([s.id]));
  }, [deckRef]);

  // ─── Selecció (amb copiar format) ──────────────────────────────────────────
  const setSelection = useCallback((s: Set<string>) => {
    if (painter && s.size) {
      const p = painter;
      setPainter(null);
      updateElements((els) => els.map((e) => {
        if (!s.has(e.id)) return e;
        let out = { ...e } as SlideElement;
        if ((out.type === "shape" || out.type === "text")) {
          if (p.fill) out = { ...out, fill: p.fill } as SlideElement;
          if (p.line !== undefined) out = { ...out, line: p.line } as SlideElement;
          if (p.shadow !== undefined) out = { ...out, shadow: p.shadow } as SlideElement;
          if (out.type !== "image" && (out.type === "shape" || out.type === "text") && out.text && (p.run || p.para)) {
            const t = out.text;
            let paras = t.paragraphs;
            if (p.run) paras = applyRunStyle(paras, fullRange(paras), p.run).paras;
            if (p.para) paras = applyParaProps(paras, fullRange(paras), p.para);
            out = { ...out, text: { ...t, paragraphs: paras } } as SlideElement;
          }
        }
        return out;
      }));
    }
    setSelectionRaw(s);
  }, [painter, updateElements]);

  const selected = useMemo(() => slide ? slide.elements.filter((e) => selection.has(e.id)) : [], [slide, selection]);
  const single = selected.length === 1 ? selected[0] : null;
  const table = single?.type === "table" ? single : null;

  // ─── Text en edició ────────────────────────────────────────────────────────
  const getEditingBody = useCallback((d: DeckModel): TextBody | undefined => {
    if (!editing) return undefined;
    const el = d.slides[indexRef.current]?.elements.find((e) => e.id === editing.id);
    if (!el) return undefined;
    if (editing.cell && el.type === "table") return el.rows[editing.cell[0]]?.cells[editing.cell[1]]?.text;
    if (el.type === "text" || el.type === "shape") return el.text ?? emptyBodyFor(el, d);
    return undefined;
  }, [editing]);

  const setEditingBody = useCallback((fn: (b: TextBody) => TextBody, key?: string, silent?: boolean) => {
    if (!editing) return;
    const ed = editing;
    const apply = (d: DeckModel): DeckModel => ({
      ...d,
      slides: d.slides.map((s, k) => k !== indexRef.current ? s : {
        ...s,
        elements: s.elements.map((e) => {
          if (e.id !== ed.id) return e;
          if (ed.cell && e.type === "table") {
            const [r, c] = ed.cell;
            return { ...e, rows: e.rows.map((row, ri) => ri !== r ? row : { ...row, cells: row.cells.map((cell, ci) => (ci !== c ? cell : { ...cell, text: fn(cell.text) })) }) };
          }
          if (e.type === "text" || e.type === "shape") return { ...e, text: fn(e.text ?? emptyBodyFor(e, d)) };
          return e;
        }),
      }),
    });
    if (readOnly) return;
    if (silent) hist.set(apply, { silent: true });
    else { hist.set(apply, { coalesce: key }); setSaved(false); }
  }, [editing, hist, readOnly]);

  const stopEdit = useCallback(() => {
    const ed = editing;
    setEditing(null);
    setTextSel(null);
    hist.breakCoalesce();
    if (!ed || ed.cell) return;
    // Els quadres de text buits (no marcadors) s'eliminen en sortir, com a PowerPoint
    const el = deckRef.current.slides[indexRef.current]?.elements.find((e) => e.id === ed.id);
    if (el && el.type === "text" && !el.placeholder && !elementPlainText(el).trim() && (!el.fill || el.fill.type === "none") && !el.line) {
      updateElements((els) => els.filter((e) => e.id !== ed.id));
      setSelectionRaw(new Set());
    }
  }, [editing, hist, deckRef, updateElements]);

  const startEdit = useCallback((t: EditingTarget) => {
    if (readOnly) return;
    const el = deckRef.current.slides[indexRef.current]?.elements.find((e) => e.id === t.id);
    if (!el) return;
    if ((el.type === "shape" || el.type === "text") && !el.text) {
      updateElements((els) => els.map((e) => (e.id === el.id && (e.type === "shape" || e.type === "text") ? { ...e, text: emptyBodyFor(e, deckRef.current) } : e)));
    }
    setEditing(t);
  }, [readOnly, deckRef, updateElements]);

  // ─── Format de text (selecció de text o elements sencers) ──────────────────
  const forEachTextBody = useCallback((fn: (b: TextBody) => TextBody, key = "fmt") => {
    if (editing) {
      setEditingBody(fn, key);
      return;
    }
    const sel = selRef.current;
    updateElements((els) => els.map((e) => {
      if (!sel.has(e.id)) return e;
      if ((e.type === "text" || e.type === "shape") && (e.text || textCapable(e))) return { ...e, text: fn(e.text ?? emptyBodyFor(e, deckRef.current)) };
      if (e.type === "table") {
        const cs = cellSel?.id === e.id ? cellSel : null;
        return {
          ...e,
          rows: e.rows.map((r, ri) => ({
            ...r,
            cells: r.cells.map((c, ci) => {
              if (cs && !(ri >= Math.min(cs.r0, cs.r1) && ri <= Math.max(cs.r0, cs.r1) && ci >= Math.min(cs.c0, cs.c1) && ci <= Math.max(cs.c0, cs.c1))) return c;
              return { ...c, text: fn(c.text) };
            }),
          })),
        };
      }
      return e;
    }), key);
  }, [editing, setEditingBody, updateElements, cellSel, deckRef]);

  const applyRun = useCallback((patch: RunPatch) => {
    if (editing && textApi.current) {
      const range = textApi.current.getRange();
      const body = getEditingBody(deckRef.current);
      if (!body) return;
      const res = applyRunStyle(body.paragraphs, range, patch);
      textApi.current.setPendingRange(res.range);
      setEditingBody((b) => ({ ...b, paragraphs: res.paras }), "fmt-" + Date.now());
      setTimeout(() => textApi.current?.focus(), 0);
      return;
    }
    forEachTextBody((b) => ({ ...b, paragraphs: applyRunStyle(b.paragraphs, fullRange(b.paragraphs), patch).paras }), "fmt-" + Date.now());
  }, [editing, getEditingBody, deckRef, setEditingBody, forEachTextBody]);

  const applyPara = useCallback((patch: Partial<Paragraph> | ((p: Paragraph, i: number) => Partial<Paragraph>)) => {
    if (editing && textApi.current) {
      const range = textApi.current.getRange();
      textApi.current.setPendingRange(range);
      setEditingBody((b) => ({ ...b, paragraphs: applyParaProps(b.paragraphs, range, patch) }), "fmt-" + Date.now());
      setTimeout(() => textApi.current?.focus(), 0);
      return;
    }
    forEachTextBody((b) => ({ ...b, paragraphs: applyParaProps(b.paragraphs, fullRange(b.paragraphs), patch) }), "fmt-" + Date.now());
  }, [editing, setEditingBody, forEachTextBody]);

  const applyBody = useCallback((patch: Partial<TextBody>) => {
    if (editing && textApi.current) textApi.current.setPendingRange(textApi.current.getRange());
    forEachTextBody((b) => ({ ...b, ...patch }), "fmt-" + Date.now());
  }, [editing, forEachTextBody]);

  const changeCase = useCallback((m: CaseMode) => {
    if (editing && textApi.current) {
      const range = textApi.current.getRange();
      textApi.current.setPendingRange(range);
      setEditingBody((b) => ({ ...b, paragraphs: changeCaseOp(b.paragraphs, range, m) }), "fmt-" + Date.now());
      return;
    }
    forEachTextBody((b) => ({ ...b, paragraphs: changeCaseOp(b.paragraphs, fullRange(b.paragraphs), m) }));
  }, [editing, setEditingBody, forEachTextBody]);

  const clearFormat = useCallback(() => {
    const base: RunStyle = { font: deck.theme?.fonts.body ?? "Calibri", size: 18, color: deck.theme?.colors.dk1 ?? "#000000" };
    applyRun((r) => ({ font: r.font ?? base.font, size: r.size ?? base.size, color: base.color, bold: undefined, italic: undefined, underline: undefined, strike: undefined, highlight: undefined, baseline: undefined, caps: undefined, spacing: undefined, outline: undefined, shadow: undefined, link: r.link }) as RunStyle);
  }, [applyRun, deck.theme]);

  // Estil actual (per a l'estat de la cinta)
  const editingBody = editing ? getEditingBody(deck) : undefined;
  const body: TextBody | undefined = editingBody ?? (single && (single.type === "text" || single.type === "shape") ? single.text : table ? table.rows[cellSel?.id === table.id ? cellSel.r0 : 0]?.cells[cellSel?.id === table.id ? cellSel.c0 : 0]?.text : undefined);
  const runStyle = useMemo<RunStyle>(() => {
    if (!body) return {};
    if (editingBody && textSel) return styleInRange(body.paragraphs, textSel);
    return styleInRange(body.paragraphs, fullRange(body.paragraphs));
  }, [body, editingBody, textSel]);
  const para = body ? body.paragraphs[editingBody && textSel ? normRange(textSel).start.p : 0] : undefined;

  // ─── Inserir / eliminar elements ───────────────────────────────────────────
  const addElements = useCallback((els: SlideElement[], opts: { edit?: boolean } = {}) => {
    if (readOnly || !els.length) return;
    updateElements((cur) => [...cur, ...els]);
    setSelectionRaw(new Set(els.map((e) => e.id)));
    setEditing(opts.edit ? { id: els[0].id, initial: "end" } : null);
  }, [readOnly, updateElements]);

  const deleteSelection = useCallback(() => {
    const sel = selRef.current;
    if (!sel.size) return;
    updateElements((els) => els.filter((e) => !sel.has(e.id) || !!e.locked));
    setSelectionRaw(new Set());
    setEditing(null);
  }, [updateElements]);

  const deckKey = nodeId;

  const copy = useCallback(() => {
    if (view === "sorter" || !selRef.current.size) {
      const ids = slideSel.size ? slideSel : new Set([slide.id]);
      clipboard = { kind: "slides", slides: clone(deckRef.current.slides.filter((s) => ids.has(s.id))), deckKey };
      showToast(`${ids.size === 1 ? "Diapositiva copiada" : `${ids.size} diapositives copiades`}`);
      return;
    }
    const els = slide.elements.filter((e) => selRef.current.has(e.id));
    clipboard = { kind: "elements", els: clone(els), deckKey };
    try { void navigator.clipboard?.writeText(els.map(elementPlainText).filter(Boolean).join("\n")); } catch { /* sense permís */ }
  }, [view, slideSel, slide, deckRef, deckKey, showToast]);

  const cut = useCallback(() => { copy(); if (selRef.current.size && view !== "sorter") deleteSelection(); }, [copy, deleteSelection, view]);

  const pasteSlides = useCallback((slides: SlideModel[], fromKey?: string) => {
    const at = indexRef.current + 1;
    const copies = slides.map(cloneSlide).map((s) => (fromKey !== deckKey ? foreignSafeSlide(s) : s));
    setDeck((d) => ({ ...d, slides: [...d.slides.slice(0, at), ...copies, ...d.slides.slice(at)] }));
    setIndexRaw(at);
    setSlideSel(new Set(copies.map((s) => s.id)));
  }, [setDeck, deckKey]);

  const paste = useCallback(() => {
    if (!clipboard) return;
    if (clipboard.kind === "slides") { pasteSlides(clipboard.slides, clipboard.deckKey); return; }
    const offset = 10;
    const copied = cloneElements(clipboard.els, offset);
    const els = clipboard.deckKey !== deckKey ? foreignSafeElements(copied) : copied;
    addElements(els);
    clipboard = { ...clipboard, els: clone(cloneElements(clipboard.els, offset)) };
  }, [pasteSlides, addElements, deckKey]);

  const duplicate = useCallback(() => {
    if (!selRef.current.size) return;
    addElements(cloneElements(slide.elements.filter((e) => selRef.current.has(e.id)), 12));
  }, [slide, addElements]);

  const selectAll = useCallback(() => setSelectionRaw(new Set(slide.elements.filter((e) => !e.locked && !e.hidden).map((e) => e.id))), [slide]);

  const togglePainter = useCallback(() => {
    if (painter) { setPainter(null); return; }
    if (!single) return;
    const p: Painter = {};
    if (single.type === "shape" || single.type === "text") {
      p.fill = single.fill; p.line = single.line; p.shadow = single.shadow;
      const b = editingBody ?? single.text;
      if (b) {
        p.run = editingBody && textSel ? styleInRange(b.paragraphs, textSel) : styleInRange(b.paragraphs, fullRange(b.paragraphs));
        const pp = b.paragraphs[0];
        if (pp) p.para = { align: pp.align, lineSpacing: pp.lineSpacing, spaceBefore: pp.spaceBefore, spaceAfter: pp.spaceAfter };
      }
    }
    setPainter(p);
    if (editing) stopEdit();
    showToast("Feu clic a l'element on voleu aplicar el format");
  }, [painter, single, editingBody, textSel, editing, stopEdit, showToast]);

  // ─── Diapositives ──────────────────────────────────────────────────────────
  const newSlide = useCallback((layout?: LayoutId) => {
    const cur = deckRef.current.slides[indexRef.current];
    const l: LayoutId = layout ?? (cur?.layout === "title" ? "titleContent" : ((cur?.layout as LayoutId) && ["titleContent", "twoContent", "comparison", "titleOnly", "blank", "section", "contentCaption", "pictureCaption", "quote", "bigNumber"].includes(cur?.layout ?? "") ? cur!.layout as LayoutId : "titleContent"));
    const s = makeSlide(deckRef.current, l);
    // Hereta el fons de la diapositiva actual si no hi ha tema integrat
    if (!s.background && cur?.background) s.background = clone(cur.background);
    if (cur) s.elements = [...cur.elements.filter((e) => e.inherited).map((e) => ({ ...clone(e), id: newId() })), ...s.elements];
    const at = indexRef.current + 1;
    setDeck((d) => ({ ...d, slides: [...d.slides.slice(0, at), s, ...d.slides.slice(at)] }));
    setIndexRaw(at);
    setSlideSel(new Set([s.id]));
    setSelectionRaw(new Set());
    setEditing(null);
  }, [deckRef, setDeck]);

  const targetSlides = useCallback(() => (slideSel.size ? slideSel : new Set([slide.id])), [slideSel, slide]);

  const duplicateSlides = useCallback(() => {
    const ids = targetSlides();
    setDeck((d) => {
      const out: SlideModel[] = [];
      for (const s of d.slides) { out.push(s); if (ids.has(s.id)) out.push(cloneSlide(s)); }
      return { ...d, slides: out };
    });
    setIndexRaw((i) => i + 1);
  }, [targetSlides, setDeck]);

  const deleteSlides = useCallback(() => {
    const ids = targetSlides();
    if (ids.size >= deckRef.current.slides.length) { showToast("La presentació ha de tenir com a mínim una diapositiva"); return; }
    setDeck((d) => ({ ...d, slides: d.slides.filter((s) => !ids.has(s.id)) }));
    const ni = Math.max(0, Math.min(indexRef.current, deckRef.current.slides.length - ids.size - 1));
    setIndexRaw(ni);
    setSlideSel(new Set());
    setSelectionRaw(new Set());
  }, [targetSlides, deckRef, setDeck, showToast]);

  const toggleHideSlides = useCallback(() => {
    const ids = targetSlides();
    const allHidden = deckRef.current.slides.filter((s) => ids.has(s.id)).every((s) => s.hidden);
    setDeck((d) => ({ ...d, slides: d.slides.map((s) => (ids.has(s.id) ? { ...s, hidden: allHidden ? undefined : true } : s)) }));
  }, [targetSlides, deckRef, setDeck]);

  const moveSlides = useCallback((ids: string[], to: number) => {
    setDeck((d) => {
      const set = new Set(ids);
      const moving = d.slides.filter((s) => set.has(s.id));
      const before = d.slides.slice(0, to).filter((s) => !set.has(s.id)).length;
      const rest = d.slides.filter((s) => !set.has(s.id));
      const slides = [...rest.slice(0, before), ...moving, ...rest.slice(before)];
      return { ...d, slides };
    });
    setTimeout(() => {
      const i = deckRef.current.slides.findIndex((s) => s.id === ids[0]);
      if (i >= 0) setIndexRaw(i);
    }, 0);
  }, [setDeck, deckRef]);

  const setLayout = useCallback((l: LayoutId) => {
    const ids = targetSlides();
    setDeck((d) => ({
      ...d,
      slides: d.slides.map((s) => {
        if (!ids.has(s.id)) return s;
        const fresh = layoutElements(l, d);
        // Conserva el text dels marcadors existents (per tipus)
        const olds = s.elements.filter((e) => e.placeholder && (e.type === "text" || e.type === "shape") && elementPlainText(e).trim());
        const used = new Set<string>();
        const placed = fresh.map((f) => {
          const kind = f.placeholder === "ctrTitle" ? "title" : f.placeholder === "subTitle" ? "body" : f.placeholder;
          const match = olds.find((o) => !used.has(o.id) && ((o.placeholder === "ctrTitle" ? "title" : o.placeholder === "subTitle" ? "body" : o.placeholder) === kind || (kind === "body" && o.placeholder === "obj")));
          if (match && (match.type === "text" || match.type === "shape") && (f.type === "text" || f.type === "shape")) {
            used.add(match.id);
            return { ...f, text: match.text ? { ...match.text, autofit: f.text?.autofit ?? match.text.autofit, vAlign: f.text?.vAlign } : f.text };
          }
          return f;
        });
        const others = s.elements.filter((e) => !isDecor(e) && !(e.placeholder && (e.type === "text" || e.type === "shape") && (used.has(e.id) || !elementPlainText(e).trim())));
        return { ...s, layout: l, elements: [...themeDecor(d, l, placed), ...others, ...placed] };
      }),
    }));
    setSelectionRaw(new Set());
  }, [targetSlides, setDeck]);

  const resetSlide = useCallback(() => {
    const l = (slide.layout as LayoutId) || "titleContent";
    if (!["title", "titleContent", "section", "twoContent", "comparison", "titleOnly", "blank", "contentCaption", "pictureCaption", "quote", "bigNumber"].includes(l)) { setLayout("titleContent"); return; }
    setLayout(l);
  }, [slide, setLayout]);

  const addSection = useCallback(() => {
    const name = window.prompt("Nom de la secció", slide.section ?? "Secció nova");
    if (name === null) return;
    updateSlide((s) => ({ ...s, section: name.trim() || undefined }));
  }, [slide, updateSlide]);

  // ─── Organitzar ────────────────────────────────────────────────────────────
  const W = deck.widthPt, H = deck.heightPt;
  const align = useCallback((m: AlignMode) => {
    const sel = selRef.current;
    updateElements((els) => {
      const chosen = els.filter((e) => sel.has(e.id));
      const moved = new Map(alignElements(chosen, m, { w: W, h: H }).map((e) => [e.id, e]));
      return els.map((e) => moved.get(e.id) ?? e);
    });
  }, [updateElements, W, H]);
  const distribute = useCallback((axis: "h" | "v") => {
    const sel = selRef.current;
    updateElements((els) => {
      const chosen = els.filter((e) => sel.has(e.id));
      const moved = new Map(distributeElements(chosen, axis, { w: W, h: H }).map((e) => [e.id, e]));
      return els.map((e) => moved.get(e.id) ?? e);
    });
  }, [updateElements, W, H]);
  const arrange = useCallback((z: ZOrder) => updateSlide((s) => reorder(s, selRef.current, z)), [updateSlide]);
  const group = useCallback(() => {
    if (selRef.current.size < 2) return;
    updateSlide((s) => groupElements(s, selRef.current).slide);
  }, [updateSlide]);
  const ungroup = useCallback(() => updateSlide((s) => ungroupElements(s, selRef.current)), [updateSlide]);
  const toggleLock = useCallback(() => {
    const anyUnlocked = selected.some((e) => !e.locked);
    updateSelected((e) => ({ ...e, locked: anyUnlocked ? true : undefined }));
  }, [selected, updateSelected]);

  // ─── Inserir ───────────────────────────────────────────────────────────────
  const startDraw = useCallback((kind: string) => {
    if (readOnly) return;
    if (editing) stopEdit();
    setDrawMode({ kind, label: kind === "text" ? "Quadre de text" : shapeLabel(kind) });
    if (kind !== "text") setRecentShapes((r) => [kind, ...r.filter((x) => x !== kind)].slice(0, 10));
  }, [readOnly, editing, stopEdit]);

  const onDraw = useCallback((rect: { x: number; y: number; w: number; h: number }) => {
    const dm = drawMode;
    setDrawMode(null);
    if (!dm) return;
    const small = rect.w < 4 && rect.h < 4;
    if (dm.kind === "text") {
      const el = createTextBox(deckRef.current, rect.x, rect.y);
      if (!small) { el.w = round2(Math.max(40, rect.w)); el.h = round2(Math.max(24, rect.h)); if (rect.h > 30) el.text = { ...el.text!, autofit: "none" }; }
      addElements([el], { edit: true });
      return;
    }
    const line = isLineGeometry(dm.kind);
    const w = small ? (line ? 160 : 120) : rect.w, h = small ? (line ? 0 : 120 * (dm.kind === "rect" || dm.kind === "roundRect" ? 0.6 : 1)) : rect.h;
    const el = createShape(deckRef.current, dm.kind, small ? rect.x - w / 2 : rect.x, small ? rect.y - h / 2 : rect.y, w, h);
    addElements([el]);
  }, [drawMode, deckRef, addElements]);

  const insertImageFiles = useCallback(async (files: File[], at?: { x: number; y: number }) => {
    const imgs = files.filter((f) => f.type.startsWith("image/"));
    if (!imgs.length) return;
    const els: SlideElement[] = [];
    for (const f of imgs) {
      try {
        const r = await prepareImageFile(f);
        const el = createImage(deckRef.current, r.src, r.w, r.h, { svg: r.svg, name: f.name.replace(/\.[^.]+$/, "") });
        if (at) { el.x = round2(Math.max(0, at.x - el.w / 2)); el.y = round2(Math.max(0, at.y - el.h / 2)); }
        if (els.length) { el.x += els.length * 16; el.y += els.length * 16; }
        els.push(el);
      } catch { showToast("No s'ha pogut llegir la imatge"); }
    }
    addElements(els);
  }, [deckRef, addElements, showToast]);

  const replaceImageFile = useCallback(async (file: File) => {
    if (!single || single.type !== "image") return;
    const r = await prepareImageFile(file);
    updateSelected((e) => {
      if (e.type !== "image") return e;
      // Manté l'amplada i ajusta l'alçada a la proporció nova
      const h = round2(e.w * (r.h / Math.max(1, r.w)));
      return { ...e, src: r.src, mediaRef: undefined, crop: undefined, naturalW: r.w, naturalH: r.h, h, svg: r.svg || undefined };
    });
  }, [single, updateSelected]);

  const pickImage = useCallback((replace?: boolean) => {
    (replace ? replaceInput : fileInput).current?.click();
  }, []);

  const insertTable = useCallback((r: number, c: number) => addElements([createTable(deckRef.current, r, c)]), [addElements, deckRef]);

  const insertIcon = useCallback((svg: string, name: string) => {
    const src = "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(svg)));
    const el = createImage(deckRef.current, src, 128, 128, { svg: true, name: `Icona ${name}` });
    addElements([el]);
  }, [deckRef, addElements]);

  const insertTextAtCursor = useCallback((text: string, extra?: Partial<RunStyle> & { field?: "slidenum" | "datetime" }) => {
    if (editing && textApi.current) {
      const body = getEditingBody(deckRef.current);
      if (!body) return;
      const range = textApi.current.getRange();
      const st = { ...styleInRange(body.paragraphs, range), ...extra };
      let res = insertText(body.paragraphs, range, text, st);
      if (extra?.field) {
        // Marca el fragment inserit com a camp
        const p = res.paras[res.pos.p];
        let acc = 0;
        const runs = p.runs.map((r) => { const a = acc; acc += r.text.length; return a === res.pos.o - text.length && r.text === text ? { ...r, field: extra.field } : r; });
        res = { ...res, paras: res.paras.map((x, i) => (i === res.pos.p ? { ...x, runs } : x)) };
      }
      textApi.current.setPendingRange({ start: res.pos, end: res.pos });
      setEditingBody((b) => ({ ...b, paragraphs: res.paras }), "ins-" + Date.now());
      return;
    }
    const el = createTextBox(deckRef.current, W / 2 - 60, H / 2 - 20, text, extra?.field ? {} : {});
    if (extra?.field && el.text) el.text.paragraphs[0].runs = [{ ...el.text.paragraphs[0].runs[0], field: extra.field }];
    addElements([el]);
  }, [editing, getEditingBody, deckRef, setEditingBody, W, H, addElements]);

  const insertSymbol = useCallback((s: string) => insertTextAtCursor(s), [insertTextAtCursor]);
  const insertField = useCallback((k: "slidenum" | "datetime") => insertTextAtCursor(k === "slidenum" ? String(indexRef.current + 1) : new Date().toLocaleDateString("ca-ES"), { field: k }), [insertTextAtCursor]);

  // ─── Disseny ───────────────────────────────────────────────────────────────
  const applyTheme = useCallback((id: string) => {
    const t = THEMES.find((x) => x.id === id);
    if (!t) return;
    setDeck((d) => applyThemeOp(d, t));
    showToast(`Tema «${t.name}» aplicat a totes les diapositives`);
  }, [setDeck, showToast]);
  const applyVariant = useCallback((accents: string[]) => setDeck((d) => applyColorVariant(d, accents)), [setDeck]);
  const setSlideSize = useCallback((w: number, h: number, mode: "fit" | "scale" | "none") => setDeck((d) => resizeDeck(d, round2(clampSlidePt(w, d.widthPt)), round2(clampSlidePt(h, d.heightPt)), mode)), [setDeck]);

  // ─── Presentació ───────────────────────────────────────────────────────────
  const present = useCallback((from: "start" | "current", presenter = false) => {
    if (editing) stopEdit();
    setPresenting({ start: from === "start" ? 0 : indexRef.current, presenter });
  }, [editing, stopEdit]);

  // ─── Desar ─────────────────────────────────────────────────────────────────
  const save = useCallback(async () => {
    if (savingRef.current || readOnly) return;
    savingRef.current = true;
    const rev = hist.revRef.current;
    setSaving(true);
    setError(null);
    try {
      try {
        await saveContent(nodeId, { type: "presentation", deck: deckForSave(deckRef.current) });
      } catch (err) {
        // El fitxer del servidor ja no té alguna imatge original: es reenvien les dades completes
        if (err instanceof Error && /MEDIA_MISSING/.test(err.message)) await saveContent(nodeId, { type: "presentation", deck: deckForSave(deckRef.current, { keepSrc: true }) });
        else throw err;
      }
      savedRevRef.current = rev;
      setSavedTick((t) => t + 1);
      setSaved(true);
      onSaved?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error desant la presentació");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [readOnly, hist.revRef, saveContent, nodeId, deckRef, onSaved]);

  const setAutosave = useCallback((v: boolean) => {
    setAutosaveRaw(v);
    try { localStorage.setItem("clio-slides-autosave", v ? "1" : "0"); } catch { /* sense storage */ }
  }, []);

  useEffect(() => {
    if (!autosave || !dirty || readOnly || format === "odp") return;
    const t = setTimeout(() => { void save(); }, 4000);
    return () => clearTimeout(t);
  }, [autosave, dirty, readOnly, format, save, deck]);

  const saveAsPptx = saveAs ? async () => {
    setBusy("Desant una còpia…");
    try { await saveAs(nodeId, "pptx", { type: "presentation", deck: deckForSave(deckRef.current) }); showToast("Còpia desada"); }
    catch (e) { setError(e instanceof Error ? e.message : "No s'ha pogut desar la còpia"); }
    finally { setBusy(null); }
  } : undefined;

  const downloadPptx = useCallback(async () => {
    if (format === "pptx" && dirty && !readOnly) await save();
    const a = document.createElement("a");
    a.href = `/api/drive/download/${nodeId}`;
    a.download = nom;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }, [format, dirty, readOnly, save, nodeId, nom]);

  const exportAs = useCallback(async (kind: "pdf" | "png-all" | "png-slide") => {
    if (editing) stopEdit();
    const base = baseName(nom);
    setBusy("Preparant l'exportació…");
    try {
      const prog = (d: number, t: number) => setBusy(`Renderitzant ${d} de ${t}…`);
      if (kind === "pdf") downloadBlob(await exportPdf(deckRef.current, prog), `${base}.pdf`);
      else if (kind === "png-all") downloadBlob(await exportPngZip(deckRef.current, base, prog), `${base}-imatges.zip`);
      else downloadBlob(await exportSlidePng(deckRef.current, indexRef.current), `${base}-${indexRef.current + 1}.png`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No s'ha pogut exportar");
    } finally { setBusy(null); }
  }, [editing, stopEdit, nom, deckRef]);

  const print = useCallback(async (mode: "slides" | "notes" | "handout") => {
    if (editing) stopEdit();
    setBusy("Preparant la impressió…");
    try { await printDeck(deckRef.current, mode, baseName(nom), (d, t) => setBusy(`Renderitzant ${d} de ${t}…`)); }
    catch (e) { setError(e instanceof Error ? e.message : "No s'ha pogut imprimir"); }
    finally { setBusy(null); }
  }, [editing, stopEdit, deckRef, nom]);

  // ─── Idioma ────────────────────────────────────────────────────────────────
  const setLang = useCallback((l: IdiomaOrtografia) => {
    setLangRaw(l);
    desaIdioma(l);
    if (!readOnly) hist.set((d) => ({ ...d, lang: LANG_TAG[l] }), { silent: false });
  }, [hist, readOnly]);

  // ─── Zoom ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setAreaSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [view]);
  const padding = isMobile ? 20 : showRuler ? 72 : 56;
  const fitZoom = Math.max(0.05, Math.min((areaSize.w - padding) / W, (areaSize.h - padding) / H));
  const zoom = zoomPref ?? fitZoom;
  const setZoom = useCallback((z: number | null) => setZoomPref(z === null ? null : Math.max(0.1, Math.min(4, z))), []);
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoomPref((z) => Math.max(0.1, Math.min(4, (z ?? fitZoom) * (e.deltaY < 0 ? 1.1 : 1 / 1.1))));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [fitZoom, view]);

  // ─── Cercar i reemplaçar ───────────────────────────────────────────────────
  type Target = { s: number; elId: string; cell?: [number, number]; body: TextBody; label: string };
  const targets = useCallback((d: DeckModel): Target[] => {
    const out: Target[] = [];
    d.slides.forEach((s, si) => s.elements.forEach((e) => {
      if ((e.type === "text" || e.type === "shape") && e.text) out.push({ s: si, elId: e.id, body: e.text, label: e.name ?? "Text" });
      if (e.type === "table") e.rows.forEach((r, ri) => r.cells.forEach((c, ci) => { if (!c.merged) out.push({ s: si, elId: e.id, cell: [ri, ci], body: c.text, label: `${e.name ?? "Taula"} (${ri + 1}, ${ci + 1})` }); }));
    }));
    return out;
  }, []);

  const allHits = useCallback((q: string, o: { matchCase: boolean; wholeWord: boolean }) => {
    const hits: { t: Target; range: TextRange }[] = [];
    for (const t of targets(deckRef.current)) for (const r of findInParagraphs(t.body.paragraphs, q, o)) hits.push({ t, range: r });
    return hits;
  }, [targets, deckRef]);

  const onFind = useCallback((q: string, o: { matchCase: boolean; wholeWord: boolean }, dir: 1 | -1): FindHit | null => {
    const hits = allHits(q, o);
    if (!hits.length) return null;
    let i = findRef.current + dir;
    if (findRef.current < 0) {
      i = hits.findIndex((h) => h.t.s >= indexRef.current);
      if (i < 0) i = 0;
      if (dir < 0) i = hits.length - 1;
    }
    i = (i + hits.length) % hits.length;
    findRef.current = i;
    const h = hits[i];
    if (h.t.s !== indexRef.current) setIndex(h.t.s);
    setTimeout(() => { setSelectionRaw(new Set([h.t.elId])); if (h.t.cell) setCellSel({ id: h.t.elId, r0: h.t.cell[0], c0: h.t.cell[1], r1: h.t.cell[0], c1: h.t.cell[1] }); }, 0);
    const p = h.t.body.paragraphs[h.range.start.p];
    const txt = p ? paraText(p) : "";
    return { slide: h.t.s, label: h.t.label, context: txt.slice(Math.max(0, h.range.start.o - 20), h.range.end.o + 20) };
  }, [allHits, setIndex]);

  const replaceInTarget = useCallback((t: Target, range: TextRange, rep: string) => {
    setDeck((d) => ({
      ...d,
      slides: d.slides.map((s, si) => si !== t.s ? s : {
        ...s,
        elements: s.elements.map((e) => {
          if (e.id !== t.elId) return e;
          const fix = (b: TextBody): TextBody => ({
            ...b,
            paragraphs: b.paragraphs.map((p, pi) => {
              if (pi !== range.start.p) return p;
              const old = paraText(p);
              return replaceParagraphText(p, old.slice(0, range.start.o) + rep + old.slice(range.end.o));
            }),
          });
          if (t.cell && e.type === "table") return { ...e, rows: e.rows.map((r, ri) => ri !== t.cell![0] ? r : { ...r, cells: r.cells.map((c, ci) => (ci !== t.cell![1] ? c : { ...c, text: fix(c.text) })) }) };
          if ((e.type === "text" || e.type === "shape") && e.text) return { ...e, text: fix(e.text) };
          return e;
        }),
      }),
    }), "replace-" + Date.now());
  }, [setDeck]);

  const onReplace = useCallback((q: string, rep: string, o: { matchCase: boolean; wholeWord: boolean }) => {
    const hits = allHits(q, o);
    const h = hits[findRef.current];
    if (!h) return false;
    replaceInTarget(h.t, h.range, rep);
    findRef.current -= 1;
    return true;
  }, [allHits, replaceInTarget]);

  const onReplaceAll = useCallback((q: string, rep: string, o: { matchCase: boolean; wholeWord: boolean }) => {
    const hits = allHits(q, o);
    if (!hits.length) return 0;
    // De darrere cap endavant perquè els desplaçaments continuïn sent vàlids
    setDeck((d) => {
      let nd = d;
      const byTarget = new Map<string, { t: Target; ranges: TextRange[] }>();
      for (const h of hits) {
        const k = `${h.t.s}|${h.t.elId}|${h.t.cell?.join(",") ?? ""}`;
        if (!byTarget.has(k)) byTarget.set(k, { t: h.t, ranges: [] });
        byTarget.get(k)!.ranges.push(h.range);
      }
      for (const { t, ranges } of byTarget.values()) {
        nd = {
          ...nd,
          slides: nd.slides.map((s, si) => si !== t.s ? s : {
            ...s,
            elements: s.elements.map((e) => {
              if (e.id !== t.elId) return e;
              const fix = (b: TextBody): TextBody => {
                let paras = b.paragraphs;
                for (const r of [...ranges].sort((a, b2) => b2.start.p - a.start.p || b2.start.o - a.start.o)) {
                  paras = paras.map((p, pi) => {
                    if (pi !== r.start.p) return p;
                    const old = paraText(p);
                    return replaceParagraphText(p, old.slice(0, r.start.o) + rep + old.slice(r.end.o));
                  });
                }
                return { ...b, paragraphs: paras };
              };
              if (t.cell && e.type === "table") return { ...e, rows: e.rows.map((r, ri) => ri !== t.cell![0] ? r : { ...r, cells: r.cells.map((c, ci) => (ci !== t.cell![1] ? c : { ...c, text: fix(c.text) })) }) };
              if ((e.type === "text" || e.type === "shape") && e.text) return { ...e, text: fix(e.text) };
              return e;
            }),
          }),
        };
      }
      return nd;
    });
    findRef.current = -1;
    return hits.length;
  }, [allHits, setDeck]);

  // ─── Ortografia ────────────────────────────────────────────────────────────
  const spellItems = useMemo((): TextRevisable[] => {
    if (dialog?.kind !== "spell") return [];
    const out: TextRevisable[] = [];
    deck.slides.forEach((s, si) => {
      s.elements.forEach((e) => {
        if (e.inherited) return;
        const nm = e.name ?? (e.type === "table" ? "Taula" : "Text");
        if ((e.type === "text" || e.type === "shape") && e.text) {
          e.text.paragraphs.forEach((p, pi) => { const t = paraText(p); if (t.trim()) out.push({ id: `${s.id}|${e.id}|p${pi}`, lloc: `Diapositiva ${si + 1} · ${nm}`, text: t }); });
        }
        if (e.type === "table") e.rows.forEach((r, ri) => r.cells.forEach((c, ci) => c.text.paragraphs.forEach((p, pi) => {
          const t = paraText(p);
          if (t.trim()) out.push({ id: `${s.id}|${e.id}|c${ri}_${ci}_${pi}`, lloc: `Diapositiva ${si + 1} · ${nm} (${ri + 1}, ${ci + 1})`, text: t });
        })));
      });
      if (s.notes?.trim()) out.push({ id: `${s.id}|notes`, lloc: `Diapositiva ${si + 1} · Notes`, text: s.notes });
    });
    return out;
  }, [dialog, deck]);

  const onSpellReplace = useCallback((id: string, nouText: string) => {
    const [sid, eid, part] = id.split("|");
    setDeck((d) => ({
      ...d,
      slides: d.slides.map((s) => {
        if (s.id !== sid) return s;
        if (eid === "notes") return { ...s, notes: nouText };
        return {
          ...s,
          elements: s.elements.map((e) => {
            if (e.id !== eid) return e;
            if (part.startsWith("p") && (e.type === "text" || e.type === "shape") && e.text) {
              const pi = Number(part.slice(1));
              return { ...e, text: { ...e.text, paragraphs: e.text.paragraphs.map((p, i) => (i === pi ? replaceParagraphText(p, nouText) : p)) } };
            }
            if (part.startsWith("c") && e.type === "table") {
              const [ri, ci, pi] = part.slice(1).split("_").map(Number);
              return { ...e, rows: e.rows.map((r, a) => a !== ri ? r : { ...r, cells: r.cells.map((c, b) => b !== ci ? c : { ...c, text: { ...c.text, paragraphs: c.text.paragraphs.map((p, k) => (k === pi ? replaceParagraphText(p, nouText) : p)) } }) }) };
            }
            return e;
          }),
        };
      }),
    }), "spell-" + Date.now());
  }, [setDeck]);

  // ─── Teclat global ─────────────────────────────────────────────────────────
  const kbRef = useRef<(e: KeyboardEvent) => void>(() => {});
  kbRef.current = (e: KeyboardEvent) => {
    if (presenting || dialog) return;
    const t = e.target as HTMLElement | null;
    const inField = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT");
    const inEditor = !!t?.isContentEditable;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && k === "s") { e.preventDefault(); void save(); return; }
    if (e.key === "F5") { e.preventDefault(); present(e.shiftKey ? "current" : "start"); return; }
    if (e.key === "F7") { e.preventDefault(); setDialog({ kind: "spell" }); return; }
    if (inField) return;
    if (mod && !e.shiftKey && k === "z") { e.preventDefault(); hist.undo(); return; }
    if (mod && (k === "y" || (e.shiftKey && k === "z"))) { e.preventDefault(); hist.redo(); return; }
    if (mod && k === "f") { e.preventDefault(); setDialog({ kind: "find" }); return; }
    if (mod && k === "h") { e.preventDefault(); setDialog({ kind: "find", replace: true }); return; }
    if (mod && k === "k") { e.preventDefault(); setDialog({ kind: "link" }); return; }
    if (mod && (e.key === ">" || (e.shiftKey && e.key === ".") || e.key === "]")) { e.preventDefault(); applyRun((r) => ({ size: Math.min(400, Math.round((r.size ?? 18) * 1.1 + 0.5)) })); return; }
    if (mod && (e.key === "<" || (e.shiftKey && e.key === ",") || e.key === "[")) { e.preventDefault(); applyRun((r) => ({ size: Math.max(1, Math.round((r.size ?? 18) / 1.1)) })); return; }
    if (mod && !e.shiftKey && (k === "e" || k === "l" || k === "r" || k === "j")) {
      e.preventDefault();
      applyPara({ align: k === "e" ? "center" : k === "l" ? "left" : k === "r" ? "right" : "justify" });
      return;
    }
    if (inEditor) return;
    if (mod && k === "m") { e.preventDefault(); newSlide(); return; }
    if (mod && k === "b") { e.preventDefault(); applyRun({ bold: !runStyle.bold || undefined }); return; }
    if (mod && k === "i") { e.preventDefault(); applyRun({ italic: !runStyle.italic || undefined }); return; }
    if (mod && k === "u") { e.preventDefault(); applyRun({ underline: !runStyle.underline || undefined }); return; }
    if (view !== "normal") {
      if (view === "sorter" && (e.key === "Delete" || e.key === "Backspace")) { e.preventDefault(); deleteSlides(); }
      if (view === "sorter" && mod && k === "d") { e.preventDefault(); duplicateSlides(); }
      return;
    }
    if (mod && k === "a") { e.preventDefault(); selectAll(); return; }
    if (mod && k === "d") { e.preventDefault(); duplicate(); return; }
    if (mod && k === "g") { e.preventDefault(); if (e.shiftKey) ungroup(); else group(); return; }
    if (e.key === "Escape") { if (drawMode) setDrawMode(null); else if (painter) setPainter(null); else { setSelectionRaw(new Set()); setCellSel(null); } return; }
    if (e.key === "Delete" || e.key === "Backspace") { if (selRef.current.size) { e.preventDefault(); deleteSelection(); } return; }
    if (e.key === "Tab" && slide.elements.length) {
      e.preventDefault();
      const els = slide.elements.filter((x) => !x.locked && !x.hidden);
      if (!els.length) return;
      const cur = els.findIndex((x) => selRef.current.has(x.id));
      const n = els[(cur + (e.shiftKey ? -1 : 1) + els.length) % els.length];
      setSelectionRaw(new Set([n.id]));
      return;
    }
    if (e.key.startsWith("Arrow")) {
      if (!selRef.current.size) {
        if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); if (idx < deck.slides.length - 1) setIndex(idx + 1); }
        else { e.preventDefault(); if (idx > 0) setIndex(idx - 1); }
        return;
      }
      e.preventDefault();
      const step = e.shiftKey ? 10 : mod ? 0.5 : 1;
      const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
      const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
      updateSelected((el) => (el.locked ? el : { ...el, x: round2(el.x + dx), y: round2(el.y + dy) } as SlideElement), "nudge");
      return;
    }
    if (e.key === "PageDown") { e.preventDefault(); if (idx < deck.slides.length - 1) setIndex(idx + 1); return; }
    if (e.key === "PageUp") { e.preventDefault(); if (idx > 0) setIndex(idx - 1); return; }
    if ((e.key === "F2" || e.key === "Enter") && single) {
      e.preventDefault();
      if (textCapable(single)) startEdit({ id: single.id, initial: e.key === "F2" ? "end" : "all" });
      else if (single.type === "table") startEdit({ id: single.id, cell: [cellSel?.r0 ?? 0, cellSel?.c0 ?? 0], initial: "end" });
      return;
    }
    // Començar a escriure sobre un quadre seleccionat: substitueix el text
    if (e.key.length === 1 && !mod && !e.altKey && single && textCapable(single) && !readOnly && !single.locked) {
      e.preventDefault();
      const ch = e.key;
      updateElements((els) => els.map((x) => {
        if (x.id !== single.id || !(x.type === "text" || x.type === "shape")) return x;
        const b = x.text ?? emptyBodyFor(x, deckRef.current);
        const first = b.paragraphs[0] ?? { runs: [] };
        const st = styleInRange(b.paragraphs, fullRange(b.paragraphs));
        return { ...x, text: { ...b, paragraphs: [{ ...first, runs: [{ ...(first.runs[0] ? st : first.defaults ?? {}), text: ch }] }] } };
      }), `text-${single.id}`);
      setEditing({ id: single.id, initial: "end" });
    }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => kbRef.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  // Porta-retalls del sistema (copiar/enganxar fora dels camps de text)
  useEffect(() => {
    const editable = () => {
      const a = document.activeElement as HTMLElement | null;
      return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.isContentEditable);
    };
    const onCopy = (e: ClipboardEvent) => {
      if (editable() || presenting || dialog) return;
      if (!selRef.current.size && view === "normal") return;
      e.preventDefault();
      copy();
      const els = clipboard?.kind === "elements" ? clipboard.els : [];
      e.clipboardData?.setData("text/plain", els.map(elementPlainText).filter(Boolean).join("\n"));
      if (clipboard) e.clipboardData?.setData("application/x-clio-slides", JSON.stringify(clipboard));
    };
    const onCut = (e: ClipboardEvent) => {
      if (editable() || presenting || dialog || !selRef.current.size) return;
      onCopy(e);
      deleteSelection();
    };
    const onPaste = (e: ClipboardEvent) => {
      if (editable() || presenting || dialog || readOnly) return;
      const dt = e.clipboardData;
      if (!dt) return;
      const json = dt.getData("application/x-clio-slides");
      if (json) {
        try { clipboard = JSON.parse(json); } catch { /* format desconegut */ }
        e.preventDefault();
        paste();
        return;
      }
      const files = Array.from(dt.files).filter((f) => f.type.startsWith("image/"));
      if (files.length) { e.preventDefault(); void insertImageFiles(files); return; }
      const text = dt.getData("text/plain");
      if (text && clipboard?.kind === "elements" && clipboard.els.map(elementPlainText).filter(Boolean).join("\n") === text) { e.preventDefault(); paste(); return; }
      if (text && view === "normal") {
        e.preventDefault();
        const el = createTextBox(deckRef.current, W * 0.15, H * 0.3, "");
        el.w = W * 0.7;
        el.text = { ...el.text!, paragraphs: text.replace(/\r/g, "").split("\n").map((line) => ({ ...el.text!.paragraphs[0], runs: line ? [{ ...(el.text!.paragraphs[0].defaults ?? {}), text: line }] : [] })) };
        addElements([el]);
        return;
      }
      if (clipboard) { e.preventDefault(); paste(); }
    };
    document.addEventListener("copy", onCopy);
    document.addEventListener("cut", onCut);
    document.addEventListener("paste", onPaste);
    return () => {
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("cut", onCut);
      document.removeEventListener("paste", onPaste);
    };
  }, [presenting, dialog, view, copy, deleteSelection, paste, readOnly, insertImageFiles, deckRef, W, H, addElements]);

  // Pestanya contextual en seleccionar
  const contextualTab = table ? "taula" : single?.type === "image" ? "imatge" : selected.length && selected.every((e) => e.type === "text" || e.type === "shape") ? "forma" : null;
  const prevContextual = useRef<string | null>(null);
  useEffect(() => {
    if (prevContextual.current && !contextualTab && (tab === "forma" || tab === "imatge" || tab === "taula")) setTab("inici");
    prevContextual.current = contextualTab;
  }, [contextualTab, tab]);

  const onFitScale = useCallback((id: string, s: number) => {
    hist.set((d) => ({
      ...d,
      slides: d.slides.map((sl, k) => k !== indexRef.current ? sl : {
        ...sl,
        elements: sl.elements.map((e) => ((e.type === "text" || e.type === "shape") && e.id === id && e.text ? { ...e, text: { ...e.text, fontScale: s < 0.999 ? s : undefined } } : e)),
      }),
    }), { silent: true });
  }, [hist]);

  // ─── Editor de text in situ ────────────────────────────────────────────────
  const renderEditor = useCallback((el: SlideElement, cell?: [number, number]) => {
    const b = cell && el.type === "table" ? el.rows[cell[0]]?.cells[cell[1]]?.text : (el.type === "text" || el.type === "shape") ? el.text ?? emptyBodyFor(el, deckRef.current) : undefined;
    if (!b) return null;
    return (
      <TextEditor
        key={el.id + (cell ? cell.join(":") : "")}
        body={b}
        slideNo={indexRef.current + 1}
        lang={IDIOMES_ORTOGRAFIA.find((i) => i.value === lang)?.lang ?? "ca"}
        spellcheck
        flow={!!cell}
        initial={editing?.initial}
        apiRef={textApi}
        readOnly={readOnly}
        onChange={(paras) => setEditingBody((x) => ({ ...x, paragraphs: paras }), `text-${el.id}`)}
        onSelection={(r) => setTextSel(r)}
        onCommand={(c) => {
          if (c === "escape") { stopEdit(); return true; }
          if (c === "bold") applyRun((r) => ({ bold: !r.bold || undefined }));
          if (c === "italic") applyRun((r) => ({ italic: !r.italic || undefined }));
          if (c === "underline") applyRun((r) => ({ underline: !r.underline || undefined }));
          return true;
        }}
        onFitScale={(s) => setEditingBody((x) => ({ ...x, fontScale: s < 0.999 ? s : undefined }), undefined, true)}
        onContentHeight={(h) => {
          if (el.type === "table") return;
          if (Math.abs(h - el.h) > 1.5) updateElements((els) => els.map((e) => (e.id === el.id ? { ...e, h: round2(Math.max(16, h)) } : e)), `text-${el.id}`);
        }}
      />
    );
  }, [deckRef, lang, editing?.initial, readOnly, setEditingBody, stopEdit, applyRun, updateElements]);

  // ─── Menú contextual ───────────────────────────────────────────────────────
  const menuNode = menu && (
    <Popover anchor={null} point={{ x: menu.x, y: menu.y }} onClose={() => setMenu(null)} width={250}>
      {menu.kind === "canvas" && menu.elId ? (
        <>
          <MenuItem icon={<Scissors size={14} />} label="Retallar" shortcut="Ctrl+X" onSelect={cut} disabled={readOnly} />
          <MenuItem icon={<Copy size={14} />} label="Copiar" shortcut="Ctrl+C" onSelect={copy} />
          <MenuItem icon={<ClipboardPaste size={14} />} label="Enganxar" shortcut="Ctrl+V" onSelect={paste} disabled={!clipboard || readOnly} />
          <MenuItem icon={<CopyPlus size={14} />} label="Duplicar" shortcut="Ctrl+D" onSelect={duplicate} disabled={readOnly} />
          <MenuItem icon={<Trash2 size={14} />} label="Eliminar" shortcut="Supr" onSelect={deleteSelection} disabled={readOnly} danger />
          <MenuSep />
          {single && textCapable(single) && <MenuItem icon={<Pencil size={14} />} label="Editar el text" shortcut="F2" onSelect={() => startEdit({ id: single.id, initial: "end" })} disabled={readOnly} />}
          <MenuItem icon={<Link2 size={14} />} label="Enllaç…" shortcut="Ctrl+K" onSelect={() => setDialog({ kind: "link" })} disabled={readOnly} />
          {single && <MenuItem label="Text alternatiu…" onSelect={() => setDialog({ kind: "alt" })} disabled={readOnly} />}
          <MenuSep />
          <MenuItem icon={<BringToFront size={14} />} label="Portar al davant" onSelect={() => arrange("front")} disabled={readOnly} />
          <MenuItem icon={<SendToBack size={14} />} label="Enviar al fons" onSelect={() => arrange("back")} disabled={readOnly} />
          {selected.length > 1 && <MenuItem icon={<Group size={14} />} label="Agrupar" shortcut="Ctrl+G" onSelect={group} disabled={readOnly} />}
          {selected.some((e) => e.groupId) && <MenuItem icon={<Ungroup size={14} />} label="Desagrupar" shortcut="Ctrl+Maj+G" onSelect={ungroup} disabled={readOnly} />}
          <MenuItem icon={selected.every((e) => e.locked) ? <Unlock size={14} /> : <Lock size={14} />} label={selected.every((e) => e.locked) ? "Desbloquejar" : "Bloquejar"} onSelect={toggleLock} disabled={readOnly} />
          <MenuSep />
          <MenuItem icon={<PaintBucket size={14} />} label={single?.type === "image" ? "Format de la imatge" : single?.type === "table" ? "Disseny de la taula" : "Format de la forma"} onSelect={() => setTab(contextualTab ?? "inici")} />
        </>
      ) : menu.kind === "canvas" ? (
        <>
          <MenuItem icon={<ClipboardPaste size={14} />} label="Enganxar" shortcut="Ctrl+V" onSelect={paste} disabled={!clipboard || readOnly} />
          <MenuItem label="Seleccionar-ho tot" shortcut="Ctrl+A" onSelect={selectAll} />
          <MenuSep />
          <MenuItem icon={<Plus size={14} />} label="Diapositiva nova" shortcut="Ctrl+M" onSelect={() => newSlide()} disabled={readOnly} />
          <MenuItem icon={<PaintBucket size={14} />} label="Format del fons…" onSelect={() => setDialog({ kind: "background" })} disabled={readOnly} />
          <MenuItem icon={<LayoutGrid size={14} />} label="Restablir la diapositiva" onSelect={resetSlide} disabled={readOnly} />
          <MenuSep />
          <MenuItem label="Quadrícula" checked={showGrid} onSelect={() => setShowGrid(!showGrid)} />
          <MenuItem label="Guies" checked={showGuides} onSelect={() => setShowGuides(!showGuides)} />
          <MenuItem label="Regle" checked={showRuler} onSelect={() => setShowRuler(!showRuler)} />
        </>
      ) : (
        <>
          <MenuItem icon={<Plus size={14} />} label="Diapositiva nova" shortcut="Ctrl+M" onSelect={() => newSlide()} disabled={readOnly} />
          <MenuItem icon={<CopyPlus size={14} />} label="Duplicar la diapositiva" onSelect={duplicateSlides} disabled={readOnly} />
          <MenuItem icon={<Trash2 size={14} />} label="Eliminar la diapositiva" onSelect={deleteSlides} disabled={readOnly} danger />
          <MenuSep />
          <MenuItem icon={<Scissors size={14} />} label="Retallar" onSelect={() => { const ids = targetSlides(); clipboard = { kind: "slides", slides: clone(deck.slides.filter((s) => ids.has(s.id))), deckKey }; deleteSlides(); }} disabled={readOnly} />
          <MenuItem icon={<Copy size={14} />} label="Copiar" onSelect={() => { const ids = targetSlides(); clipboard = { kind: "slides", slides: clone(deck.slides.filter((s) => ids.has(s.id))), deckKey }; showToast("Diapositiva copiada"); }} />
          <MenuItem icon={<ClipboardPaste size={14} />} label="Enganxar" onSelect={() => { if (clipboard?.kind === "slides") pasteSlides(clipboard.slides, clipboard.deckKey); }} disabled={clipboard?.kind !== "slides" || readOnly} />
          <MenuSep />
          <MenuItem icon={<HideIcon size={14} />} label={deck.slides.filter((s) => targetSlides().has(s.id)).every((s) => s.hidden) ? "Mostrar la diapositiva" : "Amagar la diapositiva"} onSelect={toggleHideSlides} disabled={readOnly} />
          <MenuItem icon={<Layers size={14} />} label={slide.section ? "Canviar el nom de la secció…" : "Afegir una secció…"} onSelect={addSection} disabled={readOnly} />
          <MenuItem icon={<PaintBucket size={14} />} label="Format del fons…" onSelect={() => setDialog({ kind: "background" })} disabled={readOnly} />
          <MenuItem icon={<Play size={14} />} label="Presentar des d'aquí" onSelect={() => present("current")} />
        </>
      )}
    </Popover>
  );

  const ed: Ed = {
    deck, slide, index: idx, readOnly, format, selected, single, editing, runStyle, para, body, hasText: !!body || selected.some((e) => textCapable(e) || e.type === "table"),
    table, cellSel: cellSel && table && cellSel.id === table.id ? cellSel : null,
    canUndo: hist.canUndo, canRedo: hist.canRedo, undo: hist.undo, redo: hist.redo,
    setDeck, updateSlide, updateSelected, addElements, deleteSelection,
    applyRun, applyPara, applyBody, changeCase, clearFormat,
    cut, copy, paste, duplicate, selectAll, painter: !!painter, togglePainter,
    newSlide, duplicateSlides, deleteSlides, toggleHideSlides, setLayout, resetSlide, addSection,
    align, distribute, arrange, group, ungroup, toggleLock,
    startDraw, drawMode: drawMode?.kind ?? null, recentShapes,
    insertImageFiles: (f) => { void insertImageFiles(f); }, pickImage, insertTable, insertIcon, insertSymbol, insertField,
    openDialog: setDialog, applyTheme, applyVariant, setSlideSize,
    present, view, setView: (v) => { if (editing) stopEdit(); setView(v); }, reading: () => setPresenting({ start: idx, presenter: false, windowed: true }),
    showRuler, setShowRuler, showGrid, setShowGrid, showGuides, setShowGuides, snap, setSnap,
    notesOpen, setNotesOpen, thumbsOpen, setThumbsOpen, selPane, setSelPane,
    zoom, setZoom, lang, setLang,
    save: () => { void save(); }, saving, autosave, setAutosave, exportAs: (k) => { void exportAs(k); }, print: (m) => { void print(m); },
    downloadPptx: () => { void downloadPptx(); }, saveAsPptx: saveAsPptx ? () => { void saveAsPptx(); } : undefined,
    busy, setTab,
  };

  // ─── Render ────────────────────────────────────────────────────────────────
  const thumbW = isMobile ? 96 : 168;
  const onThumbSelect = (i: number, m: { shift: boolean; ctrl: boolean }) => {
    const id = deck.slides[i].id;
    if (m.shift) {
      const a = Math.min(idx, i), b = Math.max(idx, i);
      setSlideSel(new Set(deck.slides.slice(a, b + 1).map((s) => s.id)));
      setIndexRaw(i);
      return;
    }
    if (m.ctrl) {
      const n = new Set(slideSel.size ? slideSel : [slide.id]);
      if (n.has(id) && n.size > 1) n.delete(id); else n.add(id);
      setSlideSel(n);
      setIndexRaw(i);
      return;
    }
    setIndex(i);
  };
  const onThumbKey = (e: React.KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); e.stopPropagation(); if (idx < deck.slides.length - 1) setIndex(idx + 1); }
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); e.stopPropagation(); if (idx > 0) setIndex(idx - 1); }
    else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); e.stopPropagation(); deleteSlides(); }
    else if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); newSlide(); }
    else if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); e.stopPropagation(); duplicateSlides(); }
    else if (mod && e.key.toLowerCase() === "c") { e.preventDefault(); e.stopPropagation(); const ids = targetSlides(); clipboard = { kind: "slides", slides: clone(deck.slides.filter((s) => ids.has(s.id))), deckKey }; showToast("Diapositiva copiada"); }
    else if (mod && e.key.toLowerCase() === "v") { e.preventDefault(); e.stopPropagation(); if (clipboard?.kind === "slides") pasteSlides(clipboard.slides, clipboard.deckKey); }
  };

  const thumbs = (
    <Thumbnails
      deck={deck}
      current={idx}
      selected={slideSel.size ? slideSel : new Set([slide.id])}
      onSelect={onThumbSelect}
      onMove={readOnly ? undefined : moveSlides}
      onContextMenu={(p, i) => { if (i !== null && i !== idx && !slideSel.has(deck.slides[i].id)) setIndex(i); setMenu({ ...p, kind: "thumbs", index: i }); }}
      onActivate={(i) => { setIndex(i); if (view === "sorter") setView("normal"); }}
      layout={view === "sorter" ? "grid" : isMobile ? "horizontal" : "vertical"}
      thumbWidth={view === "sorter" ? Math.max(140, Math.min(260, 220 * (zoomPref ? zoomPref / Math.max(0.1, fitZoom) : 1))) : thumbW}
      readOnly={readOnly}
      onKeyDown={onThumbKey}
    />
  );

  const langLabel = IDIOMES_ORTOGRAFIA.find((i) => i.value === lang)?.label ?? "Català";
  const notesKey = `notes-${slide.id}`;

  const canvasArea = (
    <div className="relative flex-1 min-h-0 min-w-0 flex flex-col">
      <div
        ref={areaRef}
        className="flex-1 min-h-0 overflow-auto bg-[#e7eaee] [scrollbar-width:thin]"
        onPointerDown={(e) => { if (e.target === e.currentTarget) { if (editing) stopEdit(); setSelectionRaw(new Set()); setCellSel(null); } }}
      >
        <div className="min-w-full min-h-full flex items-center justify-center" style={{ padding: padding / 2, width: Math.max(areaSize.w, W * zoom + padding), height: Math.max(areaSize.h, H * zoom + padding) }}
          onPointerDown={(e) => { if (e.target === e.currentTarget) { if (editing) stopEdit(); setSelectionRaw(new Set()); setCellSel(null); } }}
        >
          <Canvas
            deck={deck}
            slide={slide}
            index={idx}
            zoom={zoom}
            selection={selection}
            setSelection={setSelection}
            editing={editing}
            onStartEdit={startEdit}
            onStopEdit={stopEdit}
            renderEditor={renderEditor}
            updateElements={updateElements}
            readOnly={readOnly}
            showGrid={showGrid}
            showGuides={showGuides}
            showRuler={showRuler}
            snap={snap}
            cellSel={cellSel}
            setCellSel={setCellSel}
            onFitScale={onFitScale}
            onContextMenu={(p, elId) => setMenu({ ...p, kind: "canvas", elId })}
            onDropFiles={readOnly ? undefined : (files, at) => { void insertImageFiles(files, at); }}
            onImageDoubleClick={() => setTab("imatge")}
            drawMode={drawMode}
            onDraw={onDraw}
          />
        </div>
      </div>
      {drawMode && (
        <div className="absolute left-1/2 -translate-x-1/2 top-10 px-12 py-6 rounded-pill bg-text-primary/85 text-white text-[12px] shadow-card pointer-events-none">
          Dibuixeu «{drawMode.label}» arrossegant sobre la diapositiva (Esc per cancel·lar)
        </div>
      )}
    </div>
  );

  const notesPane = notesOpen && (
    <div className="shrink-0 border-t border-border bg-surface flex flex-col" style={{ height: notesH }}>
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Canviar la mida del panell de notes"
        className="h-[6px] -mt-[3px] cursor-ns-resize hover:bg-[#b7472a]/20"
        onPointerDown={(e) => {
          const y0 = e.clientY, h0 = notesH;
          const move = (ev: PointerEvent) => setNotesH(Math.max(48, Math.min(window.innerHeight * 0.5, h0 - (ev.clientY - y0))));
          const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
          window.addEventListener("pointermove", move);
          window.addEventListener("pointerup", up);
        }}
      />
      <textarea
        aria-label="Notes del ponent"
        placeholder="Feu clic per afegir notes"
        value={slide.notes ?? ""}
        readOnly={readOnly}
        lang={IDIOMES_ORTOGRAFIA.find((i) => i.value === lang)?.lang ?? "ca"}
        spellCheck
        onChange={(e) => updateSlide((s) => ({ ...s, notes: e.target.value || undefined }), notesKey)}
        className="flex-1 w-full resize-none px-16 py-6 text-[13px] leading-relaxed text-text-primary bg-transparent outline-none"
      />
    </div>
  );

  const selectionPane = selPane && view === "normal" && (
    <SelectionPane
      slide={slide}
      selection={selection}
      readOnly={readOnly}
      onSelect={(id, add) => { const n = add ? new Set(selection) : new Set<string>(); if (n.has(id) && add) n.delete(id); else n.add(id); setSelectionRaw(n); }}
      onUpdate={(id, patch) => updateElements((els) => els.map((e) => (e.id === id ? { ...e, ...patch } as SlideElement : e)))}
      onMove={(id, dir) => updateSlide((s) => reorder(s, new Set([id]), dir > 0 ? "forward" : "backward"))}
      onClose={() => setSelPane(false)}
      onShowAll={(v) => updateElements((els) => els.map((e) => ({ ...e, hidden: v ? undefined : true })))}
    />
  );

  const mainArea = view === "sorter" ? (
    <div className="flex-1 min-h-0 overflow-auto bg-[#e7eaee]" ref={areaRef}>{thumbs}</div>
  ) : view === "notes" ? (
    <div className="flex-1 min-h-0 overflow-auto bg-[#e7eaee] py-24 px-12" ref={areaRef}>
      <div className="mx-auto bg-white shadow-card rounded-[2px] p-24 sm:p-40 flex flex-col gap-20" style={{ width: Math.min(760, areaSize.w - 24) }}>
        <div className="mx-auto ring-1 ring-border">
          <SlideView deck={deck} slide={slide} index={idx} width={Math.min(620, areaSize.w - 110)} />
        </div>
        <textarea
          aria-label="Notes del ponent"
          placeholder="Feu clic per afegir notes"
          value={slide.notes ?? ""}
          readOnly={readOnly}
          lang={IDIOMES_ORTOGRAFIA.find((i) => i.value === lang)?.lang ?? "ca"}
          spellCheck
          onChange={(e) => updateSlide((s) => ({ ...s, notes: e.target.value || undefined }), notesKey)}
          className="w-full min-h-[260px] resize-y p-10 text-[14px] leading-relaxed border border-dashed border-border rounded-[4px] outline-none focus:border-[#b7472a]"
        />
        <div className="flex justify-between text-[12px] text-text-tertiary">
          <button type="button" disabled={idx === 0} onClick={() => setIndex(idx - 1)} className="disabled:opacity-30 hover:text-text-primary">‹ Anterior</button>
          <span>Diapositiva {idx + 1} de {deck.slides.length}</span>
          <button type="button" disabled={idx >= deck.slides.length - 1} onClick={() => setIndex(idx + 1)} className="disabled:opacity-30 hover:text-text-primary">Següent ›</button>
        </div>
      </div>
    </div>
  ) : (
    <div className={`flex-1 min-h-0 flex ${isMobile ? "flex-col" : "flex-row"}`}>
      {!isMobile && thumbsOpen && (
        <div className="shrink-0 overflow-y-auto bg-surface border-r border-border [scrollbar-width:thin]" style={{ width: thumbW + 44 }}>{thumbs}</div>
      )}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        {canvasArea}
        {notesPane}
      </div>
      {selectionPane}
      {isMobile && thumbsOpen && <div className="shrink-0 overflow-x-auto bg-surface border-t border-border">{thumbs}</div>}
    </div>
  );

  const trailing = (
    <div className="flex items-center gap-6">
      <span className="hidden md:inline-flex"><SaveStatus saving={saving} saved={saved && !dirty} dirty={dirty} error={error} /></span>
      {!readOnly && (
        <button type="button" onClick={() => void save()} disabled={saving} className="inline-flex items-center gap-5 h-[28px] px-10 rounded-[6px] text-[12px] font-medium border border-border bg-surface hover:bg-background disabled:opacity-60" title="Desar (Ctrl+S)">
          {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
          <span className="hidden sm:inline">Desar</span>
        </button>
      )}
      <div className="inline-flex items-stretch rounded-[6px] overflow-hidden" style={{ background: ACCENT }}>
        <button type="button" onClick={() => present("start")} className="inline-flex items-center gap-5 h-[28px] pl-10 pr-8 text-[12px] font-medium text-white hover:bg-black/10" title="Presentar des del principi (F5)">
          <Play size={12} fill="currentColor" /> <span className="hidden sm:inline">Presentar</span>
        </button>
        <RDropdown title="Opcions de presentació" trigger={<ChevronDown size={12} className="text-white" />} caret={false} className="!h-[28px] !px-5 !rounded-none hover:!bg-black/10 !text-white border-l border-white/25" align="end" width={250}>
          <MenuItem icon={<Play size={14} />} label="Des del principi" shortcut="F5" onSelect={() => present("start")} />
          <MenuItem icon={<Presentation size={14} />} label="Des de la diapositiva actual" shortcut="Maj+F5" onSelect={() => present("current")} />
          <MenuItem icon={<Maximize size={14} />} label="Vista del presentador" onSelect={() => present("current", true)} />
          <MenuItem icon={<BookOpen size={14} />} label="Vista de lectura" onSelect={() => setPresenting({ start: idx, presenter: false, windowed: true })} />
        </RDropdown>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col h-full min-h-0 bg-background">
      <SlideStyles />
      <SlideRibbon ed={ed} trailing={trailing} tab={tab} onTab={setTab} contextual={contextualTab} />
      {(format === "odp" || readOnly || (warnings && warnings.length > 0)) && (
        <Banner format={format} readOnly={readOnly} warnings={warnings} />
      )}
      {mainArea}
      <StatusBar
        right={
          <>
            <button type="button" onClick={() => setNotesOpen(!notesOpen)} aria-pressed={notesOpen} className={`hidden sm:inline-flex items-center gap-4 h-[22px] px-6 rounded-[4px] ${notesOpen ? "text-[#b7472a]" : "hover:text-text-primary"}`} title="Notes"><StickyNote size={12} /> Notes</button>
            <span className="hidden sm:flex items-center gap-2">
              <ViewBtn title="Normal" active={view === "normal"} onClick={() => ed.setView("normal")}><Square size={12} /></ViewBtn>
              <ViewBtn title="Classificador de diapositives" active={view === "sorter"} onClick={() => ed.setView("sorter")}><LayoutGrid size={12} /></ViewBtn>
              <ViewBtn title="Pàgina de notes" active={view === "notes"} onClick={() => ed.setView("notes")}><StickyNote size={12} /></ViewBtn>
              <ViewBtn title="Vista de lectura" onClick={ed.reading}><BookOpen size={12} /></ViewBtn>
            </span>
            {view === "normal" && <ZoomControl value={Math.round(zoom * 100 / Math.max(0.0001, Math.min(1, 1)))} onChange={(z) => setZoom(z / 100)} min={10} max={400} />}
            {view === "normal" && <button type="button" onClick={() => setZoom(null)} className={`inline-flex items-center justify-center w-[22px] h-[22px] rounded-[4px] ${zoomPref === null ? "text-[#b7472a]" : "hover:text-text-primary"}`} title="Ajustar a la finestra" aria-label="Ajustar a la finestra"><Maximize size={12} /></button>}
          </>
        }
      >
        <span className="tabular-nums">Diapositiva {idx + 1} de {deck.slides.length}</span>
        <span className="hidden sm:inline">{langLabel}</span>
        {busy && <span className="inline-flex items-center gap-4 text-[#b7472a]"><Loader2 size={11} className="animate-spin" /> {busy}</span>}
        {selected.length > 0 && <span className="hidden md:inline text-text-tertiary">{selected.length === 1 ? (selected[0].name ?? "1 element seleccionat") : `${selected.length} elements seleccionats`}</span>}
        {isMobile && (
          <button type="button" className="underline" onClick={() => setThumbsOpen(!thumbsOpen)}>{thumbsOpen ? "Amagar miniatures" : "Miniatures"}</button>
        )}
      </StatusBar>

      <input ref={fileInput} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; void insertImageFiles(f); }} />
      <input ref={replaceInput} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void replaceImageFile(f); }} />

      {menuNode}
      {toast && <div role="status" className="fixed left-1/2 -translate-x-1/2 bottom-48 z-[460] px-14 py-8 rounded-pill bg-text-primary text-white text-[12.5px] shadow-card-hover">{toast}</div>}

      {dialog?.kind === "find" && (
        <FindReplaceDialog initialReplace={dialog.replace} onClose={() => { setDialog(null); findRef.current = -1; }} onFind={onFind} onReplace={onReplace} onReplaceAll={onReplaceAll} readOnly={readOnly} />
      )}
      {dialog?.kind === "table" && <InsertTableDialog onClose={() => setDialog(null)} onSubmit={insertTable} />}
      {dialog?.kind === "imageUrl" && (
        <ImageUrlDialog onClose={() => setDialog(null)} onSubmit={(src, w, h) => {
          if (dialog.replace && single?.type === "image") updateSelected((e) => (e.type === "image" ? { ...e, src, mediaRef: undefined, crop: undefined, naturalW: w, naturalH: h, h: round2(e.w * h / Math.max(1, w)) } : e));
          else addElements([createImage(deck, src, w, h)]);
        }} />
      )}
      {dialog?.kind === "chart" && (
        <ChartDialog deck={deck} onClose={() => setDialog(null)} onSubmit={(svg, title) => {
          const src = "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(svg)));
          const el = createImage(deck, src, 520, 320, { svg: true, name: title ? `Gràfic: ${title}` : "Gràfic" });
          el.alt = title || "Gràfic";
          addElements([el]);
        }} />
      )}
      {dialog?.kind === "size" && <SlideSizeDialog deck={deck} onClose={() => setDialog(null)} onSubmit={setSlideSize} />}
      {dialog?.kind === "background" && (
        <BackgroundDialog initial={slide.background} onClose={() => setDialog(null)} onApply={(f, all) => {
          const ids = all ? null : targetSlides();
          setDeck((d) => ({ ...d, slides: d.slides.map((s) => (!ids || ids.has(s.id) ? { ...s, background: f } : s)) }));
        }} />
      )}
      {dialog?.kind === "headerFooter" && (
        <HeaderFooterDialog
          initial={{
            number: deck.slides.some((s) => s.elements.some((e) => e.placeholder === "sldNum")),
            date: deck.slides.some((s) => s.elements.some((e) => e.placeholder === "dt")),
            footer: deck.slides.some((s) => s.elements.some((e) => e.placeholder === "ftr")),
            footerText: (() => { const f = deck.slides.flatMap((s) => s.elements).find((e) => e.placeholder === "ftr"); return f ? elementPlainText(f) : ""; })(),
          }}
          onClose={() => setDialog(null)}
          onApply={(o, all) => setDeck((d) => applyHeaderFooter(d, all ? new Set(d.slides.map((s) => s.id)) : targetSlides(), o))}
        />
      )}
      {dialog?.kind === "link" && (() => {
        const textMode = !!editing && !!textSel && !(textSel.start.p === textSel.end.p && textSel.start.o === textSel.end.o);
        const initial = textMode ? runStyle.link : single?.link ?? runStyle.link;
        return (
          <LinkDialog
            initial={initial}
            onClose={() => setDialog(null)}
            onSubmit={(url) => {
              if (textMode || (single && textCapable(single) && !editing)) applyRun({ link: url, color: deck.theme?.colors.hlink ?? "#0563C1", underline: true });
              else updateSelected((e) => ({ ...e, link: url }));
            }}
            onRemove={() => { if (textMode || (single && textCapable(single))) applyRun({ link: undefined }); updateSelected((e) => ({ ...e, link: undefined })); }}
          />
        );
      })()}
      {dialog?.kind === "crop" && single?.type === "image" && (
        <CropDialog el={single} onClose={() => setDialog(null)} onApply={(crop, geometry) => updateSelected((e) => (e.type === "image" ? { ...e, crop, geometry } : e))} />
      )}
      {dialog?.kind === "alt" && single && <AltTextDialog initial={single.alt} onClose={() => setDialog(null)} onSubmit={(t) => updateSelected((e) => ({ ...e, alt: t || undefined }))} />}
      {dialog?.kind === "shortcuts" && <ShortcutsDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === "spell" && (
        <DialegOrtografiaTextos items={spellItems} onReplace={onSpellReplace} onClose={() => setDialog(null)} />
      )}

      {presenting && (
        <Presenter
          deck={deck}
          startIndex={presenting.start}
          presenterView={presenting.presenter}
          windowed={presenting.windowed}
          onExit={(i) => { setPresenting(null); setIndex(i); }}
        />
      )}
    </div>
  );
}

function ViewBtn({ title, active, onClick, children }: { title: string; active?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" title={title} aria-label={title} aria-pressed={active} onClick={onClick} className={`inline-flex items-center justify-center w-[22px] h-[22px] rounded-[4px] ${active ? "bg-[#b7472a]/10 text-[#b7472a]" : "hover:text-text-primary hover:bg-background"}`}>
      {children}
    </button>
  );
}

function Banner({ format, readOnly, warnings }: { format: "pptx" | "odp"; readOnly: boolean; warnings?: string[] }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  const items: string[] = [];
  if (readOnly) items.push("Només lectura: una altra persona està editant aquesta presentació.");
  if (format === "odp") items.push("Les presentacions ODP es desen com a còpia en format PPTX.");
  for (const w of warnings ?? []) if (!/fidelitat aproximada/.test(w) || format === "odp") items.push(w);
  if (!items.length) return null;
  return (
    <div className="shrink-0 flex items-start gap-8 px-12 py-5 bg-amber-50 border-b border-amber-100 text-[11.5px] text-amber-900">
      <Info size={13} className="mt-[2px] shrink-0" />
      <div className="flex-1 min-w-0 flex flex-wrap gap-x-14">{items.slice(0, 4).map((w, i) => <span key={i}>{w}</span>)}</div>
      <button type="button" onClick={() => setOpen(false)} aria-label="Tancar l'avís" className="shrink-0 text-amber-800 hover:text-amber-950"><X size={13} /></button>
    </div>
  );
}

const TYPE_ICON = { text: Type, shape: Shapes, image: ImageIcon, table: Table2, unsupported: Box } as const;

function SelectionPane({ slide, selection, readOnly, onSelect, onUpdate, onMove, onClose, onShowAll }: {
  slide: SlideModel; selection: Set<string>; readOnly: boolean;
  onSelect: (id: string, add: boolean) => void;
  onUpdate: (id: string, patch: Partial<SlideElement>) => void;
  onMove: (id: string, dir: 1 | -1) => void;
  onClose: () => void;
  onShowAll: (v: boolean) => void;
}) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const list = [...slide.elements].reverse();
  return (
    <aside className="shrink-0 w-[250px] border-l border-border bg-surface flex flex-col" aria-label="Panell de selecció">
      <div className="flex items-center gap-6 px-12 h-[38px] border-b border-border">
        <span className="text-[12.5px] font-semibold flex-1">Selecció</span>
        <button type="button" onClick={onClose} aria-label="Tancar el panell" className="w-[24px] h-[24px] inline-flex items-center justify-center rounded-[4px] hover:bg-background"><X size={14} /></button>
      </div>
      <div className="flex gap-6 px-12 py-6 border-b border-border text-[11.5px]">
        <button type="button" disabled={readOnly} onClick={() => onShowAll(true)} className="hover:text-[#b7472a] disabled:opacity-40">Mostrar-ho tot</button>
        <span className="text-text-tertiary">·</span>
        <button type="button" disabled={readOnly} onClick={() => onShowAll(false)} className="hover:text-[#b7472a] disabled:opacity-40">Amagar-ho tot</button>
      </div>
      <ul className="flex-1 overflow-y-auto py-4">
        {list.map((e) => {
          const Icon = TYPE_ICON[e.type];
          const on = selection.has(e.id);
          const name = e.name || (e.type === "text" ? elementPlainText(e).slice(0, 30) || "Quadre de text" : e.type === "shape" ? shapeLabel(e.geometry) : e.type === "image" ? "Imatge" : e.type === "table" ? "Taula" : e.label);
          return (
            <li key={e.id} className={`group flex items-center gap-6 px-10 h-[30px] text-[12px] cursor-default ${on ? "bg-[#b7472a]/10" : "hover:bg-background"}`} onClick={(ev) => !e.hidden && onSelect(e.id, ev.ctrlKey || ev.metaKey || ev.shiftKey)}>
              <Icon size={13} className="text-text-tertiary shrink-0" />
              {renaming === e.id ? (
                <input autoFocus defaultValue={e.name ?? name} onBlur={(ev) => { onUpdate(e.id, { name: ev.target.value || undefined }); setRenaming(null); }} onKeyDown={(ev) => { ev.stopPropagation(); if (ev.key === "Enter") (ev.target as HTMLInputElement).blur(); if (ev.key === "Escape") setRenaming(null); }} className="flex-1 min-w-0 h-[22px] px-4 border border-border rounded-[4px] text-[12px]" />
              ) : (
                <span className={`flex-1 min-w-0 truncate ${e.hidden ? "text-text-tertiary" : ""}`} onDoubleClick={() => !readOnly && setRenaming(e.id)} title={name}>{name}</span>
              )}
              {!readOnly && (
                <>
                  <button type="button" onClick={(ev) => { ev.stopPropagation(); onMove(e.id, 1); }} aria-label="Portar endavant" className="opacity-0 group-hover:opacity-100 w-[20px] h-[20px] inline-flex items-center justify-center rounded hover:bg-surface"><ArrowUp size={12} /></button>
                  <button type="button" onClick={(ev) => { ev.stopPropagation(); onMove(e.id, -1); }} aria-label="Enviar enrere" className="opacity-0 group-hover:opacity-100 w-[20px] h-[20px] inline-flex items-center justify-center rounded hover:bg-surface"><ArrowDown size={12} /></button>
                  <button type="button" onClick={(ev) => { ev.stopPropagation(); onUpdate(e.id, { locked: e.locked ? undefined : true }); }} aria-label={e.locked ? "Desbloquejar" : "Bloquejar"} className={`w-[20px] h-[20px] inline-flex items-center justify-center rounded hover:bg-surface ${e.locked ? "text-[#b7472a]" : "opacity-0 group-hover:opacity-100"}`}>{e.locked ? <Lock size={12} /> : <Unlock size={12} />}</button>
                  <button type="button" onClick={(ev) => { ev.stopPropagation(); onUpdate(e.id, { hidden: e.hidden ? undefined : true }); }} aria-label={e.hidden ? "Mostrar" : "Amagar"} className="w-[20px] h-[20px] inline-flex items-center justify-center rounded hover:bg-surface">{e.hidden ? <EyeOff size={12} className="text-text-tertiary" /> : <Eye size={12} />}</button>
                </>
              )}
            </li>
          );
        })}
        {!list.length && <li className="px-12 py-10 text-[12px] text-text-tertiary">La diapositiva no té cap element.</li>}
      </ul>
    </aside>
  );
}
