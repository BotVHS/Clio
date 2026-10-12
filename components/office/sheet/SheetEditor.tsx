"use client";

/**
 * Editor de fulls de càlcul (XLSX / XLS / ODS) del Drive.
 *
 * Arquitectura:
 * - `SheetStore` (lib/office/sheet/store) conté el llibre mutable, el motor de
 *   fórmules i la pila de desfer/refer; la UI s'hi subscriu amb
 *   useSyncExternalStore (la versió canvia a cada modificació).
 * - `Grid` dibuixa la graella virtualitzada en canvas i gestiona el ratolí.
 * - Un únic textarea (FormulaInput) a la cel·la activa fa de receptor del
 *   teclat i d'editor dins la cel·la; la barra de fórmules n'és un segon.
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  AlertTriangle, ChevronDown, ClipboardPaste, Copy, Eraser, Filter, Loader2, Maximize2, Minimize2, Pencil, Plus, Ruler, Save, Scissors,
  SortAsc, SortDesc, SquareFunction, StickyNote, Tag, Trash2, X, EyeOff, Eye, Snowflake, Link2, Grid3x3, Check,
} from "lucide-react";
import { MenuItem, MenuLabel, MenuSep, Popover, StatusBar, ZoomControl, baseName, downloadBlob, FONT_SIZES } from "@/components/office/common/ribbon";
import { DialegOrtografiaTextos, type TextRevisable } from "@/components/office/common/ortografia/OrtografiaUI";
import { desaIdioma, idiomaDesat } from "@/components/office/common/ortografia/client";
import { useDriveEditorSave, useUnsavedChangesWarning } from "@/components/drive/useUnsavedChangesWarning";
import { SaveStatus } from "@/components/drive/preview/ui";
import { IDIOMES_ORTOGRAFIA, type IdiomaOrtografia } from "@/lib/office/ortografia-core";
import type { SheetData } from "@/lib/office/sheet/data";
import { FErr } from "@/lib/office/sheet/formula/types";
import { tokenize } from "@/lib/office/sheet/formula/tokenizer";
import { refBody, cycleAbsolute } from "@/lib/office/sheet/formula/refs";
import {
  addr, colName, MAX_COLS, MAX_ROWS, parseMultiRange, parseRange, quoteSheetName, rangeToA1, splitSheetRef,
  type CellStyle, type ChartModel, type ConditionalRule, type DataValidation, type RangeAddr, type WorkbookModel,
} from "@/lib/office/sheet/model";
import { changeDecimals, formatValue, NUMBER_FORMAT_PRESETS } from "@/lib/office/sheet/numfmt";
import { dateSerial, timeSerial } from "@/lib/office/sheet/dates";
import { makeSeries } from "@/lib/office/sheet/fill";
import { SheetStore, type ClipboardData, type PasteMode } from "@/lib/office/sheet/store";
import { Grid, type ContextTarget, type GridHandle } from "./Grid";
import { FormulaInput, type FormulaInputHandle } from "./FormulaInput";
import { SheetRibbon, CELL_STYLES, type RibbonState } from "./SheetRibbon";
import { SheetTabs } from "./SheetTabs";
import { FilterMenu } from "./FilterMenu";
import { canInsertRef, refSpans, refText } from "./formulaEdit";
import { parseHtmlTable, parseTsv, serializeRange } from "./clipboard";
import { cssFont, fontCss, measureColumn, measureRow, type RefHighlight, type Selection } from "./render";
import { buildAxes } from "./layout";
import { exportCsv, exportPdf, exportRange, exportSheetJs, exportXlsx, printRange } from "./exporters";
import { FormatCellsDialog, type FormatCellsResult, type FormatTab } from "./dialogs/FormatCellsDialog";
import { NewRuleDialog, RulesManagerDialog, CF_STYLE_PRESETS } from "./dialogs/ConditionalFormatDialog";
import { RemoveDuplicatesDialog, SeriesDialog, SortDialog, TextToColumnsDialog, ValidationDialog } from "./dialogs/DataDialogs";
import {
  AlertDialog, ChartDialog, FindPanel, FunctionDialog, InsertCellsDialog, LinkDialog, NamesDialog, NoteDialog, PageSetupDialog,
  PasteSpecialDialog, PromptDialog, PropertiesDialog, SizeDialog, SymbolDialog, type FindOptions,
} from "./dialogs/MiscDialogs";

export interface SheetEditorProps {
  nodeId: string;
  nom: string;
  format: "xlsx" | "xls" | "ods";
  initialWorkbook: WorkbookModel;
  warnings?: string[];
  onSaved?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

interface EditState {
  s: number; r: number; c: number;
  text: string;
  original: string;
  mode: "enter" | "edit";
  origin: "cell" | "bar";
  caret: number;
  point: { start: number; end: number; anchor: { r: number; c: number }; cursor: { r: number; c: number } } | null;
}

type Dialog =
  | { kind: "format"; tab?: FormatTab }
  | { kind: "cfNew"; rule: ConditionalRule }
  | { kind: "cfManage" }
  | { kind: "sort" }
  | { kind: "validation" }
  | { kind: "removeDup" }
  | { kind: "textToCols" }
  | { kind: "series" }
  | { kind: "function" }
  | { kind: "names" }
  | { kind: "pageSetup" }
  | { kind: "properties" }
  | { kind: "symbol" }
  | { kind: "link" }
  | { kind: "note" }
  | { kind: "size"; axis: "row" | "col" }
  | { kind: "pasteSpecial" }
  | { kind: "cells"; mode: "insert" | "delete" }
  | { kind: "chart"; chart: ChartModel; isNew: boolean }
  | { kind: "alert"; title: string; message: string; tone?: "info" | "error"; actions?: { label: string; onClick: () => void; primary?: boolean }[] }
  | { kind: "prompt"; title: string; label: string; initial: string; onSave: (v: string) => void; validate?: (v: string) => string | null }
  | { kind: "spell"; items: TextRevisable[] };

const MIME_EXT: Record<string, string> = { xlsx: ".xlsx", ods: ".ods", xls: ".xls", csv: ".csv", pdf: ".pdf" };

function singleSel(r: number, c: number): Selection {
  return { ranges: [{ r1: r, c1: c, r2: r, c2: c }], active: { r, c }, anchor: { r, c } };
}

function mixWhite(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => Math.round(x + (255 - x) * amount));
  return "#" + ch.map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export function SheetEditor({ nodeId, nom, format, initialWorkbook, warnings, onSaved, onDirtyChange }: SheetEditorProps) {
  const { save: saveContent, readOnly, saveAs } = useDriveEditorSave();
  const store = useMemo(() => new SheetStore(initialWorkbook), [initialWorkbook]);
  const version = useSyncExternalStore(store.subscribe, store.getVersion, store.getVersion);
  const s = store.data.activeSheet;
  const sh: SheetData = store.sheet(s);

  const gridRef = useRef<GridHandle>(null);
  const cellInputRef = useRef<FormulaInputHandle>(null);
  const barInputRef = useRef<FormulaInputHandle>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const [sel, setSelState] = useState<Selection>(() => singleSel(0, 0));
  const selBySheet = useRef(new Map<SheetData, Selection>());
  const [edit, setEdit] = useState<EditState | null>(null);
  const [zoom, setZoom] = useState(() => sh.meta.zoom ?? 100);
  const [showFormulaBar, setShowFormulaBar] = useState(true);
  const [barExpanded, setBarExpanded] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; target: ContextTarget } | null>(null);
  const [findPanel, setFindPanel] = useState<{ replace: boolean } | null>(null);
  const [findStatus, setFindStatus] = useState<string | null>(null);
  const [filterMenu, setFilterMenu] = useState<{ col: number; point: { x: number; y: number } } | null>(null);
  const [listMenu, setListMenu] = useState<{ r: number; c: number; point: { x: number; y: number }; options: string[] } | null>(null);
  const [copyRange, setCopyRange] = useState<{ sheet: SheetData; range: RangeAddr } | null>(null);
  const clipRef = useRef<ClipboardData | null>(null);
  const [painter, setPainter] = useState<{ s: number; range: RangeAddr } | null>(null);
  const [trace, setTrace] = useState<RefHighlight[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedRevision, setSavedRevision] = useState(0);
  const savingRef = useRef(false);
  const [autosave, setAutosave] = useState(false);
  const [borderLine, setBorderLine] = useState<RibbonState["borderLine"]>({ style: "thin", color: "#000000" });
  const [lastFill, setLastFill] = useState("#FFFF00");
  const [lastColor, setLastColor] = useState("#C00000");
  const [spellLang, setSpellLang] = useState<IdiomaOrtografia>("ca");
  const [warnOpen, setWarnOpen] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [statusExtra, setStatusExtra] = useState<{ min: boolean; max: boolean; numCount: boolean }>({ min: false, max: false, numCount: false });
  const touchRef = useRef(false);

  useEffect(() => {
    setSpellLang(idiomaDesat());
    try {
      setAutosave(localStorage.getItem("clio-sheet-autosave") === "1");
      const st = JSON.parse(localStorage.getItem("clio-sheet-status") ?? "null");
      if (st) setStatusExtra(st);
    } catch { /* sense storage */ }
  }, []);

  const dirty = store.revision !== savedRevision;
  useUnsavedChangesWarning(dirty);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);

  // Estat més recent per als gestors d'esdeveniments
  const R = useRef({ sel, edit, s });
  R.current = { sel, edit, s };

  const flash = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 2600);
  }, []);

  // ─── Selecció ─────────────────────────────────────────────────────────────

  const setSel = useCallback((next: Selection, scrollTo?: { r: number; c: number }) => {
    setSelState(next);
    if (scrollTo) requestAnimationFrame(() => gridRef.current?.scrollToCell(scrollTo.r, scrollTo.c));
  }, []);

  const focusSink = useCallback(() => {
    if (touchRef.current && !R.current.edit) return;
    const e = R.current.edit;
    if (e && e.origin === "bar") barInputRef.current?.focus();
    else cellInputRef.current?.focus();
  }, []);

  const lastRange = sel.ranges[sel.ranges.length - 1];
  const clampedRanges = useCallback((sl: Selection = R.current.sel) => sl.ranges.map((rg) => store.clampRange(R.current.s, rg)), [store]);
  const selRef = (sl: Selection = R.current.sel) => clampedRanges(sl).map(rangeToA1).join(" ");

  const isSingleCell = (sl: Selection) => sl.ranges.length === 1 && (() => {
    const rg = sl.ranges[0];
    const m = store.mergeAt(R.current.s, rg.r1, rg.c1);
    return (rg.r1 === rg.r2 && rg.c1 === rg.c2) || (!!m && m.r1 === rg.r1 && m.c1 === rg.c1 && m.r2 === rg.r2 && m.c2 === rg.c2);
  })();

  // ─── Canvi de full ───────────────────────────────────────────────────────

  const switchSheet = useCallback((i: number) => {
    if (i === R.current.s || i < 0 || i >= store.data.sheets.length) return;
    const e = R.current.edit;
    selBySheet.current.set(store.sheet(R.current.s), R.current.sel);
    if (e && !e.text.startsWith("=")) {
      // Desa l'edició abans de canviar (si no és una fórmula on es poden assenyalar altres fulls)
      store.setInput(e.s, [{ r1: e.r, c1: e.c, r2: e.r, c2: e.c }], e.text);
      setEdit(null);
    }
    store.setActiveSheet(i);
    const next = selBySheet.current.get(store.sheet(i)) ?? singleSel(0, 0);
    setSelState(next);
    setZoom(store.sheet(i).meta.zoom ?? 100);
    setTrace([]);
    requestAnimationFrame(() => focusSink());
  }, [store, focusSink]);

  // ─── Edició ───────────────────────────────────────────────────────────────

  const startEdit = useCallback((initial?: string, mode: "enter" | "edit" = "enter", origin: "cell" | "bar" = "cell") => {
    if (readOnly) return;
    const { sel: sl, s: si } = R.current;
    const { r, c } = sl.active;
    const original = store.inputText(si, r, c);
    const text = initial ?? original;
    setEdit({ s: si, r, c, text, original, mode, origin, caret: text.length, point: null });
    requestAnimationFrame(() => {
      const target = origin === "bar" ? barInputRef.current : cellInputRef.current;
      target?.focus();
      target?.setCaret(text.length);
    });
  }, [readOnly, store]);

  const cancelEdit = useCallback(() => {
    const e = R.current.edit;
    if (!e) return;
    setEdit(null);
    if (e.s !== R.current.s) switchSheetRaw(e.s);
    requestAnimationFrame(() => cellInputRef.current?.focus());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchSheetRaw = (i: number) => {
    selBySheet.current.set(store.sheet(R.current.s), R.current.sel);
    store.setActiveSheet(i);
    setSelState(selBySheet.current.get(store.sheet(i)) ?? singleSel(0, 0));
    setZoom(store.sheet(i).meta.zoom ?? 100);
  };

  const moveWithin = (sl: Selection, dr: number, dc: number): Selection | null => {
    if (sl.ranges.length !== 1 || isSingleCell(sl)) return null;
    const rg = store.clampRange(R.current.s, sl.ranges[0]);
    let { r, c } = sl.active;
    if (dr) {
      r += dr;
      if (r > rg.r2) { r = rg.r1; c = c + 1 > rg.c2 ? rg.c1 : c + 1; }
      if (r < rg.r1) { r = rg.r2; c = c - 1 < rg.c1 ? rg.c2 : c - 1; }
    } else {
      c += dc;
      if (c > rg.c2) { c = rg.c1; r = r + 1 > rg.r2 ? rg.r1 : r + 1; }
      if (c < rg.c1) { c = rg.c2; r = r - 1 < rg.r1 ? rg.r2 : r - 1; }
    }
    return { ...sl, active: { r, c } };
  };

  const hiddenSets = () => ({ rows: new Set(store.sheet(R.current.s).meta.hiddenRows ?? []), cols: new Set(store.sheet(R.current.s).meta.hiddenCols ?? []) });
  const maxRow = () => Math.max(store.sheet(R.current.s).meta.rowCount, store.sheet(R.current.s).usedRows) - 1;
  const maxCol = () => Math.max(store.sheet(R.current.s).meta.colCount, store.sheet(R.current.s).usedCols) - 1;

  const stepCell = (p: { r: number; c: number }, dr: number, dc: number): { r: number; c: number } => {
    const si = R.current.s;
    const m = store.mergeAt(si, p.r, p.c);
    let r = p.r, c = p.c;
    if (m) { if (dr > 0) r = m.r2; if (dr < 0) r = m.r1; if (dc > 0) c = m.c2; if (dc < 0) c = m.c1; }
    const hid = hiddenSets();
    const mr = maxRow(), mc = maxCol();
    do { r += dr; } while (dr && r >= 0 && r <= mr && hid.rows.has(r));
    do { c += dc; } while (dc && c >= 0 && c <= mc && hid.cols.has(c));
    r = Math.max(0, Math.min(MAX_ROWS - 1, r));
    c = Math.max(0, Math.min(MAX_COLS - 1, c));
    if (hid.rows.has(r) || hid.cols.has(c)) return p;
    const m2 = store.mergeAt(si, r, c);
    if (m2) return { r: m2.r1, c: m2.c1 };
    return { r, c };
  };

  const jumpCell = (p: { r: number; c: number }, dr: number, dc: number): { r: number; c: number } => {
    const shd = store.sheet(R.current.s);
    const filled = (r: number, c: number) => { const x = shd.get(r, c); return !!x && (x.f !== undefined || (x.v !== null && x.v !== "")); };
    const mr = Math.max(maxRow(), shd.usedRows), mc = Math.max(maxCol(), shd.usedCols);
    const inB = (r: number, c: number) => r >= 0 && c >= 0 && r <= mr && c <= mc;
    let r = p.r, c = p.c;
    if (!inB(r + dr, c + dc)) return p;
    if (filled(r, c) && filled(r + dr, c + dc)) {
      while (inB(r + dr, c + dc) && filled(r + dr, c + dc)) { r += dr; c += dc; }
      return { r, c };
    }
    r += dr; c += dc;
    while (inB(r, c) && !filled(r, c)) {
      if (!inB(r + dr, c + dc)) break;
      r += dr; c += dc;
    }
    return { r, c };
  };

  const oppositeCorner = (sl: Selection) => {
    const rg = sl.ranges[sl.ranges.length - 1];
    return { r: sl.anchor.r === rg.r1 ? rg.r2 : rg.r1, c: sl.anchor.c === rg.c1 ? rg.c2 : rg.c1 };
  };

  const moveActive = (dr: number, dc: number, extend: boolean, jump: boolean) => {
    const sl = R.current.sel;
    const si = R.current.s;
    if (extend) {
      const f = oppositeCorner(sl);
      const nf = jump ? jumpCell(f, dr, dc) : (() => {
        // Estendre sense entrar dins combinacions parcialment
        const r = Math.max(0, Math.min(MAX_ROWS - 1, f.r + dr)), c = Math.max(0, Math.min(MAX_COLS - 1, f.c + dc));
        return { r, c };
      })();
      const rg = store.expandToMerges(si, { r1: Math.min(sl.anchor.r, nf.r), c1: Math.min(sl.anchor.c, nf.c), r2: Math.max(sl.anchor.r, nf.r), c2: Math.max(sl.anchor.c, nf.c) });
      setSel({ ranges: [...sl.ranges.slice(0, -1), rg], active: sl.active, anchor: sl.anchor }, nf);
      return;
    }
    const next = jump ? jumpCell(sl.active, dr, dc) : stepCell(sl.active, dr, dc);
    const m = store.mergeAt(si, next.r, next.c);
    const rg = m ?? { r1: next.r, c1: next.c, r2: next.r, c2: next.c };
    setSel({ ranges: [rg], active: next, anchor: next }, next);
  };

  const commitEdit = useCallback((move: "down" | "up" | "right" | "left" | "none", all = false): boolean => {
    const e = R.current.edit;
    if (!e) return true;
    const text = e.text;
    const err = text !== e.original ? store.validate(e.s, e.r, e.c, text) : null;
    if (err) {
      setDialog({
        kind: "alert", title: err.title || "Valor no vàlid", message: err.message, tone: "error",
        actions: [
          { label: "Cancel·lar", onClick: () => { setDialog(null); cancelEdit(); } },
          { label: "Tornar a intentar", primary: true, onClick: () => { setDialog(null); requestAnimationFrame(() => (e.origin === "bar" ? barInputRef.current : cellInputRef.current)?.focus()); } },
        ],
      });
      return false;
    }
    const ranges = all ? R.current.sel.ranges : [{ r1: e.r, c1: e.c, r2: e.r, c2: e.c }];
    if (text !== e.original || all) store.setInput(e.s, ranges, text);
    setEdit(null);
    if (e.s !== R.current.s) switchSheetRaw(e.s);
    if (move !== "none") {
      const sl = R.current.s === e.s ? R.current.sel : (selBySheet.current.get(store.sheet(e.s)) ?? singleSel(e.r, e.c));
      const d = move === "down" ? [1, 0] : move === "up" ? [-1, 0] : move === "right" ? [0, 1] : [0, -1];
      const within = moveWithin(sl, d[0], d[1]);
      if (within) setSel(within, within.active);
      else {
        R.current = { ...R.current, sel: sl, edit: null, s: e.s };
        moveActive(d[0], d[1], false, false);
      }
    }
    requestAnimationFrame(() => cellInputRef.current?.focus());
    return true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, cancelEdit]);

  const updateEditText = (text: string, caret: number) => {
    setEdit((e) => (e ? { ...e, text, caret, point: null } : e));
  };

  /** Insereix o substitueix la referència assenyalada (mode punt) */
  const applyPoint = (rg: RangeAddr, additive: boolean) => {
    const e = R.current.edit;
    if (!e) return;
    const viewName = store.sheet(R.current.s).name, formulaSheet = store.sheet(e.s).name;
    const ref = refText(rg, viewName, formulaSheet);
    let { text } = e;
    let start: number, end: number;
    if (e.point) { start = e.point.start; end = e.point.end; }
    else { start = e.caret; end = e.caret; }
    let prefix = "";
    if (additive && e.point) { start = e.point.end; end = e.point.end; prefix = ","; }
    text = text.slice(0, start) + prefix + ref + text.slice(end);
    const ns = start + prefix.length, ne = ns + ref.length;
    const anchor = { r: rg.r1, c: rg.c1 }, cursor = { r: rg.r2, c: rg.c2 };
    setEdit({ ...e, text, caret: ne, point: { start: ns, end: ne, anchor, cursor } });
    requestAnimationFrame(() => {
      const inp = e.origin === "bar" ? barInputRef.current : cellInputRef.current;
      inp?.focus();
      inp?.setCaret(ne);
    });
  };

  const pointMode = !!edit && edit.text.startsWith("=") && canInsertRef(edit.text, edit.caret, edit.point);

  // ─── Desat ────────────────────────────────────────────────────────────────

  const save = useCallback(async () => {
    if (savingRef.current || readOnly) return;
    if (R.current.edit && !commitEdit("none")) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    const rev = store.revision;
    try {
      const workbook = store.toModel();
      await saveContent(nodeId, { type: "workbook", workbook });
      setSavedRevision(rev);
      setSaved(true);
      onSaved?.();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Error desant el fitxer");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [readOnly, commitEdit, store, saveContent, nodeId, onSaved]);

  useEffect(() => { if (dirty) setSaved(false); }, [dirty]);

  // Desat automàtic
  useEffect(() => {
    if (!autosave || !dirty || readOnly || edit) return;
    const t = window.setTimeout(() => { void save(); }, 2500);
    return () => window.clearTimeout(t);
  }, [autosave, dirty, readOnly, edit, version, save]);

  // ─── Porta-retalls ────────────────────────────────────────────────────────

  const copySelection = (e: React.ClipboardEvent | null, cut: boolean) => {
    const sl = R.current.sel;
    if (sl.ranges.length > 1) { flash("No es pot copiar una selecció múltiple"); e?.preventDefault(); return; }
    const si = R.current.s;
    const shd = store.sheet(si);
    let rg = store.clampRange(si, sl.ranges[0]);
    rg = { ...rg, r2: Math.min(rg.r2, Math.max(rg.r1, shd.usedRows - 1)), c2: Math.min(rg.c2, Math.max(rg.c1, shd.usedCols - 1)) };
    const { text, html } = serializeRange(store, si, rg);
    if (e) {
      e.preventDefault();
      e.clipboardData.setData("text/plain", text);
      e.clipboardData.setData("text/html", html);
    }
    clipRef.current = store.copyData(si, rg, cut && !readOnly, text);
    setCopyRange({ sheet: shd, range: rg });
    flash(cut ? "Retallat: enganxa per moure-ho" : "Copiat");
  };

  const normalize = (t: string) => t.replace(/\r\n?/g, "\n").replace(/\n+$/, "");

  const pasteFrom = (text: string, html: string, mode: PasteMode = "all") => {
    if (readOnly) return;
    const si = R.current.s;
    const sl = R.current.sel;
    const target = store.clampRange(si, sl.ranges[sl.ranges.length - 1]);
    const clip = clipRef.current;
    let out: RangeAddr;
    if (clip && (normalize(text) === normalize(clip.text) || (!text && !html))) {
      if (store.data.sheets.indexOf(clip.sheet) < 0) { clipRef.current = null; return; }
      out = store.pasteInternal(si, clip, target, mode);
      if (clip.cut) { clipRef.current = null; setCopyRange(null); }
    } else {
      const parsed = html && /<table/i.test(html) ? parseHtmlTable(html) : null;
      const rows = parsed?.rows.length ? parsed.rows : parseTsv(text);
      out = store.pasteText(si, { r: target.r1, c: target.c1 }, rows, mode === "values" ? undefined : parsed?.styles, mode === "values" ? undefined : parsed?.merges, mode === "values" ? "values" : "all");
    }
    setSel({ ranges: [out], active: { r: out.r1, c: out.c1 }, anchor: { r: out.r1, c: out.c1 } });
  };

  const pasteCommand = async (mode: PasteMode) => {
    if (clipRef.current && store.data.sheets.includes(clipRef.current.sheet)) { pasteFrom("", "", mode); return; }
    try {
      const text = await navigator.clipboard.readText();
      pasteFrom(text, "", mode === "values" ? "values" : "all");
    } catch {
      flash("Fes servir Ctrl+V per enganxar des del porta-retalls del sistema");
    }
  };

  // Copiar format: s'aplica en deixar anar el ratolí a la graella
  useEffect(() => {
    if (!painter) return;
    const onUp = (e: PointerEvent) => {
      if (!(e.target instanceof HTMLCanvasElement)) return;
      requestAnimationFrame(() => {
        const sl = R.current.sel;
        store.pasteFormat(R.current.s, { sheet: painter.s, range: painter.range }, store.clampRange(R.current.s, sl.ranges[sl.ranges.length - 1]));
        setPainter(null);
      });
    };
    window.addEventListener("pointerup", onUp);
    return () => window.removeEventListener("pointerup", onUp);
  }, [painter, store]);

  // ─── Accions ──────────────────────────────────────────────────────────────

  const activeStyle = store.styleAt(s, sel.active.r, sel.active.c);
  const toggleStyle = (k: "bold" | "italic" | "underline" | "strike" | "wrap") => {
    const on = !activeStyle[k];
    store.applyStyle(s, clampedRanges(), { [k]: on || undefined }, { bold: "Negreta", italic: "Cursiva", underline: "Subratllat", strike: "Ratllat", wrap: "Ajustar el text" }[k]);
  };

  const fillDirection = (dir: "down" | "right" | "up" | "left") => {
    const rg = store.clampRange(s, lastRange);
    if (dir === "down") {
      if (rg.r1 === rg.r2) { if (rg.r1 === 0) return; store.fill(s, { ...rg, r1: rg.r1 - 1, r2: rg.r1 - 1 }, { ...rg, r1: rg.r1 - 1 }, true); }
      else store.fill(s, { ...rg, r2: rg.r1 }, rg, true);
    } else if (dir === "right") {
      if (rg.c1 === rg.c2) { if (rg.c1 === 0) return; store.fill(s, { ...rg, c1: rg.c1 - 1, c2: rg.c1 - 1 }, { ...rg, c1: rg.c1 - 1 }, true); }
      else store.fill(s, { ...rg, c2: rg.c1 }, rg, true);
    } else if (dir === "up") store.fill(s, { ...rg, r1: rg.r2 }, rg, true);
    else store.fill(s, { ...rg, c1: rg.c2 }, rg, true);
  };

  const autosum = (fn: string) => {
    if (readOnly) return;
    const sl = R.current.sel;
    const shd = store.sheet(s);
    const isNum = (r: number, c: number) => typeof store.value(s, r, c) === "number";
    if (isSingleCell(sl)) {
      const { r, c } = sl.active;
      // Cap amunt
      let r0 = r - 1;
      while (r0 >= 0 && !isNum(r0, c) && shd.get(r0, c) === undefined && r - r0 < 2) r0--;
      let top = r0;
      while (top - 1 >= 0 && isNum(top - 1, c)) top--;
      let ref: string | null = null;
      if (r0 >= 0 && isNum(r0, c)) ref = rangeToA1({ r1: top, c1: c, r2: r0, c2: c });
      else {
        const c0 = c - 1;
        if (c0 >= 0 && isNum(r, c0)) {
          let left = c0;
          while (left - 1 >= 0 && isNum(r, left - 1)) left--;
          ref = rangeToA1({ r1: r, c1: left, r2: r, c2: c0 });
        }
      }
      startEdit(`=${fn}(${ref ?? ""})`, "edit");
      return;
    }
    // Rang: fórmula a sota de cada columna
    const rg = store.clampRange(s, sl.ranges[0]);
    const lastData = Math.min(rg.r2, Math.max(rg.r1, shd.usedRows - 1));
    const targetRow = lastData + 1;
    store.transact("Autosuma", (tx) => {
      for (let c = rg.c1; c <= Math.min(rg.c2, rg.c1 + 200); c++) {
        tx.setCell(shd, targetRow, c, { ...(shd.get(targetRow, c) ?? {}), v: null, f: `${fn}(${rangeToA1({ r1: rg.r1, c1: c, r2: lastData, c2: c })})` });
      }
    });
    setSel({ ranges: [{ r1: targetRow, c1: rg.c1, r2: targetRow, c2: rg.c2 }], active: { r: targetRow, c: rg.c1 }, anchor: { r: targetRow, c: rg.c1 } }, { r: targetRow, c: rg.c1 });
  };

  const dataRange = (): RangeAddr => {
    const sl = R.current.sel;
    if (!isSingleCell(sl)) return store.clampRange(s, sl.ranges[0]);
    return store.currentRegion(s, sl.active.r, sl.active.c);
  };

  const guessHeader = (rg: RangeAddr) => {
    if (rg.r1 === rg.r2) return false;
    let text = 0, total = 0;
    for (let c = rg.c1; c <= Math.min(rg.c2, rg.c1 + 30); c++) {
      const v = store.value(s, rg.r1, c), v2 = store.value(s, rg.r1 + 1, c);
      if (v !== null) total++;
      if (typeof v === "string" && typeof v2 !== "string" && v2 !== null) text++;
      else if (typeof v === "string" && store.styleAt(s, rg.r1, c).bold) text++;
    }
    return total > 0 && text >= Math.max(1, total / 2);
  };

  const columnLabel = (c: number, header: boolean, rg: RangeAddr) => {
    if (header) { const d = store.display(s, rg.r1, c); if (d?.text) return `${d.text} (${colName(c)})`; }
    return `Columna ${colName(c)}`;
  };

  const insertChart = (type: ChartModel["type"]) => {
    const rg = dataRange();
    if (rg.r1 === rg.r2 && rg.c1 === rg.c2 && store.value(s, rg.r1, rg.c1) === null) { flash("Selecciona primer les dades del gràfic"); return; }
    const ax = buildAxes(sh, 1, Math.max(sh.meta.rowCount, rg.r2 + 2), Math.max(sh.meta.colCount, rg.c2 + 2));
    const chart: ChartModel = {
      id: `g${Date.now().toString(36)}`, type, range: rangeToA1(rg), title: undefined,
      x: ax.cols.offset(rg.c2 + 1) + 16, y: ax.rows.offset(rg.r1), w: 480, h: 290,
    };
    const hd = store.value(s, rg.r1, rg.c1);
    if (typeof hd === "string" && rg.r1 !== rg.r2) {
      const second = store.value(s, rg.r1, rg.c1 + 1);
      if (rg.c1 === rg.c2 || typeof second === "string") chart.title = typeof second === "string" && rg.c2 - rg.c1 === 1 ? second : undefined;
    }
    store.setCharts(s, [...(sh.meta.charts ?? []), chart], "Inserir un gràfic");
    setDialog({ kind: "chart", chart, isNew: true });
  };

  const formatAsTable = (color: string) => {
    const rg = dataRange();
    const header = { fill: color, color: "#FFFFFF", bold: true } as CellStyle;
    const band = mixWhite(color, 0.82);
    const border = { style: "thin" as const, color: mixWhite(color, 0.45) };
    store.applyStyle(s, [rg], (st, r) => {
      const next = { ...st, borderBottom: border, borderTop: border, borderLeft: border, borderRight: border };
      if (r === rg.r1) return { ...next, ...header };
      const i = r - rg.r1;
      if (i % 2 === 1) return { ...next, fill: band, color: st.color === "#FFFFFF" ? undefined : st.color, bold: st.bold };
      const out = { ...next };
      if (st.fill === color || st.fill === band) delete out.fill;
      return out;
    }, "Format com a taula");
    if (!sh.meta.autoFilter) store.setAutoFilter(s, rg);
    setSel({ ranges: [rg], active: { r: rg.r1, c: rg.c1 }, anchor: { r: rg.r1, c: rg.c1 } });
  };

  const applyCellStyle = (id: string) => {
    const preset = CELL_STYLES.find((c) => c.id === id);
    if (!preset) return;
    const keys: (keyof CellStyle)[] = ["fill", "color", "bold", "italic", "size", "font", "borderTop", "borderBottom", "borderLeft", "borderRight"];
    store.applyStyle(s, clampedRanges(), (st) => {
      const out = { ...st };
      for (const k of keys) delete out[k];
      return { ...out, ...preset.style };
    }, `Estil «${preset.label}»`);
  };

  const cfRuleFor = (kind: string): ConditionalRule => {
    const style = CF_STYLE_PRESETS[0].style;
    switch (kind) {
      case "greaterThan": case "lessThan": case "equal": return { type: "cellIs", operator: kind, values: [""], style };
      case "between": return { type: "cellIs", operator: "between", values: ["", ""], style };
      case "containsText": return { type: "containsText", operator: "contains", text: "", style };
      case "duplicates": return { type: "duplicates", style };
      case "top10": return { type: "top10", rank: 10, style };
      case "bottom10": return { type: "top10", rank: 10, bottom: true, style };
      case "top10pct": return { type: "top10", rank: 10, percent: true, style };
      case "aboveAverage": return { type: "aboveAverage", style };
      case "belowAverage": return { type: "aboveAverage", below: true, style };
      default: return { type: "cellIs", operator: "greaterThan", values: ["0"], style };
    }
  };

  const intersects = (a: RangeAddr, b: RangeAddr) => !(a.r2 < b.r1 || a.r1 > b.r2 || a.c2 < b.c1 || a.c1 > b.c2);

  const selectedIndices = (axis: "row" | "col", from?: number): number[] => {
    const sl = R.current.sel;
    const out = new Set<number>();
    for (const rg of sl.ranges) {
      const full = axis === "col" ? rg.r1 === 0 && rg.r2 >= MAX_ROWS - 1 : rg.c1 === 0 && rg.c2 >= MAX_COLS - 1;
      if (from !== undefined && !full) continue;
      const a = axis === "col" ? rg.c1 : rg.r1, b = Math.min(axis === "col" ? rg.c2 : rg.r2, (axis === "col" ? maxCol() : maxRow()));
      for (let i = a; i <= b && out.size < 20000; i++) out.add(i);
    }
    if (from !== undefined && !out.has(from)) return [from];
    return [...out];
  };

  const autofit = (axis: "row" | "col", indices: number[]) => {
    const ctx = gridRef.current?.measureCtx();
    if (!ctx) return;
    const sizes: Record<number, number> = {};
    if (axis === "col") {
      for (const c of indices) { const w = measureColumn(ctx, store, s, c); sizes[c] = Math.max(24, Math.min(800, w || (sh.meta.defaultColWidth ?? 64))); }
    } else {
      const ax = buildAxes(sh, 1, sh.meta.rowCount, Math.max(sh.meta.colCount, sh.usedCols));
      for (const r of indices) { const h = measureRow(ctx, store, s, r, (c) => ax.cols.size(c)); sizes[r] = Math.max(sh.meta.defaultRowHeight ?? 20, Math.min(600, h)); }
    }
    store.setSizeMap(s, axis, sizes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  };

  const insertDeleteRC = (axis: "row" | "col", insert: boolean) => {
    const rg = lastRange;
    const a = axis === "row" ? rg.r1 : rg.c1;
    const b = Math.min(axis === "row" ? rg.r2 : rg.c2, a + (axis === "row" ? 10000 : 500));
    const n = b - a + 1;
    store.insertDelete(s, axis, a, insert ? n : -n);
    if (!insert) setSel(singleSel(axis === "row" ? Math.min(a, maxRow()) : sel.active.r, axis === "col" ? Math.min(a, maxCol()) : sel.active.c));
  };

  const doFind = (q: string, o: FindOptions, dir: 1 | -1, silent = false): { s: number; r: number; c: number } | null => {
    const sheets = o.scope === "book" ? store.data.sheets.map((_, i) => i) : [s];
    const hits = store.find(q, { sheets, matchCase: o.matchCase, wholeCell: o.wholeCell, inFormulas: o.inFormulas, inNotes: o.inNotes });
    if (!hits.length) { if (!silent) setFindStatus("No s'ha trobat cap coincidència."); return null; }
    const cur = { s, r: sel.active.r, c: sel.active.c };
    const cmp = (h: { s: number; r: number; c: number }) => (h.s - cur.s) * 1e12 + (h.r - cur.r) * 1e5 + (h.c - cur.c);
    let idx = dir > 0 ? hits.findIndex((h) => cmp(h) > 0) : (() => { for (let i = hits.length - 1; i >= 0; i--) if (cmp(hits[i]) < 0) return i; return -1; })();
    if (idx < 0) idx = dir > 0 ? 0 : hits.length - 1;
    const h = hits[idx];
    if (h.s !== s) switchSheet(h.s);
    setSel(singleSel(h.r, h.c), { r: h.r, c: h.c });
    if (!silent) setFindStatus(`${idx + 1} de ${hits.length} coincidències`);
    return h;
  };

  const gotoRef = (text: string): boolean => {
    const t = text.trim();
    if (!t) return false;
    const name = store.data.names.find((n) => n.name.toLowerCase() === t.toLowerCase());
    const { sheet: shName, range } = splitSheetRef(name ? name.ref : t);
    let si = s;
    if (shName) { si = store.data.sheetIndex(shName); if (si < 0) return false; }
    const rg = parseRange(range.replace(/\$/g, ""));
    if (!rg) return false;
    if (si !== s) switchSheet(si);
    const next = { ranges: [rg], active: { r: rg.r1, c: rg.c1 }, anchor: { r: rg.r1, c: rg.c1 } };
    setTimeout(() => setSel(next, { r: rg.r1, c: rg.c1 }), si !== s ? 30 : 0);
    return true;
  };

  const spellItems = (): TextRevisable[] => {
    const items: TextRevisable[] = [];
    const sl = R.current.sel;
    const ranges = isSingleCell(sl) ? null : clampedRanges(sl);
    const sheets = [s];
    for (const si of sheets) {
      const shd = store.sheet(si);
      for (const [r, row] of shd.rows) for (const [c, cell] of row) {
        if (cell.f !== undefined || typeof cell.v !== "string" || !/\p{L}{2,}/u.test(cell.v)) continue;
        if (ranges && !ranges.some((rg) => r >= rg.r1 && r <= rg.r2 && c >= rg.c1 && c <= rg.c2)) continue;
        items.push({ id: `${si}!${addr(r, c)}`, lloc: `${shd.name} · ${addr(r, c)}`, text: cell.v });
        if (items.length >= 5000) return items;
      }
    }
    return items;
  };

  const run = (id: string, arg?: unknown) => {
    const ranges = clampedRanges();
    const a = sel.active;
    switch (id) {
      case "save": void save(); break;
      case "toggleAutosave": setAutosave((v) => { try { localStorage.setItem("clio-sheet-autosave", v ? "0" : "1"); } catch { /* */ } return !v; }); break;
      case "saveAs": if (saveAs) { if (R.current.edit) commitEdit("none"); void saveAs(nodeId, String(arg), { type: "workbook", workbook: store.toModel() }).catch((e: unknown) => flash(e instanceof Error ? e.message : "No s'ha pogut desar la còpia")); } break;
      case "download": void (async () => {
        try {
          const ext = String(arg);
          const name = baseName(nom);
          if (ext === "xlsx") downloadBlob(await exportXlsx(store.toModel()), name + MIME_EXT.xlsx);
          else if (ext === "ods" || ext === "xls") downloadBlob(await exportSheetJs(store.toModel(), ext), name + MIME_EXT[ext]);
          else if (ext === "csv") downloadBlob(exportCsv(store, s), `${name} - ${sh.name}.csv`);
          else if (ext === "pdf") downloadBlob(await exportPdf(store, s, exportRange(store, s), name), name + ".pdf");
          else if (ext === "pdfSelection") downloadBlob(await exportPdf(store, s, exportRange(store, s, lastRange), name), name + ".pdf");
        } catch (e) { flash(e instanceof Error ? `No s'ha pogut exportar: ${e.message}` : "No s'ha pogut exportar"); }
      })(); break;
      case "print": printRange(store, s, exportRange(store, s), nom); break;
      case "printSelection": printRange(store, s, exportRange(store, s, lastRange), nom); break;
      case "pageSetup": setDialog({ kind: "pageSetup" }); break;
      case "properties": setDialog({ kind: "properties" }); break;
      case "undo": { const l = store.undo(); if (l) flash(`Desfet: ${l}`); break; }
      case "redo": { const l = store.redo(); if (l) flash(`Refet: ${l}`); break; }
      case "copy": cellInputRef.current?.focus(); if (!document.execCommand("copy")) copySelection(null, false); break;
      case "cut": cellInputRef.current?.focus(); if (!document.execCommand("cut")) copySelection(null, true); break;
      case "paste": void pasteCommand(arg as PasteMode); break;
      case "pasteSpecial": setDialog({ kind: "pasteSpecial" }); break;
      case "painter": setPainter((p) => (p ? null : { s, range: store.clampRange(s, lastRange) })); if (!painter) flash("Selecciona les cel·les on vols aplicar el format"); break;
      case "font": store.applyStyle(s, ranges, { font: String(arg) === "Calibri" ? undefined : String(arg) }, "Tipus de lletra"); break;
      case "fontSize": { const n = Number(arg); if (n > 0 && n < 410) store.applyStyle(s, ranges, { size: n === 11 ? undefined : n }, "Mida de lletra"); break; }
      case "fontGrow": {
        const sizes = FONT_SIZES.map(Number);
        store.applyStyle(s, ranges, (st) => {
          const cur = st.size ?? 11;
          const next = Number(arg) > 0 ? sizes.find((x) => x > cur) ?? cur + 4 : [...sizes].reverse().find((x) => x < cur) ?? Math.max(1, cur - 1);
          return { ...st, size: next === 11 ? undefined : next };
        }, "Mida de lletra");
        break;
      }
      case "bold": case "italic": case "underline": case "strike": case "wrap": toggleStyle(id); break;
      case "fill": if (arg) setLastFill(String(arg)); store.applyStyle(s, ranges, { fill: arg ? String(arg) : undefined }, "Color d'emplenament"); break;
      case "color": if (arg) setLastColor(String(arg)); store.applyStyle(s, ranges, { color: arg ? String(arg) : undefined }, "Color del text"); break;
      case "valign": store.applyStyle(s, ranges, { v: arg === "bottom" ? undefined : (arg as CellStyle["v"]) }, "Alineació"); break;
      case "halign": store.applyStyle(s, ranges, { h: activeStyle.h === arg ? undefined : (arg as CellStyle["h"]) }, "Alineació"); break;
      case "rotate": store.applyStyle(s, ranges, { rotation: Number(arg) || undefined }, "Orientació"); break;
      case "indent": store.applyStyle(s, ranges, (st) => { const n = Math.max(0, Math.min(15, (st.indent ?? 0) + Number(arg))); return { ...st, indent: n || undefined, h: n && (!st.h || st.h === "general") ? "left" : st.h }; }, "Sagnat"); break;
      case "merge": store.merge(s, ranges, arg as "center" | "merge" | "across" | "unmerge"); break;
      case "borders": store.applyBorders(s, ranges, arg as Parameters<SheetStore["applyBorders"]>[2], borderLine); break;
      case "borderLine": setBorderLine((b) => ({ ...b, style: arg as RibbonState["borderLine"]["style"] })); break;
      case "borderColor": setBorderLine((b) => ({ ...b, color: String(arg) })); break;
      case "numberFormat": {
        const v = String(arg);
        if (v === "more") { setDialog({ kind: "format", tab: "number" }); break; }
        const code = v === "general" ? undefined : NUMBER_FORMAT_PRESETS.find((p) => p.id === v)?.code;
        store.applyStyle(s, ranges, { numFmt: code }, "Format de número");
        break;
      }
      case "numFmtCode": store.applyStyle(s, ranges, { numFmt: String(arg) }, "Format de número"); break;
      case "decimals": {
        const sample = store.value(s, a.r, a.c);
        store.applyStyle(s, ranges, (st) => ({ ...st, numFmt: changeDecimals(st.numFmt, Number(arg) as 1 | -1, typeof sample === "number" ? sample : undefined) }), "Decimals");
        break;
      }
      case "formatCells": setDialog({ kind: "format", tab: (arg as FormatTab) ?? "number" }); break;
      case "cfNew": setDialog({ kind: "cfNew", rule: cfRuleFor(String(arg)) }); break;
      case "cfQuick": store.setConditionalFormats(s, [...(sh.meta.conditionalFormats ?? []), { ref: selRef(), rules: [arg as ConditionalRule] }]); break;
      case "cfClear": {
        if (arg === "sheet") store.setConditionalFormats(s, []);
        else store.setConditionalFormats(s, (sh.meta.conditionalFormats ?? []).filter((cf) => !parseMultiRange(cf.ref).some((rg) => ranges.some((x) => intersects(rg, x)))));
        break;
      }
      case "cfManage": setDialog({ kind: "cfManage" }); break;
      case "formatTable": formatAsTable(String(arg)); break;
      case "cellStyle": applyCellStyle(String(arg)); break;
      case "insertCells": setDialog({ kind: "cells", mode: "insert" }); break;
      case "deleteCells": setDialog({ kind: "cells", mode: "delete" }); break;
      case "insertRows": insertDeleteRC("row", true); break;
      case "insertCols": insertDeleteRC("col", true); break;
      case "deleteRows": insertDeleteRC("row", false); break;
      case "deleteCols": insertDeleteRC("col", false); break;
      case "addSheet": { const i = store.addSheet(s + 1); switchSheetRaw(i); break; }
      case "deleteSheet": setDialog({ kind: "alert", title: "Eliminar el full", message: `Segur que vols eliminar el full «${sh.name}»? Es pot desfer amb Ctrl+Z.`, actions: [{ label: "Cancel·lar", onClick: () => setDialog(null) }, { label: "Eliminar", primary: true, onClick: () => { setDialog(null); if (!store.deleteSheet(s)) flash("Un llibre ha de tenir com a mínim un full visible"); else setSelState(singleSel(0, 0)); } }] }); break;
      case "renameSheet": setDialog({ kind: "prompt", title: "Canviar el nom del full", label: "Nom", initial: sh.name, onSave: (v) => { const err = store.renameSheet(s, v); if (err) flash(err); } }); break;
      case "duplicateSheet": { const i = store.duplicateSheet(s); switchSheetRaw(i); break; }
      case "rowHeight": setDialog({ kind: "size", axis: "row" }); break;
      case "colWidth": setDialog({ kind: "size", axis: "col" }); break;
      case "autofitRows": autofit("row", selectedIndices("row")); break;
      case "autofitCols": autofit("col", selectedIndices("col")); break;
      case "defaultWidth": setDialog({ kind: "prompt", title: "Amplada predeterminada", label: "Amplada de les columnes (píxels)", initial: String(sh.meta.defaultColWidth ?? 64), validate: (v) => (Number(v) > 4 && Number(v) < 1000 ? null : "Escriu un nombre entre 5 i 999"), onSave: (v) => store.setMeta(s, "Amplada predeterminada", (m) => { m.defaultColWidth = Number(v) === 64 ? undefined : Number(v); }) }); break;
      case "hideRows": store.setHidden(s, "row", selectedIndices("row"), true); break;
      case "hideCols": store.setHidden(s, "col", selectedIndices("col"), true); break;
      case "unhideRows": { const idx = selectedIndices("row"); const lo = Math.max(0, Math.min(...idx) - 1), hi = Math.max(...idx) + 1; store.setHidden(s, "row", (sh.meta.hiddenRows ?? []).filter((r) => r >= lo && r <= hi || idx.length > 10000), false); break; }
      case "unhideCols": { const idx = selectedIndices("col"); const lo = Math.max(0, Math.min(...idx) - 1), hi = Math.max(...idx) + 1; store.setHidden(s, "col", (sh.meta.hiddenCols ?? []).filter((c) => c >= lo && c <= hi || idx.length > 1000), false); break; }
      case "autosum": autosum(String(arg)); break;
      case "fillDir": fillDirection(arg as "down" | "right" | "up" | "left"); break;
      case "series": setDialog({ kind: "series" }); break;
      case "clear": store.clear(s, ranges, arg as "all" | "contents" | "formats" | "notes" | "links"); break;
      case "sort": {
        const rg = dataRange();
        const header = guessHeader(rg);
        store.sort(s, rg, [{ col: a.c >= rg.c1 && a.c <= rg.c2 ? a.c : rg.c1, asc: !!arg }], header);
        break;
      }
      case "sortCustom": setDialog({ kind: "sort" }); break;
      case "toggleFilter": {
        if (sh.meta.autoFilter) store.setAutoFilter(s, null);
        else { const rg = dataRange(); store.setAutoFilter(s, rg.r1 === rg.r2 ? { ...rg, r2: rg.r1 + 1 } : rg); }
        break;
      }
      case "clearFilters": store.clearAllFilters(s); break;
      case "reapplyFilter": { const f = sh.meta.filters ?? {}; const k = Object.keys(f)[0]; if (k !== undefined) store.setColumnFilter(s, Number(k), f[Number(k)]); break; }
      case "find": setFindPanel({ replace: false }); setFindStatus(null); break;
      case "replace": setFindPanel({ replace: true }); setFindStatus(null); break;
      case "goto": setDialog({ kind: "prompt", title: "Anar a", label: "Referència o nom (p. ex. B12, Full2!A1, Vendes)", initial: addr(a.r, a.c), validate: (v) => (v.trim() ? null : "Escriu una referència"), onSave: (v) => { if (!gotoRef(v)) flash("Referència no vàlida"); } }); break;
      case "selectSpecial": {
        const out: RangeAddr[] = [];
        const kind = String(arg);
        for (const [r, row] of sh.rows) for (const [c, cell] of row) {
          const ok = kind === "formulas" ? cell.f !== undefined : kind === "notes" ? !!cell.note : cell.f === undefined && cell.v !== null && cell.v !== "";
          if (ok) out.push({ r1: r, c1: c, r2: r, c2: c });
          if (out.length >= 3000) break;
        }
        if (!out.length) { flash("No s'ha trobat cap cel·la"); break; }
        out.sort((x, y) => x.r1 - y.r1 || x.c1 - y.c1);
        setSel({ ranges: out, active: { r: out[0].r1, c: out[0].c1 }, anchor: { r: out[0].r1, c: out[0].c1 } }, { r: out[0].r1, c: out[0].c1 });
        flash(`${out.length} cel·les seleccionades`);
        break;
      }
      case "insertFunction": setDialog({ kind: "function" }); break;
      case "insertFunctionName": insertFunctionName(String(arg)); break;
      case "insertChart": insertChart(arg as ChartModel["type"]); break;
      case "note": setDialog({ kind: "note" }); break;
      case "deleteNote": store.setNote(s, a.r, a.c, undefined); break;
      case "link": setDialog({ kind: "link" }); break;
      case "symbol": setDialog({ kind: "symbol" }); break;
      case "insertNow": {
        const n = new Date();
        if (arg === "date") store.setInput(s, [{ r1: a.r, c1: a.c, r2: a.r, c2: a.c }], formatValue(dateSerial(n.getFullYear(), n.getMonth() + 1, n.getDate()), "dd/mm/yyyy").text);
        else store.setInput(s, [{ r1: a.r, c1: a.c, r2: a.r, c2: a.c }], formatValue(timeSerial(n.getHours(), n.getMinutes(), n.getSeconds()), "hh:mm:ss").text);
        break;
      }
      case "pageOrientation": store.setMeta(s, "Orientació", (m) => { m.pageSetup = { ...(m.pageSetup ?? {}), orientation: arg as "portrait" | "landscape" }; }); break;
      case "paperSize": store.setMeta(s, "Mida del paper", (m) => { m.pageSetup = { ...(m.pageSetup ?? {}), paperSize: String(arg) }; }); break;
      case "margins": {
        const mg = arg === "narrow" ? { top: 0.75, bottom: 0.75, left: 0.25, right: 0.25 } : arg === "wide" ? { top: 1, bottom: 1, left: 1, right: 1 } : { top: 0.75, bottom: 0.75, left: 0.7, right: 0.7 };
        store.setMeta(s, "Marges", (m) => { m.pageSetup = { ...(m.pageSetup ?? {}), margins: mg }; });
        break;
      }
      case "printArea": store.setMeta(s, "Àrea d'impressió", (m) => { m.pageSetup = { ...(m.pageSetup ?? {}), printArea: arg === "set" ? rangeToA1(store.clampRange(s, lastRange)) : undefined }; }); break;
      case "togglePrintGridlines": store.setMeta(s, "Imprimir la quadrícula", (m) => { m.pageSetup = { ...(m.pageSetup ?? {}), printGridlines: !m.pageSetup?.printGridlines }; }); break;
      case "togglePrintHeadings": store.setMeta(s, "Imprimir les capçaleres", (m) => { m.pageSetup = { ...(m.pageSetup ?? {}), printHeadings: !m.pageSetup?.printHeadings }; }); break;
      case "toggleGridlines": if (readOnly) { sh.meta.showGridlines = sh.meta.showGridlines === false; store.touch(); } else store.setMeta(s, "Quadrícula", (m) => { m.showGridlines = m.showGridlines === false; }); break;
      case "toggleHeadings": sh.meta.showHeadings = sh.meta.showHeadings === false; store.touch(); break;
      case "toggleFormulaBar": setShowFormulaBar((v) => !v); break;
      case "toggleFormulas": store.showFormulas = !store.showFormulas; store.touch(); break;
      case "recalc": store.engine.recalcAll(); store.touch(); flash("Recalculat"); break;
      case "names": setDialog({ kind: "names" }); break;
      case "defineName": {
        const ref = `${quoteSheetName(sh.name)}!${rangeToA1(store.clampRange(s, lastRange)).replace(/([A-Z]+)(\d+)/g, "$$$1$$$2")}`;
        const hd = store.value(s, lastRange.r1, lastRange.c1);
        const initial = typeof hd === "string" ? hd.replace(/[^\p{L}\p{N}_]/gu, "_").replace(/^(\d)/, "_$1").slice(0, 40) : "Nom1";
        setDialog({ kind: "prompt", title: "Definir un nom", label: `Nom per a ${ref}`, initial, validate: (v) => (/^[A-Za-z_À-ɏ][A-Za-z0-9_.À-ɏ]*$/.test(v) && !/^[A-Za-z]{1,3}\d+$/.test(v) ? (store.data.names.some((n) => n.name.toLowerCase() === v.toLowerCase()) ? "Ja existeix" : null) : "Nom no vàlid"), onSave: (v) => store.setNames([...store.data.names, { name: v, ref }]) });
        break;
      }
      case "tracePrecedents": {
        const deps = store.engine.precedents(s, a.r, a.c).filter((d) => d.s === s);
        if (!deps.length) { flash("La cel·la no té precedents en aquest full"); break; }
        setTrace(deps.map((d) => ({ range: { r1: d.r1, c1: d.c1, r2: Math.min(d.r2, maxRow()), c2: Math.min(d.c2, maxCol()) }, color: "#1F6FE0" })));
        break;
      }
      case "traceDependents": {
        const deps = store.engine.directDependents(s, a.r, a.c).filter((d) => d.s === s);
        if (!deps.length) { flash("Cap fórmula d'aquest full depèn de la cel·la"); break; }
        setTrace(deps.map((d) => ({ range: { r1: d.r, c1: d.c, r2: d.r, c2: d.c }, color: "#C30052" })));
        break;
      }
      case "clearTrace": setTrace([]); break;
      case "textToColumns": setDialog({ kind: "textToCols" }); break;
      case "removeDuplicates": setDialog({ kind: "removeDup" }); break;
      case "validation": setDialog({ kind: "validation" }); break;
      case "spellcheck": {
        const items = spellItems();
        if (!items.length) { flash("No hi ha text per revisar"); break; }
        setDialog({ kind: "spell", items });
        break;
      }
      case "spellLang": setSpellLang(arg as IdiomaOrtografia); desaIdioma(arg as IdiomaOrtografia); break;
      case "freeze": {
        const v = String(arg);
        if (v === "none") store.setFreeze(s, 0, 0);
        else if (v === "row") store.setFreeze(s, 1, 0);
        else if (v === "col") store.setFreeze(s, 0, 1);
        else if (a.r || a.c) store.setFreeze(s, a.r, a.c);
        else flash("Selecciona la cel·la a sota i a la dreta del que vols immobilitzar");
        break;
      }
      case "zoom": changeZoom(Number(arg)); break;
      case "zoomSelection": {
        const g = gridRef.current?.geometry();
        if (!g) break;
        const ax = buildAxes(sh, 1, Math.max(sh.meta.rowCount, lastRange.r2 + 1), Math.max(sh.meta.colCount, lastRange.c2 + 1));
        const rg = store.clampRange(s, lastRange);
        const w = ax.cols.offset(rg.c2 + 1) - ax.cols.offset(rg.c1), h = ax.rows.offset(rg.r2 + 1) - ax.rows.offset(rg.r1);
        const z = Math.floor(Math.min((g.viewW - g.headerW - 20) / Math.max(1, w), (g.viewH - g.headerH - 20) / Math.max(1, h)) * 100);
        changeZoom(Math.max(25, Math.min(400, z)));
        requestAnimationFrame(() => gridRef.current?.scrollToCell(rg.r1, rg.c1));
        break;
      }
      case "fullscreen": {
        const el = rootRef.current;
        if (!document.fullscreenElement) el?.requestFullscreen?.().catch(() => flash("El navegador no permet la pantalla completa"));
        else void document.exitFullscreen?.();
        break;
      }
    }
    focusSink();
  };

  useEffect(() => {
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const changeZoom = (z: number) => {
    const v = Math.max(25, Math.min(400, Math.round(z)));
    setZoom(v);
    sh.meta.zoom = v === 100 ? undefined : v;
  };

  const insertFunctionName = (name: string) => {
    const e = R.current.edit;
    if (e) {
      const ins = `${name}(`;
      const t = e.text.startsWith("=") ? e.text.slice(0, e.caret) + ins + e.text.slice(e.caret) : "=" + ins;
      const caret = e.text.startsWith("=") ? e.caret + ins.length : t.length;
      setEdit({ ...e, text: t, caret, point: null });
      requestAnimationFrame(() => { const inp = e.origin === "bar" ? barInputRef.current : cellInputRef.current; inp?.focus(); inp?.setCaret(caret); });
    } else startEdit(`=${name}(`, "edit", showFormulaBar ? "bar" : "cell");
  };

  // ─── Teclat ───────────────────────────────────────────────────────────────

  const toggleAbsAtCaret = () => {
    const e = R.current.edit;
    if (!e || !e.text.startsWith("=")) return;
    const toks = tokenize(e.text.slice(1));
    const t = toks.find((x) => x.type === "ref" && x.ref && x.start + 1 <= e.caret && x.end + 1 >= e.caret) ?? [...toks].reverse().find((x) => x.type === "ref" && x.end + 1 <= e.caret);
    if (!t || !t.ref) return;
    const next = cycleAbsolute(t.ref);
    const i = t.text.lastIndexOf("!");
    const rep = (i >= 0 ? t.text.slice(0, i + 1) : "") + refBody(next);
    const text = e.text.slice(0, t.start + 1) + rep + e.text.slice(t.end + 1);
    const caret = t.start + 1 + rep.length;
    setEdit({ ...e, text, caret, point: null });
    requestAnimationFrame(() => (e.origin === "bar" ? barInputRef.current : cellInputRef.current)?.setCaret(caret));
  };

  const onEditorKeyDown = (ev: ReactKeyboardEvent<HTMLTextAreaElement>, source: "cell" | "bar") => {
    const e = R.current.edit;
    const k = ev.key;
    const ctrl = ev.ctrlKey || ev.metaKey;
    const shift = ev.shiftKey;
    if (e) {
      // ── Mode edició
      if (k === "Enter" && ev.altKey) {
        ev.preventDefault();
        const el = ev.currentTarget;
        const p = el.selectionStart ?? e.text.length, q = el.selectionEnd ?? p;
        const text = e.text.slice(0, p) + "\n" + e.text.slice(q);
        setEdit({ ...e, text, caret: p + 1, point: null });
        requestAnimationFrame(() => (source === "bar" ? barInputRef.current : cellInputRef.current)?.setCaret(p + 1));
        return;
      }
      if (k === "Enter") { ev.preventDefault(); commitEdit(ctrl ? "none" : shift ? "up" : "down", ctrl); return; }
      if (k === "Tab") { ev.preventDefault(); commitEdit(shift ? "left" : "right"); return; }
      if (k === "Escape") { ev.preventDefault(); cancelEdit(); return; }
      if (k === "F2") { ev.preventDefault(); setEdit({ ...e, mode: e.mode === "enter" ? "edit" : "enter" }); return; }
      if (k === "F4") { ev.preventDefault(); toggleAbsAtCaret(); return; }
      if (k.startsWith("Arrow") && e.mode === "enter" && source === "cell" && !ev.altKey) {
        const d = k === "ArrowDown" ? [1, 0] : k === "ArrowUp" ? [-1, 0] : k === "ArrowRight" ? [0, 1] : [0, -1];
        if (e.text.startsWith("=") && canInsertRef(e.text, e.caret, e.point)) {
          ev.preventDefault();
          const base = e.point?.cursor ?? (R.current.s === e.s ? { r: e.r, c: e.c } : R.current.sel.active);
          const anchor = e.point?.anchor ?? base;
          const nextCursor = ctrl ? jumpCell(base, d[0], d[1]) : stepCell(base, d[0], d[1]);
          const rg = shift && e.point
            ? { r1: Math.min(anchor.r, nextCursor.r), c1: Math.min(anchor.c, nextCursor.c), r2: Math.max(anchor.r, nextCursor.r), c2: Math.max(anchor.c, nextCursor.c) }
            : { r1: nextCursor.r, c1: nextCursor.c, r2: nextCursor.r, c2: nextCursor.c };
          applyPoint(rg, false);
          setEdit((cur) => (cur && cur.point ? { ...cur, point: { ...cur.point, anchor: shift && e.point ? anchor : nextCursor, cursor: nextCursor } } : cur));
          gridRef.current?.scrollToCell(nextCursor.r, nextCursor.c);
          return;
        }
        ev.preventDefault();
        commitEdit(k === "ArrowDown" ? "down" : k === "ArrowUp" ? "up" : k === "ArrowRight" ? "right" : "left");
        return;
      }
      return;
    }
    // ── Navegació (sense edició)
    if (source === "bar") return;
    const lower = k.length === 1 ? k.toLowerCase() : k;
    if (ctrl && !ev.altKey) {
      switch (lower) {
        case "z": ev.preventDefault(); run(shift ? "redo" : "undo"); return;
        case "y": ev.preventDefault(); run("redo"); return;
        case "b": ev.preventDefault(); if (!readOnly) run("bold"); return;
        case "i": ev.preventDefault(); if (!readOnly) run("italic"); return;
        case "u": ev.preventDefault(); if (!readOnly) run("underline"); return;
        case "5": ev.preventDefault(); if (!readOnly) run("strike"); return;
        case "1": ev.preventDefault(); if (!readOnly) run("formatCells"); return;
        case "f": ev.preventDefault(); run("find"); return;
        case "h": ev.preventDefault(); if (!readOnly) run("replace"); return;
        case "g": ev.preventDefault(); run("goto"); return;
        case "k": ev.preventDefault(); if (!readOnly) run("link"); return;
        case "d": ev.preventDefault(); if (!readOnly) run("fillDir", "down"); return;
        case "r": ev.preventDefault(); if (!readOnly) run("fillDir", "right"); return;
        case "p": ev.preventDefault(); run("print"); return;
        case "`": case "'": ev.preventDefault(); run("toggleFormulas"); return;
        case ";": case ",": ev.preventDefault(); if (!readOnly) run("insertNow", shift ? "time" : "date"); return;
        case ":": ev.preventDefault(); if (!readOnly) run("insertNow", "time"); return;
        case "l": if (shift) { ev.preventDefault(); if (!readOnly) run("toggleFilter"); } return;
        case "9": ev.preventDefault(); if (!readOnly) run(shift ? "unhideRows" : "hideRows"); return;
        case "0": ev.preventDefault(); if (!readOnly) run(shift ? "unhideCols" : "hideCols"); return;
        case "+": case "=": ev.preventDefault(); if (!readOnly) run("insertCells"); return;
        case "-": ev.preventDefault(); if (!readOnly) run("deleteCells"); return;
        case "%": ev.preventDefault(); if (!readOnly) run("numFmtCode", "0%"); return;
        case "$": case "€": ev.preventDefault(); if (!readOnly) run("numFmtCode", "#,##0.00 €"); return;
        case "v": if (shift) { ev.preventDefault(); void pasteCommand("values"); } return;
        case " ": ev.preventDefault(); { const c1 = lastRange.c1, c2 = lastRange.c2; setSel({ ranges: [{ r1: 0, c1, r2: MAX_ROWS - 1, c2 }], active: sel.active, anchor: { r: 0, c: c1 } }); } return;
        case "a": {
          ev.preventDefault();
          const region = store.currentRegion(s, sel.active.r, sel.active.c);
          const already = sel.ranges.length === 1 && rangeToA1(sel.ranges[0]) === rangeToA1(region);
          const rg = already || (region.r1 === region.r2 && region.c1 === region.c2) ? { r1: 0, c1: 0, r2: MAX_ROWS - 1, c2: MAX_COLS - 1 } : region;
          setSel({ ranges: [rg], active: sel.active, anchor: { r: rg.r1, c: rg.c1 } });
          return;
        }
        case "Home": ev.preventDefault(); { const f = sh.meta.freeze; const p = { r: f?.rows ?? 0, c: f?.cols ?? 0 }; setSel(singleSel(p.r, p.c), p); } return;
        case "End": ev.preventDefault(); { const p = { r: Math.max(0, sh.usedRows - 1), c: Math.max(0, sh.usedCols - 1) }; if (shift) setSel({ ...sel, ranges: [...sel.ranges.slice(0, -1), { r1: Math.min(sel.anchor.r, p.r), c1: Math.min(sel.anchor.c, p.c), r2: Math.max(sel.anchor.r, p.r), c2: Math.max(sel.anchor.c, p.c) }] }, p); else setSel(singleSel(p.r, p.c), p); } return;
        case "PageUp": ev.preventDefault(); { const vis = store.data.sheets.map((x, i) => ({ x, i })).filter((o) => !o.x.meta.hidden); const pos = vis.findIndex((o) => o.i === s); if (pos > 0) switchSheet(vis[pos - 1].i); } return;
        case "PageDown": ev.preventDefault(); { const vis = store.data.sheets.map((x, i) => ({ x, i })).filter((o) => !o.x.meta.hidden); const pos = vis.findIndex((o) => o.i === s); if (pos < vis.length - 1) switchSheet(vis[pos + 1].i); } return;
        case "ArrowUp": case "ArrowDown": case "ArrowLeft": case "ArrowRight": {
          ev.preventDefault();
          const d = k === "ArrowDown" ? [1, 0] : k === "ArrowUp" ? [-1, 0] : k === "ArrowRight" ? [0, 1] : [0, -1];
          moveActive(d[0], d[1], shift, true);
          return;
        }
        case "c": case "x": return; // esdeveniments natius copy/cut
        case "Enter": return;
        default: return;
      }
    }
    if (ev.altKey && (k === "=" || k === "+")) { ev.preventDefault(); run("autosum", "SUM"); return; }
    if (ev.altKey && k === "ArrowDown") {
      const dv = store.validationAt(s, sel.active.r, sel.active.c);
      if (dv?.type === "list") { ev.preventDefault(); openList(sel.active.r, sel.active.c); }
      return;
    }
    switch (k) {
      case "ArrowUp": case "ArrowDown": case "ArrowLeft": case "ArrowRight": {
        ev.preventDefault();
        const d = k === "ArrowDown" ? [1, 0] : k === "ArrowUp" ? [-1, 0] : k === "ArrowRight" ? [0, 1] : [0, -1];
        moveActive(d[0], d[1], shift, false);
        return;
      }
      case "Enter": case "Tab": {
        ev.preventDefault();
        const d = k === "Enter" ? (shift ? [-1, 0] : [1, 0]) : (shift ? [0, -1] : [0, 1]);
        const within = moveWithin(sel, d[0], d[1]);
        if (within) setSel(within, within.active); else moveActive(d[0], d[1], false, false);
        return;
      }
      case "Home": ev.preventDefault(); { const p = { r: sel.active.r, c: sh.meta.freeze?.cols ?? 0 }; if (shift) moveActive(0, -(sel.active.c - p.c), true, false); else setSel(singleSel(p.r, p.c), p); } return;
      case "End": ev.preventDefault(); { let c = sh.usedCols - 1; while (c > 0 && !sh.get(sel.active.r, c)) c--; const p = { r: sel.active.r, c: Math.max(0, c) }; setSel(singleSel(p.r, p.c), p); } return;
      case "PageDown": case "PageUp": {
        ev.preventDefault();
        const n = gridRef.current?.pageRows() ?? 20;
        if (ev.altKey) moveActive(0, k === "PageDown" ? 10 : -10, shift, false);
        else moveActive(k === "PageDown" ? n : -n, 0, shift, false);
        return;
      }
      case "F2": ev.preventDefault(); if (shift) run("note"); else startEdit(undefined, "edit"); return;
      case "F3": if (shift) { ev.preventDefault(); run("insertFunction"); } return;
      case "F7": ev.preventDefault(); run("spellcheck"); return;
      case "F9": ev.preventDefault(); run("recalc"); return;
      case "F11": if (shift) { ev.preventDefault(); if (!readOnly) run("addSheet"); } return;
      case "F10": if (shift) { ev.preventDefault(); openMenuAtActive(); } return;
      case "ContextMenu": ev.preventDefault(); openMenuAtActive(); return;
      case "Delete": ev.preventDefault(); if (!readOnly) run("clear", "contents"); return;
      case "Backspace": ev.preventDefault(); if (!readOnly) { store.clear(s, [store.clampRange(s, { r1: sel.active.r, c1: sel.active.c, r2: sel.active.r, c2: sel.active.c })], "contents"); startEdit("", "enter"); } return;
      case "Escape": ev.preventDefault(); setCopyRange(null); clipRef.current = clipRef.current?.cut ? null : clipRef.current; setPainter(null); setTrace([]); return;
      case " ": if (shift) { ev.preventDefault(); const r1 = lastRange.r1, r2 = lastRange.r2; setSel({ ranges: [{ r1, c1: 0, r2, c2: MAX_COLS - 1 }], active: sel.active, anchor: { r: r1, c: 0 } }); } return;
      default: break;
    }
  };

  const openMenuAtActive = () => {
    const rc = gridRef.current?.cellRect(sel.active.r, sel.active.c);
    const box = gridRef.current?.clientRect();
    if (rc && box) setMenu({ x: box.left + rc.x + rc.w / 2, y: box.top + rc.y + rc.h, target: { kind: "cell" } });
  };

  const openList = (r: number, c: number, rect?: DOMRect) => {
    const dv = store.validationAt(s, r, c);
    if (!dv) return;
    const options = store.listOptions(s, dv, r, c);
    let point = rect ? { x: rect.right - 200, y: rect.bottom } : null;
    if (!point) {
      const rc = gridRef.current?.cellRect(r, c);
      const box = gridRef.current?.clientRect();
      if (!rc || !box) return;
      point = { x: box.left + rc.x, y: box.top + rc.y + rc.h };
    }
    setListMenu({ r, c, point, options });
  };

  // Dreceres globals (Ctrl+S, Ctrl+F quan el focus és a la cinta…)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); void save(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);

  // ─── Derivats per a la renderització ──────────────────────────────────────

  const refHighlights: RefHighlight[] = useMemo(() => {
    if (!edit || !edit.text.startsWith("=")) return trace;
    const viewName = sh.name.toLowerCase();
    const formulaSheet = store.sheet(edit.s)?.name.toLowerCase();
    return refSpans(edit.text)
      .filter((sp) => (sp.ref.sheet ? sp.ref.sheet.toLowerCase() : formulaSheet) === viewName)
      .map((sp) => ({ range: { r1: Math.min(sp.ref.r1, sp.ref.r2), c1: Math.min(sp.ref.c1, sp.ref.c2), r2: Math.min(Math.max(sp.ref.r1, sp.ref.r2), maxRow()), c2: Math.min(Math.max(sp.ref.c1, sp.ref.c2), maxCol()) }, color: sp.color }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edit?.text, edit?.s, s, trace, version]);

  const stats = useMemo(() => (isSingleCell(sel) ? null : store.stats(s, sel.ranges)), [sel, s, version]); // eslint-disable-line react-hooks/exhaustive-deps

  const nameBoxText = (() => {
    if (edit) return addr(edit.r, edit.c);
    if (isSingleCell(sel)) return addr(sel.active.r, sel.active.c);
    const rg = lastRange;
    const name = store.data.names.find((n) => { const sr = splitSheetRef(n.ref); return (!sr.sheet || sr.sheet.toLowerCase() === sh.name.toLowerCase()) && rangeToA1(parseRange(sr.range.replace(/\$/g, "")) ?? { r1: -1, c1: -1, r2: -1, c2: -1 }) === rangeToA1(rg); });
    if (name) return name.name;
    if (rg.r1 === 0 && rg.r2 >= MAX_ROWS - 1 && rg.c1 === 0 && rg.c2 >= MAX_COLS - 1) return "Tot";
    return rangeToA1(rg);
  })();
  const [nameDraft, setNameDraft] = useState<string | null>(null);

  const ribbonState: RibbonState = {
    style: activeStyle, readOnly, canUndo: store.canUndo, canRedo: store.canRedo, undoLabel: store.undoLabel, redoLabel: store.redoLabel,
    showFormulas: store.showFormulas, showGridlines: sh.meta.showGridlines !== false, showHeadings: sh.meta.showHeadings !== false,
    showFormulaBar, autosave, zoom, hasFilter: !!sh.meta.autoFilter, frozen: !!(sh.meta.freeze?.rows || sh.meta.freeze?.cols),
    painter: !!painter, merged: !!store.mergeAt(s, sel.active.r, sel.active.c), borderLine, lastFill, lastColor, spellLang,
    canSaveAs: !!saveAs && !readOnly, format, pageOrientation: sh.meta.pageSetup?.orientation ?? "portrait", paperSize: sh.meta.pageSetup?.paperSize ?? "A4",
    printGridlines: !!sh.meta.pageSetup?.printGridlines, printHeadings: !!sh.meta.pageSetup?.printHeadings,
    hasNote: !!sh.get(sel.active.r, sel.active.c)?.note, fullscreen,
  };

  const saveArea = (
    <div className="flex items-center gap-8 mr-4">
      <span className="hidden md:inline-flex"><SaveStatus saving={saving} saved={saved && !dirty} dirty={dirty} error={saveError} /></span>
      {!readOnly && (
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => void save()} disabled={saving} title="Desar (Ctrl+S)"
          className="inline-flex items-center gap-6 h-[28px] px-10 rounded-small bg-[#217346] text-white text-[12px] font-medium hover:bg-[#1b5e3a] disabled:opacity-60">
          {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} <span className="hidden sm:inline">Desar</span>
        </button>
      )}
    </div>
  );

  const langCode = IDIOMES_ORTOGRAFIA.find((i) => i.value === spellLang)?.lang ?? "ca";

  // ─── Editor dins la cel·la ────────────────────────────────────────────────

  const editInSheet = edit && edit.s === s;
  const editorTarget = editInSheet ? { r: edit.r, c: edit.c } : sel.active;
  const editorStyle = store.styleAt(s, editorTarget.r, editorTarget.c);
  const editorFont = cssFont(editorStyle, zoom / 100);
  const editorVisible = !!editInSheet;

  const renderCellEditor = (api: { cellRect: (r: number, c: number) => { x: number; y: number; w: number; h: number }; geometry: { viewW: number; viewH: number; headerW: number; headerH: number } }) => {
    const rc = api.cellRect(editorTarget.r, editorTarget.c);
    if (!editorVisible) {
      return (
        <div className="absolute overflow-hidden" style={{ left: Math.max(0, rc.x), top: Math.max(0, rc.y), width: 2, height: 2, opacity: 0, pointerEvents: "none" }}>
          {cellEditor(true)}
        </div>
      );
    }
    const ctx = gridRef.current?.measureCtx();
    const lines = edit!.text.split("\n");
    let textW = 0;
    if (ctx) { ctx.font = editorFont; for (const l of lines) textW = Math.max(textW, ctx.measureText(l).width); }
    const fontPx = (editorStyle.size ?? 11) * 4 / 3 * (zoom / 100);
    const maxW = Math.max(rc.w, api.geometry.viewW - rc.x - 6);
    const wrap = !!editorStyle.wrap;
    const width = wrap ? rc.w + 1 : Math.min(maxW, Math.max(rc.w + 1, textW + 14));
    let lineCount = lines.length;
    if (wrap && ctx && rc.w > 8) lineCount = lines.reduce((n, l) => n + Math.max(1, Math.ceil(ctx.measureText(l).width / (rc.w - 8))), 0);
    if (!wrap && textW + 14 > maxW && ctx) lineCount = lines.reduce((n, l) => n + Math.max(1, Math.ceil(ctx.measureText(l).width / (maxW - 10))), 0);
    const height = Math.max(rc.h + 1, lineCount * fontPx * 1.25 + 6);
    return (
      <div className="absolute z-30 shadow-[0_2px_8px_rgba(0,0,0,0.18)]" style={{ left: rc.x - 1, top: rc.y - 1, width, height, background: editorStyle.fill ?? "#FFFFFF", outline: "2px solid #217346" }}>
        {cellEditor(false)}
      </div>
    );
  };

  const cellEditor = (hidden: boolean) => (
    <FormulaInput
      ref={cellInputRef}
      value={editInSheet && edit ? edit.text : ""}
      names={store.data.names}
      ariaLabel={`Cel·la ${addr(editorTarget.r, editorTarget.c)}`}
      assist={!hidden && edit?.origin === "cell"}
      wrap
      spellCheck={!!edit && !edit.text.startsWith("=")}
      lang={langCode}
      className="w-full h-full"
      textStyle={{ ...fontCss(editorStyle, zoom / 100), color: editorStyle.color ?? "#000000", padding: `${Math.max(1, 2 * zoom / 100)}px 4px`, lineHeight: 1.25, textDecoration: editorStyle.underline ? "underline" : undefined }}
      onChange={(text, caret) => {
        if (!R.current.edit) {
          if (readOnly) return;
          const { sel: sl, s: si } = R.current;
          setEdit({ s: si, r: sl.active.r, c: sl.active.c, text, original: store.inputText(si, sl.active.r, sl.active.c), mode: "enter", origin: "cell", caret, point: null });
          return;
        }
        updateEditText(text, caret);
      }}
      onCaret={(caret) => setEdit((e) => (e && e.caret !== caret ? { ...e, caret, point: e.point && caret === e.point.end ? e.point : null } : e))}
      onCompositionStart={() => {
        if (!R.current.edit && !readOnly) {
          const { sel: sl, s: si } = R.current;
          setEdit({ s: si, r: sl.active.r, c: sl.active.c, text: "", original: store.inputText(si, sl.active.r, sl.active.c), mode: "enter", origin: "cell", caret: 0, point: null });
        }
      }}
      onKeyDown={(ev) => onEditorKeyDown(ev, "cell")}
      onCopy={(ev) => { if (!R.current.edit) copySelection(ev, false); }}
      onCut={(ev) => { if (!R.current.edit) { if (readOnly) { ev.preventDefault(); return; } copySelection(ev, true); } }}
      onPaste={(ev) => {
        if (R.current.edit) return;
        ev.preventDefault();
        pasteFrom(ev.clipboardData.getData("text/plain"), ev.clipboardData.getData("text/html"));
      }}
    />
  );

  // ─── Diàlegs ──────────────────────────────────────────────────────────────

  const closeDialog = () => { setDialog(null); requestAnimationFrame(() => focusSink()); };

  const renderDialog = () => {
    if (!dialog) return null;
    const a = sel.active;
    const rg0 = store.clampRange(s, lastRange);
    switch (dialog.kind) {
      case "format": {
        const v = store.value(s, a.r, a.c);
        return (
          <FormatCellsDialog initial={activeStyle} sample={v instanceof FErr ? null : v} initialTab={dialog.tab} onClose={closeDialog}
            onApply={(res: FormatCellsResult) => {
              const ranges = clampedRanges();
              store.applyStyle(s, ranges, (st) => res.style(st), "Format de cel·les");
              for (const b of res.borders) store.applyBorders(s, ranges, b.kind, b.line);
              if (res.merge === true) store.merge(s, ranges, "merge");
              if (res.merge === false && store.mergeAt(s, a.r, a.c)) store.merge(s, ranges, "unmerge");
            }} />
        );
      }
      case "cfNew":
        return <NewRuleDialog initialRule={dialog.rule} defaultRef={selRef()} onClose={closeDialog} onSave={(ref, rule) => store.setConditionalFormats(s, [...(sh.meta.conditionalFormats ?? []), { ref, rules: [rule] }])} />;
      case "cfManage":
        return <RulesManagerDialog list={sh.meta.conditionalFormats ?? []} defaultRef={selRef()} onClose={closeDialog} onSave={(list) => store.setConditionalFormats(s, list)} />;
      case "sort": {
        const rg = dataRange();
        return <SortDialog range={rg} headerGuess={guessHeader(rg)} columnLabel={(c, h) => columnLabel(c, h, rg)} onClose={closeDialog} onSort={(keys, header, cs) => { store.sort(s, rg, keys, header, { caseSensitive: cs }); setSel({ ranges: [rg], active: { r: rg.r1, c: rg.c1 }, anchor: { r: rg.r1, c: rg.c1 } }); }} />;
      }
      case "validation": {
        const cur = store.validationAt(s, a.r, a.c);
        return (
          <ValidationDialog initial={cur} defaultRef={selRef()} onClose={closeDialog} onSave={(dv: DataValidation | null) => {
            const ranges = clampedRanges();
            let list = (sh.meta.dataValidations ?? []).filter((d) => d !== cur);
            if (!dv) list = list.filter((d) => !parseMultiRange(d.ref).some((rg) => ranges.some((x) => intersects(rg, x))));
            else list.push(dv);
            store.setValidations(s, list);
          }} />
        );
      }
      case "removeDup": {
        const rg = dataRange();
        return <RemoveDuplicatesDialog range={rg} headerGuess={guessHeader(rg)} columnLabel={(c, h) => columnLabel(c, h, rg)} onClose={closeDialog} onApply={(cols, header) => {
          const res = store.removeDuplicates(s, rg, cols, header);
          setDialog({ kind: "alert", title: "Treure duplicats", message: res.removed ? `S'han eliminat ${res.removed} valors duplicats; en queden ${res.kept} d'únics.` : "No s'han trobat valors duplicats." });
        }} />;
      }
      case "textToCols": {
        const sample: string[] = [];
        for (let r = rg0.r1; r <= Math.min(rg0.r2, rg0.r1 + 20, sh.usedRows - 1); r++) { const v = sh.get(r, rg0.c1)?.v; if (typeof v === "string") sample.push(v); }
        return <TextToColumnsDialog sample={sample} onClose={closeDialog} onApply={(d, cons) => store.textToColumns(s, rg0, d, { consecutive: cons })} />;
      }
      case "series":
        return <SeriesDialog defaultRows={rg0.c2 - rg0.c1 > rg0.r2 - rg0.r1} onClose={closeDialog} onApply={(o) => {
          const cells: { r: number; c: number; v: number }[] = [];
          const lanes = o.byRows ? Array.from({ length: rg0.r2 - rg0.r1 + 1 }, (_, i) => rg0.r1 + i) : Array.from({ length: rg0.c2 - rg0.c1 + 1 }, (_, i) => rg0.c1 + i);
          for (const lane of lanes) {
            const start = o.byRows ? store.value(s, lane, rg0.c1) : store.value(s, rg0.r1, lane);
            if (typeof start !== "number") continue;
            const len = o.byRows ? rg0.c2 - rg0.c1 + 1 : rg0.r2 - rg0.r1 + 1;
            makeSeries(start, o.step, len, o.type, o.unit, o.stop).forEach((v, k) => cells.push(o.byRows ? { r: lane, c: rg0.c1 + k, v } : { r: rg0.r1 + k, c: lane, v }));
          }
          if (!cells.length) flash("La primera cel·la ha de contenir el valor inicial (un nombre o una data)");
          else store.writeSeries(s, cells);
        }} />;
      case "function":
        return <FunctionDialog onClose={closeDialog} onPick={(f) => insertFunctionName(f.name)} />;
      case "names":
        return <NamesDialog names={store.data.names} defaultRef={`${quoteSheetName(sh.name)}!${rangeToA1(rg0).replace(/([A-Z]+)(\d+)/g, "$$$1$$$2")}`} sheets={store.data.sheets.map((x) => x.name)} onClose={closeDialog} onSave={(n) => store.setNames(n)} />;
      case "pageSetup":
        return <PageSetupDialog initial={sh.meta.pageSetup ?? {}} selectionRef={rangeToA1(rg0)} onClose={closeDialog} onSave={(p) => store.setMeta(s, "Configuració de pàgina", (m) => { m.pageSetup = p; })} />;
      case "properties": {
        let cells = 0, formulas = 0;
        for (const x of store.data.sheets) for (const row of x.rows.values()) for (const cl of row.values()) { if (cl.v !== null || cl.f !== undefined) cells++; if (cl.f !== undefined) formulas++; }
        return <PropertiesDialog props={store.data.props} stats={{ sheets: store.data.sheets.length, cells, formulas }} onClose={closeDialog} onSave={(p) => { if (!readOnly) store.setProps(p); }} />;
      }
      case "symbol":
        return <SymbolDialog onClose={closeDialog} onPick={(sym) => {
          if (edit) { const t = edit.text.slice(0, edit.caret) + sym + edit.text.slice(edit.caret); setEdit({ ...edit, text: t, caret: edit.caret + sym.length }); }
          else startEdit(store.inputText(s, a.r, a.c) + sym, "edit");
        }} />;
      case "link": {
        const cell = sh.get(a.r, a.c);
        return <LinkDialog initialUrl={cell?.link} initialText={store.display(s, a.r, a.c)?.text ?? ""} sheets={store.data.sheets.map((x) => x.name)} onClose={closeDialog}
          onRemove={cell?.link ? () => store.setLink(s, a.r, a.c, undefined) : undefined}
          onSave={(url, text) => store.setLink(s, a.r, a.c, url, text)} />;
      }
      case "note":
        return <NoteDialog address={addr(a.r, a.c)} initial={sh.get(a.r, a.c)?.note} onClose={closeDialog} onSave={(n) => store.setNote(s, a.r, a.c, n)} />;
      case "size": {
        const ax = buildAxes(sh, 1, Math.max(sh.meta.rowCount, a.r + 1), Math.max(sh.meta.colCount, a.c + 1));
        const initial = dialog.axis === "row" ? ax.rows.size(lastRange.r1) : ax.cols.size(lastRange.c1);
        return <SizeDialog axis={dialog.axis} initial={initial} onClose={closeDialog} onSave={(px) => store.setSizes(s, dialog.axis, selectedIndices(dialog.axis), px)} />;
      }
      case "pasteSpecial":
        return <PasteSpecialDialog hasInternal={!!clipRef.current && store.data.sheets.includes(clipRef.current.sheet)} onClose={closeDialog} onPaste={(m) => void pasteCommand(m)} />;
      case "cells":
        return <InsertCellsDialog mode={dialog.mode} onClose={closeDialog} onApply={(o) => {
          if (o === "row") insertDeleteRC("row", dialog.mode === "insert");
          else if (o === "col") insertDeleteRC("col", dialog.mode === "insert");
          else store.shiftCells(s, rg0, o === "shiftDown" ? "down" : o === "shiftRight" ? "right" : o === "shiftUp" ? "up" : "left");
        }} />;
      case "chart":
        return <ChartDialog initial={dialog.chart} onClose={closeDialog} onSave={(c) => store.setCharts(s, (sh.meta.charts ?? []).map((x) => (x.id === c.id ? c : x)), "Editar el gràfic")} />;
      case "alert":
        return <AlertDialog title={dialog.title} message={dialog.message} tone={dialog.tone} actions={dialog.actions} onClose={closeDialog} />;
      case "prompt":
        return <PromptDialog title={dialog.title} label={dialog.label} initial={dialog.initial} validate={dialog.validate} onClose={closeDialog} onSave={dialog.onSave} />;
      case "spell":
        return <DialegOrtografiaTextos items={dialog.items} onClose={closeDialog} onReplace={(id, nouText) => {
          const [si, a1] = id.split("!");
          const p = parseRange(a1);
          const shd = store.sheet(Number(si));
          if (!p || !shd) return;
          const cell = shd.get(p.r1, p.c1);
          store.setCellRaw(Number(si), p.r1, p.c1, { ...(cell ?? { v: null }), v: nouText, t: "s" }, "Correcció ortogràfica");
        }} />;
    }
  };

  // ─── Menú contextual ──────────────────────────────────────────────────────

  const renderMenu = () => {
    if (!menu) return null;
    const t = menu.target;
    const ro = readOnly;
    const a = sel.active;
    const cell = sh.get(a.r, a.c);
    const close = () => setMenu(null);
    const act = (id: string, arg?: unknown) => { close(); run(id, arg); };
    return (
      <Popover anchor={null} point={{ x: menu.x, y: menu.y }} onClose={close} width={250}>
        <MenuItem icon={<Scissors size={14} />} label="Retallar" shortcut="Ctrl+X" disabled={ro} onSelect={() => act("cut")} />
        <MenuItem icon={<Copy size={14} />} label="Copiar" shortcut="Ctrl+C" onSelect={() => act("copy")} />
        <MenuItem icon={<ClipboardPaste size={14} />} label="Enganxar" shortcut="Ctrl+V" disabled={ro} onSelect={() => act("paste", "all")} />
        <MenuItem label="Enganxament especial…" disabled={ro} onSelect={() => act("pasteSpecial")} />
        <MenuSep />
        {t.kind === "col" ? (
          <>
            <MenuItem icon={<Plus size={14} />} label="Inserir columnes" disabled={ro} onSelect={() => act("insertCols")} />
            <MenuItem icon={<Trash2 size={14} />} label="Eliminar columnes" disabled={ro} onSelect={() => act("deleteCols")} />
            <MenuItem icon={<Eraser size={14} />} label="Esborrar el contingut" disabled={ro} onSelect={() => act("clear", "contents")} />
            <MenuSep />
            <MenuItem icon={<SortAsc size={14} />} label="Ordenar de la A a la Z" disabled={ro} onSelect={() => act("sort", true)} />
            <MenuItem icon={<SortDesc size={14} />} label="Ordenar de la Z a la A" disabled={ro} onSelect={() => act("sort", false)} />
            <MenuSep />
            <MenuItem icon={<Grid3x3 size={14} />} label="Format de cel·les…" disabled={ro} onSelect={() => act("formatCells")} />
            <MenuItem icon={<Ruler size={14} />} label="Amplada de la columna…" disabled={ro} onSelect={() => act("colWidth")} />
            <MenuItem label="Ajustar l'amplada" disabled={ro} onSelect={() => act("autofitCols")} />
            <MenuItem icon={<EyeOff size={14} />} label="Amagar" disabled={ro} onSelect={() => act("hideCols")} />
            <MenuItem icon={<Eye size={14} />} label="Mostrar" disabled={ro} onSelect={() => act("unhideCols")} />
            <MenuItem icon={<Snowflake size={14} />} label="Immobilitzar fins aquí" disabled={ro} onSelect={() => { close(); store.setFreeze(s, sh.meta.freeze?.rows ?? 0, t.index + 1); }} />
          </>
        ) : t.kind === "row" ? (
          <>
            <MenuItem icon={<Plus size={14} />} label="Inserir files" disabled={ro} onSelect={() => act("insertRows")} />
            <MenuItem icon={<Trash2 size={14} />} label="Eliminar files" disabled={ro} onSelect={() => act("deleteRows")} />
            <MenuItem icon={<Eraser size={14} />} label="Esborrar el contingut" disabled={ro} onSelect={() => act("clear", "contents")} />
            <MenuSep />
            <MenuItem icon={<Grid3x3 size={14} />} label="Format de cel·les…" disabled={ro} onSelect={() => act("formatCells")} />
            <MenuItem icon={<Ruler size={14} />} label="Alçada de la fila…" disabled={ro} onSelect={() => act("rowHeight")} />
            <MenuItem label="Ajustar l'alçada" disabled={ro} onSelect={() => act("autofitRows")} />
            <MenuItem icon={<EyeOff size={14} />} label="Amagar" disabled={ro} onSelect={() => act("hideRows")} />
            <MenuItem icon={<Eye size={14} />} label="Mostrar" disabled={ro} onSelect={() => act("unhideRows")} />
            <MenuItem icon={<Snowflake size={14} />} label="Immobilitzar fins aquí" disabled={ro} onSelect={() => { close(); store.setFreeze(s, t.index + 1, sh.meta.freeze?.cols ?? 0); }} />
          </>
        ) : (
          <>
            <MenuItem icon={<Plus size={14} />} label="Inserir…" disabled={ro} onSelect={() => act("insertCells")} />
            <MenuItem icon={<Trash2 size={14} />} label="Eliminar…" disabled={ro} onSelect={() => act("deleteCells")} />
            <MenuItem icon={<Eraser size={14} />} label="Esborrar el contingut" shortcut="Supr" disabled={ro} onSelect={() => act("clear", "contents")} />
            <MenuSep />
            <MenuLabel>Filtrar i ordenar</MenuLabel>
            <MenuItem icon={<Filter size={14} />} label="Filtrar pel valor de la cel·la" disabled={ro} onSelect={() => {
              close();
              const text = store.display(s, a.r, a.c)?.text ?? "";
              if (!sh.meta.autoFilter) { const rg = store.currentRegion(s, a.r, a.c); store.setAutoFilter(s, rg); }
              store.setColumnFilter(s, a.c, { kind: "values", values: text ? [text] : [], blanks: !text });
            }} />
            <MenuItem icon={<SortAsc size={14} />} label="Ordenar de la A a la Z" disabled={ro} onSelect={() => act("sort", true)} />
            <MenuItem icon={<SortDesc size={14} />} label="Ordenar de la Z a la A" disabled={ro} onSelect={() => act("sort", false)} />
            <MenuSep />
            <MenuItem icon={<StickyNote size={14} />} label={cell?.note ? "Editar la nota" : "Inserir una nota"} disabled={ro} onSelect={() => act("note")} />
            {cell?.note && <MenuItem label="Eliminar la nota" disabled={ro} onSelect={() => act("deleteNote")} />}
            <MenuItem icon={<Grid3x3 size={14} />} label="Format de cel·les…" shortcut="Ctrl+1" disabled={ro} onSelect={() => act("formatCells")} />
            {store.validationAt(s, a.r, a.c)?.type === "list" && <MenuItem icon={<ChevronDown size={14} />} label="Triar de la llista desplegable" onSelect={() => { close(); openList(a.r, a.c); }} />}
            <MenuItem icon={<Tag size={14} />} label="Definir un nom…" disabled={ro} onSelect={() => act("defineName")} />
            <MenuItem icon={<Link2 size={14} />} label={cell?.link ? "Editar l'enllaç" : "Enllaç…"} shortcut="Ctrl+K" disabled={ro} onSelect={() => act("link")} />
            {cell?.link && <MenuItem label="Obrir l'enllaç" onSelect={() => { close(); openLink(cell.link!); }} />}
          </>
        )}
      </Popover>
    );
  };

  const openLink = (link: string) => {
    if (link.startsWith("#")) { if (!gotoRef(link.slice(1))) flash("No s'ha trobat el destí de l'enllaç"); return; }
    if (/^(https?:|mailto:)/i.test(link)) window.open(link, "_blank", "noopener,noreferrer");
  };

  // ─── Interacció amb la graella ────────────────────────────────────────────

  const onGridSelect = useCallback((next: Selection) => {
    const e = R.current.edit;
    if (e) {
      if (!commitEdit("none")) return;
    }
    setSelState(next);
  }, [commitEdit]);

  const onFill = (src: RangeAddr, target: RangeAddr, copy: boolean) => {
    if (readOnly) return;
    store.fill(s, src, target, copy);
    const out = target.r2 < src.r2 || target.c2 < src.c2 ? target : target;
    setSel({ ranges: [out], active: sel.active, anchor: { r: out.r1, c: out.c1 } });
  };

  const onFillDouble = () => {
    if (readOnly) return;
    const src = store.clampRange(s, lastRange);
    const neigh = src.c1 > 0 && sh.get(src.r2 + 1, src.c1 - 1) ? src.c1 - 1 : sh.get(src.r2 + 1, src.c2 + 1) ? src.c2 + 1 : -1;
    if (neigh < 0) return;
    let r = src.r2 + 1;
    while (sh.get(r + 1, neigh) && (sh.get(r + 1, neigh)!.v !== null || sh.get(r + 1, neigh)!.f !== undefined)) r++;
    const target = { ...src, r2: r };
    store.fill(s, src, target);
    setSel({ ranges: [target], active: sel.active, anchor: { r: target.r1, c: target.c1 } });
  };

  const onResize = (axis: "row" | "col", index: number, px: number) => {
    if (readOnly) return;
    const idx = selectedIndices(axis, index);
    store.setSizes(s, axis, idx, px);
  };

  const onGrow = useCallback((axis: "row" | "col") => {
    const shd = store.sheet(R.current.s);
    if (axis === "row" && shd.meta.rowCount < MAX_ROWS) shd.meta.rowCount = Math.min(MAX_ROWS, shd.meta.rowCount + 500);
    else if (axis === "col" && shd.meta.colCount < MAX_COLS) shd.meta.colCount = Math.min(MAX_COLS, shd.meta.colCount + 10);
    else return;
    store.touch();
  }, [store]);

  // ─── Render ───────────────────────────────────────────────────────────────

  const barValue = edit ? edit.text : store.inputText(s, sel.active.r, sel.active.c);
  const filterCol = filterMenu?.col;

  return (
    <div ref={rootRef} className="flex flex-col h-full min-h-0 bg-surface text-text-primary" onKeyDown={(e) => {
      if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "f" || k === "h") { e.preventDefault(); run(k === "f" ? "find" : "replace"); }
      else if (k === "z" || k === "y") {
        const t = e.target as HTMLElement;
        if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT") return;
        e.preventDefault(); run(k === "y" || e.shiftKey ? "redo" : "undo");
      }
    }}>
      <SheetRibbon st={ribbonState} run={run} saveArea={saveArea} />

      {showFormulaBar && (
        <div className="shrink-0 flex items-stretch gap-0 border-b border-border bg-surface min-h-[30px]">
          <div className="relative flex items-center border-r border-border">
            <input
              aria-label="Quadre de noms"
              title="Quadre de noms: escriu una referència o un nom i prem Intro"
              value={nameDraft ?? nameBoxText}
              onChange={(e) => setNameDraft(e.target.value)}
              onFocus={(e) => { setNameDraft(nameBoxText); requestAnimationFrame(() => e.target.select()); }}
              onBlur={() => setNameDraft(null)}
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); if (!gotoRef(nameDraft ?? "")) flash("Referència o nom no vàlid"); setNameDraft(null); focusSink(); }
                if (e.key === "Escape") { setNameDraft(null); focusSink(); }
              }}
              className="w-[92px] sm:w-[120px] h-full px-8 text-[12.5px] font-medium bg-transparent outline-none focus:bg-[#217346]/5"
            />
            {store.data.names.length > 0 && (
              <NamesDropdown names={store.data.names.map((n) => n.name)} onPick={(n) => { gotoRef(n); focusSink(); }} />
            )}
          </div>
          <div className="flex items-center gap-1 px-4 border-r border-border text-text-tertiary">
            {edit ? (
              <>
                <button type="button" title="Cancel·lar (Esc)" aria-label="Cancel·lar" onMouseDown={(e) => e.preventDefault()} onClick={cancelEdit} className="w-[24px] h-[24px] inline-flex items-center justify-center rounded hover:bg-background text-red-600"><X size={14} /></button>
                <button type="button" title="Introduir (Intro)" aria-label="Introduir" onMouseDown={(e) => e.preventDefault()} onClick={() => commitEdit("none")} className="w-[24px] h-[24px] inline-flex items-center justify-center rounded hover:bg-background text-[#217346]"><Check size={14} /></button>
              </>
            ) : null}
            <button type="button" title="Inserir una funció (Maj+F3)" aria-label="Inserir una funció" disabled={readOnly} onMouseDown={(e) => e.preventDefault()} onClick={() => run("insertFunction")} className="w-[26px] h-[24px] inline-flex items-center justify-center rounded hover:bg-background text-text-secondary disabled:opacity-40">
              <SquareFunction size={15} />
            </button>
          </div>
          <div className="flex-1 min-w-0 relative" style={{ height: barExpanded ? 74 : 30 }}>
            <FormulaInput
              ref={barInputRef}
              value={barValue}
              names={store.data.names}
              readOnly={readOnly}
              ariaLabel="Barra de fórmules"
              assist={edit?.origin === "bar"}
              wrap={barExpanded}
              spellCheck={!!edit && !barValue.startsWith("=")}
              lang={langCode}
              className="w-full h-full"
              textStyle={{ fontFamily: `"Segoe UI", Calibri, Arial, sans-serif`, fontSize: "13px", padding: "6px 8px", lineHeight: "18px", color: "#1F1F1F" }}
              onFocus={() => {
                if (readOnly || R.current.edit) return;
                const { sel: sl, s: si } = R.current;
                const text = store.inputText(si, sl.active.r, sl.active.c);
                setEdit({ s: si, r: sl.active.r, c: sl.active.c, text, original: text, mode: "edit", origin: "bar", caret: text.length, point: null });
              }}
              onChange={(text, caret) => {
                if (!R.current.edit) {
                  const { sel: sl, s: si } = R.current;
                  setEdit({ s: si, r: sl.active.r, c: sl.active.c, text, original: store.inputText(si, sl.active.r, sl.active.c), mode: "edit", origin: "bar", caret, point: null });
                  return;
                }
                updateEditText(text, caret);
              }}
              onCaret={(caret) => setEdit((e) => (e && e.caret !== caret ? { ...e, caret, point: e.point && caret === e.point.end ? e.point : null } : e))}
              onKeyDown={(ev) => onEditorKeyDown(ev, "bar")}
            />
          </div>
          <button type="button" title={barExpanded ? "Reduir la barra de fórmules" : "Ampliar la barra de fórmules"} aria-label="Mida de la barra de fórmules" onMouseDown={(e) => e.preventDefault()} onClick={() => setBarExpanded((v) => !v)}
            className="w-[26px] shrink-0 inline-flex items-start pt-6 justify-center text-text-tertiary hover:text-text-primary border-l border-border">
            {barExpanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>
        </div>
      )}

      {warnings && warnings.length > 0 && warnOpen && (
        <div role="status" className="shrink-0 flex items-start gap-8 px-12 py-6 bg-amber-50 border-b border-amber-100 text-[12px] text-amber-900">
          <AlertTriangle size={14} className="mt-1 shrink-0" />
          <ul className="flex-1 min-w-0 space-y-1">{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
          <button type="button" aria-label="Tancar l'avís" onClick={() => setWarnOpen(false)} className="w-[22px] h-[22px] inline-flex items-center justify-center rounded hover:bg-amber-100"><X size={13} /></button>
        </div>
      )}

      <div className="relative flex-1 min-h-0 flex flex-col" data-sheet-grid>
        <Grid
          ref={gridRef}
          store={store}
          sheet={s}
          version={version}
          zoom={zoom / 100}
          selection={sel}
          readOnly={readOnly}
          showGridlines={sh.meta.showGridlines !== false}
          showHeadings={sh.meta.showHeadings !== false}
          editingCell={editInSheet && edit ? { r: edit.r, c: edit.c } : null}
          refHighlights={refHighlights}
          copyRange={copyRange && copyRange.sheet === sh ? copyRange.range : null}
          pointMode={pointMode}
          pointRange={edit?.point && edit.text.startsWith("=") ? (() => { const sp = refSpans(edit.text).find((x) => x.start === edit.point!.start); return sp ? { r1: Math.min(sp.ref.r1, sp.ref.r2), c1: Math.min(sp.ref.c1, sp.ref.c2), r2: Math.min(Math.max(sp.ref.r1, sp.ref.r2), maxRow()), c2: Math.min(Math.max(sp.ref.c1, sp.ref.c2), maxCol()) } : null; })() : null}
          onPoint={(rg, phase, additive) => { applyPoint(rg, additive && phase === "start"); }}
          onSelect={onGridSelect}
          onGridPointerDown={(pt?: string) => { touchRef.current = pt === "touch"; setMenu(null); requestAnimationFrame(() => focusSink()); }}
          onDoubleClickCell={(r, c) => {
            const cell = sh.get(r, c);
            if (readOnly) { if (cell?.link) openLink(cell.link); return; }
            setSelState(singleSel(r, c));
            R.current = { ...R.current, sel: singleSel(r, c) };
            touchRef.current = false;
            startEdit(undefined, "edit");
          }}
          onContextMenu={(pt, target) => { if (R.current.edit) commitEdit("none"); setMenu({ ...pt, target }); }}
          onFill={onFill}
          onFillDouble={onFillDouble}
          onResize={onResize}
          onAutoFit={(axis, index) => { if (!readOnly) autofit(axis, selectedIndices(axis, index)); }}
          onGrow={onGrow}
          onZoom={(d) => changeZoom(zoom + d)}
          onFilterClick={(col, rect) => setFilterMenu({ col, point: { x: Math.max(8, rect.right - 270), y: rect.bottom + 2 } })}
          onListClick={(r, c, rect) => openList(r, c, rect)}
          onChartsChange={(charts) => { if (!readOnly) store.setCharts(s, charts, "Moure el gràfic"); }}
          onChartEdit={(id) => { const ch = sh.meta.charts?.find((x) => x.id === id); if (ch && !readOnly) setDialog({ kind: "chart", chart: ch, isNew: false }); }}
          onLinkOpen={openLink}
          overlay={renderCellEditor}
        />
        {findPanel && (
          <FindPanel
            initialReplace={findPanel.replace}
            status={findStatus}
            onClose={() => { setFindPanel(null); focusSink(); }}
            onFind={(q, o, dir) => { doFind(q, o, dir); }}
            onReplace={(q, rep, o) => {
              if (readOnly) return;
              const a = R.current.sel.active;
              const hits = store.find(q, { sheets: [s], matchCase: o.matchCase, wholeCell: o.wholeCell, inFormulas: o.inFormulas });
              if (hits.some((h) => h.r === a.r && h.c === a.c)) store.replace([{ s, r: a.r, c: a.c }], q, rep, o);
              doFind(q, o, 1);
            }}
            onReplaceAll={(q, rep, o) => {
              if (readOnly) return;
              const sheets = o.scope === "book" ? store.data.sheets.map((_, i) => i) : [s];
              const hits = store.find(q, { sheets, matchCase: o.matchCase, wholeCell: o.wholeCell, inFormulas: o.inFormulas });
              const n = hits.length ? store.replace(hits, q, rep, o) : 0;
              setFindStatus(n ? `S'han fet ${n} reemplaçaments.` : "No s'ha trobat cap coincidència.");
            }}
          />
        )}
        {painter && (
          <div className="absolute left-1/2 -translate-x-1/2 top-8 z-40 inline-flex items-center gap-8 px-12 py-6 rounded-pill bg-[#217346] text-white text-[12px] shadow-lg">
            <Pencil size={12} /> Copiar format: selecciona el destí <button type="button" className="underline" onClick={() => setPainter(null)}>Cancel·lar</button>
          </div>
        )}
        {toast && (
          <div role="status" className="absolute left-1/2 -translate-x-1/2 bottom-12 z-40 px-12 py-6 rounded-pill bg-[#1f2937] text-white text-[12px] shadow-lg pointer-events-none">{toast}</div>
        )}
      </div>

      <SheetTabs
        sheets={store.data.sheets.map((x) => ({ name: x.name, color: x.meta.tabColor, hidden: x.meta.hidden }))}
        active={s}
        readOnly={readOnly}
        onSelect={(i) => { if (R.current.edit && !R.current.edit.text.startsWith("=")) commitEdit("none"); switchSheet(i); }}
        onAdd={() => { const i = store.addSheet(s + 1); switchSheetRaw(i); }}
        onRename={(i, name) => store.renameSheet(i, name)}
        onDelete={(i) => { if (!store.deleteSheet(i)) flash("Un llibre ha de tenir com a mínim un full visible"); else setSelState(singleSel(0, 0)); }}
        onDuplicate={(i) => { const n = store.duplicateSheet(i); switchSheetRaw(n); }}
        onMove={(from, to) => store.moveSheet(from, to)}
        onColor={(i, color) => store.setMeta(i, "Color de la pestanya", (m) => { m.tabColor = color; })}
        onHide={(i) => {
          if (store.data.sheets.filter((x) => !x.meta.hidden).length <= 1) { flash("Ha de quedar com a mínim un full visible"); return; }
          store.setMeta(i, "Amagar el full", (m) => { m.hidden = true; });
          const next = store.data.sheets.findIndex((x) => !x.meta.hidden);
          if (i === s && next >= 0) switchSheet(next);
        }}
        onUnhide={(i) => { store.setMeta(i, "Mostrar el full", (m) => { m.hidden = undefined; }); switchSheet(i); }}
      />

      <StatusBar
        right={<ZoomControl value={zoom} onChange={changeZoom} />}
      >
        <span className="font-medium text-text-primary">{readOnly ? "Només lectura" : edit ? (edit.mode === "enter" ? "Introduir" : "Modificar") : pointMode ? "Assenyalar" : "Preparat"}</span>
        {stats && stats.count > 0 && (
          <span className="flex items-center gap-12 tabular-nums" onContextMenu={(e) => e.preventDefault()}>
            {stats.numCount > 0 && <span>Mitjana: <strong className="font-medium text-text-primary">{formatValue(stats.sum / stats.numCount, "#,##0.##########").text}</strong></span>}
            <span>Recompte: <strong className="font-medium text-text-primary">{stats.count.toLocaleString("ca-ES")}</strong></span>
            {statusExtra.numCount && <span>Recompte numèric: <strong className="font-medium text-text-primary">{stats.numCount.toLocaleString("ca-ES")}</strong></span>}
            {statusExtra.min && stats.numCount > 0 && <span>Mín.: <strong className="font-medium text-text-primary">{formatValue(stats.min, "General").text}</strong></span>}
            {statusExtra.max && stats.numCount > 0 && <span>Màx.: <strong className="font-medium text-text-primary">{formatValue(stats.max, "General").text}</strong></span>}
            {stats.numCount > 0 && <span>Suma: <strong className="font-medium text-text-primary">{formatValue(stats.sum, "#,##0.##########").text}</strong></span>}
            <StatusOptions value={statusExtra} onChange={(v) => { setStatusExtra(v); try { localStorage.setItem("clio-sheet-status", JSON.stringify(v)); } catch { /* */ } }} />
          </span>
        )}
        {(!stats || stats.count === 0) && <span className="hidden sm:inline text-text-tertiary">{sh.name} · {sh.usedRows.toLocaleString("ca-ES")} files × {sh.usedCols} columnes</span>}
      </StatusBar>

      {renderDialog()}
      {renderMenu()}
      {filterMenu && filterCol !== undefined && (
        <FilterMenu
          point={filterMenu.point}
          values={store.filterValues(s, filterCol)}
          current={sh.meta.filters?.[filterCol]}
          onClose={() => { setFilterMenu(null); focusSink(); }}
          onApply={(f) => { if (!readOnly) store.setColumnFilter(s, filterCol, f); }}
          onSort={(asc) => {
            if (readOnly) return;
            const af = sh.meta.autoFilter ? parseRange(sh.meta.autoFilter) : null;
            if (af) store.sort(s, { ...af, r2: Math.max(af.r2, sh.usedRows - 1) }, [{ col: filterCol, asc }], true);
          }}
        />
      )}
      {listMenu && (
        <Popover anchor={null} point={listMenu.point} onClose={() => { setListMenu(null); focusSink(); }} width={200}>
          {listMenu.options.length === 0 && <div className="px-10 py-6 text-[12px] text-text-tertiary">La llista és buida</div>}
          {listMenu.options.map((o) => (
            <MenuItem key={o} label={o} checked={store.display(s, listMenu.r, listMenu.c)?.text === o} onSelect={() => { store.setInput(s, [{ r1: listMenu.r, c1: listMenu.c, r2: listMenu.r, c2: listMenu.c }], o); setListMenu(null); focusSink(); }} />
          ))}
        </Popover>
      )}
    </div>
  );
}

function NamesDropdown({ names, onPick }: { names: string[]; onPick: (n: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={ref} type="button" aria-label="Noms definits" title="Noms definits" onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen((o) => !o)} className="w-[18px] h-full inline-flex items-center justify-center text-text-tertiary hover:text-text-primary"><ChevronDown size={12} /></button>
      {open && (
        <Popover anchor={ref.current} onClose={() => setOpen(false)} width={200}>
          {names.map((n) => <MenuItem key={n} icon={<Tag size={13} />} label={n} onSelect={() => { setOpen(false); onPick(n); }} />)}
        </Popover>
      )}
    </>
  );
}

function StatusOptions({ value, onChange }: { value: { min: boolean; max: boolean; numCount: boolean }; onChange: (v: { min: boolean; max: boolean; numCount: boolean }) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={ref} type="button" aria-label="Opcions de la barra d'estat" title="Més estadístiques" onClick={() => setOpen((o) => !o)} className="w-[18px] h-[18px] inline-flex items-center justify-center rounded hover:bg-background"><ChevronDown size={11} /></button>
      {open && (
        <Popover anchor={ref.current} onClose={() => setOpen(false)} width={200} align="end">
          <MenuLabel>Mostrar a la barra d&apos;estat</MenuLabel>
          <MenuItem label="Recompte numèric" checked={value.numCount} keepOpen onSelect={() => onChange({ ...value, numCount: !value.numCount })} />
          <MenuItem label="Mínim" checked={value.min} keepOpen onSelect={() => onChange({ ...value, min: !value.min })} />
          <MenuItem label="Màxim" checked={value.max} keepOpen onSelect={() => onChange({ ...value, max: !value.max })} />
        </Popover>
      )}
    </>
  );
}
