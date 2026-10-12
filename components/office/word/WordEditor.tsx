"use client";

/**
 * Editor de documents (DOCX / ODT) a pantalla completa, estil Microsoft Word:
 * cinta d'opcions, disposició d'impressió amb pàgines reals (mida, marges,
 * capçalera i peu, filigrana), regle, panell de navegació, cerca i substitució,
 * revisió ortogràfica, exportacions i desat amb bloqueig/conflictes.
 */

import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type CSSProperties } from "react";
import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import type { AnyExtension } from "@tiptap/core";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import type { Mark } from "@tiptap/pm/model";
import StarterKit from "@tiptap/starter-kit";
import { TextStyleKit } from "@tiptap/extension-text-style";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import { TableRow } from "@tiptap/extension-table";
import { TaskList, TaskItem } from "@tiptap/extension-list";
import { CharacterCount, Placeholder } from "@tiptap/extensions";
import {
  Save, Loader2, Check, AlertTriangle, X, FileDown, Printer, FileText, Info, Keyboard, Clock, ChevronRight,
  Bold, Italic, Underline as UIcon, Strikethrough, Link2, Baseline, Highlighter, Eraser, Search, ChevronUp,
  ChevronDown, Replace, Scissors, Copy, ClipboardPaste, Rows3, Columns3, Trash2, Merge, Split, TextSelect, FileOutput,
  ExternalLink, Unlink, Minimize2, Menu, ListTree, Maximize2,
} from "lucide-react";
import {
  Ribbon, RDropdown, MenuItem, MenuSep, MenuLabel, Popover, StatusBar, ZoomControl, ColorPalette, downloadBlob,
  baseName, fileToDataUrl, FONT_SIZES,
} from "@/components/office/common/ribbon";
import { useDriveEditorSave, useUnsavedChangesWarning } from "@/components/drive/useUnsavedChangesWarning";
import { ControladorOrtografia, Ortografia } from "@/components/office/common/ortografia/tiptap";
import {
  EstilsOrtografia, PanellOrtografia, SuggerimentsOrtografia, SelectorIdiomaOrtografia, useControladorOrtografia,
} from "@/components/office/common/ortografia/OrtografiaUI";
import { IDIOMES_ORTOGRAFIA, type IdiomaOrtografia } from "@/lib/office/ortografia-core";
import type { DocStyles, EditorDoc, PageSetup, StyleKey } from "@/lib/office/docx/types";
import { normalizePage } from "@/lib/office/docx/types";
import { buildContentCss, resolveStyles } from "@/lib/office/docx/styles";
import { cssLengthToPt, mmToPx, round } from "@/lib/office/docx/units";
import { escapeHtml as escapeHtmlText } from "@/lib/office/docx/html";
import {
  ParagraphFormat, PageBreak, TabNode, PageNumber, PageCount, Footnote, TableOfContents, WordTable, WordTableCell,
  WordTableHeader, WordImage, WordKeymap, SearchReplace, FormattingMarks, Pagination, measureBreaks, pageTops, paginationKey,
  marksKey, searchKey, upsertToc, type PageBreakInfo,
} from "./extensions";
import { buildTabs, type CaseMode, type DialogKind, type TablePreset, type WordCtx } from "./WordRibbon";
import {
  PageSetupDialog, LinkDialog, TableDialog, PromptDialog, ImageUrlDialog, ImageSizeDialog, StatsDialog,
  ShortcutsDialog, WatermarkDialog, DateTimeDialog, FootnoteDialog, type DocStats,
} from "./dialogs";
import { exportDocx, exportOdt, exportHtml, htmlToMarkdown, htmlToPlainText, printDocument } from "./export";
import { WORD_EDITOR_CSS } from "./editor-css";

export interface WordEditorProps {
  nodeId: string;
  nom: string;
  format: "docx" | "odt";
  initialDoc: EditorDoc;
  onSaved?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  /** Opcional: revisor ortogràfic extern (si no, s'obre el panell integrat) */
  onSpellcheck?: () => void;
  /** Accés a la instància TipTap principal */
  onEditorReady?: (editor: Editor) => void;
  /** Extensions addicionals per a l'editor principal */
  extraExtensions?: AnyExtension[];
}

const ACCENT = "#2b579a";
const GAP = 22;
const AUTOSAVE_KEY = "clio-word-autosave";
const VIEW_KEY = "clio-word-view";

type Area = "main" | "header" | "footer";

// ─── Utilitats ───────────────────────────────────────────────────────────────

function cleanPastedHtml(html: string): string {
  return html
    // Salt de línia manual de Word (\v) i caràcters de control no vàlids a XML
    .replace(/[\u000b\u000c]/g, "<br>")
    .replace(/[\u0000-\u0008\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<o:p>[\s\S]*?<\/o:p>/gi, "")
    .replace(/<\/?(o|w|v|m|st1):[^>]*>/gi, "")
    .replace(/\sclass="?Mso[^"\s>]*"?/gi, "")
    .replace(/mso-[a-z-]+\s*:\s*[^;"']+;?/gi, "")
    .replace(/<b\b[^>]*id="docs-internal-guid[^"]*"[^>]*>([\s\S]*?)<\/b>/gi, "$1")
    .replace(/<meta[^>]*>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "");
}

async function normalizeImage(file: Blob): Promise<{ src: string; width: number; height: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("No s'ha pogut llegir la imatge"));
      i.src = url;
    });
    const w = img.naturalWidth || 300, h = img.naturalHeight || 200;
    const okType = /^image\/(png|jpeg|gif)$/.test(file.type);
    const MAX = 2400;
    if (okType && w <= MAX && h <= MAX && file.size < 4 * 1024 * 1024) {
      return { src: await fileToDataUrl(file as File), width: w, height: h };
    }
    const k = Math.min(1, MAX / Math.max(w, h));
    const cw = Math.round(w * k), chh = Math.round(h * k);
    const canvas = document.createElement("canvas");
    canvas.width = cw; canvas.height = chh;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0, cw, chh);
    const jpeg = file.type === "image/jpeg";
    return { src: canvas.toDataURL(jpeg ? "image/jpeg" : "image/png", 0.9), width: cw, height: chh };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function transformCase(s: string, mode: CaseMode, atStart: boolean): string {
  switch (mode) {
    case "lower": return s.toLocaleLowerCase("ca");
    case "upper": return s.toLocaleUpperCase("ca");
    case "toggle": return Array.from(s).map((ch) => (ch === ch.toLocaleUpperCase("ca") ? ch.toLocaleLowerCase("ca") : ch.toLocaleUpperCase("ca"))).join("");
    case "title": return s.toLocaleLowerCase("ca").replace(/(^|[\s(«"“'-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toLocaleUpperCase("ca"));
    case "sentence": {
      const low = s.toLocaleLowerCase("ca");
      return low.replace(/(^|[.!?…]\s+)(\p{L})/gu, (m, a: string, b: string, off: number) => (off === 0 && !atStart && !a ? m : a + b.toLocaleUpperCase("ca")));
    }
  }
}

function fillFields(html: string, page: number, total: number): string {
  return html
    .replace(/<span data-type="page-number"[^>]*><\/span>/g, `<span data-type="page-number" data-n="${page}"></span>`)
    .replace(/<span data-type="page-count"[^>]*><\/span>/g, `<span data-type="page-count" data-n="${total}"></span>`);
}

function useForceRender(editors: (Editor | null)[]) {
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    let raf = 0;
    const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => force()); };
    const live = editors.filter(Boolean) as Editor[];
    live.forEach((e) => { e.on("transaction", schedule); e.on("focus", schedule); e.on("blur", schedule); });
    return () => { cancelAnimationFrame(raf); live.forEach((e) => { e.off("transaction", schedule); e.off("focus", schedule); e.off("blur", schedule); }); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, editors);
}

function loadPref<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
function savePref(key: string, v: unknown) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* sense storage */ }
}

// ─── Component ───────────────────────────────────────────────────────────────

