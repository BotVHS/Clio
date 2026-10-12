"use client";

/**
 * Cinta d'opcions de l'editor de fulls de càlcul (pestanyes Inici, Inserir,
 * Disposició de pàgina, Fórmules, Dades, Revisar i Visualitza + menú Fitxer).
 * Totes les accions passen per `run(id, arg)` (vegeu SheetEditor).
 */

import type { ReactNode } from "react";
import {
  AlignCenter, AlignLeft, AlignRight, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart,
  ArrowDownAZ, ArrowDownToLine, ArrowLeftToLine, ArrowRightToLine, ArrowUpToLine, ArrowUpZA, BarChart3, Baseline, Bold,
  CalendarDays, ChartArea, ChartBar, ChartLine, ChartPie, ChartScatter, ClipboardPaste, Clock, Columns3, Copy, CopyMinus, Download,
  Eraser, Eye, FileSpreadsheet, FileText, Filter, FilterX, Grid3x3, Hash, Highlighter, IndentDecrease, IndentIncrease, Italic,
  Link2, ListChecks, Maximize2, Minus, Omega, PaintBucket, Paintbrush, Percent, Plus, Printer, Redo2, RefreshCw, Rows3, Ruler,
  Save, Scissors, Search, Sigma, Snowflake, SpellCheck, SquareFunction, StickyNote, Strikethrough, Table2, Tag, TrendingUp,
  Underline, Undo2, WrapText, ZoomIn, Euro, Replace, Trash2, RotateCw, Calculator, AArrowUp, AArrowDown, TableCellsMerge, Info, Workflow,
} from "lucide-react";
import {
  ColorButton, FONT_FAMILIES, FONT_SIZES, MenuItem, MenuLabel, MenuSep, RBtn, RCombo, RDropdown, RGroup, RRow, RStack, Ribbon, RSelect,
  type RibbonTab,
} from "@/components/office/common/ribbon";
import { SelectorIdiomaOrtografia } from "@/components/office/common/ortografia/OrtografiaUI";
import type { IdiomaOrtografia } from "@/lib/office/ortografia-core";
import { CATEGORY_LABELS, ALL_FUNCTIONS, type FnCategory } from "@/lib/office/sheet/formula/functions";
import type { BorderLineStyle, CellStyle } from "@/lib/office/sheet/model";
import { formatCategory } from "@/lib/office/sheet/numfmt";
import { COLOR_SCALES, DATA_BAR_COLORS } from "./dialogs/ConditionalFormatDialog";
import { LINE_STYLES, LineSample } from "./dialogs/FormatCellsDialog";

export const ACCENT = "#217346";

export interface RibbonState {
  style: CellStyle;
  readOnly: boolean;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: string;
  redoLabel?: string;
  showFormulas: boolean;
  showGridlines: boolean;
  showHeadings: boolean;
  showFormulaBar: boolean;
  autosave: boolean;
  zoom: number;
  hasFilter: boolean;
  frozen: boolean;
  painter: boolean;
  merged: boolean;
  borderLine: { style: BorderLineStyle; color: string };
  lastFill: string;
  lastColor: string;
  spellLang: IdiomaOrtografia;
  canSaveAs: boolean;
  format: "xlsx" | "xls" | "ods";
  pageOrientation: "portrait" | "landscape";
  paperSize: string;
  printGridlines: boolean;
  printHeadings: boolean;
  hasNote: boolean;
  fullscreen: boolean;
}

export type Run = (id: string, arg?: unknown) => void;

const CELL_STYLES: { id: string; label: string; style: CellStyle }[] = [
  { id: "normal", label: "Normal", style: {} },
  { id: "good", label: "Bo", style: { fill: "#C6EFCE", color: "#006100" } },
  { id: "bad", label: "Dolent", style: { fill: "#FFC7CE", color: "#9C0006" } },
  { id: "neutral", label: "Neutral", style: { fill: "#FFEB9C", color: "#9C5700" } },
  { id: "calc", label: "Càlcul", style: { fill: "#F2F2F2", color: "#FA7D00", bold: true, borderTop: { style: "thin", color: "#7F7F7F" }, borderBottom: { style: "thin", color: "#7F7F7F" }, borderLeft: { style: "thin", color: "#7F7F7F" }, borderRight: { style: "thin", color: "#7F7F7F" } } },
  { id: "check", label: "Comprovació", style: { fill: "#A5A5A5", color: "#FFFFFF", bold: true, borderTop: { style: "double", color: "#3F3F3F" }, borderBottom: { style: "double", color: "#3F3F3F" }, borderLeft: { style: "double", color: "#3F3F3F" }, borderRight: { style: "double", color: "#3F3F3F" } } },
  { id: "input", label: "Entrada", style: { fill: "#FFCC99", color: "#3F3F76", borderTop: { style: "thin", color: "#7F7F7F" }, borderBottom: { style: "thin", color: "#7F7F7F" }, borderLeft: { style: "thin", color: "#7F7F7F" }, borderRight: { style: "thin", color: "#7F7F7F" } } },
  { id: "note", label: "Nota", style: { fill: "#FFFFCC", borderTop: { style: "thin", color: "#B2B2B2" }, borderBottom: { style: "thin", color: "#B2B2B2" }, borderLeft: { style: "thin", color: "#B2B2B2" }, borderRight: { style: "thin", color: "#B2B2B2" } } },
  { id: "warn", label: "Advertència", style: { color: "#FF0000" } },
  { id: "title", label: "Títol", style: { size: 18, color: "#44546A", font: "Calibri Light" } },
  { id: "h1", label: "Encapçalament 1", style: { size: 15, bold: true, color: "#44546A", borderBottom: { style: "thick", color: "#4472C4" } } },
  { id: "h2", label: "Encapçalament 2", style: { size: 13, bold: true, color: "#44546A", borderBottom: { style: "thick", color: "#A2B8E1" } } },
  { id: "h3", label: "Encapçalament 3", style: { bold: true, color: "#44546A", borderBottom: { style: "medium", color: "#8EA9DB" } } },
  { id: "total", label: "Total", style: { bold: true, borderTop: { style: "thin", color: "#4472C4" }, borderBottom: { style: "double", color: "#4472C4" } } },
  { id: "accent1", label: "Èmfasi 1", style: { fill: "#4472C4", color: "#FFFFFF" } },
  { id: "accent2", label: "Èmfasi 2", style: { fill: "#ED7D31", color: "#FFFFFF" } },
  { id: "accent6", label: "Èmfasi 6", style: { fill: "#70AD47", color: "#FFFFFF" } },
  { id: "light1", label: "20% Èmfasi 1", style: { fill: "#D9E1F2" } },
  { id: "light6", label: "20% Èmfasi 6", style: { fill: "#E2EFDA" } },
];

