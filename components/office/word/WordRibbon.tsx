"use client";

/** Pestanyes de la cinta d'opcions de l'editor de documents (Word). */

import type { ReactNode } from "react";
import type { Editor } from "@tiptap/react";
import {
  Bold, Italic, Underline, Strikethrough, Subscript, Superscript, Baseline, Highlighter, Eraser, CaseSensitive,
  AArrowUp, AArrowDown, List, ListOrdered, ListChecks, IndentDecrease, IndentIncrease, AlignLeft, AlignCenter,
  AlignRight, AlignJustify, Pilcrow, Search, Replace, TextSelect, Scissors, Copy, ClipboardPaste, Paintbrush,
  Undo2, Redo2, FilePlus2, Table2, Image as ImageIcon, Link2, Minus, Code2, Quote, CalendarClock, Omega, Smile,
  PanelTop, PanelBottom, Hash, ListTree, StickyNote, Palette, Droplets, Square, FileText, RectangleHorizontal,
  RectangleVertical, Ruler, PanelLeft, BookOpen, Focus, Maximize, ZoomIn, ZoomOut, MoveHorizontal, SpellCheck,
  Languages, BarChart3, Columns3, Rows3, Trash2, Merge, Split, ArrowUpToLine, ArrowDownToLine, ArrowLeftToLine,
  ArrowRightToLine, PaintBucket, Grid3x3, AlignVerticalJustifyStart, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd,
  Maximize2, Type, WrapText, ImageOff, Monitor, LayoutTemplate, Sparkles, Upload, FileUp, ScanText,
  ChevronsLeftRightEllipsis, Heading,
} from "lucide-react";
import {
  RGroup, RStack, RRow, RBtn, RDropdown, MenuItem, MenuSep, MenuLabel, RCombo, ColorButton, ColorPalette,
  FONT_FAMILIES, FONT_SIZES, type RibbonTab,
} from "@/components/office/common/ribbon";
import type { DocStyles, PageSetup, StyleKey, TextStyleDef } from "@/lib/office/docx/types";
import { MARGIN_PRESETS, PAGE_SIZES } from "@/lib/office/docx/types";
import { THEMES, applyTheme } from "@/lib/office/docx/styles";
import { cssFontFamily, cssLengthToPt, round } from "@/lib/office/docx/units";
import { SelectorIdiomaOrtografia } from "@/components/office/common/ortografia/OrtografiaUI";
import { IDIOMES_ORTOGRAFIA, type IdiomaOrtografia } from "@/lib/office/ortografia-core";
import { TableGridPicker, SymbolPicker, EmojiPicker, StyleGallery } from "./pickers";

export type DialogKind =
  | "page" | "link" | "table" | "imageUrl" | "imageSize" | "imageAlt" | "stats" | "props" | "shortcuts"
  | "watermark" | "datetime" | "footnote";

export type CaseMode = "sentence" | "lower" | "upper" | "title" | "toggle";

export interface WordCtx {
  editor: Editor;
  main: Editor;
  readOnly: boolean;
  page: PageSetup;
  setPage: (p: PageSetup) => void;
  styles: DocStyles;
  setStyles: (s: DocStyles) => void;
  resolved: Record<StyleKey, TextStyleDef>;
  activeStyle: StyleKey | null;
  applyStyle: (k: StyleKey) => void;
  pageColor?: string;
  setPageColor: (c?: string) => void;
  watermark?: string;
  pageBorder?: string;
  setPageBorder: (c?: string) => void;
  layout: "print" | "web";
  setLayout: (l: "print" | "web") => void;
  showRuler: boolean; setShowRuler: (v: boolean) => void;
  showNav: boolean; setShowNav: (v: boolean) => void;
  showMarks: boolean; toggleMarks: () => void;
  focusMode: boolean; setFocusMode: (v: boolean) => void;
  reading: boolean; setReading: (v: boolean) => void;
  toggleFullscreen: () => void;
  zoom: number; setZoom: (z: number) => void; fitWidth: () => void;
  painterActive: boolean; startPainter: (sticky: boolean) => void;
  openDialog: (d: DialogKind) => void;
  pickImage: () => void;
  replaceImage: () => void;
  insertToc: () => void;
  editHeader: () => void;
  editFooter: () => void;
  insertPageNumber: (where: "header" | "footer" | "here", align: "left" | "center" | "right", withTotal: boolean) => void;
  openSearch: (m: "find" | "replace") => void;
  spellcheck: () => void;
  spellActive: boolean; setSpellActive: (v: boolean) => void;
  spellLang: IdiomaOrtografia; setSpellLang: (v: IdiomaOrtografia) => void;
  changeCase: (m: CaseMode) => void;
  fontSizeStep: (dir: 1 | -1) => void;
  clipboard: (op: "cut" | "copy" | "paste" | "pasteText") => void;
  tablePreset: (preset: TablePreset) => void;
  distributeColumns: () => void;
  imageResize: (fraction: number | null) => void;
}

export interface TablePreset { id: string; label: string; header?: string; band?: string; borders?: "none" | "horizontal" | null; first?: string }

export const TABLE_PRESETS: TablePreset[] = [
  { id: "grid", label: "Graella", borders: null },
  { id: "plain", label: "Sense vores", borders: "none" },
  { id: "lines", label: "Línies horitzontals", borders: "horizontal", header: "#F2F2F2" },
  { id: "blue", label: "Blau", header: "#BDD7EE", band: "#DEEAF6", borders: null },
  { id: "green", label: "Verd", header: "#C5E0B3", band: "#E2EFD9", borders: null },
  { id: "orange", label: "Taronja", header: "#F7CAAC", band: "#FBE4D5", borders: null },
  { id: "gray", label: "Gris", header: "#D9D9D9", band: "#F2F2F2", borders: "horizontal" },
  { id: "gold", label: "Daurat", header: "#FFE599", band: "#FFF2CC", borders: null },
];

const I = 16;
const LINE_HEIGHTS = ["1", "1.15", "1.5", "2", "2.5", "3"];

function FontOption({ f }: { f: string }) {
  return <span style={{ fontFamily: cssFontFamily(f) }} className="text-[13.5px]">{f}</span>;
}