export function WordEditor({ nodeId, nom, format, initialDoc, onSaved, onDirtyChange, onSpellcheck, onEditorReady, extraExtensions }: WordEditorProps) {
  const { save: saveContent, readOnly, saveAs } = useDriveEditorSave();

  // Estat del document (fora del cos)
  const [page, setPageState] = useState<PageSetup>(() => normalizePage(initialDoc.page));
  const [styles, setStylesState] = useState<DocStyles>(() => initialDoc.styles ?? {});
  const [pageColor, setPageColorState] = useState<string | undefined>(initialDoc.pageColor);
  const [watermark, setWatermarkState] = useState<string | undefined>(initialDoc.watermark);
  const [pageBorder, setPageBorderState] = useState<string | undefined>(initialDoc.pageBorder);
  const [lang, setLangState] = useState<string>(initialDoc.lang ?? "ca");
  const [title, setTitle] = useState<string | undefined>(initialDoc.title);
  const [author, setAuthor] = useState<string | undefined>(initialDoc.author);

  // Desat
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [autosave, setAutosave] = useState(false);
  const revRef = useRef(0);
  const savingRef = useRef(false);
  const dirtyRef = useRef(false);
  useUnsavedChangesWarning(dirty);
  useEffect(() => { onDirtyChange?.(dirty); dirtyRef.current = dirty; }, [dirty, onDirtyChange]);
  const markDirty = useCallback(() => { revRef.current++; setDirty(true); }, []);

  // Vista
  const [layout, setLayout] = useState<"print" | "web">("print");
  const [zoom, setZoom] = useState(100);
  const [showRuler, setShowRuler] = useState(true);
  const [showNav, setShowNav] = useState(false);
  const [showMarks, setShowMarks] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [reading, setReading] = useState(false);
  const [area, setArea] = useState<Area>("main");
  const [pages, setPages] = useState(1);
  const [tops, setTops] = useState<number[]>([0]);
  const [curPage, setCurPage] = useState(1);
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  const [footnoteEdit, setFootnoteEdit] = useState<{ pos: number; text: string } | null>(null);
  const [search, setSearch] = useState<"find" | "replace" | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null);
  const [warningsOpen, setWarningsOpen] = useState(!!initialDoc.warnings?.length);
  const [spellPanel, setSpellPanel] = useState(false);
  const [painter, setPainter] = useState<{ marks: readonly Mark[]; attrs: Record<string, unknown>; sticky: boolean } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [tabId, setTabId] = useState("inici");

  useEffect(() => {
    setAutosave(loadPref(AUTOSAVE_KEY, false));
    const v = loadPref<{ ruler?: boolean; nav?: boolean; layout?: "print" | "web" }>(VIEW_KEY, {});
    if (typeof v.ruler === "boolean") setShowRuler(v.ruler);
    if (typeof v.nav === "boolean") setShowNav(v.nav);
    if (window.innerWidth < 640) setLayout("web");
    else if (v.layout) setLayout(v.layout);
  }, []);
  useEffect(() => { savePref(VIEW_KEY, { ruler: showRuler, nav: showNav, layout }); }, [showRuler, showNav, layout]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3500); return () => clearTimeout(t); }, [toast]);

  // Ortografia
  const spell = useMemo(() => new ControladorOrtografia(), []);
  useControladorOrtografia(spell);
  useEffect(() => {
    // L'idioma del document té prioritat sobre la preferència desada
    const cur = IDIOMES_ORTOGRAFIA.find((i) => i.value === spell.idioma)?.lang;
    if (initialDoc.lang && cur !== initialDoc.lang) {
      const m = IDIOMES_ORTOGRAFIA.find((i) => i.lang === initialDoc.lang);
      if (m) spell.setIdioma(m.value);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Mides
  const pxW = mmToPx(page.widthMm), pxH = mmToPx(page.heightMm);
  const mt = mmToPx(page.marginTopMm), mb = mmToPx(page.marginBottomMm), ml = mmToPx(page.marginLeftMm), mr = mmToPx(page.marginRightMm);
  const hd = mmToPx(page.headerMm ?? 12.5), fd = mmToPx(page.footerMm ?? 12.5);
  const contentW = pxW - ml - mr;
  const resolved = useMemo(() => resolveStyles(styles), [styles]);

  // ── Editors ──
  const headerRef = useRef<Editor | null>(null);
  const footerRef = useRef<Editor | null>(null);
  const metricsRef = useRef({ mt, mb, ml, mr, hd, fd, pageColor, total: 1 });
  metricsRef.current = { mt, mb, ml, mr, hd, fd, pageColor, total: pages };
  const hfClickRef = useRef<(a: Area) => void>(() => {});

  const renderSpacer = useCallback((info: PageBreakInfo) => {
    const m = metricsRef.current;
    const el = document.createElement("div");
    el.className = "word-page-spacer";
    el.dataset.remaining = String(info.remaining);
    el.contentEditable = "false";
    el.style.height = `${info.height}px`;
    el.style.marginLeft = `-${m.ml}px`;
    el.style.marginRight = `-${m.mr}px`;
    const fill = document.createElement("div");
    fill.className = "wps-fill";
    fill.style.height = `${info.remaining + m.mb}px`;
    const fh = footerRef.current && !footerRef.current.isEmpty ? footerRef.current.getHTML() : "";
    if (fh) {
      const f = document.createElement("div");
      f.className = "wps-hf wps-footer word-hf-content";
      f.style.cssText = `left:${m.ml}px;right:${m.mr}px;bottom:${m.fd}px`;
      f.innerHTML = fillFields(fh, info.page, m.total);
      f.addEventListener("mousedown", (e) => { e.preventDefault(); hfClickRef.current("footer"); });
      fill.appendChild(f);
    }
    const gap = document.createElement("div");
    gap.className = "wps-gap";
    gap.style.height = `${GAP}px`;
    gap.innerHTML = `<span>${info.page + 1}</span>`;
    const head = document.createElement("div");
    head.className = "wps-head";
    head.style.height = `${m.mt}px`;
    const hh = headerRef.current && !headerRef.current.isEmpty ? headerRef.current.getHTML() : "";
    if (hh) {
      const h = document.createElement("div");
      h.className = "wps-hf wps-header word-hf-content";
      h.style.cssText = `left:${m.ml}px;right:${m.mr}px;top:${m.hd}px`;
      h.innerHTML = fillFields(hh, info.page + 1, m.total);
      h.addEventListener("mousedown", (e) => { e.preventDefault(); hfClickRef.current("header"); });
      head.appendChild(h);
    }
    el.append(fill, gap, head);
    return el;
  }, []);

  const pasteRef = useRef<(files: File[]) => boolean>(() => false);
  const footnoteClickRef = useRef<(pos: number, text: string) => void>(() => {});

  const extensions = useMemo<AnyExtension[]>(() => [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4, 5, 6] },
      link: { openOnClick: false, autolink: true, defaultProtocol: "https", HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" } },
      dropcursor: { color: ACCENT, width: 2 },
    }),
    TextStyleKit,
    Highlight.configure({ multicolor: true }),
    TextAlign.configure({ types: ["heading", "paragraph"] }),
    Subscript, Superscript,
    WordTable.configure({ resizable: true, cellMinWidth: 28, allowTableNodeSelection: true }),
    TableRow, WordTableHeader, WordTableCell,
    WordImage,
    TaskList, TaskItem.configure({ nested: true }),
    CharacterCount,
    Placeholder.configure({ placeholder: "Comença a escriure…", showOnlyCurrent: true }),
    ParagraphFormat, PageBreak, TabNode, PageNumber, PageCount, Footnote, TableOfContents, WordKeymap,
    SearchReplace, FormattingMarks,
    Pagination.configure({ render: renderSpacer }),
    Ortografia.configure({ controlador: spell }),
    ...(extraExtensions ?? []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], []);

  const editorProps = useMemo(() => ({
    transformPastedHTML: cleanPastedHtml,
    transformPastedText: (t: string) => t.replace(/[\u000b\u000c]/g, "\n").replace(/[\u0000-\u0008\u000e-\u001f\ufffe\uffff]/g, ""),
    handlePaste: (_v: unknown, e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (files.length && !e.clipboardData?.getData("text/html")) return pasteRef.current(files);
      return false;
    },
    handleDrop: (_v: unknown, e: DragEvent, _s: unknown, moved: boolean) => {
      if (moved) return false;
      const files = Array.from(e.dataTransfer?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (files.length) { e.preventDefault(); return pasteRef.current(files); }
      return false;
    },
  }), []);

  const mainOptions = useMemo(() => ({
    immediatelyRender: false,
    extensions,
    content: initialDoc.html || "<p></p>",
    editorProps: {
      ...editorProps,
      attributes: { class: "word-content" },
      handleClickOn: (_view: unknown, _pos: number, node: { type: { name: string }; attrs: Record<string, unknown> }, nodePos: number) => {
        if (node.type.name === "footnote") { footnoteClickRef.current(nodePos, String(node.attrs.text ?? "")); return true; }
        return false;
      },
    },
    onUpdate: () => markDirty(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);
  const editor = useEditor(mainOptions as Parameters<typeof useEditor>[0]);

  const hfExtensions = (placeholder: string) => [
    // Mateixos tipus de bloc que el cos (títols, cites, línies, codi, llistes): el contingut no es perd en desar
    StarterKit.configure({ heading: { levels: [1, 2, 3, 4, 5, 6] }, link: { openOnClick: false }, trailingNode: false }),
    TaskList, TaskItem.configure({ nested: true }),
    TextStyleKit, Highlight.configure({ multicolor: true }), TextAlign.configure({ types: ["paragraph"] }),
    Subscript, Superscript, WordImage, TabNode, PageNumber, PageCount, ParagraphFormat, WordKeymap,
    WordTable.configure({ resizable: false }), TableRow, WordTableHeader, WordTableCell,
    Placeholder.configure({ placeholder }),
  ];
  const headerOptions = useMemo(() => ({
    immediatelyRender: false,
    extensions: hfExtensions("Capçalera"),
    content: initialDoc.headerHtml ?? "",
    editorProps: { ...editorProps, attributes: { class: "word-hf-content" } },
    onUpdate: () => markDirty(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);
  const footerOptions = useMemo(() => ({
    immediatelyRender: false,
    extensions: hfExtensions("Peu de pàgina"),
    content: initialDoc.footerHtml ?? "",
    editorProps: { ...editorProps, attributes: { class: "word-hf-content" } },
    onUpdate: () => markDirty(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);
  const headerEditor = useEditor(headerOptions as Parameters<typeof useEditor>[0]);
  const footerEditor = useEditor(footerOptions as Parameters<typeof useEditor>[0]);
  headerRef.current = headerEditor;
  footerRef.current = footerEditor;
  useForceRender([editor, headerEditor, footerEditor]);

  useEffect(() => { if (editor) onEditorReady?.(editor); }, [editor, onEditorReady]);

  // Àrea activa (cos / capçalera / peu)
  useEffect(() => {
    const pairs: [Editor | null, Area][] = [[editor, "main"], [headerEditor, "header"], [footerEditor, "footer"]];
    const offs: (() => void)[] = [];
    for (const [e, a] of pairs) {
      if (!e) continue;
      const f = () => setArea(a);
      e.on("focus", f);
      offs.push(() => e.off("focus", f));
    }
    return () => offs.forEach((o) => o());
  }, [editor, headerEditor, footerEditor]);
  const active: Editor | null = area === "header" ? headerEditor : area === "footer" ? footerEditor : editor;

  // Només lectura / mode lectura
  useEffect(() => {
    const editable = !readOnly && !reading;
    for (const e of [editor, headerEditor, footerEditor]) if (e && !e.isDestroyed) e.setEditable(editable, false);
  }, [editor, headerEditor, footerEditor, readOnly, reading]);

  // Marques de format
  useEffect(() => {
    if (!editor) return;
    editor.view.dispatch(editor.state.tr.setMeta(marksKey, showMarks).setMeta("addToHistory", false));
  }, [editor, showMarks]);

  // ── Paginació ──
  const lastKeyRef = useRef("");
  const sheetRef = useRef<HTMLDivElement>(null);
  const contentH = pxH - mt - mb;
  const extraH = mb + GAP + mt;
  const [sheetH, setSheetH] = useState(pxH);
  useEffect(() => {
    if (!editor) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let raf = 0;
    let passes = 0;
    const run = () => {
      if (editor.isDestroyed) return;
      const breaks = layout === "print" ? measureBreaks(editor.view, contentH, extraH) : [];
      const sig = [layout, round(contentH), round(extraH), pageColor, headerEditor?.getHTML().length, footerEditor?.getHTML().length, headerEditor?.getHTML(), footerEditor?.getHTML(), breaks.length].join("|");
      const key = breaks.map((b) => `${b.pos}:${Math.round(b.height)}`).join(",") + "#" + sig;
      if (key !== lastKeyRef.current) {
        lastKeyRef.current = key;
        editor.view.dispatch(editor.state.tr.setMeta(paginationKey, breaks).setMeta("addToHistory", false));
        if (passes++ < 3) schedule(60);
      } else passes = 0;
      const tops = layout === "print" ? pageTops(editor.view, contentH, pxH) : [0];
      setTops((prev) => (prev.length === tops.length && prev.every((t, i) => Math.abs(t - tops[i]) < 1) ? prev : tops));
      setPages(tops.length);
      metricsRef.current.total = tops.length;
    };
    const schedule = (ms = 160) => {
      clearTimeout(timer);
      timer = setTimeout(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(run); }, ms);
    };
    const onUpd = () => { passes = 0; schedule(); };
    schedule(30);
    editor.on("update", onUpd);
    headerEditor?.on("update", onUpd);
    footerEditor?.on("update", onUpd);
    window.addEventListener("resize", onUpd);
    const dom = editor.view.dom;
    dom.addEventListener("load", onUpd, true);
    void document.fonts?.ready.then(() => onUpd());
    return () => {
      clearTimeout(timer); cancelAnimationFrame(raf);
      editor.off("update", onUpd);
      headerEditor?.off("update", onUpd);
      footerEditor?.off("update", onUpd);
      window.removeEventListener("resize", onUpd);
      dom.removeEventListener("load", onUpd, true);
    };
  }, [editor, headerEditor, footerEditor, layout, contentH, extraH, pageColor, styles, pxH]);

  useEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSheetH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [layout, editor]);

  const scale = zoom / 100;

  // Pàgina actual (per la posició del cursor)
  useEffect(() => {
    if (!editor) return;
    const upd = () => {
      if (layout !== "print" || !sheetRef.current) { setCurPage(1); return; }
      try {
        const c = editor.view.coordsAtPos(editor.state.selection.head);
        const top = sheetRef.current.getBoundingClientRect().top;
        const y = (c.top - top) / scale;
        let n = 1;
        tops.forEach((t, i) => { if (y >= t) n = i + 1; });
        setCurPage(Math.max(1, Math.min(pages, n)));
      } catch { /* posició fora de vista */ }
    };
    editor.on("selectionUpdate", upd);
    return () => { editor.off("selectionUpdate", upd); };
  }, [editor, layout, scale, pages, tops]);

  // ── Estat → setters amb marca de canvis ──
  const setPage = useCallback((p: PageSetup) => { setPageState(normalizePage(p)); markDirty(); }, [markDirty]);
  const setStyles = useCallback((s: DocStyles) => { setStylesState(s); markDirty(); }, [markDirty]);
  const setPageColor = useCallback((c?: string) => { setPageColorState(c); markDirty(); }, [markDirty]);
  const setWatermark = useCallback((w?: string) => { setWatermarkState(w); markDirty(); }, [markDirty]);
  const setPageBorder = useCallback((c?: string) => { setPageBorderState(c); markDirty(); }, [markDirty]);
  const setSpellLang = useCallback((v: IdiomaOrtografia) => {
    spell.setIdioma(v);
    const l = IDIOMES_ORTOGRAFIA.find((i) => i.value === v)?.lang ?? "ca";
    setLangState((prev) => { if (prev !== l) markDirty(); return l; });
  }, [spell, markDirty]);

  // ── Desat ──
  const buildDoc = useCallback((): EditorDoc => ({
    html: editor?.getHTML() ?? "<p></p>",
    page,
    headerHtml: headerEditor && !headerEditor.isEmpty ? headerEditor.getHTML() : undefined,
    footerHtml: footerEditor && !footerEditor.isEmpty ? footerEditor.getHTML() : undefined,
    styles, pageColor, watermark, pageBorder, lang, title, author,
  }), [editor, headerEditor, footerEditor, page, styles, pageColor, watermark, pageBorder, lang, title, author]);

  const saveBody = useCallback(() => {
    const d = buildDoc();
    return {
      type: "docx", format, content: d.html, page: d.page, headerHtml: d.headerHtml ?? "", footerHtml: d.footerHtml ?? "",
      styles: d.styles, pageColor: d.pageColor ?? null, watermark: d.watermark ?? null, pageBorder: d.pageBorder ?? null,
      lang: d.lang, title: d.title ?? null, author: d.author ?? null,
    };
  }, [buildDoc, format]);

  const save = useCallback(async () => {
    if (!editor || savingRef.current || readOnly) return;
    savingRef.current = true;
    const rev = revRef.current;
    setSaving(true);
    setError(null);
    try {
      await saveContent(nodeId, saveBody());
      if (revRef.current === rev) setDirty(false);
      setSavedAt(new Date());
      onSaved?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error desant el document");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [editor, readOnly, saveContent, nodeId, saveBody, onSaved]);

  const doSaveAs = useCallback(async (fmt: "docx" | "odt") => {
    if (!saveAs) return;
    try { await saveAs(nodeId, fmt, saveBody()); } catch (e) { setError(e instanceof Error ? e.message : "No s'ha pogut desar la còpia"); }
  }, [saveAs, nodeId, saveBody]);

  // Desat automàtic
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    if (!autosave || readOnly) return;
    const t = setInterval(() => { if (dirtyRef.current && !savingRef.current) void saveRef.current(); }, 30_000);
    return () => clearInterval(t);
  }, [autosave, readOnly]);

  // ── Exportacions ──
  const fileBase = baseName(nom);
  const download = useCallback(async (fmt: "docx" | "odt" | "pdf" | "html" | "md" | "txt") => {
    const d = buildDoc();
    try {
      switch (fmt) {
        case "docx": downloadBlob(await exportDocx(d), `${fileBase}.docx`); break;
        case "odt": downloadBlob(await exportOdt(d), `${fileBase}.odt`); break;
        case "html": downloadBlob(exportHtml(d, fileBase), `${fileBase}.html`); break;
        case "md": downloadBlob(new Blob([htmlToMarkdown(d.html)], { type: "text/markdown;charset=utf-8" }), `${fileBase}.md`); break;
        case "txt": downloadBlob(new Blob([htmlToPlainText(d.html)], { type: "text/plain;charset=utf-8" }), `${fileBase}.txt`); break;
        case "pdf":
          setToast("Tria «Desa com a PDF» al diàleg d'impressió.");
          await printDocument(d, fileBase);
          break;
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "No s'ha pogut exportar el document");
    }
  }, [buildDoc, fileBase]);
  const print = useCallback(() => { void printDocument(buildDoc(), fileBase); }, [buildDoc, fileBase]);

  // ── Imatges ──
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const insertImages = useCallback(async (files: File[]) => {
    const ed = active ?? editor;
    if (!ed) return;
    for (const f of files) {
      try {
        const img = await normalizeImage(f);
        const max = ed === editor ? contentW : contentW / 2;
        const k = Math.min(1, max / img.width);
        ed.chain().focus().setImage({ src: img.src, width: Math.round(img.width * k), height: Math.round(img.height * k), alt: f.name.replace(/\.[^.]+$/, "") } as never).run();
      } catch (e) {
        setError(e instanceof Error ? e.message : "No s'ha pogut inserir la imatge");
      }
    }
  }, [active, editor, contentW]);
  pasteRef.current = (files) => { void insertImages(files); return true; };

  const imageFromUrl = useCallback(async (url: string) => {
    let blob: Blob;
    try {
      const r = await fetch(url, { mode: "cors" });
      if (!r.ok) throw new Error();
      blob = await r.blob();
    } catch {
      throw new Error("No s'ha pogut descarregar la imatge (el servidor d'origen no ho permet). Desa-la al dispositiu i insereix-la des d'allà.");
    }
    if (!blob.type.startsWith("image/")) throw new Error("L'adreça no és una imatge");
    await insertImages([new File([blob], url.split("/").pop() || "imatge", { type: blob.type })]);
  }, [insertImages]);

  const replaceImage = useCallback(async (file: File) => {
    const ed = active;
    if (!ed || !ed.isActive("image")) return;
    const img = await normalizeImage(file);
    const cur = ed.getAttributes("image");
    const w = (cur.width as number) || Math.min(contentW, img.width);
    ed.chain().focus().updateAttributes("image", { src: img.src, width: w, height: Math.round((w * img.height) / img.width) }).run();
  }, [active, contentW]);

  const imageResize = useCallback((fraction: number | null) => {
    const ed = active;
    if (!ed || !ed.isActive("image")) return;
    const a = ed.getAttributes("image");
    const im = new Image();
    im.onload = () => {
      const nw = im.naturalWidth || 300, nh = im.naturalHeight || 200;
      const w = fraction === null ? Math.min(nw, contentW) : Math.round(contentW * fraction);
      ed.chain().focus().updateAttributes("image", { width: w, height: Math.round((w * nh) / nw) }).run();
    };
    im.src = String(a.src);
  }, [active, contentW]);

  // ── Format ──
  const fontSizeStep = useCallback((dir: 1 | -1, exact = false) => {
    const ed = active;
    if (!ed) return;
    const fs = ed.getAttributes("textStyle").fontSize as string | undefined;
    const cur = (fs ? cssLengthToPt(fs) : null) ?? resolved.normal.fontSizePt ?? 11;
    let next: number;
    if (exact) next = Math.max(1, cur + dir);
    else {
      const sizes = FONT_SIZES.map(Number);
      next = dir > 0 ? sizes.find((s) => s > cur) ?? cur + 4 : [...sizes].reverse().find((s) => s < cur) ?? Math.max(1, cur - 1);
    }
    ed.chain().focus().setFontSize(`${next}pt`).run();
  }, [active, resolved]);

  const changeCase = useCallback((mode: CaseMode) => {
    const ed = active;
    if (!ed) return;
    const { state } = ed;
    let { from, to } = state.selection;
    if (from === to) {
      const $p = state.selection.$from;
      const text = $p.parent.textContent;
      const off = $p.parentOffset;
      let s = off, e = off;
      while (s > 0 && /[\p{L}\p{N}'·]/u.test(text[s - 1])) s--;
      while (e < text.length && /[\p{L}\p{N}'·]/u.test(text[e])) e++;
      if (s === e) return;
      from = $p.start() + s; to = $p.start() + e;
    }
    const tr = state.tr;
    const segs: { s: number; e: number; text: string; marks: readonly Mark[] }[] = [];
    state.doc.nodesBetween(from, to, (node, pos) => {
      if (node.isText) {
        const s = Math.max(from, pos), e = Math.min(to, pos + node.nodeSize);
        segs.push({ s, e, text: node.text!.slice(s - pos, e - pos), marks: node.marks });
      }
    });
    const joined = segs.map((x) => x.text).join("");
    const before = state.doc.textBetween(Math.max(0, from - 3), from, " ", " ");
    const atStart = !before.trim() || /[.!?…]\s*$/.test(before);
    const out = transformCase(joined, mode, atStart);
    let off = 0;
    const parts = segs.map((x) => { const p = out.length === joined.length ? out.slice(off, off + x.text.length) : transformCase(x.text, mode, atStart); off += x.text.length; return p; });
    for (let i = segs.length - 1; i >= 0; i--) {
      if (parts[i] !== segs[i].text) tr.replaceWith(segs[i].s, segs[i].e, state.schema.text(parts[i], segs[i].marks));
    }
    tr.setSelection(TextSelection.create(tr.doc, from, to));
    ed.view.dispatch(tr);
    ed.commands.focus();
  }, [active]);

  const activeStyle: StyleKey | null = useMemo(() => {
    const ed = active;
    if (!ed) return null;
    if (ed.isActive("codeBlock")) return "code";
    if (ed.isActive("blockquote", { variant: "intense" })) return "intenseQuote";
    if (ed.isActive("blockquote")) return "quote";
    for (let l = 1; l <= 6; l++) if (ed.isActive("heading", { level: l })) return `h${l}` as StyleKey;
    if (ed.isActive("paragraph", { styleName: "Title" })) return "title";
    if (ed.isActive("paragraph", { styleName: "Subtitle" })) return "subtitle";
    return "normal";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, active?.state]);

  const applyStyle = useCallback((k: StyleKey) => {
    const ed = active;
    if (!ed) return;
    let c = ed.chain().focus();
    if (ed.isActive("codeBlock") && k !== "code") c = c.toggleCodeBlock();
    if (ed.isActive("blockquote") && k !== "quote" && k !== "intenseQuote") c = c.lift("blockquote");
    switch (k) {
      case "normal": c.setParagraph().setParagraphStyle(null).run(); break;
      case "title": c.setParagraphStyle("Title").run(); break;
      case "subtitle": c.setParagraphStyle("Subtitle").run(); break;
      case "code": if (!ed.isActive("codeBlock")) c.setCodeBlock().run(); else c.run(); break;
      case "quote": case "intenseQuote": {
        const variant = k === "intenseQuote" ? "intense" : null;
        if (ed.isActive("blockquote")) c.updateAttributes("blockquote", { variant }).run();
        else c.setParagraph().setParagraphStyle(null).wrapIn("blockquote", { variant }).run();
        break;
      }
      default: c.setParagraphStyle(null).setHeading({ level: parseInt(k.slice(1), 10) as 1 | 2 | 3 | 4 | 5 | 6 }).run();
    }
  }, [active]);

  // Copiar format
  const startPainter = useCallback((sticky: boolean) => {
    const ed = editor;
    if (!ed) return;
    if (painter) { setPainter(null); return; }
    const { $from } = ed.state.selection;
    const marks = ed.state.storedMarks ?? $from.marks();
    const parent = $from.parent;
    const attrs: Record<string, unknown> = {};
    for (const k of ["textAlign", "indentLeft", "indentRight", "textIndent", "spaceBefore", "spaceAfter", "lineHeight", "backgroundColor"]) attrs[k] = parent.attrs[k] ?? null;
    setPainter({ marks, attrs, sticky });
  }, [editor, painter]);
  useEffect(() => {
    if (!editor || !painter) return;
    const dom = editor.view.dom;
    const onUp = () => setTimeout(() => {
      const { state } = editor;
      const { from, to, empty } = state.selection;
      if (empty) return;
      const tr = state.tr;
      for (const t of Object.values(state.schema.marks)) tr.removeMark(from, to, t);
      for (const m of painter.marks) tr.addMark(from, to, m);
      state.doc.nodesBetween(from, to, (n, pos) => {
        if (n.type.name === "paragraph" || n.type.name === "heading") { tr.setNodeMarkup(pos, undefined, { ...n.attrs, ...painter.attrs }); return false; }
        return true;
      });
      editor.view.dispatch(tr);
      if (!painter.sticky) setPainter(null);
    }, 0);
    dom.addEventListener("mouseup", onUp);
    return () => dom.removeEventListener("mouseup", onUp);
  }, [editor, painter]);

  // Portapapers
  const clipboard = useCallback(async (op: "cut" | "copy" | "paste" | "pasteText") => {
    const ed = active;
    if (!ed) return;
    ed.commands.focus();
    if (op === "cut" || op === "copy") { document.execCommand(op); return; }
    try {
      if (op === "paste" && "read" in navigator.clipboard) {
        const items = await navigator.clipboard.read();
        for (const it of items) {
          if (it.types.includes("text/html")) { const h = await (await it.getType("text/html")).text(); ed.view.pasteHTML(h); return; }
          const img = it.types.find((t) => t.startsWith("image/"));
          if (img) { await insertImages([new File([await it.getType(img)], "imatge", { type: img })]); return; }
        }
      }
      const t = await navigator.clipboard.readText();
      ed.view.pasteText(t);
    } catch {
      setToast("El navegador no permet enganxar des d'aquí: fes servir Ctrl+V (o Ctrl+Maj+V per a text pla).");
    }
  }, [active, insertImages]);

  // Taules
  const tableInfo = useCallback(() => {
    const ed = active;
    if (!ed) return null;
    const $p = ed.state.selection.$from;
    for (let d = $p.depth; d > 0; d--) {
      const n = $p.node(d);
      if (n.type.name === "table") return { node: n, pos: $p.before(d) };
    }
    return null;
  }, [active]);

  const distributeColumns = useCallback(() => {
    const ed = active;
    const t = tableInfo();
    if (!ed || !t) return;
    const first = t.node.firstChild;
    let ncols = 0;
    first?.forEach((cell) => { ncols += (cell.attrs.colspan as number) || 1; });
    if (!ncols) return;
    const maxW = ed === editor ? contentW : contentW;
    const each = Math.floor(maxW / ncols);
    const tr = ed.state.tr;
    t.node.descendants((cell, rel) => {
      if (cell.type.name === "tableCell" || cell.type.name === "tableHeader") {
        tr.setNodeMarkup(t.pos + 1 + rel, undefined, { ...cell.attrs, colwidth: Array((cell.attrs.colspan as number) || 1).fill(each) });
        return false;
      }
      return true;
    });
    ed.view.dispatch(tr);
  }, [active, tableInfo, editor, contentW]);

  const tablePreset = useCallback((p: TablePreset) => {
    const ed = active;
    const t = tableInfo();
    if (!ed || !t) return;
    const tr = ed.state.tr;
    tr.setNodeMarkup(t.pos, undefined, { ...t.node.attrs, borders: p.borders ?? null });
    let r = 0;
    t.node.forEach((row, rowOff) => {
      row.forEach((cell, cellOff) => {
        const bg = r === 0 && p.header ? p.header : p.band && r > 0 && r % 2 === 0 ? p.band : null;
        tr.setNodeMarkup(t.pos + 1 + rowOff + 1 + cellOff, undefined, { ...cell.attrs, backgroundColor: bg });
      });
      r++;
    });
    ed.view.dispatch(tr);
  }, [active, tableInfo]);

  // Taula de continguts
  const insertToc = useCallback(() => {
    const ed = editor;
    if (!ed) return;
    const tr = ed.state.tr;
    const seen = new Set<string>();
    const items: { level: number; text: string; id: string }[] = [];
    ed.state.doc.descendants((n, pos) => {
      if (n.type.name === "tableOfContents") return false;
      if (n.type.name === "heading") {
        let id = n.attrs.id as string | null;
        if (!id || seen.has(id)) {
          id = `_Toc${Math.random().toString(36).slice(2, 10)}`;
          tr.setNodeMarkup(pos, undefined, { ...n.attrs, id });
        }
        seen.add(id);
        if ((n.attrs.level as number) <= 3 && n.textContent.trim()) items.push({ level: n.attrs.level as number, text: n.textContent.trim(), id });
        return false;
      }
      return true;
    });
    if (tr.docChanged) ed.view.dispatch(tr);
    const body = items.length
      ? items.map((i) => `<p style="margin-left: ${(i.level - 1) * 18}pt; margin-bottom: 3pt"><a href="#${i.id}">${escapeHtmlText(i.text)}</a></p>`).join("")
      : "<p><em>No hi ha títols al document. Aplica els estils «Títol 1», «Títol 2»… per generar l'índex.</em></p>";
    upsertToc(ed, `<div data-type="toc"><p style="margin-bottom: 8pt"><strong>Taula de continguts</strong></p>${body}</div>`);
  }, [editor]);

  // Capçalera / peu
  const focusArea = useCallback((a: Area) => {
    const e = a === "header" ? headerEditor : a === "footer" ? footerEditor : editor;
    if (layout !== "print") setLayout("print");
    setTimeout(() => {
      e?.commands.focus("end");
      const dom = e?.view.dom as HTMLElement | undefined;
      dom?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 30);
  }, [headerEditor, footerEditor, editor, layout]);
  hfClickRef.current = focusArea;

  const insertPageNumber = useCallback((where: "header" | "footer" | "here", align: "left" | "center" | "right", withTotal: boolean) => {
    const field = withTotal ? 'Pàgina <span data-type="page-number"></span> de <span data-type="page-count"></span>' : '<span data-type="page-number"></span>';
    if (where === "here") { active?.chain().focus().insertContent(field).run(); return; }
    const e = where === "header" ? headerEditor : footerEditor;
    if (!e) return;
    const html = `<p style="text-align: ${align}">${field}</p>`;
    if (e.isEmpty) e.commands.setContent(html, { emitUpdate: true });
    else e.chain().insertContentAt(e.state.doc.content.size, html).run();
    markDirty();
    focusArea(where);
  }, [active, headerEditor, footerEditor, markDirty, focusArea]);

  // Notes al peu
  footnoteClickRef.current = (pos, text) => setFootnoteEdit({ pos, text });

  // Ortografia
  const spellcheck = useCallback(() => {
    if (onSpellcheck) { onSpellcheck(); return; }
    if (!spell.actiu) spell.setActiu(true);
    setSpellPanel((v) => !v);
  }, [onSpellcheck, spell]);

  // Pantalla completa
  const rootRef = useRef<HTMLDivElement>(null);
  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void rootRef.current?.requestFullscreen?.().catch(() => setToast("El navegador no permet la pantalla completa"));
  }, []);

  // Zoom: ajustar a l'amplada i Ctrl+roda
  const canvasRef = useRef<HTMLDivElement>(null);
  const fitWidth = useCallback(() => {
    const w = canvasRef.current?.clientWidth ?? 800;
    setLayout("print");
    setZoom(Math.max(25, Math.min(400, Math.floor(((w - 32) / pxW) * 100))));
  }, [pxW]);
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom((z) => Math.max(25, Math.min(400, Math.round(z * (e.deltaY < 0 ? 1.1 : 1 / 1.1)))));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [editor]);
  // Mòbil en disposició d'impressió: ajusta el full a l'amplada
  useEffect(() => {
    if (layout !== "print") return;
    const w = canvasRef.current?.clientWidth ?? 0;
    if (w && w < pxW + 40) setZoom(Math.max(25, Math.floor(((w - 16) / pxW) * 100)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, !!editor]);

  // ── Dreceres globals ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === "s") { e.preventDefault(); void save(); return; }
      if (mod && k === "p") { e.preventDefault(); print(); return; }
      if (mod && !e.shiftKey && k === "f") { e.preventDefault(); setSearch("find"); return; }
      if (mod && !e.shiftKey && k === "h") { e.preventDefault(); setSearch(readOnly || reading ? "find" : "replace"); return; }
      if (mod && k === "k") { e.preventDefault(); if (!readOnly && !reading) setDialog("link"); return; }
      if (e.key === "F7") { e.preventDefault(); spellcheck(); return; }
      if (mod && e.shiftKey && (e.key === ">" || e.key === ".")) { e.preventDefault(); fontSizeStep(1); return; }
      if (mod && e.shiftKey && (e.key === "<" || e.key === ",")) { e.preventDefault(); fontSizeStep(-1); return; }
      if (mod && e.key === "]") { e.preventDefault(); fontSizeStep(1, true); return; }
      if (mod && e.key === "[") { e.preventDefault(); fontSizeStep(-1, true); return; }
      if (mod && (e.key === "\\" || e.code === "Space") && !e.shiftKey) { e.preventDefault(); active?.chain().focus().unsetAllMarks().run(); return; }
      if (e.key === "Escape") {
        if (painter) setPainter(null);
        else if (focusMode) setFocusMode(false);
        else if (reading) setReading(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save, print, readOnly, spellcheck, fontSizeStep, active, painter, focusMode, reading]);

  // Enllaços: Ctrl+clic (o clic en mode lectura) els obre
  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom as HTMLElement;
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest("a[href]") as HTMLAnchorElement | null;
      if (!a || !(e.ctrlKey || e.metaKey || !editor.isEditable)) return;
      e.preventDefault();
      const href = a.getAttribute("href") ?? "";
      if (href.startsWith("#")) {
        const target = dom.querySelector(`[id="${CSS.escape(decodeURIComponent(href.slice(1)))}"]`);
        target?.scrollIntoView({ block: "start", behavior: "smooth" });
      } else window.open(href, "_blank", "noopener,noreferrer");
    };
    dom.addEventListener("click", onClick);
    return () => dom.removeEventListener("click", onClick);
  }, [editor]);

  // ── Estadístiques i navegació ──
  const stats = useCallback((): DocStats => {
    const ed = editor;
    if (!ed) return { words: 0, chars: 0, charsNoSpaces: 0, paragraphs: 0, pages: 1, lines: 0, headings: 0, images: 0, tables: 0 };
    const text = ed.state.doc.textBetween(0, ed.state.doc.content.size, "\n", " ");
    let paragraphs = 0, headings = 0, images = 0, tables = 0;
    ed.state.doc.descendants((n) => {
      if (n.isTextblock && n.textContent.trim()) paragraphs++;
      if (n.type.name === "heading") headings++;
      if (n.type.name === "image") images++;
      if (n.type.name === "table") tables++;
      return true;
    });
    const words = (ed.storage as unknown as { characterCount: { words: () => number } }).characterCount.words();
    const chars = text.replace(/\n/g, "").length;
    return {
      words, chars, charsNoSpaces: text.replace(/\s/g, "").length, paragraphs, pages,
      lines: Math.max(paragraphs, Math.round(chars / 85)), headings, images, tables,
    };
  }, [editor, pages]);

  const [outline, setOutline] = useState<{ level: number; text: string; pos: number }[]>([]);
  useEffect(() => {
    if (!editor || !showNav) return;
    let t: ReturnType<typeof setTimeout>;
    const calc = () => {
      const out: { level: number; text: string; pos: number }[] = [];
      editor.state.doc.descendants((n, pos) => {
        if (n.type.name === "heading") { out.push({ level: n.attrs.level as number, text: n.textContent, pos }); return false; }
        if (n.type.name === "paragraph" && n.attrs.styleName === "Title") out.push({ level: 0, text: n.textContent, pos });
        return n.type.name !== "paragraph";
      });
      setOutline(out);
    };
    calc();
    const upd = () => { clearTimeout(t); t = setTimeout(calc, 300); };
    editor.on("update", upd);
    return () => { clearTimeout(t); editor.off("update", upd); };
  }, [editor, showNav]);
  const goTo = (pos: number) => {
    if (!editor) return;
    editor.chain().focus().setTextSelection(pos + 1).run();
    const dom = editor.view.nodeDOM(pos) as HTMLElement | null;
    dom?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  // ── Contextual ──
  const inTable = !!active && active.isActive("table");
  const imageSelected = !!active && active.state.selection instanceof NodeSelection && (active.state.selection as NodeSelection).node.type.name === "image";
  useEffect(() => {
    if (imageSelected) setTabId("imatge");
    else if (tabId === "imatge") setTabId("inici");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageSelected]);

  if (!editor || !headerEditor || !footerEditor || !active) {
    return <div className="flex-1 flex items-center justify-center text-text-tertiary h-full"><Loader2 className="animate-spin" size={20} /></div>;
  }

  const ctx: WordCtx = {
    editor: active, main: editor, readOnly: readOnly || reading,
    page, setPage, styles, setStyles, resolved, activeStyle, applyStyle,
    pageColor, setPageColor, watermark, pageBorder, setPageBorder,
    layout, setLayout, showRuler, setShowRuler, showNav, setShowNav, showMarks, toggleMarks: () => setShowMarks((v) => !v),
    focusMode, setFocusMode, reading, setReading, toggleFullscreen, zoom, setZoom, fitWidth,
    painterActive: !!painter, startPainter, openDialog: setDialog,
    pickImage: () => fileInputRef.current?.click(), replaceImage: () => replaceInputRef.current?.click(),
    insertToc, editHeader: () => focusArea("header"), editFooter: () => focusArea("footer"), insertPageNumber,
    openSearch: setSearch, spellcheck, spellActive: spell.actiu, setSpellActive: (v) => spell.setActiu(v),
    spellLang: spell.idioma, setSpellLang, changeCase, fontSizeStep, clipboard: (op) => void clipboard(op),
    tablePreset, distributeColumns, imageResize,
  };
  const tabs = buildTabs(ctx, { table: inTable, image: imageSelected });

  // ── Fitxer / Desar ──
  const fileMenu = (
    <RDropdown
      title="Fitxer"
      caret={false}
      width={268}
      trigger={<span className="px-6 font-semibold text-[12.5px] text-white">Fitxer</span>}
      className="!h-[28px] !px-8 !bg-[color:var(--office-accent)] hover:!opacity-90 !rounded-[6px] mr-6"
    >
      <MenuItem icon={<Save size={14} />} label="Desar" shortcut="Ctrl+S" disabled={readOnly || saving} onSelect={() => void save()} />
      <MenuItem icon={<Clock size={14} />} label="Desat automàtic" hint="Cada 30 segons si hi ha canvis" checked={autosave} keepOpen
        onSelect={() => setAutosave((v) => { savePref(AUTOSAVE_KEY, !v); return !v; })} />
      {saveAs && (
        <>
          <MenuSep />
          <MenuLabel>Desar una còpia com a</MenuLabel>
          <MenuItem icon={<FileOutput size={14} />} label="Document de Word (.docx)" disabled={readOnly} onSelect={() => void doSaveAs("docx")} />
          <MenuItem icon={<FileOutput size={14} />} label="Document ODF (.odt)" disabled={readOnly} onSelect={() => void doSaveAs("odt")} />
        </>
      )}
      <MenuSep />
      <MenuLabel>Descarregar com a</MenuLabel>
      <MenuItem icon={<FileDown size={14} />} label="Document de Word (.docx)" onSelect={() => void download("docx")} />
      <MenuItem icon={<FileDown size={14} />} label="Document ODF (.odt)" onSelect={() => void download("odt")} />
      <MenuItem icon={<FileDown size={14} />} label="PDF" hint="Amb el diàleg d'impressió" onSelect={() => void download("pdf")} />
      <MenuItem icon={<FileDown size={14} />} label="Pàgina web (.html)" onSelect={() => void download("html")} />
      <MenuItem icon={<FileDown size={14} />} label="Markdown (.md)" onSelect={() => void download("md")} />
      <MenuItem icon={<FileDown size={14} />} label="Text pla (.txt)" onSelect={() => void download("txt")} />
      <MenuSep />
      <MenuItem icon={<Printer size={14} />} label="Imprimir" shortcut="Ctrl+P" onSelect={print} />
      <MenuItem icon={<FileText size={14} />} label="Configurar pàgina…" disabled={readOnly} onSelect={() => setDialog("page")} />
      <MenuItem icon={<Info size={14} />} label="Propietats i estadístiques…" onSelect={() => setDialog("props")} />
      <MenuItem icon={<Keyboard size={14} />} label="Dreceres de teclat" onSelect={() => setDialog("shortcuts")} />
    </RDropdown>
  );

  const status = saving ? (
    <span className="inline-flex items-center gap-4 text-[11.5px] text-text-secondary"><Loader2 size={12} className="animate-spin" /> Desant…</span>
  ) : error ? (
    <span className="inline-flex items-center gap-4 text-[11.5px] text-red-600 max-w-[220px] truncate" title={error}><AlertTriangle size={12} /> {error}</span>
  ) : dirty ? (
    <span className="text-[11.5px] text-amber-700">Canvis sense desar</span>
  ) : savedAt ? (
    <span className="inline-flex items-center gap-4 text-[11.5px] text-green-700"><Check size={12} /> Desat</span>
  ) : null;

  const trailing = (
    <div className="flex items-center gap-8 shrink-0 pl-8">
      <span className="hidden md:inline">{status}</span>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => void save()}
        disabled={readOnly || saving}
        title="Desar (Ctrl+S)"
        className="inline-flex items-center gap-5 h-[28px] px-10 rounded-[6px] text-[12.5px] font-medium text-white bg-[color:var(--office-accent)] disabled:opacity-50 hover:opacity-90"
        style={{ ["--office-accent" as string]: ACCENT } as CSSProperties}
      >
        {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
        <span className="hidden sm:inline">Desar</span>
      </button>
    </div>
  );

  const docCss = buildContentCss(".word-doc .ProseMirror", styles) + "\n" + buildContentCss(".word-doc .word-hf-content", styles);
  const chrome = !focusMode && !reading;
  const sheetMinH = layout === "print" ? (tops[tops.length - 1] ?? 0) + pxH : 0;
  const pageBg = pageColor ?? "#ffffff";
  const hfVisible = layout === "print";
  const footnotes: string[] = [];
  editor.state.doc.descendants((n) => { if (n.type.name === "footnote") footnotes.push(String(n.attrs.text ?? "")); return true; });

  const sheetStyle: CSSProperties = layout === "print"
    ? { width: pxW, minHeight: sheetMinH, padding: `${mt}px ${mr}px ${mb}px ${ml}px`, background: pageBg, transform: `scale(${scale})`, transformOrigin: "top left" }
    : { background: pageBg, zoom: scale };

  return (
    <div ref={rootRef} className={`word-root flex flex-col h-full min-h-0 bg-background ${painter ? "word-painting" : ""}`} style={{ ["--office-accent" as string]: ACCENT } as CSSProperties}>
      <style>{docCss}</style>
      <style>{WORD_EDITOR_CSS}</style>
      <EstilsOrtografia />

      {chrome && (
        <Ribbon tabs={tabs} leading={fileMenu} trailing={trailing} accent={ACCENT} storageKey="clio-word-ribbon" active={tabs.some((t) => t.id === tabId) ? tabId : "inici"} onActiveChange={setTabId} />
      )}

      {warningsOpen && initialDoc.warnings?.length ? (
        <div role="alert" className="flex items-start gap-8 px-12 sm:px-16 py-8 bg-amber-50 border-b border-amber-100 text-[12px] text-amber-900 leading-snug shrink-0">
          <AlertTriangle size={14} className="shrink-0 mt-[1px]" />
          <span className="flex-1">
            Aquest document conté elements que l&apos;editor no pot conservar del tot: <strong>{initialDoc.warnings.join(", ")}</strong>.
            Si el deses aquí, es poden perdre o simplificar. Per conservar-los, edita&apos;l amb Word o LibreOffice.
          </span>
          <button type="button" aria-label="Tancar l'avís" className="p-2 rounded hover:bg-amber-100" onClick={() => setWarningsOpen(false)}><X size={14} /></button>
        </div>
      ) : null}

      {!chrome && (
        <div className="fixed top-[calc(env(safe-area-inset-top)+68px)] right-16 z-[330] flex gap-6">
          <button type="button" onClick={() => { setFocusMode(false); setReading(false); }}
            className="inline-flex items-center gap-6 h-[32px] px-12 rounded-pill bg-surface/95 border border-border shadow-card text-[12.5px] hover:bg-background">
            <Minimize2 size={14} /> {reading ? "Sortir del mode de lectura" : "Sortir del mode de concentració"}
          </button>
          {focusMode && !reading && (
            <button type="button" onClick={() => void save()} disabled={readOnly || saving}
              className="inline-flex items-center gap-6 h-[32px] px-12 rounded-pill bg-[color:var(--office-accent)] text-white shadow-card text-[12.5px] disabled:opacity-50">
              <Save size={14} /> Desar
            </button>
          )}
        </div>
      )}

      <div className="flex-1 min-h-0 flex">
        {showNav && chrome && (
          <aside className="hidden sm:flex flex-col w-[240px] shrink-0 border-r border-border bg-surface" aria-label="Panell de navegació">
            <div className="flex items-center gap-6 px-12 h-[38px] border-b border-border text-[12.5px] font-semibold">
              <ListTree size={14} className="text-[color:var(--office-accent)]" /> Navegació
              <div className="flex-1" />
              <button type="button" aria-label="Tancar" className="p-3 rounded hover:bg-background text-text-tertiary" onClick={() => setShowNav(false)}><X size={14} /></button>
            </div>
            <div className="flex-1 overflow-y-auto py-6">
              {outline.length === 0 ? (
                <p className="px-12 py-8 text-[12px] text-text-tertiary leading-snug">Afegeix títols (Títol 1, Títol 2…) per veure&apos;n l&apos;esquema aquí.</p>
              ) : outline.map((o, i) => (
                <button key={`${o.pos}-${i}`} type="button" onClick={() => goTo(o.pos)}
                  className="w-full flex items-center gap-4 text-left py-4 pr-10 text-[12.5px] hover:bg-background truncate"
                  style={{ paddingLeft: 12 + Math.max(0, o.level - 1) * 12, fontWeight: o.level <= 1 ? 600 : 400 }}>
                  {o.level <= 1 && <ChevronRight size={11} className="shrink-0 text-text-tertiary" />}
                  <span className="truncate">{o.text || <em className="text-text-tertiary">(sense text)</em>}</span>
                </button>
              ))}
            </div>
          </aside>
        )}

        <div
          ref={canvasRef}
          className={`word-canvas flex-1 min-w-0 overflow-auto ${layout === "print" ? "bg-[#e9ebee]" : "bg-background"}`}
          onContextMenu={(e) => {
            if (e.defaultPrevented || reading) return;
            const target = e.target as HTMLElement;
            if (!target.closest(".ProseMirror")) return;
            e.preventDefault();
            setCtxMenu({ x: e.clientX, y: e.clientY });
          }}
        >
          {layout === "print" && showRuler && chrome && (
            <RulerBar page={page} scale={scale} readOnly={readOnly} onChange={(l, r) => setPage({ ...page, marginLeftMm: l, marginRightMm: r })} />
          )}
          <div className={layout === "print" ? "py-20 sm:py-28 px-8" : "px-0 sm:px-16 py-0 sm:py-16"}>
            <div
              className="word-doc mx-auto relative"
              style={layout === "print" ? { width: pxW * scale, height: Math.max(sheetH, sheetMinH) * scale } : { maxWidth: 900 }}
              lang={lang}
              // Correcció del navegador només si el revisor propi està desactivat (evita doble subratllat)
              spellCheck={!spell.actiu}
            >
              <div ref={sheetRef} className={`word-sheet ${layout === "print" ? "is-print" : "is-web"} ${showMarks ? "show-marks" : ""}`} style={sheetStyle}>
                {pageBorder && layout === "print" && tops.map((t, i) => (
                  <div key={i} aria-hidden className="absolute pointer-events-none" style={{ left: 30, right: 30, top: t + 30, height: pxH - 60, border: `2px solid ${pageBorder}` }} />
                ))}
                {watermark && (layout === "print" ? tops : [0]).map((t, i) => (
                  <div key={i} aria-hidden className="word-watermark" style={layout === "print" ? { top: t, height: pxH } : { top: 0, bottom: 0 }}>
                    <span style={{ fontSize: Math.round(pxW / 7) }}>{watermark}</span>
                  </div>
                ))}
                {hfVisible && (
                  <div className={`word-hf word-hf-header ${area === "header" ? "is-active" : ""}`} style={{ top: hd, left: ml, right: mr, ["--pn" as string]: '"1"', ["--pc" as string]: `"${pages}"` } as CSSProperties} data-label="Capçalera">
                    <EditorContent editor={headerEditor} />
                  </div>
                )}
                {!hfVisible && !headerEditor.isEmpty && (
                  <div className="word-hf-web mb-12" data-label="Capçalera" style={{ ["--pn" as string]: '"1"', ["--pc" as string]: '"1"' } as CSSProperties}><EditorContent editor={headerEditor} /></div>
                )}
                <EditorContent editor={editor} className="word-body" />
                {footnotes.length > 0 && (
                  <div className="word-footnotes">
                    <ol>{footnotes.map((f, i) => <li key={i}>{f || <em>(nota buida)</em>}</li>)}</ol>
                  </div>
                )}
                {hfVisible && (
                  <div className={`word-hf word-hf-footer ${area === "footer" ? "is-active" : ""}`} style={{ bottom: fd, left: ml, right: mr, ["--pn" as string]: `"${pages}"`, ["--pc" as string]: `"${pages}"` } as CSSProperties} data-label="Peu de pàgina">
                    <EditorContent editor={footerEditor} />
                  </div>
                )}
                {!hfVisible && !footerEditor.isEmpty && (
                  <div className="word-hf-web mt-16" data-label="Peu de pàgina" style={{ ["--pn" as string]: '"1"', ["--pc" as string]: '"1"' } as CSSProperties}><EditorContent editor={footerEditor} /></div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {chrome && (
        <StatusBar
          right={
            <>
              <div className="hidden sm:flex items-center gap-2">
                <button type="button" title="Disposició d'impressió" aria-pressed={layout === "print"} onClick={() => setLayout("print")}
                  className={`w-[22px] h-[20px] inline-flex items-center justify-center rounded ${layout === "print" ? "bg-background text-[color:var(--office-accent)]" : "hover:bg-background"}`}><FileText size={13} /></button>
                <button type="button" title="Disposició web" aria-pressed={layout === "web"} onClick={() => setLayout("web")}
                  className={`w-[22px] h-[20px] inline-flex items-center justify-center rounded ${layout === "web" ? "bg-background text-[color:var(--office-accent)]" : "hover:bg-background"}`}><Menu size={13} /></button>
                <button type="button" title="Mode de concentració" onClick={() => setFocusMode(true)} className="w-[22px] h-[20px] inline-flex items-center justify-center rounded hover:bg-background"><Maximize2 size={12} /></button>
              </div>
              <ZoomControl value={zoom} onChange={setZoom} />
            </>
          }
        >
          {layout === "print" && <span>Pàgina {curPage} de {pages}</span>}
          <button type="button" className="hover:text-text-primary" onClick={() => setDialog("stats")} title="Recompte de paraules">
            {(editor.storage as unknown as { characterCount: { words: () => number } }).characterCount.words().toLocaleString("ca-ES")} paraules
          </button>
          <span className="hidden sm:inline">{editor.state.doc.textContent.length.toLocaleString("ca-ES")} caràcters</span>
          <span className="hidden sm:inline-flex"><SelectorIdiomaOrtografia compact value={spell.idioma} onChange={setSpellLang} /></span>
          {area !== "main" && <span className="text-[color:var(--office-accent)] font-medium">Editant {area === "header" ? "la capçalera" : "el peu de pàgina"}</span>}
          {readOnly && <span className="text-amber-700">Només lectura</span>}
          <span className="md:hidden">{status}</span>
        </StatusBar>
      )}

      {/* Menú flotant sobre la selecció */}
      {!readOnly && !reading && (
        <BubbleMenu
          editor={editor}
          shouldShow={({ editor: ed, state }) => ed.isEditable && !state.selection.empty && !(state.selection instanceof NodeSelection) && !ed.isActive("codeBlock") && !painter}
        >
          <div className="word-bubble flex items-center gap-1 p-3 rounded-[8px] bg-surface border border-border shadow-[0_8px_24px_-8px_rgba(0,0,0,.3)]" style={{ ["--office-accent" as string]: ACCENT } as CSSProperties}>
            <BubbleBtn title="Negreta" active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}><Bold size={14} /></BubbleBtn>
            <BubbleBtn title="Cursiva" active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic size={14} /></BubbleBtn>
            <BubbleBtn title="Subratllat" active={editor.isActive("underline")} onClick={() => editor.chain().focus().toggleUnderline().run()}><UIcon size={14} /></BubbleBtn>
            <BubbleBtn title="Ratllat" active={editor.isActive("strike")} onClick={() => editor.chain().focus().toggleStrike().run()}><Strikethrough size={14} /></BubbleBtn>
            <span className="w-px h-[18px] bg-border mx-2" />
            <RDropdown title="Color del text" trigger={<Baseline size={14} />} caret={false}>
              <ColorPalette value={editor.getAttributes("textStyle").color as string} onPick={(h) => editor.chain().focus().setColor(h).run()} noneLabel="Automàtic" onNone={() => editor.chain().focus().unsetColor().run()} />
            </RDropdown>
            <RDropdown title="Ressaltat" trigger={<Highlighter size={14} />} caret={false}>
              <ColorPalette value={editor.getAttributes("highlight").color as string} onPick={(h) => editor.chain().focus().setHighlight({ color: h }).run()} noneLabel="Sense ressaltat" onNone={() => editor.chain().focus().unsetHighlight().run()} />
            </RDropdown>
            <BubbleBtn title="Enllaç (Ctrl+K)" active={editor.isActive("link")} onClick={() => setDialog("link")}><Link2 size={14} /></BubbleBtn>
            <BubbleBtn title="Esborrar el format" onClick={() => editor.chain().focus().unsetAllMarks().run()}><Eraser size={14} /></BubbleBtn>
          </div>
        </BubbleMenu>
      )}

      {/* Menú contextual */}
      {ctxMenu && (
        <Popover anchor={null} point={ctxMenu} onClose={() => setCtxMenu(null)} width={240}>
          <div style={{ ["--office-accent" as string]: ACCENT } as CSSProperties}>
            <MenuItem icon={<Scissors size={14} />} label="Retallar" shortcut="Ctrl+X" disabled={readOnly || active.state.selection.empty} onSelect={() => void clipboard("cut")} />
            <MenuItem icon={<Copy size={14} />} label="Copiar" shortcut="Ctrl+C" disabled={active.state.selection.empty} onSelect={() => void clipboard("copy")} />
            <MenuItem icon={<ClipboardPaste size={14} />} label="Enganxar" shortcut="Ctrl+V" disabled={readOnly} onSelect={() => void clipboard("paste")} />
            <MenuItem icon={<ClipboardPaste size={14} />} label="Enganxar com a text pla" disabled={readOnly} onSelect={() => void clipboard("pasteText")} />
            <MenuSep />
            {active.isActive("link") ? (
              <>
                <MenuItem icon={<Link2 size={14} />} label="Editar l'enllaç…" disabled={readOnly} onSelect={() => setDialog("link")} />
                <MenuItem icon={<ExternalLink size={14} />} label="Obrir l'enllaç" onSelect={() => { const h = active.getAttributes("link").href as string; if (h) window.open(h, "_blank", "noopener,noreferrer"); }} />
                <MenuItem icon={<Unlink size={14} />} label="Treure l'enllaç" disabled={readOnly} onSelect={() => active.chain().focus().extendMarkRange("link").unsetLink().run()} />
              </>
            ) : (
              <MenuItem icon={<Link2 size={14} />} label="Enllaç…" shortcut="Ctrl+K" disabled={readOnly} onSelect={() => setDialog("link")} />
            )}
            {inTable && !readOnly && (
              <>
                <MenuSep />
                <MenuLabel>Taula</MenuLabel>
                <MenuItem icon={<Rows3 size={14} />} label="Inserir fila a sobre" onSelect={() => active.chain().focus().addRowBefore().run()} />
                <MenuItem icon={<Rows3 size={14} />} label="Inserir fila a sota" onSelect={() => active.chain().focus().addRowAfter().run()} />
                <MenuItem icon={<Columns3 size={14} />} label="Inserir columna a l'esquerra" onSelect={() => active.chain().focus().addColumnBefore().run()} />
                <MenuItem icon={<Columns3 size={14} />} label="Inserir columna a la dreta" onSelect={() => active.chain().focus().addColumnAfter().run()} />
                <MenuItem icon={<Merge size={14} />} label="Combinar cel·les" disabled={!active.can().mergeCells()} onSelect={() => active.chain().focus().mergeCells().run()} />
                <MenuItem icon={<Split size={14} />} label="Dividir la cel·la" disabled={!active.can().splitCell()} onSelect={() => active.chain().focus().splitCell().run()} />
                <MenuItem icon={<Trash2 size={14} />} label="Eliminar la fila" onSelect={() => active.chain().focus().deleteRow().run()} />
                <MenuItem icon={<Trash2 size={14} />} label="Eliminar la columna" onSelect={() => active.chain().focus().deleteColumn().run()} />
                <MenuItem icon={<Trash2 size={14} />} danger label="Eliminar la taula" onSelect={() => active.chain().focus().deleteTable().run()} />
              </>
            )}
            {imageSelected && !readOnly && (
              <>
                <MenuSep />
                <MenuItem label="Mida de la imatge…" onSelect={() => setDialog("imageSize")} />
                <MenuItem label="Text alternatiu…" onSelect={() => setDialog("imageAlt")} />
              </>
            )}
            <MenuSep />
            <MenuItem icon={<Search size={14} />} label="Cercar…" shortcut="Ctrl+F" onSelect={() => setSearch("find")} />
            <MenuItem icon={<TextSelect size={14} />} label="Seleccionar tot" shortcut="Ctrl+A" onSelect={() => active.chain().focus().selectAll().run()} />
          </div>
        </Popover>
      )}

      {search && <FindPanel editor={editor} mode={search} readOnly={readOnly || reading} onMode={setSearch} onClose={() => { setSearch(null); editor.commands.clearSearch(); }} />}

      <SuggerimentsOrtografia ctrl={spell} />
      {spellPanel && <PanellOrtografia ctrl={spell} onClose={() => setSpellPanel(false)} />}

      {toast && (
        <div role="status" className="fixed bottom-48 left-1/2 -translate-x-1/2 z-[470] px-14 py-8 rounded-pill bg-[#1f2937] text-white text-[12.5px] shadow-lg max-w-[90vw] text-center">{toast}</div>
      )}

      <input ref={fileInputRef} type="file" accept="image/*" multiple hidden onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; if (f.length) void insertImages(f); }} />
      <input ref={replaceInputRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void replaceImage(f); }} />

      {/* Diàlegs */}
      {dialog === "page" && <PageSetupDialog page={page} onApply={setPage} onClose={() => setDialog(null)} />}
      {dialog === "link" && (() => {
        const ed = active;
        const href = (ed.getAttributes("link").href as string) ?? "";
        const { from, to } = ed.state.selection;
        const text = ed.state.doc.textBetween(from, to, " ");
        return (
          <LinkDialog initialText={text} initialHref={href} onClose={() => setDialog(null)}
            onRemove={href ? () => ed.chain().focus().extendMarkRange("link").unsetLink().run() : undefined}
            onApply={(t, h) => {
              const c = ed.chain().focus();
              if (href) c.extendMarkRange("link");
              const sel = ed.state.selection;
              if (sel.empty && !href) {
                c.insertContent({ type: "text", text: t || h, marks: [{ type: "link", attrs: { href: h } }] }).run();
              } else if (t && t !== text && !href) {
                c.insertContent({ type: "text", text: t, marks: [{ type: "link", attrs: { href: h } }] }).run();
              } else c.setLink({ href: h }).run();
            }} />
        );
      })()}
      {dialog === "table" && <TableDialog onClose={() => setDialog(null)} onApply={(r, c, h) => active.chain().focus().insertTable({ rows: r, cols: c, withHeaderRow: h }).run()} />}
      {dialog === "imageUrl" && <ImageUrlDialog onClose={() => setDialog(null)} onApply={imageFromUrl} />}
      {dialog === "imageSize" && imageSelected && (() => {
        const a = active.getAttributes("image");
        return <ImageSizeDialog width={(a.width as number) || 300} height={(a.height as number) || 200} onClose={() => setDialog(null)}
          onApply={(w, h) => active.chain().focus().updateAttributes("image", { width: w, height: h }).run()} />;
      })()}
      {dialog === "imageAlt" && imageSelected && (
        <PromptDialog title="Text alternatiu" label="Descripció de la imatge (accessibilitat)" initial={(active.getAttributes("image").alt as string) ?? ""} multiline
          onClose={() => setDialog(null)} onApply={(v) => active.chain().focus().updateAttributes("image", { alt: v || null }).run()} />
      )}
      {(dialog === "stats" || dialog === "props") && (
        <StatsDialog stats={stats()} format={format} pageLabel={`${round(page.widthMm / 10, 2)} × ${round(page.heightMm / 10, 2)} cm, ${page.orientation === "landscape" ? "horitzontal" : "vertical"}`}
          title={title} author={author} onClose={() => setDialog(null)}
          onProps={dialog === "props" && !readOnly ? (t, a) => { setTitle(t || undefined); setAuthor(a || undefined); markDirty(); } : undefined} />
      )}
      {dialog === "shortcuts" && <ShortcutsDialog onClose={() => setDialog(null)} />}
      {dialog === "watermark" && <WatermarkDialog value={watermark} onClose={() => setDialog(null)} onApply={setWatermark} />}
      {dialog === "datetime" && <DateTimeDialog lang={lang} onClose={() => setDialog(null)} onApply={(s) => active.chain().focus().insertContent(s).run()} />}
      {dialog === "footnote" && <FootnoteDialog onClose={() => setDialog(null)} onApply={(t) => editor.chain().focus().insertFootnote(t).run()} />}
      {footnoteEdit && (
        <FootnoteDialog initial={footnoteEdit.text} onClose={() => setFootnoteEdit(null)}
          onRemove={readOnly || reading ? undefined : () => editor.chain().focus().deleteRange({ from: footnoteEdit.pos, to: footnoteEdit.pos + 1 }).run()}
          onApply={(t) => { if (!readOnly && !reading) editor.view.dispatch(editor.state.tr.setNodeMarkup(footnoteEdit.pos, undefined, { text: t })); }} />
      )}
    </div>
  );
}

function BubbleBtn({ title, active, onClick, children }: { title: string; active?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" title={title} aria-label={title} aria-pressed={active} onMouseDown={(e) => e.preventDefault()} onClick={onClick}
      className={`w-[28px] h-[28px] inline-flex items-center justify-center rounded-[6px] ${active ? "bg-[color:var(--office-accent)]/10 text-[color:var(--office-accent)]" : "text-text-primary/80 hover:bg-background"}`}>
      {children}
    </button>
  );
}

// ─── Cerca i substitució ─────────────────────────────────────────────────────

function FindPanel({ editor, mode, readOnly, onMode, onClose }: { editor: Editor; mode: "find" | "replace"; readOnly: boolean; onMode: (m: "find" | "replace") => void; onClose: () => void }) {
  const [term, setTerm] = useState(() => {
    const { from, to } = editor.state.selection;
    const t = editor.state.doc.textBetween(from, to, " ");
    return t.length < 80 ? t : "";
  });
  const [repl, setRepl] = useState("");
  const [cs, setCs] = useState(false);
  const [ww, setWw] = useState(false);
  const [rx, setRx] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { inputRef.current?.focus(); inputRef.current?.select(); }, [mode]);
  useEffect(() => { editor.commands.setSearch({ term, caseSensitive: cs, wholeWord: ww, regex: rx }); }, [editor, term, cs, ww, rx]);
  const st = searchKey.getState(editor.state);
  const count = st?.results.length ?? 0;
  const idx = count ? (st?.index ?? 0) + 1 : 0;
  const Toggle = ({ on, set, label, title }: { on: boolean; set: (v: boolean) => void; label: string; title: string }) => (
    <button type="button" title={title} aria-pressed={on} onClick={() => set(!on)}
      className={`h-[24px] min-w-[26px] px-5 rounded-[5px] text-[11.5px] font-semibold border ${on ? "border-[color:var(--office-accent)] text-[color:var(--office-accent)] bg-[color:var(--office-accent)]/10" : "border-transparent text-text-secondary hover:bg-background"}`}>{label}</button>
  );
  return (
    <div className="fixed z-[340] top-[calc(env(safe-area-inset-top)+150px)] right-8 sm:right-20 w-[calc(100vw-16px)] sm:w-[380px] bg-surface border border-border rounded-[10px] shadow-[0_12px_32px_-8px_rgba(13,27,42,0.3)] p-10 space-y-8"
      style={{ ["--office-accent" as string]: ACCENT } as CSSProperties} role="search"
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}>
      <div className="flex items-center gap-6">
        <div className="relative flex-1">
          <input ref={inputRef} value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Cercar al document"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); editor.commands.gotoMatch(e.shiftKey ? -1 : 1); } }}
            className="w-full h-[30px] pl-8 pr-64 rounded-[6px] border border-border bg-surface text-[13px] outline-none focus:border-[color:var(--office-accent)]" />
          <span className="absolute right-8 top-1/2 -translate-y-1/2 text-[11px] text-text-tertiary tabular-nums">{st?.error ? "Error" : term ? `${idx} de ${count}` : ""}</span>
        </div>
        <button type="button" title="Anterior (Maj+Intro)" className="w-[28px] h-[28px] inline-flex items-center justify-center rounded hover:bg-background" onClick={() => editor.commands.gotoMatch(-1)}><ChevronUp size={15} /></button>
        <button type="button" title="Següent (Intro)" className="w-[28px] h-[28px] inline-flex items-center justify-center rounded hover:bg-background" onClick={() => editor.commands.gotoMatch(1)}><ChevronDown size={15} /></button>
        <button type="button" title="Tancar (Esc)" className="w-[28px] h-[28px] inline-flex items-center justify-center rounded hover:bg-background" onClick={onClose}><X size={15} /></button>
      </div>
      <div className="flex items-center gap-4">
        <Toggle on={cs} set={setCs} label="Aa" title="Coincidir majúscules i minúscules" />
        <Toggle on={ww} set={setWw} label="ab|" title="Només paraules senceres" />
        <Toggle on={rx} set={setRx} label=".*" title="Expressió regular" />
        <div className="flex-1" />
        {mode === "find" && !readOnly && (
          <button type="button" className="text-[12px] text-[color:var(--office-accent)] hover:underline inline-flex items-center gap-4" onClick={() => onMode("replace")}><Replace size={13} /> Reemplaçar</button>
        )}
      </div>
      {mode === "replace" && !readOnly && (
        <div className="flex items-center gap-6">
          <input value={repl} onChange={(e) => setRepl(e.target.value)} placeholder="Reemplaçar per"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); editor.commands.replaceMatch(repl); } }}
            className="flex-1 h-[30px] px-8 rounded-[6px] border border-border bg-surface text-[13px] outline-none focus:border-[color:var(--office-accent)]" />
          <button type="button" disabled={!count} className="h-[30px] px-10 rounded-[6px] border border-border text-[12px] hover:bg-background disabled:opacity-40" onClick={() => editor.commands.replaceMatch(repl)}>Reemplaçar</button>
          <button type="button" disabled={!count} className="h-[30px] px-10 rounded-[6px] bg-[color:var(--office-accent)] text-white text-[12px] disabled:opacity-40" onClick={() => editor.commands.replaceAllMatches(repl)}>Tot</button>
        </div>
      )}
    </div>
  );
}

// ─── Regle ───────────────────────────────────────────────────────────────────

function RulerBar({ page, scale, readOnly, onChange }: { page: PageSetup; scale: number; readOnly: boolean; onChange: (leftMm: number, rightMm: number) => void }) {
  const W = mmToPx(page.widthMm) * scale;
  const pxPerMm = mmToPx(1) * scale;
  const [drag, setDrag] = useState<{ side: "l" | "r"; mm: number } | null>(null);
  const l = drag?.side === "l" ? drag.mm : page.marginLeftMm;
  const r = drag?.side === "r" ? drag.mm : page.marginRightMm;
  const ref = useRef<HTMLDivElement>(null);
  const start = (side: "l" | "r") => (e: React.PointerEvent) => {
    if (readOnly) return;
    e.preventDefault();
    const rect = ref.current!.getBoundingClientRect();
    const move = (ev: PointerEvent) => {
      const x = (ev.clientX - rect.left) / pxPerMm;
      const mm = side === "l" ? x : page.widthMm - x;
      setDrag({ side, mm: Math.max(0, Math.min(page.widthMm / 2.5, Math.round(mm * 2) / 2)) });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setDrag((d) => {
        if (d) onChange(d.side === "l" ? d.mm : page.marginLeftMm, d.side === "r" ? d.mm : page.marginRightMm);
        return null;
      });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  // Marques cada 2,5 mm a partir del marge esquerre (0 al marge, com a Word)
  const ticks: React.ReactNode[] = [];
  const kMin = -Math.floor(l / 2.5), kMax = Math.floor((page.widthMm - l) / 2.5);
  for (let k = kMin; k <= kMax; k++) {
    const x = (l + k * 2.5) * pxPerMm;
    if (k % 4 === 0) {
      if (k !== 0) ticks.push(<span key={`n${k}`} className="absolute bottom-[3px] -translate-x-1/2 text-[9px] leading-none text-text-tertiary tabular-nums" style={{ left: x }}>{Math.abs(k / 4)}</span>);
    } else {
      ticks.push(<span key={k} className="absolute bottom-[3px] w-px bg-text-tertiary/60" style={{ left: x, height: k % 2 === 0 ? 7 : 3 }} />);
    }
  }
  return (
    <div className="sticky top-0 z-[5] bg-[#e9ebee]/95 backdrop-blur-sm py-4 hidden sm:block">
      <div ref={ref} className="relative mx-auto h-[20px] bg-[#d5d8dd] rounded-[2px] select-none" style={{ width: W }}>
        <div className="absolute top-0 bottom-0 bg-white" style={{ left: l * pxPerMm, right: r * pxPerMm }} />
        {ticks}
        {(["l", "r"] as const).map((side) => (
          <div key={side} role="slider" aria-label={side === "l" ? "Marge esquerre" : "Marge dret"} aria-valuenow={round((side === "l" ? l : r) / 10, 2)}
            title={`${side === "l" ? "Marge esquerre" : "Marge dret"}: ${round((side === "l" ? l : r) / 10, 2)} cm`}
            onPointerDown={start(side)}
            className={`absolute top-0 bottom-0 w-[9px] -translate-x-1/2 ${readOnly ? "" : "cursor-ew-resize"} group`}
            style={{ left: side === "l" ? l * pxPerMm : W - r * pxPerMm }}>
            <span className="absolute left-1/2 -translate-x-1/2 bottom-0 w-0 h-0 border-x-[5px] border-x-transparent border-b-[7px] border-b-[color:var(--office-accent)] opacity-80 group-hover:opacity-100" />
          </div>
        ))}
      </div>
    </div>
  );
}