export const TABLE_STYLES: { id: string; label: string; color: string }[] = [
  { id: "blue", label: "Blau", color: "#4472C4" },
  { id: "green", label: "Verd", color: "#217346" },
  { id: "orange", label: "Taronja", color: "#ED7D31" },
  { id: "gray", label: "Gris", color: "#7F7F7F" },
  { id: "gold", label: "Daurat", color: "#BF8F00" },
  { id: "teal", label: "Blau verd", color: "#2E75B6" },
  { id: "purple", label: "Lila", color: "#7030A0" },
  { id: "red", label: "Vermell", color: "#C00000" },
];

export { CELL_STYLES };

const NUMBER_SELECT: { value: string; label: string }[] = [
  { value: "general", label: "General" }, { value: "number", label: "Número" }, { value: "currency", label: "Moneda" },
  { value: "accounting", label: "Comptabilitat" }, { value: "shortDate", label: "Data curta" }, { value: "longDate", label: "Data llarga" },
  { value: "time", label: "Hora" }, { value: "percent", label: "Percentatge" }, { value: "fraction", label: "Fracció" },
  { value: "scientific", label: "Científic" }, { value: "text", label: "Text" }, { value: "more", label: "Més formats…" },
];

function numberSelectValue(code?: string): string {
  const c = formatCategory(code);
  if (c === "date") return /dddd|mmmm/.test(code ?? "") ? "longDate" : "shortDate";
  return c === "special" ? "more" : c;
}

function FnLibrary({ cat, icon, label, run }: { cat: FnCategory | FnCategory[]; icon: ReactNode; label: string; run: Run }) {
  const cats = Array.isArray(cat) ? cat : [cat];
  return (
    <RDropdown large title={label} trigger={<>{icon}<span>{label}</span></>} width={300}>
      {cats.map((c) => (
        <div key={c}>
          {cats.length > 1 && <MenuLabel>{CATEGORY_LABELS[c]}</MenuLabel>}
          {ALL_FUNCTIONS.filter((f) => f.cat === c).sort((a, b) => a.name.localeCompare(b.name)).map((f) => (
            <MenuItem key={f.name} label={f.name} hint={f.desc} onSelect={() => run("insertFunctionName", f.name)} />
          ))}
        </div>
      ))}
    </RDropdown>
  );
}