function currentFont(ed: Editor, resolved: Record<StyleKey, TextStyleDef>): string {
  const ff = ed.getAttributes("textStyle").fontFamily as string | undefined;
  if (ff) return ff.split(",")[0].replace(/["']/g, "").trim();
  return resolved.normal.fontFamily ?? "Calibri";
}

function currentSize(ed: Editor, resolved: Record<StyleKey, TextStyleDef>): string {
  const fs = ed.getAttributes("textStyle").fontSize as string | undefined;
  if (fs) { const pt = cssLengthToPt(fs); if (pt) return String(round(pt, 1)); }
  for (let l = 1; l <= 6; l++) if (ed.isActive("heading", { level: l })) return String(resolved[`h${l}` as StyleKey].fontSizePt ?? 11);
  if (ed.isActive("paragraph", { styleName: "Title" })) return String(resolved.title.fontSizePt ?? 28);
  return String(resolved.normal.fontSizePt ?? 11);
}

function NumField({ label, value, onCommit, suffix, step = 0.1, disabled }: { label: string; value: number; onCommit: (v: number) => void; suffix: string; step?: number; disabled?: boolean }) {
  return (
    <label className="flex items-center gap-4 text-[11.5px] text-text-secondary">
      <span className="w-[54px] truncate">{label}</span>
      <input
        type="number"
        step={step}
        disabled={disabled}
        defaultValue={value}
        key={value}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onCommit(parseFloat((e.target as HTMLInputElement).value) || 0); } }}
        onBlur={(e) => { const v = parseFloat(e.target.value) || 0; if (v !== value) onCommit(v); }}
        className="w-[58px] h-[24px] px-4 rounded-[5px] border border-border bg-surface text-[12px] text-text-primary outline-none focus:border-[color:var(--office-accent)]"
      />
      <span className="w-[16px]">{suffix}</span>
    </label>
  );
}

function SplitList({ active, onToggle, icon, title, children }: { active: boolean; onToggle: () => void; icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center">
      <RBtn title={title} icon={icon} active={active} onClick={onToggle} />
      <RDropdown title={`${title}: estils`} trigger={null} className="!px-2 !w-[14px]">{children}</RDropdown>
    </span>
  );
}

export function buildTabs(c: WordCtx, contextual: { table: boolean; image: boolean }): RibbonTab[] {
  const ed = c.editor;
  const ch = () => ed.chain().focus();
  const ro = c.readOnly;
  const isMain = ed === c.main;
  const pAttrs = (ed.isActive("heading") ? ed.getAttributes("heading") : ed.getAttributes("paragraph")) as Record<string, string | null>;
  const ptOf = (v: string | null | undefined) => cssLengthToPt(v ?? null) ?? 0;

  const home: RibbonTab = {
    id: "inici", label: "Inici", content: (
      <>
        <RGroup label="Desfer">
          <RStack>
            <RBtn title="Desfer" shortcut="Ctrl+Z" icon={<Undo2 size={I} />} disabled={ro || !ed.can().undo()} onClick={() => ch().undo().run()} />
            <RBtn title="Refer" shortcut="Ctrl+Y" icon={<Redo2 size={I} />} disabled={ro || !ed.can().redo()} onClick={() => ch().redo().run()} />
          </RStack>
        </RGroup>
        <RGroup label="Portapapers">
          <RDropdown large title="Enganxar" disabled={ro} trigger={<><ClipboardPaste size={22} /><span>Enganxar</span></>}>
            <MenuItem icon={<ClipboardPaste size={14} />} label="Enganxar" shortcut="Ctrl+V" onSelect={() => c.clipboard("paste")} />
            <MenuItem icon={<Type size={14} />} label="Enganxar com a text pla" shortcut="Ctrl+Maj+V" onSelect={() => c.clipboard("pasteText")} />
          </RDropdown>
          <RStack>
            <RBtn title="Retallar" shortcut="Ctrl+X" icon={<Scissors size={I} />} disabled={ro} onClick={() => c.clipboard("cut")} />
            <RBtn title="Copiar" shortcut="Ctrl+C" icon={<Copy size={I} />} onClick={() => c.clipboard("copy")} />
            <span className="inline-flex">
              <RBtn title="Copiar format (clica i selecciona el text de destí)" icon={<Paintbrush size={I} />} active={c.painterActive} disabled={ro} onClick={() => c.startPainter(false)} />
              <RDropdown title="Copiar format: opcions" trigger={null} className="!px-2 !w-[14px]" disabled={ro}>
                <MenuItem label="Copiar format (un cop)" onSelect={() => c.startPainter(false)} />
                <MenuItem label="Copiar format (mantenir actiu)" hint="Aplica el format a diverses seleccions. Esc per acabar." onSelect={() => c.startPainter(true)} />
              </RDropdown>
            </span>
          </RStack>
        </RGroup>
        <RGroup label="Tipus de lletra">
          <RStack>
            <RRow>
              <RCombo disabled={ro} title="Tipus de lletra" width={146} value={currentFont(ed, c.resolved)} options={FONT_FAMILIES} renderOption={(f) => <FontOption f={f} />}
                onCommit={(v) => ch().setFontFamily(v.includes(" ") ? `"${v}"` : v).run()} />
              <RCombo disabled={ro} title="Mida de la lletra" width={58} inputMode="decimal" value={currentSize(ed, c.resolved)} options={FONT_SIZES}
                onCommit={(v) => { const n = parseFloat(v.replace(",", ".")); if (n > 0 && n < 1000) ch().setFontSize(`${n}pt`).run(); }} />
              <RBtn title="Augmentar la mida" shortcut="Ctrl+Maj+>" icon={<AArrowUp size={I} />} disabled={ro} onClick={() => c.fontSizeStep(1)} />
              <RBtn title="Reduir la mida" shortcut="Ctrl+Maj+<" icon={<AArrowDown size={I} />} disabled={ro} onClick={() => c.fontSizeStep(-1)} />
              <RDropdown title="Majúscules i minúscules" trigger={<CaseSensitive size={I} />} disabled={ro}>
                <MenuItem label="Tipus frase." onSelect={() => c.changeCase("sentence")} />
                <MenuItem label="minúscules" onSelect={() => c.changeCase("lower")} />
                <MenuItem label="MAJÚSCULES" onSelect={() => c.changeCase("upper")} />
                <MenuItem label="Cada Paraula En Majúscula" onSelect={() => c.changeCase("title")} />
                <MenuItem label="iNVERTIR mAJÚSCULES" onSelect={() => c.changeCase("toggle")} />
                <MenuSep />
                <MenuItem label="Versaletes" checked={ed.getAttributes("textStyle").fontVariant === "small-caps"}
                  onSelect={() => ch().setMark("textStyle", { fontVariant: ed.getAttributes("textStyle").fontVariant ? null : "small-caps" }).removeEmptyTextStyle().run()} />
              </RDropdown>
              <RBtn title="Esborrar tot el format" icon={<Eraser size={I} />} disabled={ro} onClick={() => ch().unsetAllMarks().setParagraphFormat({ indentLeft: null, indentRight: null, textIndent: null, spaceBefore: null, spaceAfter: null, lineHeight: null, backgroundColor: null }).unsetTextAlign().run()} />
            </RRow>
            <RRow>
              <RBtn title="Negreta" shortcut="Ctrl+B" icon={<Bold size={I} />} active={ed.isActive("bold")} disabled={ro} onClick={() => ch().toggleBold().run()} />
              <RBtn title="Cursiva" shortcut="Ctrl+I" icon={<Italic size={I} />} active={ed.isActive("italic")} disabled={ro} onClick={() => ch().toggleItalic().run()} />
              <RBtn title="Subratllat" shortcut="Ctrl+U" icon={<Underline size={I} />} active={ed.isActive("underline")} disabled={ro} onClick={() => ch().toggleUnderline().run()} />
              <RBtn title="Ratllat" shortcut="Ctrl+Maj+S" icon={<Strikethrough size={I} />} active={ed.isActive("strike")} disabled={ro} onClick={() => ch().toggleStrike().run()} />
              <RBtn title="Subíndex" shortcut="Ctrl+," icon={<Subscript size={I} />} active={ed.isActive("subscript")} disabled={ro} onClick={() => ch().toggleSubscript().run()} />
              <RBtn title="Superíndex" shortcut="Ctrl+." icon={<Superscript size={I} />} active={ed.isActive("superscript")} disabled={ro} onClick={() => ch().toggleSuperscript().run()} />
              <ColorButton icon={<Baseline size={I} />} title="Color del text" value={(ed.getAttributes("textStyle").color as string) ?? "#000000"}
                onPick={(hex) => ch().setColor(hex).run()} noneLabel="Automàtic" onNone={() => ch().unsetColor().run()} />
              <ColorButton icon={<Highlighter size={I} />} title="Color de ressaltat" value={(ed.getAttributes("highlight").color as string) ?? "#FFFF00"}
                onPick={(hex) => ch().setHighlight({ color: hex }).run()} noneLabel="Sense ressaltat" onNone={() => ch().unsetHighlight().run()} />
            </RRow>
          </RStack>
        </RGroup>
        <RGroup label="Paràgraf">
          <RStack>
            <RRow>
              <SplitList title="Vinyetes" icon={<List size={I} />} active={ed.isActive("bulletList")} onToggle={() => ch().toggleBulletList().run()}>
                <MenuLabel>Estil de vinyeta</MenuLabel>
                {[["disc", "● Rodona"], ["circle", "○ Cercle"], ["square", "■ Quadrat"]].map(([v, l]) => (
                  <MenuItem key={v} label={l} checked={ed.getAttributes("bulletList").listStyleType === v}
                    onSelect={() => { if (!ed.isActive("bulletList")) ch().toggleBulletList().run(); ed.chain().focus().updateAttributes("bulletList", { listStyleType: v === "disc" ? null : v }).run(); }} />
                ))}
              </SplitList>
              <SplitList title="Numeració" icon={<ListOrdered size={I} />} active={ed.isActive("orderedList")} onToggle={() => ch().toggleOrderedList().run()}>
                <MenuLabel>Format de numeració</MenuLabel>
                {[["decimal", "1. 2. 3."], ["lower-alpha", "a. b. c."], ["upper-alpha", "A. B. C."], ["lower-roman", "i. ii. iii."], ["upper-roman", "I. II. III."], ["decimal-leading-zero", "01. 02. 03."]].map(([v, l]) => (
                  <MenuItem key={v} label={l} checked={(ed.getAttributes("orderedList").listStyleType ?? "decimal") === v && ed.isActive("orderedList")}
                    onSelect={() => { if (!ed.isActive("orderedList")) ch().toggleOrderedList().run(); ed.chain().focus().updateAttributes("orderedList", { listStyleType: v === "decimal" ? null : v }).run(); }} />
                ))}
                <MenuSep />
                <MenuItem label="Començar a…" onSelect={() => {
                  const v = window.prompt("Començar la numeració a:", String(ed.getAttributes("orderedList").start ?? 1));
                  const n = v ? parseInt(v, 10) : NaN;
                  if (n > 0) ed.chain().focus().updateAttributes("orderedList", { start: n }).run();
                }} />
              </SplitList>
              <RBtn title="Llista de tasques" shortcut="Ctrl+Maj+9" icon={<ListChecks size={I} />} active={ed.isActive("taskList")} disabled={ro || !isMain} onClick={() => ch().toggleTaskList().run()} />
              <RBtn title="Reduir el sagnat" shortcut="Maj+Tab" icon={<IndentDecrease size={I} />} disabled={ro} onClick={() => {
                if (ed.isActive("listItem")) ch().liftListItem("listItem").run();
                else if (ed.isActive("taskItem")) ch().liftListItem("taskItem").run();
                else ch().changeIndent(-36).run();
              }} />
              <RBtn title="Augmentar el sagnat" shortcut="Tab" icon={<IndentIncrease size={I} />} disabled={ro} onClick={() => {
                if (ed.isActive("listItem")) ch().sinkListItem("listItem").run();
                else if (ed.isActive("taskItem")) ch().sinkListItem("taskItem").run();
                else ch().changeIndent(36).run();
              }} />
              <RBtn title="Mostrar marques de format" icon={<Pilcrow size={I} />} active={c.showMarks} onClick={c.toggleMarks} />
            </RRow>
            <RRow>
              <RBtn title="Alinear a l'esquerra" shortcut="Ctrl+Maj+L" icon={<AlignLeft size={I} />} active={ed.isActive({ textAlign: "left" })} disabled={ro} onClick={() => ch().setTextAlign("left").run()} />
              <RBtn title="Centrar" shortcut="Ctrl+Maj+E" icon={<AlignCenter size={I} />} active={ed.isActive({ textAlign: "center" })} disabled={ro} onClick={() => ch().setTextAlign("center").run()} />
              <RBtn title="Alinear a la dreta" shortcut="Ctrl+Maj+R" icon={<AlignRight size={I} />} active={ed.isActive({ textAlign: "right" })} disabled={ro} onClick={() => ch().setTextAlign("right").run()} />
              <RBtn title="Justificar" shortcut="Ctrl+Maj+J" icon={<AlignJustify size={I} />} active={ed.isActive({ textAlign: "justify" })} disabled={ro} onClick={() => ch().setTextAlign("justify").run()} />
              <RDropdown title="Interlineat i espai entre paràgrafs" trigger={<WrapText size={I} />} disabled={ro}>
                <MenuLabel>Interlineat</MenuLabel>
                {LINE_HEIGHTS.map((v) => (
                  <MenuItem key={v} label={v.replace(".", ",")} checked={(pAttrs.lineHeight ?? "") === v} onSelect={() => ch().setParagraphFormat({ lineHeight: v }).run()} />
                ))}
                <MenuItem label="Per defecte de l'estil" onSelect={() => ch().setParagraphFormat({ lineHeight: null }).run()} />
                <MenuSep />
                <MenuItem label={ptOf(pAttrs.spaceBefore) > 0 ? "Treure l'espai abans del paràgraf" : "Afegir espai abans del paràgraf"}
                  onSelect={() => ch().setParagraphFormat({ spaceBefore: ptOf(pAttrs.spaceBefore) > 0 ? "0pt" : "12pt" }).run()} />
                <MenuItem label={pAttrs.spaceAfter === "0pt" ? "Afegir espai després del paràgraf" : "Treure l'espai després del paràgraf"}
                  onSelect={() => ch().setParagraphFormat({ spaceAfter: pAttrs.spaceAfter === "0pt" ? null : "0pt" }).run()} />
              </RDropdown>
              <ColorButton icon={<PaintBucket size={I} />} title="Ombrejat del paràgraf" value={pAttrs.backgroundColor ?? null}
                onPick={(hex) => ch().setParagraphFormat({ backgroundColor: hex }).run()} noneLabel="Sense ombrejat" onNone={() => ch().setParagraphFormat({ backgroundColor: null }).run()} />
            </RRow>
          </RStack>
        </RGroup>
        <RGroup label="Estils">
          <div className="hidden md:block"><StyleGallery compact styles={c.resolved} active={c.activeStyle} onApply={c.applyStyle} /></div>
          <RDropdown title="Tots els estils" trigger={<><Heading size={18} /><span className="md:hidden text-[11px]">Estils</span></>} disabled={ro} width={380}>
            <StyleGallery styles={c.resolved} active={c.activeStyle} onApply={c.applyStyle} />
          </RDropdown>
        </RGroup>
        <RGroup label="Edició">
          <RStack>
            <RBtn title="Cercar" shortcut="Ctrl+F" label="Cercar" icon={<Search size={14} />} onClick={() => c.openSearch("find")} />
            <RBtn title="Reemplaçar" shortcut="Ctrl+H" label="Reemplaçar" icon={<Replace size={14} />} disabled={ro} onClick={() => c.openSearch("replace")} />
            <RBtn title="Seleccionar tot" shortcut="Ctrl+A" label="Seleccionar" icon={<TextSelect size={14} />} onClick={() => ch().selectAll().run()} />
          </RStack>
        </RGroup>
      </>
    ),
  };

  const insert: RibbonTab = {
    id: "inserir", label: "Inserir", content: (
      <>
        <RGroup label="Pàgines">
          <RBtn large title="Salt de pàgina" shortcut="Ctrl+Intro" label="Salt de pàgina" icon={<FilePlus2 size={22} />} disabled={ro || !isMain} onClick={() => ch().setPageBreak().run()} />
          <RBtn large title="Pàgina en blanc" label="Pàgina en blanc" icon={<FileText size={22} />} disabled={ro || !isMain} onClick={() => ch().setPageBreak().setPageBreak().run()} />
        </RGroup>
        <RGroup label="Taules">
          <RDropdown large title="Taula" disabled={ro} trigger={<><Table2 size={22} /><span>Taula</span></>}>
            <TableGridPicker onPick={(r, co) => ed.chain().focus().insertTable({ rows: r, cols: co, withHeaderRow: r > 1 }).run()} onMore={() => c.openDialog("table")} />
          </RDropdown>
        </RGroup>
        <RGroup label="Il·lustracions">
          <RDropdown large title="Imatge" disabled={ro} trigger={<><ImageIcon size={22} /><span>Imatge</span></>}>
            <MenuItem icon={<Upload size={14} />} label="Des d'aquest dispositiu…" onSelect={c.pickImage} />
            <MenuItem icon={<Link2 size={14} />} label="Des d'una adreça web…" onSelect={() => c.openDialog("imageUrl")} />
          </RDropdown>
        </RGroup>
        <RGroup label="Enllaços">
          <RBtn large title="Enllaç" shortcut="Ctrl+K" label="Enllaç" icon={<Link2 size={22} />} disabled={ro} onClick={() => c.openDialog("link")} />
        </RGroup>
        <RGroup label="Capçalera i peu">
          <RStack>
            <RBtn title="Editar la capçalera" label="Capçalera" icon={<PanelTop size={14} />} disabled={ro} onClick={c.editHeader} />
            <RBtn title="Editar el peu de pàgina" label="Peu de pàgina" icon={<PanelBottom size={14} />} disabled={ro} onClick={c.editFooter} />
            <RDropdown title="Número de pàgina" disabled={ro} trigger={<><Hash size={14} /><span>Número de pàgina</span></>} width={250}>
              <MenuLabel>Al peu de pàgina</MenuLabel>
              <MenuItem label="Esquerra" onSelect={() => c.insertPageNumber("footer", "left", false)} />
              <MenuItem label="Centre" onSelect={() => c.insertPageNumber("footer", "center", false)} />
              <MenuItem label="Dreta" onSelect={() => c.insertPageNumber("footer", "right", false)} />
              <MenuItem label="Centre: «Pàgina X de Y»" onSelect={() => c.insertPageNumber("footer", "center", true)} />
              <MenuLabel>A la capçalera</MenuLabel>
              <MenuItem label="Dreta" onSelect={() => c.insertPageNumber("header", "right", false)} />
              <MenuItem label="Dreta: «Pàgina X de Y»" onSelect={() => c.insertPageNumber("header", "right", true)} />
              <MenuSep />
              <MenuItem label="A la posició actual" onSelect={() => c.insertPageNumber("here", "left", false)} />
            </RDropdown>
          </RStack>
        </RGroup>
        <RGroup label="Text">
          <RStack>
            <RBtn title="Data i hora" label="Data i hora" icon={<CalendarClock size={14} />} disabled={ro} onClick={() => c.openDialog("datetime")} />
            <RBtn title="Línia horitzontal" label="Línia" icon={<Minus size={14} />} disabled={ro || !isMain} onClick={() => ch().setHorizontalRule().run()} />
            <RBtn title="Nota al peu" label="Nota al peu" icon={<StickyNote size={14} />} disabled={ro || !isMain} onClick={() => c.openDialog("footnote")} />
          </RStack>
          <RStack>
            <RBtn title="Bloc de codi" label="Codi" icon={<Code2 size={14} />} active={ed.isActive("codeBlock")} disabled={ro || !isMain} onClick={() => ch().toggleCodeBlock().run()} />
            <RBtn title="Cita" label="Cita" icon={<Quote size={14} />} active={ed.isActive("blockquote")} disabled={ro || !isMain} onClick={() => ch().toggleBlockquote().run()} />
            <RBtn title="Taula de continguts (inserir o actualitzar)" label="Índex" icon={<ListTree size={14} />} disabled={ro || !isMain} onClick={c.insertToc} />
          </RStack>
        </RGroup>
        <RGroup label="Símbols">
          <RDropdown large title="Símbol" disabled={ro} trigger={<><Omega size={22} /><span>Símbol</span></>}>
            <SymbolPicker onPick={(s) => ed.chain().focus().insertContent(s).run()} />
          </RDropdown>
          <RDropdown large title="Emoji" disabled={ro} trigger={<><Smile size={22} /><span>Emoji</span></>}>
            <EmojiPicker onPick={(s) => ed.chain().focus().insertContent(s).run()} />
          </RDropdown>
        </RGroup>
      </>
    ),
  };

  const sizeLabel = PAGE_SIZES.find((s) => Math.abs(s.widthMm - Math.min(c.page.widthMm, c.page.heightMm)) < 1 && Math.abs(s.heightMm - Math.max(c.page.widthMm, c.page.heightMm)) < 1)?.label ?? "Personalitzada";
  const setSize = (w: number, h: number) => c.setPage(c.page.orientation === "landscape" ? { ...c.page, widthMm: h, heightMm: w } : { ...c.page, widthMm: w, heightMm: h });
  const setOrientation = (o: PageSetup["orientation"]) => {
    const w = Math.min(c.page.widthMm, c.page.heightMm), h = Math.max(c.page.widthMm, c.page.heightMm);
    c.setPage(o === "landscape" ? { ...c.page, orientation: o, widthMm: h, heightMm: w } : { ...c.page, orientation: o, widthMm: w, heightMm: h });
  };

  const design: RibbonTab = {
    id: "disseny", label: "Disseny", content: (
      <>
        <RGroup label="Format del document">
          <RDropdown large title="Temes" disabled={ro} trigger={<><Sparkles size={22} /><span>Temes</span></>} width={300}>
            <MenuLabel>Temes del document</MenuLabel>
            <div className="grid grid-cols-2 gap-6 px-8 pb-6">
              {THEMES.map((t) => (
                <button key={t.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => c.setStyles(applyTheme(c.styles, t))}
                  className="text-left rounded-[6px] border border-border hover:border-[color:var(--office-accent)] px-8 py-6 bg-white">
                  <span className="block text-[15px] font-bold truncate" style={{ fontFamily: cssFontFamily(t.headingFont), color: t.headingColor }}>Títol</span>
                  <span className="block text-[11px] truncate text-gray-600" style={{ fontFamily: cssFontFamily(t.bodyFont) }}>Text del document</span>
                  <span className="block text-[10px] text-text-tertiary mt-2">{t.label}</span>
                </button>
              ))}
            </div>
          </RDropdown>
          <RStack>
            <RRow>
              <span className="text-[11px] text-text-secondary w-[44px]">Text</span>
              <RCombo disabled={ro} title="Tipus de lletra del document" width={132} value={c.resolved.normal.fontFamily ?? "Calibri"} options={FONT_FAMILIES} renderOption={(f) => <FontOption f={f} />}
                onCommit={(v) => c.setStyles({ ...c.styles, normal: { ...(c.styles.normal ?? {}), fontFamily: v } })} />
              <RCombo disabled={ro} title="Mida del text del document" width={56} value={String(c.resolved.normal.fontSizePt ?? 11)} options={FONT_SIZES}
                onCommit={(v) => { const n = parseFloat(v); if (n > 0) c.setStyles({ ...c.styles, normal: { ...(c.styles.normal ?? {}), fontSizePt: n } }); }} />
            </RRow>
            <RRow>
              <span className="text-[11px] text-text-secondary w-[44px]">Títols</span>
              <RCombo disabled={ro} title="Tipus de lletra dels títols" width={132} value={c.resolved.h1.fontFamily ?? "Calibri Light"} options={FONT_FAMILIES} renderOption={(f) => <FontOption f={f} />}
                onCommit={(v) => {
                  const s: DocStyles = { ...c.styles };
                  for (const k of ["title", "h1", "h2", "h3", "h4", "h5", "h6"] as StyleKey[]) s[k] = { ...(s[k] ?? {}), fontFamily: v };
                  c.setStyles(s);
                }} />
              <ColorButton icon={<Palette size={I} />} title="Color dels títols" value={c.resolved.h1.color}
                onPick={(hex) => {
                  const s: DocStyles = { ...c.styles };
                  for (const k of ["h1", "h2", "h3", "h4", "h5", "h6"] as StyleKey[]) s[k] = { ...(s[k] ?? {}), color: hex };
                  c.setStyles(s);
                }} />
            </RRow>
          </RStack>
          <RStack>
            <RDropdown title="Interlineat del document" disabled={ro} trigger={<><WrapText size={14} /><span>Interlineat</span></>}>
              {LINE_HEIGHTS.map((v) => (
                <MenuItem key={v} label={v.replace(".", ",")} checked={String(c.resolved.normal.lineHeight) === v}
                  onSelect={() => c.setStyles({ ...c.styles, normal: { ...(c.styles.normal ?? {}), lineHeight: parseFloat(v) } })} />
              ))}
            </RDropdown>
            <RDropdown title="Espai entre paràgrafs" disabled={ro} trigger={<><Rows3 size={14} /><span>Espaiat</span></>}>
              {[["Cap", 0, 0], ["Compacte", 0, 4], ["Normal", 0, 8], ["Ampli", 6, 12], ["Doble", 12, 18]].map(([l, b, a]) => (
                <MenuItem key={String(l)} label={String(l)} hint={`Abans ${b} pt · Després ${a} pt`} checked={c.resolved.normal.spaceAfterPt === a}
                  onSelect={() => c.setStyles({ ...c.styles, normal: { ...(c.styles.normal ?? {}), spaceBeforePt: Number(b), spaceAfterPt: Number(a) } })} />
              ))}
            </RDropdown>
            <RBtn title="Restablir els estils per defecte" label="Restablir" icon={<Eraser size={14} />} disabled={ro} onClick={() => c.setStyles({})} />
          </RStack>
        </RGroup>
        <RGroup label="Fons de pàgina">
          <ColorButton large icon={<><PaintBucket size={20} /><span className="text-[11px] mt-2">Color</span></>} title="Color de pàgina" value={c.pageColor ?? null}
            onPick={(hex) => c.setPageColor(hex === "#FFFFFF" ? undefined : hex)} noneLabel="Sense color" onNone={() => c.setPageColor(undefined)} />
          <RBtn large title="Filigrana" label="Filigrana" icon={<Droplets size={22} />} active={!!c.watermark} disabled={ro} onClick={() => c.openDialog("watermark")} />
          <RDropdown large title="Vores de pàgina" disabled={ro} trigger={<><Square size={22} /><span>Vores</span></>} width={240}>
            <MenuItem label="Sense vora" checked={!c.pageBorder} onSelect={() => c.setPageBorder(undefined)} />
            <MenuSep />
            <MenuLabel>Vora senzilla</MenuLabel>
            <ColorPalette value={c.pageBorder} onPick={(hex) => c.setPageBorder(hex)} />
          </RDropdown>
        </RGroup>
      </>
    ),
  };

  const layoutTab: RibbonTab = {
    id: "format", label: "Format", content: (
      <>
        <RGroup label="Configurar pàgina">
          <RDropdown large title="Marges" disabled={ro} trigger={<><LayoutTemplate size={22} /><span>Marges</span></>} width={250}>
            {MARGIN_PRESETS.map((m) => (
              <MenuItem key={m.id} label={m.label} hint={`Sup. ${round(m.top / 10, 2)} · Inf. ${round(m.bottom / 10, 2)} · Esq. ${round(m.left / 10, 2)} · Dre. ${round(m.right / 10, 2)} cm`}
                checked={Math.abs(c.page.marginLeftMm - m.left) < 0.2 && Math.abs(c.page.marginTopMm - m.top) < 0.2 && Math.abs(c.page.marginRightMm - m.right) < 0.2}
                onSelect={() => c.setPage({ ...c.page, marginTopMm: m.top, marginBottomMm: m.bottom, marginLeftMm: m.left, marginRightMm: m.right })} />
            ))}
            <MenuSep />
            <MenuItem label="Marges personalitzats…" onSelect={() => c.openDialog("page")} />
          </RDropdown>
          <RDropdown large title="Orientació" disabled={ro} trigger={<>{c.page.orientation === "landscape" ? <RectangleHorizontal size={22} /> : <RectangleVertical size={22} />}<span>Orientació</span></>}>
            <MenuItem icon={<RectangleVertical size={14} />} label="Vertical" checked={c.page.orientation === "portrait"} onSelect={() => setOrientation("portrait")} />
            <MenuItem icon={<RectangleHorizontal size={14} />} label="Horitzontal" checked={c.page.orientation === "landscape"} onSelect={() => setOrientation("landscape")} />
          </RDropdown>
          <RDropdown large title="Mida" disabled={ro} trigger={<><FileText size={22} /><span>Mida</span></>} width={230}>
            {PAGE_SIZES.map((s) => (
              <MenuItem key={s.id} label={s.label} hint={`${round(s.widthMm / 10, 2)} × ${round(s.heightMm / 10, 2)} cm`} checked={sizeLabel === s.label} onSelect={() => setSize(s.widthMm, s.heightMm)} />
            ))}
            <MenuSep />
            <MenuItem label="Més mides de paper…" onSelect={() => c.openDialog("page")} />
          </RDropdown>
          <RBtn large title="Salt de pàgina" label="Salts" icon={<FilePlus2 size={22} />} disabled={ro || !isMain} onClick={() => ch().setPageBreak().run()} />
        </RGroup>
        <RGroup label="Sagnat (paràgraf)">
          <RStack>
            <NumField label="Esquerre" suffix="cm" disabled={ro} value={round(ptOf(pAttrs.indentLeft) / 28.3465, 2)} onCommit={(v) => ch().setParagraphFormat({ indentLeft: v ? `${round(v * 28.3465, 1)}pt` : null }).run()} />
            <NumField label="Dret" suffix="cm" disabled={ro} value={round(ptOf(pAttrs.indentRight) / 28.3465, 2)} onCommit={(v) => ch().setParagraphFormat({ indentRight: v ? `${round(v * 28.3465, 1)}pt` : null }).run()} />
            <NumField label="1a línia" suffix="cm" disabled={ro} value={round(ptOf(pAttrs.textIndent) / 28.3465, 2)} onCommit={(v) => ch().setParagraphFormat({ textIndent: v ? `${round(v * 28.3465, 1)}pt` : null }).run()} />
          </RStack>
        </RGroup>
        <RGroup label="Espaiat (paràgraf)">
          <RStack>
            <NumField label="Abans" suffix="pt" step={1} disabled={ro} value={round(ptOf(pAttrs.spaceBefore), 1)} onCommit={(v) => ch().setParagraphFormat({ spaceBefore: `${v}pt` }).run()} />
            <NumField label="Després" suffix="pt" step={1} disabled={ro} value={pAttrs.spaceAfter ? round(ptOf(pAttrs.spaceAfter), 1) : (c.resolved.normal.spaceAfterPt ?? 8)} onCommit={(v) => ch().setParagraphFormat({ spaceAfter: `${v}pt` }).run()} />
            <NumField label="Interlineat" suffix="×" step={0.05} disabled={ro} value={pAttrs.lineHeight && /^[\d.]+$/.test(pAttrs.lineHeight) ? parseFloat(pAttrs.lineHeight) : (c.resolved.normal.lineHeight ?? 1.15)} onCommit={(v) => ch().setParagraphFormat({ lineHeight: v > 0 ? String(v) : null }).run()} />
          </RStack>
        </RGroup>
        <RGroup label="Pàgina">
          <RBtn large title="Configurar pàgina" label="Configurar" icon={<FileText size={22} />} disabled={ro} onClick={() => c.openDialog("page")} />
        </RGroup>
      </>
    ),
  };

  const review: RibbonTab = {
    id: "revisar", label: "Revisar", content: (
      <>
        <RGroup label="Revisió">
          <RBtn large title="Ortografia i gramàtica" shortcut="F7" label="Ortografia" icon={<SpellCheck size={22} />} onClick={c.spellcheck} />
          <RStack>
            <RBtn title="Revisar l'ortografia mentre escric" label="Revisar mentre escric" icon={<ScanText size={14} />} active={c.spellActive} onClick={() => c.setSpellActive(!c.spellActive)} />
            <div className="flex items-center gap-4 h-[28px] px-4"><SelectorIdiomaOrtografia value={c.spellLang} onChange={c.setSpellLang} /></div>
          </RStack>
        </RGroup>
        <RGroup label="Recompte">
          <RBtn large title="Recompte de paraules" label="Recompte" icon={<BarChart3 size={22} />} onClick={() => c.openDialog("stats")} />
        </RGroup>
        <RGroup label="Idioma">
          <RDropdown large title="Idioma del document i de la revisió" trigger={<><Languages size={22} /><span>Idioma</span></>} width={220}>
            <MenuLabel>Idioma del document</MenuLabel>
            {IDIOMES_ORTOGRAFIA.map((i) => (
              <MenuItem key={i.value} label={i.label} checked={c.spellLang === i.value} onSelect={() => c.setSpellLang(i.value)} />
            ))}
          </RDropdown>
        </RGroup>
      </>
    ),
  };

  const view: RibbonTab = {
    id: "visualitza", label: "Visualitza", content: (
      <>
        <RGroup label="Visualitzacions">
          <RBtn large title="Disposició d'impressió" label="Impressió" icon={<FileText size={22} />} active={c.layout === "print" && !c.reading} onClick={() => { c.setReading(false); c.setLayout("print"); }} />
          <RBtn large title="Disposició web" label="Web" icon={<Monitor size={22} />} active={c.layout === "web" && !c.reading} onClick={() => { c.setReading(false); c.setLayout("web"); }} />
          <RBtn large title="Mode de lectura" label="Lectura" icon={<BookOpen size={22} />} active={c.reading} onClick={() => c.setReading(!c.reading)} />
          <RBtn large title="Mode de concentració" label="Concentració" icon={<Focus size={22} />} active={c.focusMode} onClick={() => c.setFocusMode(!c.focusMode)} />
        </RGroup>
        <RGroup label="Mostrar">
          <RStack>
            <RBtn title="Regle" label="Regle" icon={<Ruler size={14} />} active={c.showRuler} onClick={() => c.setShowRuler(!c.showRuler)} />
            <RBtn title="Panell de navegació" label="Navegació" icon={<PanelLeft size={14} />} active={c.showNav} onClick={() => c.setShowNav(!c.showNav)} />
            <RBtn title="Marques de format" label="Marques" icon={<Pilcrow size={14} />} active={c.showMarks} onClick={c.toggleMarks} />
          </RStack>
        </RGroup>
        <RGroup label="Zoom">
          <RBtn large title="Reduir" label="Reduir" icon={<ZoomOut size={22} />} onClick={() => c.setZoom(Math.max(25, Math.round(c.zoom - 10)))} />
          <RBtn large title="Restablir al 100%" label="100%" icon={<Type size={22} />} onClick={() => c.setZoom(100)} />
          <RBtn large title="Ampliar" label="Ampliar" icon={<ZoomIn size={22} />} onClick={() => c.setZoom(Math.min(400, Math.round(c.zoom + 10)))} />
          <RBtn large title="Amplada de pàgina" label="Amplada" icon={<MoveHorizontal size={22} />} onClick={c.fitWidth} />
        </RGroup>
        <RGroup label="Finestra">
          <RBtn large title="Pantalla completa" label="Pantalla completa" icon={<Maximize size={22} />} onClick={c.toggleFullscreen} />
        </RGroup>
      </>
    ),
  };

  const tabs = [home, insert, design, layoutTab, review, view];

  if (contextual.table) {
    const cellBg = (ed.getAttributes("tableCell").backgroundColor ?? ed.getAttributes("tableHeader").backgroundColor) as string | null;
    const va = (ed.getAttributes("tableCell").verticalAlign ?? ed.getAttributes("tableHeader").verticalAlign) as string | null;
    const borders = ed.getAttributes("table").borders as string | null;
    tabs.push({
      id: "taula", label: "Taula", contextual: true, content: (
        <>
          <RGroup label="Files i columnes">
            <RStack>
              <RBtn title="Inserir fila a sobre" label="Fila a sobre" icon={<ArrowUpToLine size={14} />} disabled={ro} onClick={() => ch().addRowBefore().run()} />
              <RBtn title="Inserir fila a sota" label="Fila a sota" icon={<ArrowDownToLine size={14} />} disabled={ro} onClick={() => ch().addRowAfter().run()} />
            </RStack>
            <RStack>
              <RBtn title="Inserir columna a l'esquerra" label="Columna esquerra" icon={<ArrowLeftToLine size={14} />} disabled={ro} onClick={() => ch().addColumnBefore().run()} />
              <RBtn title="Inserir columna a la dreta" label="Columna dreta" icon={<ArrowRightToLine size={14} />} disabled={ro} onClick={() => ch().addColumnAfter().run()} />
            </RStack>
            <RDropdown large title="Eliminar" disabled={ro} trigger={<><Trash2 size={22} /><span>Eliminar</span></>}>
              <MenuItem icon={<Rows3 size={14} />} label="Eliminar la fila" onSelect={() => ch().deleteRow().run()} />
              <MenuItem icon={<Columns3 size={14} />} label="Eliminar la columna" onSelect={() => ch().deleteColumn().run()} />
              <MenuSep />
              <MenuItem icon={<Trash2 size={14} />} danger label="Eliminar la taula" onSelect={() => ch().deleteTable().run()} />
            </RDropdown>
          </RGroup>
          <RGroup label="Combinar">
            <RStack>
              <RBtn title="Combinar cel·les" label="Combinar" icon={<Merge size={14} />} disabled={ro || !ed.can().mergeCells()} onClick={() => ch().mergeCells().run()} />
              <RBtn title="Dividir la cel·la" label="Dividir" icon={<Split size={14} />} disabled={ro || !ed.can().splitCell()} onClick={() => ch().splitCell().run()} />
            </RStack>
            <RStack>
              <RBtn title="Fila de capçalera" label="Fila de capçalera" icon={<PanelTop size={14} />} active={ed.isActive("tableHeader")} disabled={ro} onClick={() => ch().toggleHeaderRow().run()} />
              <RBtn title="Columna de capçalera" label="Columna de capçalera" icon={<PanelLeft size={14} />} disabled={ro} onClick={() => ch().toggleHeaderColumn().run()} />
            </RStack>
          </RGroup>
          <RGroup label="Estil">
            <RDropdown large title="Estils de taula" disabled={ro} trigger={<><Grid3x3 size={22} /><span>Estils</span></>} width={260}>
              <div className="grid grid-cols-2 gap-6 px-8 py-4">
                {TABLE_PRESETS.map((p) => (
                  <button key={p.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => c.tablePreset(p)}
                    className="rounded-[6px] border border-border hover:border-[color:var(--office-accent)] p-4 bg-white text-left">
                    <span className="grid grid-cols-3 gap-0 border border-gray-400/60 mb-3" style={p.borders === "none" ? { borderColor: "transparent" } : undefined}>
                      {Array.from({ length: 9 }).map((_, i) => (
                        <span key={i} className="h-[8px]" style={{
                          background: i < 3 ? p.header ?? "transparent" : (Math.floor(i / 3) % 2 === 0 ? p.band ?? "transparent" : "transparent"),
                          borderRight: p.borders ? undefined : "1px solid rgba(0,0,0,.25)", borderBottom: p.borders === "none" ? undefined : "1px solid rgba(0,0,0,.25)",
                        }} />
                      ))}
                    </span>
                    <span className="text-[11px] text-text-secondary">{p.label}</span>
                  </button>
                ))}
              </div>
            </RDropdown>
            <RStack>
              <ColorButton icon={<PaintBucket size={I} />} title="Color de fons de la cel·la" value={cellBg}
                onPick={(hex) => ch().setCellAttribute("backgroundColor", hex).run()} noneLabel="Sense color" onNone={() => ch().setCellAttribute("backgroundColor", null).run()} />
              <RDropdown title="Vores de la taula" disabled={ro} trigger={<Grid3x3 size={I} />}>
                <MenuItem label="Totes les vores" checked={!borders} onSelect={() => ch().updateAttributes("table", { borders: null }).run()} />
                <MenuItem label="Només horitzontals" checked={borders === "horizontal"} onSelect={() => ch().updateAttributes("table", { borders: "horizontal" }).run()} />
                <MenuItem label="Sense vores" checked={borders === "none"} onSelect={() => ch().updateAttributes("table", { borders: "none" }).run()} />
              </RDropdown>
            </RStack>
          </RGroup>
          <RGroup label="Alineació">
            <RRow>
              <RBtn title="Alinear a dalt" icon={<AlignVerticalJustifyStart size={I} />} active={!va} disabled={ro} onClick={() => ch().setCellAttribute("verticalAlign", null).run()} />
              <RBtn title="Centrar verticalment" icon={<AlignVerticalJustifyCenter size={I} />} active={va === "middle"} disabled={ro} onClick={() => ch().setCellAttribute("verticalAlign", "middle").run()} />
              <RBtn title="Alinear a baix" icon={<AlignVerticalJustifyEnd size={I} />} active={va === "bottom"} disabled={ro} onClick={() => ch().setCellAttribute("verticalAlign", "bottom").run()} />
            </RRow>
          </RGroup>
          <RGroup label="Mida">
            <RBtn large title="Distribuir les columnes uniformement" label="Distribuir" icon={<ChevronsLeftRightEllipsis size={22} />} disabled={ro} onClick={c.distributeColumns} />
          </RGroup>
        </>
      ),
    });
  }

  if (contextual.image) {
    const al = ed.getAttributes("image").align as string | null;
    const pAlign = ed.getAttributes("paragraph").textAlign as string | null;
    tabs.push({
      id: "imatge", label: "Imatge", contextual: true, content: (
        <>
          <RGroup label="Mida">
            <RBtn large title="Mida exacta" label="Mida" icon={<Maximize2 size={22} />} disabled={ro} onClick={() => c.openDialog("imageSize")} />
            <RStack>
              <RBtn title="25% de l'amplada" label="25%" disabled={ro} onClick={() => c.imageResize(0.25)} />
              <RBtn title="50% de l'amplada" label="50%" disabled={ro} onClick={() => c.imageResize(0.5)} />
              <RBtn title="Amplada completa" label="100%" disabled={ro} onClick={() => c.imageResize(1)} />
            </RStack>
            <RBtn large title="Mida original" label="Original" icon={<ImageIcon size={22} />} disabled={ro} onClick={() => c.imageResize(null)} />
          </RGroup>
          <RGroup label="Posició">
            <RStack>
              <RRow>
                <RBtn title="En línia, a l'esquerra" icon={<AlignLeft size={I} />} active={!al && (!pAlign || pAlign === "left")} disabled={ro} onClick={() => ch().updateAttributes("image", { align: null }).setTextAlign("left").run()} />
                <RBtn title="En línia, centrada" icon={<AlignCenter size={I} />} active={!al && pAlign === "center"} disabled={ro} onClick={() => ch().updateAttributes("image", { align: null }).setTextAlign("center").run()} />
                <RBtn title="En línia, a la dreta" icon={<AlignRight size={I} />} active={!al && pAlign === "right"} disabled={ro} onClick={() => ch().updateAttributes("image", { align: null }).setTextAlign("right").run()} />
              </RRow>
              <RRow>
                <RBtn title="Flotant a l'esquerra (el text l'envolta)" label="Flotant esq." active={al === "float-left"} disabled={ro} onClick={() => ch().updateAttributes("image", { align: "float-left" }).run()} />
                <RBtn title="Flotant a la dreta (el text l'envolta)" label="Flotant dre." active={al === "float-right"} disabled={ro} onClick={() => ch().updateAttributes("image", { align: "float-right" }).run()} />
              </RRow>
            </RStack>
          </RGroup>
          <RGroup label="Imatge">
            <RBtn large title="Text alternatiu" label="Text alternatiu" icon={<ScanText size={22} />} disabled={ro} onClick={() => c.openDialog("imageAlt")} />
            <RBtn large title="Substituir la imatge" label="Substituir" icon={<FileUp size={22} />} disabled={ro} onClick={c.replaceImage} />
            <RBtn large title="Eliminar la imatge" label="Eliminar" icon={<ImageOff size={22} />} disabled={ro} onClick={() => ch().deleteSelection().run()} />
          </RGroup>
        </>
      ),
    });
  }
  return tabs;
}