export function SheetRibbon({ st, run, saveArea }: { st: RibbonState; run: Run; saveArea: ReactNode }) {
  const s = st.style;
  const ro = st.readOnly;
  const isFmt = (k: keyof CellStyle) => !!s[k];

  const fileMenu = (
    <RDropdown title="Fitxer" trigger={<span className="px-4 font-semibold text-[12.5px]">Fitxer</span>} caret={false} width={270} className="!h-[30px] !px-10 bg-[#217346] !text-white hover:!bg-[#1b5e3a] mr-4 rounded-small">
      <MenuItem icon={<Save size={14} />} label="Desar" shortcut="Ctrl+S" disabled={ro} onSelect={() => run("save")} />
      <MenuItem label="Desat automàtic" checked={st.autosave} disabled={ro} onSelect={() => run("toggleAutosave")} hint="Desa uns segons després de cada canvi" />
      {st.canSaveAs && (
        <>
          <MenuSep />
          <MenuLabel>Desar una còpia com a</MenuLabel>
          <MenuItem icon={<FileSpreadsheet size={14} />} label="Llibre d'Excel (.xlsx)" onSelect={() => run("saveAs", "xlsx")} />
          <MenuItem icon={<FileSpreadsheet size={14} />} label="Full de càlcul OpenDocument (.ods)" onSelect={() => run("saveAs", "ods")} />
          <MenuItem icon={<FileSpreadsheet size={14} />} label="Excel 97-2003 (.xls)" onSelect={() => run("saveAs", "xls")} />
        </>
      )}
      <MenuSep />
      <MenuLabel>Descarregar com a</MenuLabel>
      <MenuItem icon={<Download size={14} />} label="Excel (.xlsx)" onSelect={() => run("download", "xlsx")} />
      <MenuItem icon={<Download size={14} />} label="OpenDocument (.ods)" onSelect={() => run("download", "ods")} />
      <MenuItem icon={<Download size={14} />} label="CSV (full actual)" onSelect={() => run("download", "csv")} />
      <MenuItem icon={<Download size={14} />} label="PDF (full actual)" onSelect={() => run("download", "pdf")} />
      <MenuItem icon={<Download size={14} />} label="PDF (selecció)" onSelect={() => run("download", "pdfSelection")} />
      <MenuSep />
      <MenuItem icon={<Printer size={14} />} label="Imprimir" shortcut="Ctrl+P" onSelect={() => run("print")} />
      <MenuItem icon={<Printer size={14} />} label="Imprimir la selecció" onSelect={() => run("printSelection")} />
      <MenuItem icon={<Ruler size={14} />} label="Configuració de pàgina…" onSelect={() => run("pageSetup")} />
      <MenuSep />
      <MenuItem icon={<Info size={14} />} label="Propietats…" onSelect={() => run("properties")} />
    </RDropdown>
  );

  const undoRedo = (
    <RGroup label="Desfer">
      <RStack>
        <RBtn icon={<Undo2 size={15} />} title={st.undoLabel ? `Desfer: ${st.undoLabel}` : "Desfer"} shortcut="Ctrl+Z" disabled={!st.canUndo || ro} onClick={() => run("undo")} />
        <RBtn icon={<Redo2 size={15} />} title={st.redoLabel ? `Refer: ${st.redoLabel}` : "Refer"} shortcut="Ctrl+Y" disabled={!st.canRedo || ro} onClick={() => run("redo")} />
      </RStack>
    </RGroup>
  );

  const bordersMenu = (
    <RDropdown title="Vores" trigger={<Grid3x3 size={15} />} width={250} disabled={ro}>
      <MenuItem label="Vora inferior" onSelect={() => run("borders", "bottom")} />
      <MenuItem label="Vora superior" onSelect={() => run("borders", "top")} />
      <MenuItem label="Vora esquerra" onSelect={() => run("borders", "left")} />
      <MenuItem label="Vora dreta" onSelect={() => run("borders", "right")} />
      <MenuSep />
      <MenuItem label="Sense vores" onSelect={() => run("borders", "none")} />
      <MenuItem label="Totes les vores" onSelect={() => run("borders", "all")} />
      <MenuItem label="Vores exteriors" onSelect={() => run("borders", "outer")} />
      <MenuItem label="Vores interiors" onSelect={() => run("borders", "inner")} />
      <MenuItem label="Vora exterior gruixuda" onSelect={() => run("borders", "thickOuter")} />
      <MenuItem label="Vora inferior doble" onSelect={() => run("borders", "doubleBottom")} />
      <MenuItem label="Vora inferior gruixuda" onSelect={() => run("borders", "thickBottom")} />
      <MenuItem label="Vores superior i inferior" onSelect={() => run("borders", "topBottom")} />
      <MenuSep />
      <MenuLabel>Estil de línia</MenuLabel>
      {LINE_STYLES.map((l) => (
        <MenuItem key={l.id} checked={st.borderLine.style === l.id} label={<span className="inline-flex items-center gap-8"><LineSample style={l.id} color={st.borderLine.color} /> {l.label}</span>} keepOpen onSelect={() => run("borderLine", l.id)} />
      ))}
      <MenuLabel>Color de línia</MenuLabel>
      <div className="flex flex-wrap gap-4 px-10 pb-6">
        {["#000000", "#7F7F7F", "#C00000", "#FF0000", "#FFC000", "#00B050", "#0070C0", "#002060", "#7030A0", "#217346"].map((c) => (
          <button key={c} type="button" aria-label={`Color ${c}`} title={c} onMouseDown={(e) => e.preventDefault()} onClick={() => run("borderColor", c)}
            className={`w-[18px] h-[18px] rounded-[3px] border ${st.borderLine.color === c ? "ring-2 ring-offset-1 ring-[#217346]" : ""}`} style={{ background: c }} />
        ))}
      </div>
      <MenuSep />
      <MenuItem label="Més vores…" onSelect={() => run("formatCells", "border")} />
    </RDropdown>
  );

  const home: ReactNode = (
    <>
      {undoRedo}
      <RGroup label="Porta-retalls">
        <RDropdown large title="Enganxar" disabled={ro} trigger={<><ClipboardPaste size={20} /><span>Enganxar</span></>} width={230}>
          <MenuItem icon={<ClipboardPaste size={14} />} label="Enganxar" shortcut="Ctrl+V" onSelect={() => run("paste", "all")} />
          <MenuItem label="Només valors" shortcut="Ctrl+Maj+V" onSelect={() => run("paste", "values")} />
          <MenuItem label="Fórmules" onSelect={() => run("paste", "formulas")} />
          <MenuItem label="Només formats" onSelect={() => run("paste", "formats")} />
          <MenuItem label="Transposar" onSelect={() => run("paste", "transpose")} />
          <MenuSep />
          <MenuItem label="Enganxament especial…" onSelect={() => run("pasteSpecial")} />
        </RDropdown>
        <RStack>
          <RBtn icon={<Scissors size={14} />} title="Retallar" shortcut="Ctrl+X" disabled={ro} onClick={() => run("cut")} />
          <RBtn icon={<Copy size={14} />} title="Copiar" shortcut="Ctrl+C" onClick={() => run("copy")} />
          <RBtn icon={<Paintbrush size={14} />} title="Copiar format (doble clic: diverses vegades)" active={st.painter} disabled={ro} onClick={() => run("painter")} />
        </RStack>
      </RGroup>
      <RGroup label="Tipus de lletra">
        <RStack>
          <RRow>
            <RCombo title="Tipus de lletra" value={s.font ?? "Calibri"} options={FONT_FAMILIES} width={128} onCommit={(v) => run("font", v)} renderOption={(o) => <span style={{ fontFamily: o }}>{o}</span>} />
            <RCombo title="Mida de la lletra" value={String(s.size ?? 11).replace(".", ",")} options={FONT_SIZES} width={52} inputMode="decimal" onCommit={(v) => run("fontSize", parseFloat(v.replace(",", ".")))} />
            <RBtn icon={<AArrowUp size={15} />} title="Augmentar la mida" disabled={ro} onClick={() => run("fontGrow", 1)} />
            <RBtn icon={<AArrowDown size={15} />} title="Reduir la mida" disabled={ro} onClick={() => run("fontGrow", -1)} />
          </RRow>
          <RRow>
            <RBtn icon={<Bold size={15} />} title="Negreta" shortcut="Ctrl+B" active={isFmt("bold")} disabled={ro} onClick={() => run("bold")} />
            <RBtn icon={<Italic size={15} />} title="Cursiva" shortcut="Ctrl+I" active={isFmt("italic")} disabled={ro} onClick={() => run("italic")} />
            <RBtn icon={<Underline size={15} />} title="Subratllat" shortcut="Ctrl+U" active={isFmt("underline")} disabled={ro} onClick={() => run("underline")} />
            <RBtn icon={<Strikethrough size={15} />} title="Ratllat" shortcut="Ctrl+5" active={isFmt("strike")} disabled={ro} onClick={() => run("strike")} />
            {bordersMenu}
            <ColorButton icon={<PaintBucket size={15} />} title="Color d'emplenament" value={s.fill ?? st.lastFill} onPick={(c) => run("fill", c)} noneLabel="Sense emplenament" onNone={() => run("fill", null)} />
            <ColorButton icon={<Baseline size={15} />} title="Color del text" value={s.color ?? st.lastColor} onPick={(c) => run("color", c)} noneLabel="Automàtic" onNone={() => run("color", null)} />
          </RRow>
        </RStack>
      </RGroup>
      <RGroup label="Alineació">
        <RStack>
          <RRow>
            <RBtn icon={<AlignVerticalJustifyStart size={15} />} title="Alinear a dalt" active={s.v === "top"} disabled={ro} onClick={() => run("valign", "top")} />
            <RBtn icon={<AlignVerticalJustifyCenter size={15} />} title="Alinear al mig" active={s.v === "middle"} disabled={ro} onClick={() => run("valign", "middle")} />
            <RBtn icon={<AlignVerticalJustifyEnd size={15} />} title="Alinear a baix" active={!s.v || s.v === "bottom"} disabled={ro} onClick={() => run("valign", "bottom")} />
            <RDropdown title="Orientació" trigger={<RotateCw size={15} />} disabled={ro} width={220}>
              <MenuItem label="Girar el text cap amunt (90°)" onSelect={() => run("rotate", 90)} />
              <MenuItem label="Girar el text cap avall (-90°)" onSelect={() => run("rotate", -90)} />
              <MenuItem label="Angle en sentit antihorari (45°)" onSelect={() => run("rotate", 45)} />
              <MenuItem label="Angle en sentit horari (-45°)" onSelect={() => run("rotate", -45)} />
              <MenuItem label="Text vertical" onSelect={() => run("rotate", 255)} />
              <MenuItem label="Sense girar" onSelect={() => run("rotate", 0)} />
              <MenuSep />
              <MenuItem label="Format d'alineació…" onSelect={() => run("formatCells", "align")} />
            </RDropdown>
            <RBtn icon={<WrapText size={15} />} title="Ajustar el text" active={isFmt("wrap")} disabled={ro} onClick={() => run("wrap")} />
          </RRow>
          <RRow>
            <RBtn icon={<AlignLeft size={15} />} title="Alinear a l'esquerra" active={s.h === "left"} disabled={ro} onClick={() => run("halign", "left")} />
            <RBtn icon={<AlignCenter size={15} />} title="Centrar" active={s.h === "center"} disabled={ro} onClick={() => run("halign", "center")} />
            <RBtn icon={<AlignRight size={15} />} title="Alinear a la dreta" active={s.h === "right"} disabled={ro} onClick={() => run("halign", "right")} />
            <RBtn icon={<IndentDecrease size={15} />} title="Reduir el sagnat" disabled={ro} onClick={() => run("indent", -1)} />
            <RBtn icon={<IndentIncrease size={15} />} title="Augmentar el sagnat" disabled={ro} onClick={() => run("indent", 1)} />
            <RDropdown title="Combinar i centrar" trigger={<TableCellsMerge size={15} />} active={st.merged} disabled={ro} width={220}>
              <MenuItem label="Combinar i centrar" onSelect={() => run("merge", "center")} />
              <MenuItem label="Combinar a través" hint="Combina cada fila per separat" onSelect={() => run("merge", "across")} />
              <MenuItem label="Combinar cel·les" onSelect={() => run("merge", "merge")} />
              <MenuItem label="Separar cel·les" onSelect={() => run("merge", "unmerge")} />
            </RDropdown>
          </RRow>
        </RStack>
      </RGroup>
      <RGroup label="Número">
        <RStack>
          <RSelect title="Format de número" value={numberSelectValue(s.numFmt)} options={NUMBER_SELECT} width={128} disabled={ro} onChange={(v) => run("numberFormat", v)} />
          <RRow>
            <RDropdown title="Format de moneda" trigger={<Euro size={15} />} disabled={ro} width={200}>
              <MenuItem label="€ Euro" onSelect={() => run("numFmtCode", "#,##0.00 €")} />
              <MenuItem label="$ Dòlar" onSelect={() => run("numFmtCode", "$#,##0.00")} />
              <MenuItem label="£ Lliura" onSelect={() => run("numFmtCode", "£#,##0.00")} />
              <MenuItem label="Comptabilitat (€)" onSelect={() => run("numberFormat", "accounting")} />
              <MenuSep />
              <MenuItem label="Més formats de moneda…" onSelect={() => run("formatCells", "number")} />
            </RDropdown>
            <RBtn icon={<Percent size={15} />} title="Estil percentual" shortcut="Ctrl+Maj+%" disabled={ro} onClick={() => run("numFmtCode", "0%")} />
            <RBtn icon={<Hash size={15} />} title="Separador de milers" disabled={ro} onClick={() => run("numFmtCode", "#,##0.00")} />
            <RBtn label=",0→" title="Augmentar decimals" disabled={ro} onClick={() => run("decimals", 1)} className="!px-4 !text-[11px] font-mono" />
            <RBtn label="←,0" title="Reduir decimals" disabled={ro} onClick={() => run("decimals", -1)} className="!px-4 !text-[11px] font-mono" />
          </RRow>
        </RStack>
      </RGroup>
      <RGroup label="Estils">
        <RDropdown large title="Format condicional" disabled={ro} trigger={<><Highlighter size={20} /><span className="leading-tight text-center">Format<br />condicional</span></>} width={270}>
          <MenuLabel>Ressaltar regles de cel·les</MenuLabel>
          <MenuItem label="Més gran que…" onSelect={() => run("cfNew", "greaterThan")} />
          <MenuItem label="Més petit que…" onSelect={() => run("cfNew", "lessThan")} />
          <MenuItem label="Entre…" onSelect={() => run("cfNew", "between")} />
          <MenuItem label="Igual a…" onSelect={() => run("cfNew", "equal")} />
          <MenuItem label="Text que conté…" onSelect={() => run("cfNew", "containsText")} />
          <MenuItem label="Valors duplicats…" onSelect={() => run("cfNew", "duplicates")} />
          <MenuLabel>Regles superiors i inferiors</MenuLabel>
          <MenuItem label="10 elements superiors…" onSelect={() => run("cfNew", "top10")} />
          <MenuItem label="10 elements inferiors…" onSelect={() => run("cfNew", "bottom10")} />
          <MenuItem label="10% superior…" onSelect={() => run("cfNew", "top10pct")} />
          <MenuItem label="Per sobre de la mitjana…" onSelect={() => run("cfNew", "aboveAverage")} />
          <MenuItem label="Per sota de la mitjana…" onSelect={() => run("cfNew", "belowAverage")} />
          <MenuLabel>Barres de dades</MenuLabel>
          <div className="flex flex-wrap gap-4 px-10 pb-4">
            {DATA_BAR_COLORS.map((c) => (
              <button key={c} type="button" title="Barra de dades" aria-label={`Barra de dades ${c}`} onMouseDown={(e) => e.preventDefault()} onClick={() => run("cfQuick", { type: "dataBar", color: c })}
                className="w-[36px] h-[20px] rounded-[3px] border border-border p-2 hover:ring-2 hover:ring-[#217346]/40"><span className="block w-2/3 h-full rounded-[2px]" style={{ background: `linear-gradient(90deg, ${c}, ${c}33)` }} /></button>
            ))}
          </div>
          <MenuLabel>Escales de color</MenuLabel>
          <div className="flex flex-wrap gap-4 px-10 pb-4">
            {COLOR_SCALES.map((sc) => (
              <button key={sc.label} type="button" title={sc.label} aria-label={sc.label} onMouseDown={(e) => e.preventDefault()} onClick={() => run("cfQuick", { type: "colorScale", colors: sc.colors })}
                className="w-[36px] h-[20px] rounded-[3px] border border-border hover:ring-2 hover:ring-[#217346]/40" style={{ background: `linear-gradient(90deg, ${sc.colors.join(", ")})` }} />
            ))}
          </div>
          <MenuSep />
          <MenuItem icon={<Plus size={14} />} label="Regla nova…" onSelect={() => run("cfNew", "custom")} />
          <MenuItem icon={<Eraser size={14} />} label="Esborrar regles de la selecció" onSelect={() => run("cfClear", "selection")} />
          <MenuItem icon={<Trash2 size={14} />} label="Esborrar regles de tot el full" onSelect={() => run("cfClear", "sheet")} />
          <MenuItem icon={<ListChecks size={14} />} label="Gestionar les regles…" onSelect={() => run("cfManage")} />
        </RDropdown>
        <RDropdown large title="Format com a taula" disabled={ro} trigger={<><Table2 size={20} /><span className="leading-tight text-center">Format<br />de taula</span></>} width={260}>
          <MenuLabel>Estils de taula (amb bandes i filtre)</MenuLabel>
          <div className="grid grid-cols-4 gap-6 px-10 pb-8">
            {TABLE_STYLES.map((t) => (
              <button key={t.id} type="button" title={t.label} aria-label={`Taula ${t.label}`} onMouseDown={(e) => e.preventDefault()} onClick={() => run("formatTable", t.color)}
                className="rounded-[4px] border border-border overflow-hidden hover:ring-2 hover:ring-[#217346]/40">
                <div className="h-[8px]" style={{ background: t.color }} />
                {[0, 1, 2].map((i) => <div key={i} className="h-[6px]" style={{ background: i % 2 ? "#fff" : t.color + "33" }} />)}
              </button>
            ))}
          </div>
        </RDropdown>
        <RDropdown large title="Estils de cel·la" disabled={ro} trigger={<><Paintbrush size={20} /><span className="leading-tight text-center">Estils de<br />cel·la</span></>} width={300}>
          <div className="grid grid-cols-2 gap-6 px-10 py-6">
            {CELL_STYLES.map((cs) => (
              <button key={cs.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => run("cellStyle", cs.id)}
                className="h-[28px] px-6 rounded-[3px] border border-border text-left text-[12px] truncate hover:ring-2 hover:ring-[#217346]/40"
                style={{ background: cs.style.fill ?? "#fff", color: cs.style.color ?? "#000", fontWeight: cs.style.bold ? 700 : 400, fontSize: cs.style.size ? Math.min(15, cs.style.size) : 12, borderBottom: cs.style.borderBottom ? `2px solid ${cs.style.borderBottom.color}` : undefined }}>
                {cs.label}
              </button>
            ))}
          </div>
        </RDropdown>
      </RGroup>
      <RGroup label="Cel·les">
        <RStack>
          <RDropdown title="Inserir" disabled={ro} trigger={<><Plus size={14} /><span>Inserir</span></>} width={220}>
            <MenuItem label="Inserir cel·les…" shortcut="Ctrl++" onSelect={() => run("insertCells")} />
            <MenuItem label="Inserir files al full" onSelect={() => run("insertRows")} />
            <MenuItem label="Inserir columnes al full" onSelect={() => run("insertCols")} />
            <MenuItem label="Inserir un full" shortcut="Maj+F11" onSelect={() => run("addSheet")} />
          </RDropdown>
          <RDropdown title="Eliminar" disabled={ro} trigger={<><Minus size={14} /><span>Eliminar</span></>} width={220}>
            <MenuItem label="Eliminar cel·les…" shortcut="Ctrl+-" onSelect={() => run("deleteCells")} />
            <MenuItem label="Eliminar files del full" onSelect={() => run("deleteRows")} />
            <MenuItem label="Eliminar columnes del full" onSelect={() => run("deleteCols")} />
            <MenuItem label="Eliminar el full" danger onSelect={() => run("deleteSheet")} />
          </RDropdown>
          <RDropdown title="Format" disabled={ro} trigger={<><Rows3 size={14} /><span>Format</span></>} width={240}>
            <MenuLabel>Mida de la cel·la</MenuLabel>
            <MenuItem label="Alçada de la fila…" onSelect={() => run("rowHeight")} />
            <MenuItem label="Ajustar l'alçada de la fila" onSelect={() => run("autofitRows")} />
            <MenuItem label="Amplada de la columna…" onSelect={() => run("colWidth")} />
            <MenuItem label="Ajustar l'amplada de la columna" onSelect={() => run("autofitCols")} />
            <MenuItem label="Amplada predeterminada…" onSelect={() => run("defaultWidth")} />
            <MenuLabel>Visibilitat</MenuLabel>
            <MenuItem label="Amagar les files" shortcut="Ctrl+9" onSelect={() => run("hideRows")} />
            <MenuItem label="Amagar les columnes" shortcut="Ctrl+0" onSelect={() => run("hideCols")} />
            <MenuItem label="Mostrar les files" onSelect={() => run("unhideRows")} />
            <MenuItem label="Mostrar les columnes" onSelect={() => run("unhideCols")} />
            <MenuLabel>Organitzar fulls</MenuLabel>
            <MenuItem label="Canviar el nom del full" onSelect={() => run("renameSheet")} />
            <MenuItem label="Duplicar el full" onSelect={() => run("duplicateSheet")} />
            <MenuSep />
            <MenuItem label="Format de cel·les…" shortcut="Ctrl+1" onSelect={() => run("formatCells")} />
          </RDropdown>
        </RStack>
      </RGroup>
      <RGroup label="Edició">
        <RStack>
          <RRow>
            <RDropdown title="Autosuma" disabled={ro} trigger={<><Sigma size={14} /><span>Autosuma</span></>} width={200}>
              <MenuItem label="Suma" shortcut="Alt+=" onSelect={() => run("autosum", "SUM")} />
              <MenuItem label="Mitjana" onSelect={() => run("autosum", "AVERAGE")} />
              <MenuItem label="Recompte de nombres" onSelect={() => run("autosum", "COUNT")} />
              <MenuItem label="Màxim" onSelect={() => run("autosum", "MAX")} />
              <MenuItem label="Mínim" onSelect={() => run("autosum", "MIN")} />
              <MenuSep />
              <MenuItem label="Més funcions…" onSelect={() => run("insertFunction")} />
            </RDropdown>
            <RDropdown title="Ordenar i filtrar" trigger={<><ArrowDownAZ size={14} /><span>Ordenar</span></>} width={230} disabled={ro}>
              <MenuItem icon={<ArrowDownAZ size={14} />} label="Ordenar de la A a la Z" onSelect={() => run("sort", true)} />
              <MenuItem icon={<ArrowUpZA size={14} />} label="Ordenar de la Z a la A" onSelect={() => run("sort", false)} />
              <MenuItem label="Ordenació personalitzada…" onSelect={() => run("sortCustom")} />
              <MenuSep />
              <MenuItem icon={<Filter size={14} />} label="Filtre" checked={st.hasFilter} shortcut="Ctrl+Maj+L" onSelect={() => run("toggleFilter")} />
              <MenuItem icon={<FilterX size={14} />} label="Esborrar els filtres" disabled={!st.hasFilter} onSelect={() => run("clearFilters")} />
              <MenuItem icon={<RefreshCw size={14} />} label="Tornar a aplicar" disabled={!st.hasFilter} onSelect={() => run("reapplyFilter")} />
            </RDropdown>
          </RRow>
          <RRow>
            <RDropdown title="Emplenar" disabled={ro} trigger={<><ArrowDownToLine size={14} /><span>Emplenar</span></>} width={200}>
              <MenuItem icon={<ArrowDownToLine size={14} />} label="Avall" shortcut="Ctrl+D" onSelect={() => run("fillDir", "down")} />
              <MenuItem icon={<ArrowRightToLine size={14} />} label="Dreta" shortcut="Ctrl+R" onSelect={() => run("fillDir", "right")} />
              <MenuItem icon={<ArrowUpToLine size={14} />} label="Amunt" onSelect={() => run("fillDir", "up")} />
              <MenuItem icon={<ArrowLeftToLine size={14} />} label="Esquerra" onSelect={() => run("fillDir", "left")} />
              <MenuSep />
              <MenuItem icon={<TrendingUp size={14} />} label="Sèrie…" onSelect={() => run("series")} />
            </RDropdown>
            <RDropdown title="Esborrar" disabled={ro} trigger={<><Eraser size={14} /><span>Esborrar</span></>} width={210}>
              <MenuItem label="Esborrar-ho tot" onSelect={() => run("clear", "all")} />
              <MenuItem label="Esborrar els formats" onSelect={() => run("clear", "formats")} />
              <MenuItem label="Esborrar el contingut" shortcut="Supr" onSelect={() => run("clear", "contents")} />
              <MenuItem label="Esborrar les notes" onSelect={() => run("clear", "notes")} />
              <MenuItem label="Esborrar els enllaços" onSelect={() => run("clear", "links")} />
            </RDropdown>
          </RRow>
          <RRow>
            <RDropdown title="Cercar i seleccionar" trigger={<><Search size={14} /><span>Cercar</span></>} width={220}>
              <MenuItem icon={<Search size={14} />} label="Cercar…" shortcut="Ctrl+F" onSelect={() => run("find")} />
              <MenuItem icon={<Replace size={14} />} label="Reemplaçar…" shortcut="Ctrl+H" disabled={ro} onSelect={() => run("replace")} />
              <MenuItem label="Anar a…" shortcut="Ctrl+G" onSelect={() => run("goto")} />
              <MenuSep />
              <MenuItem label="Seleccionar fórmules" onSelect={() => run("selectSpecial", "formulas")} />
              <MenuItem label="Seleccionar notes" onSelect={() => run("selectSpecial", "notes")} />
              <MenuItem label="Seleccionar constants" onSelect={() => run("selectSpecial", "constants")} />
            </RDropdown>
          </RRow>
        </RStack>
      </RGroup>
    </>
  );

  const insert: ReactNode = (
    <>
      <RGroup label="Funció">
        <RBtn large icon={<SquareFunction size={20} />} label="Funció" title="Inserir una funció" shortcut="Maj+F3" disabled={ro} onClick={() => run("insertFunction")} />
      </RGroup>
      <RGroup label="Gràfics">
        <RDropdown large title="Inserir un gràfic" disabled={ro} trigger={<><BarChart3 size={20} /><span>Gràfic</span></>} width={210}>
          <MenuItem icon={<BarChart3 size={14} />} label="Columnes" onSelect={() => run("insertChart", "column")} />
          <MenuItem icon={<ChartBar size={14} />} label="Barres" onSelect={() => run("insertChart", "bar")} />
          <MenuItem icon={<ChartLine size={14} />} label="Línies" onSelect={() => run("insertChart", "line")} />
          <MenuItem icon={<ChartArea size={14} />} label="Àrea" onSelect={() => run("insertChart", "area")} />
          <MenuItem icon={<ChartPie size={14} />} label="Pastís" onSelect={() => run("insertChart", "pie")} />
          <MenuItem icon={<ChartPie size={14} />} label="Anell" onSelect={() => run("insertChart", "doughnut")} />
          <MenuItem icon={<ChartScatter size={14} />} label="Dispersió" onSelect={() => run("insertChart", "scatter")} />
        </RDropdown>
        <RStack>
          <RBtn icon={<BarChart3 size={15} />} title="Columnes" disabled={ro} onClick={() => run("insertChart", "column")} />
          <RBtn icon={<ChartLine size={15} />} title="Línies" disabled={ro} onClick={() => run("insertChart", "line")} />
          <RBtn icon={<ChartPie size={15} />} title="Pastís" disabled={ro} onClick={() => run("insertChart", "pie")} />
        </RStack>
      </RGroup>
      <RGroup label="Taules">
        <RBtn large icon={<Table2 size={20} />} label="Taula" title="Format com a taula (amb filtre)" disabled={ro} onClick={() => run("formatTable", "#4472C4")} />
      </RGroup>
      <RGroup label="Notes i enllaços">
        <RBtn large icon={<StickyNote size={20} />} label={st.hasNote ? "Editar nota" : "Nota"} title="Nota de la cel·la" shortcut="Maj+F2" disabled={ro} onClick={() => run("note")} />
        <RBtn large icon={<Link2 size={20} />} label="Enllaç" title="Inserir un enllaç" shortcut="Ctrl+K" disabled={ro} onClick={() => run("link")} />
      </RGroup>
      <RGroup label="Text">
        <RBtn large icon={<Omega size={20} />} label="Símbol" title="Inserir un símbol" disabled={ro} onClick={() => run("symbol")} />
        <RStack>
          <RBtn icon={<CalendarDays size={15} />} label="Data d'avui" title="Inserir la data d'avui" shortcut="Ctrl+;" disabled={ro} onClick={() => run("insertNow", "date")} />
          <RBtn icon={<Clock size={15} />} label="Hora actual" title="Inserir l'hora actual" shortcut="Ctrl+Maj+;" disabled={ro} onClick={() => run("insertNow", "time")} />
        </RStack>
      </RGroup>
    </>
  );

  const layout: ReactNode = (
    <>
      <RGroup label="Configurar pàgina">
        <RDropdown large title="Orientació" disabled={ro} trigger={<><FileText size={20} /><span>Orientació</span></>} width={170}>
          <MenuItem label="Vertical" checked={st.pageOrientation === "portrait"} onSelect={() => run("pageOrientation", "portrait")} />
          <MenuItem label="Horitzontal" checked={st.pageOrientation === "landscape"} onSelect={() => run("pageOrientation", "landscape")} />
        </RDropdown>
        <RDropdown large title="Mida" disabled={ro} trigger={<><FileSpreadsheet size={20} /><span>Mida</span></>} width={170}>
          {["A4", "A3", "A5", "Letter", "Legal"].map((p) => <MenuItem key={p} label={p === "Letter" ? "Carta" : p} checked={st.paperSize === p} onSelect={() => run("paperSize", p)} />)}
        </RDropdown>
        <RDropdown large title="Marges" disabled={ro} trigger={<><Ruler size={20} /><span>Marges</span></>} width={210}>
          <MenuItem label="Normals" hint="Sup./inf. 1,91 cm · esq./dreta 1,78 cm" onSelect={() => run("margins", "normal")} />
          <MenuItem label="Estrets" hint="1,91 cm · 0,64 cm" onSelect={() => run("margins", "narrow")} />
          <MenuItem label="Amples" hint="2,54 cm" onSelect={() => run("margins", "wide")} />
          <MenuSep />
          <MenuItem label="Marges personalitzats…" onSelect={() => run("pageSetup")} />
        </RDropdown>
        <RDropdown large title="Àrea d'impressió" disabled={ro} trigger={<><Printer size={20} /><span className="leading-tight text-center">Àrea<br />d&apos;impressió</span></>} width={210}>
          <MenuItem label="Establir l'àrea d'impressió" onSelect={() => run("printArea", "set")} />
          <MenuItem label="Esborrar l'àrea d'impressió" onSelect={() => run("printArea", "clear")} />
        </RDropdown>
        <RBtn large icon={<Ruler size={20} />} label="Més…" title="Configuració de pàgina" onClick={() => run("pageSetup")} />
      </RGroup>
      <RGroup label="Opcions del full">
        <RStack>
          <RBtn icon={<Grid3x3 size={15} />} label="Veure la quadrícula" title="Veure la quadrícula" active={st.showGridlines} onClick={() => run("toggleGridlines")} />
          <RBtn icon={<Printer size={15} />} label="Imprimir la quadrícula" title="Imprimir la quadrícula" active={st.printGridlines} disabled={ro} onClick={() => run("togglePrintGridlines")} />
        </RStack>
        <RStack>
          <RBtn icon={<Columns3 size={15} />} label="Veure capçaleres" title="Veure les capçaleres" active={st.showHeadings} onClick={() => run("toggleHeadings")} />
          <RBtn icon={<Printer size={15} />} label="Imprimir capçaleres" title="Imprimir les capçaleres" active={st.printHeadings} disabled={ro} onClick={() => run("togglePrintHeadings")} />
        </RStack>
      </RGroup>
      <RGroup label="Imprimir">
        <RBtn large icon={<Printer size={20} />} label="Imprimir" title="Imprimir" shortcut="Ctrl+P" onClick={() => run("print")} />
        <RBtn large icon={<Download size={20} />} label="PDF" title="Descarregar en PDF" onClick={() => run("download", "pdf")} />
      </RGroup>
    </>
  );

  const formulas: ReactNode = (
    <>
      <RGroup label="Biblioteca de funcions">
        <RBtn large icon={<SquareFunction size={20} />} label="Inserir funció" title="Inserir una funció" disabled={ro} onClick={() => run("insertFunction")} />
        <RDropdown large title="Autosuma" disabled={ro} trigger={<><Sigma size={20} /><span>Autosuma</span></>} width={190}>
          <MenuItem label="Suma" onSelect={() => run("autosum", "SUM")} />
          <MenuItem label="Mitjana" onSelect={() => run("autosum", "AVERAGE")} />
          <MenuItem label="Recompte de nombres" onSelect={() => run("autosum", "COUNT")} />
          <MenuItem label="Màxim" onSelect={() => run("autosum", "MAX")} />
          <MenuItem label="Mínim" onSelect={() => run("autosum", "MIN")} />
        </RDropdown>
        <FnLibrary cat="financial" icon={<Euro size={20} />} label="Financeres" run={run} />
        <FnLibrary cat="logical" icon={<Workflow size={20} />} label="Lògiques" run={run} />
        <FnLibrary cat="text" icon={<span className="text-[17px] font-serif font-bold leading-none">A</span>} label="Text" run={run} />
        <FnLibrary cat="date" icon={<CalendarDays size={20} />} label="Data i hora" run={run} />
        <FnLibrary cat="lookup" icon={<Search size={20} />} label="Cerca" run={run} />
        <FnLibrary cat="math" icon={<Calculator size={20} />} label="Matemàtiques" run={run} />
        <FnLibrary cat={["stats", "info"]} icon={<Plus size={20} />} label="Més" run={run} />
      </RGroup>
      <RGroup label="Noms definits">
        <RBtn large icon={<Tag size={20} />} label="Gestor de noms" title="Gestor de noms" shortcut="Ctrl+F3" disabled={ro} onClick={() => run("names")} />
        <RBtn large icon={<Plus size={20} />} label="Definir nom" title="Definir un nom per a la selecció" disabled={ro} onClick={() => run("defineName")} />
      </RGroup>
      <RGroup label="Auditoria de fórmules">
        <RStack>
          <RBtn icon={<ArrowRightToLine size={15} />} label="Rastrejar precedents" title="Ressaltar les cel·les de les quals depèn la fórmula" onClick={() => run("tracePrecedents")} />
          <RBtn icon={<ArrowLeftToLine size={15} />} label="Rastrejar dependents" title="Ressaltar les cel·les que depenen d'aquesta" onClick={() => run("traceDependents")} />
          <RBtn icon={<Eraser size={15} />} label="Treure les marques" title="Treure les marques de rastreig" onClick={() => run("clearTrace")} />
        </RStack>
        <RBtn large icon={<Eye size={20} />} label="Mostrar fórmules" title="Mostrar les fórmules a les cel·les" shortcut="Ctrl+`" active={st.showFormulas} onClick={() => run("toggleFormulas")} />
      </RGroup>
      <RGroup label="Càlcul">
        <RBtn large icon={<RefreshCw size={20} />} label="Recalcular" title="Calcular ara" shortcut="F9" onClick={() => run("recalc")} />
      </RGroup>
    </>
  );

  const data: ReactNode = (
    <>
      <RGroup label="Ordenar i filtrar">
        <RStack>
          <RBtn icon={<ArrowDownAZ size={15} />} title="Ordenar de la A a la Z" disabled={ro} onClick={() => run("sort", true)} />
          <RBtn icon={<ArrowUpZA size={15} />} title="Ordenar de la Z a la A" disabled={ro} onClick={() => run("sort", false)} />
        </RStack>
        <RBtn large icon={<ArrowDownAZ size={20} />} label="Ordenar" title="Ordenació personalitzada" disabled={ro} onClick={() => run("sortCustom")} />
        <RBtn large icon={<Filter size={20} />} label="Filtre" title="Filtre automàtic" shortcut="Ctrl+Maj+L" active={st.hasFilter} disabled={ro} onClick={() => run("toggleFilter")} />
        <RStack>
          <RBtn icon={<FilterX size={15} />} label="Esborrar" title="Esborrar els filtres" disabled={!st.hasFilter || ro} onClick={() => run("clearFilters")} />
          <RBtn icon={<RefreshCw size={15} />} label="Tornar a aplicar" title="Tornar a aplicar el filtre" disabled={!st.hasFilter || ro} onClick={() => run("reapplyFilter")} />
        </RStack>
      </RGroup>
      <RGroup label="Eines de dades">
        <RBtn large icon={<Columns3 size={20} />} label="Text en columnes" title="Dividir el text en columnes" disabled={ro} onClick={() => run("textToColumns")} />
        <RBtn large icon={<CopyMinus size={20} />} label="Treure duplicats" title="Treure les files duplicades" disabled={ro} onClick={() => run("removeDuplicates")} />
        <RBtn large icon={<ListChecks size={20} />} label="Validació" title="Validació de dades" disabled={ro} onClick={() => run("validation")} />
      </RGroup>
      <RGroup label="Previsió">
        <RBtn large icon={<TrendingUp size={20} />} label="Sèrie" title="Emplenar una sèrie" disabled={ro} onClick={() => run("series")} />
      </RGroup>
    </>
  );

  const review: ReactNode = (
    <>
      <RGroup label="Revisió">
        <RBtn large icon={<SpellCheck size={20} />} label="Ortografia" title="Revisar l'ortografia" shortcut="F7" disabled={ro} onClick={() => run("spellcheck")} />
        <div className="flex flex-col justify-center px-4">
          <SelectorIdiomaOrtografia value={st.spellLang} onChange={(v) => run("spellLang", v)} />
        </div>
      </RGroup>
      <RGroup label="Notes">
        <RBtn large icon={<StickyNote size={20} />} label={st.hasNote ? "Editar nota" : "Nota nova"} title="Nota de la cel·la" disabled={ro} onClick={() => run("note")} />
        <RBtn large icon={<Trash2 size={20} />} label="Eliminar nota" title="Eliminar la nota" disabled={ro || !st.hasNote} onClick={() => run("deleteNote")} />
      </RGroup>
      <RGroup label="Llibre">
        <RBtn large icon={<Info size={20} />} label="Estadístiques" title="Estadístiques i propietats del llibre" onClick={() => run("properties")} />
      </RGroup>
    </>
  );

  const view: ReactNode = (
    <>
      <RGroup label="Finestra">
        <RDropdown large title="Immobilitzar panells" trigger={<><Snowflake size={20} /><span className="leading-tight text-center">Immobilitzar<br />panells</span></>} width={250}>
          <MenuItem label="Immobilitzar panells" hint="Files i columnes per sobre i a l'esquerra de la selecció" onSelect={() => run("freeze", "selection")} />
          <MenuItem label="Immobilitzar la fila superior" onSelect={() => run("freeze", "row")} />
          <MenuItem label="Immobilitzar la primera columna" onSelect={() => run("freeze", "col")} />
          <MenuItem label="Alliberar els panells" disabled={!st.frozen} onSelect={() => run("freeze", "none")} />
        </RDropdown>
        <RBtn large icon={<Maximize2 size={20} />} label="Pantalla completa" title="Pantalla completa" active={st.fullscreen} onClick={() => run("fullscreen")} />
      </RGroup>
      <RGroup label="Mostrar">
        <RStack>
          <RBtn icon={<Grid3x3 size={15} />} label="Quadrícula" title="Línies de quadrícula" active={st.showGridlines} onClick={() => run("toggleGridlines")} />
          <RBtn icon={<Columns3 size={15} />} label="Capçaleres" title="Capçaleres de files i columnes" active={st.showHeadings} onClick={() => run("toggleHeadings")} />
          <RBtn icon={<SquareFunction size={15} />} label="Barra de fórmules" title="Barra de fórmules" active={st.showFormulaBar} onClick={() => run("toggleFormulaBar")} />
        </RStack>
        <RBtn large icon={<Eye size={20} />} label="Fórmules" title="Mostrar les fórmules" shortcut="Ctrl+`" active={st.showFormulas} onClick={() => run("toggleFormulas")} />
      </RGroup>
      <RGroup label="Zoom">
        <RDropdown large title="Zoom" trigger={<><ZoomIn size={20} /><span>{st.zoom}%</span></>} width={160}>
          {[50, 75, 90, 100, 110, 125, 150, 200, 300].map((z) => <MenuItem key={z} label={`${z}%`} checked={st.zoom === z} onSelect={() => run("zoom", z)} />)}
        </RDropdown>
        <RBtn large icon={<span className="text-[13px] font-semibold">100</span>} label="100%" title="Zoom al 100%" onClick={() => run("zoom", 100)} />
        <RBtn large icon={<Maximize2 size={20} />} label="Selecció" title="Ajustar el zoom a la selecció" onClick={() => run("zoomSelection")} />
      </RGroup>
    </>
  );

  // Alçada constant de la cinta (la graella no salta en canviar de pestanya)
  const keep = (n: ReactNode) => <><div aria-hidden className="w-0 shrink-0 h-[96px] sm:h-[108px]" />{n}</>;
  const tabs: RibbonTab[] = [
    { id: "home", label: "Inici", content: keep(home) },
    { id: "insert", label: "Inserir", content: keep(insert) },
    { id: "layout", label: "Disposició de pàgina", content: keep(layout) },
    { id: "formulas", label: "Fórmules", content: keep(formulas) },
    { id: "data", label: "Dades", content: keep(data) },
    { id: "review", label: "Revisar", content: keep(review) },
    { id: "view", label: "Visualitza", content: keep(view) },
  ];

  return <Ribbon tabs={tabs} leading={fileMenu} trailing={saveArea} accent={ACCENT} storageKey="clio-sheet-ribbon-collapsed" />;
}
