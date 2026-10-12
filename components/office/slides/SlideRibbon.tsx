"use client";

/**
 * Cinta d'opcions de l'editor de presentacions (estil PowerPoint):
 * Fitxer · Inici · Inserir · Disseny · Transicions · Animacions · Presentació ·
 * Revisar · Visualitza + pestanyes contextuals (Format de forma, Format d'imatge, Taula).
 */

import type { ReactNode } from "react";
import {
  Save, FileDown, FileImage, Printer, Settings2, Keyboard, Undo2, Redo2, ClipboardPaste, Scissors, Copy, Paintbrush, Plus, LayoutTemplate,
  RotateCcw, Layers, Bold, Italic, Underline, Strikethrough, Subscript, Superscript, RemoveFormatting, CaseSensitive, Baseline, Highlighter,
  List, ListOrdered, IndentDecrease, IndentIncrease, AlignLeft, AlignCenter, AlignRight, AlignJustify, AlignVerticalJustifyStart,
  AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, ArrowUpDown, Columns2, Shapes, BringToFront, SendToBack, ArrowUpToLine, ArrowDownToLine,
  Group, Ungroup, AlignStartVertical, AlignCenterVertical, AlignEndVertical, AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal,
  AlignHorizontalDistributeCenter, AlignVerticalDistributeCenter, RotateCw, FlipHorizontal2, FlipVertical2, PaintBucket, PenLine, Sparkles,
  Search, Replace, MousePointerClick, Table2, Image as ImageIcon, ImagePlus, Smile, Type, Link2, Omega, Hash, CalendarDays, BarChart3,
  Clapperboard, Palette, RectangleHorizontal, Play, Presentation, Maximize, BookOpen, EyeOff, SpellCheck, Ruler, Grid3x3, Magnet,
  LayoutGrid, StickyNote, PanelLeft, Square, Crop, Frame, Lock, Unlock, TableCellsMerge, TableCellsSplit, Trash2, Rows3, Columns3,
  BetweenHorizontalStart, BetweenVerticalStart, Blend, Wand2, Timer, WholeWord, Contrast, CopyPlus, Check, Monitor, MoveHorizontal, MoveVertical,
  type LucideIcon,
} from "lucide-react";
import {
  Ribbon, RGroup, RStack, RRow, RBtn, RDropdown, MenuItem, MenuSep, MenuLabel, RCombo, ColorButton, ColorPalette, FONT_FAMILIES, FONT_SIZES,
  type RibbonTab,
} from "@/components/office/common/ribbon";
import { SelectorIdiomaOrtografia } from "@/components/office/common/ortografia/OrtografiaUI";
import {
  round2, type Animation, type AnimationType, type CellBorder, type DashType, type Fill, type LineStyle, type Paragraph, type RunStyle,
  type Shadow, type SlideElement, type TableElement, type TransitionType, type NumberScheme, elementPlainText,
} from "@/lib/office/slides/model";
import { isLineGeometry } from "@/lib/office/slides/geometry";
import { applyTableStyle, darken, lighten, tableDeleteCols, tableDeleteRows, tableInsertCol, tableInsertRow, tableMerge, tableSplit, tableStylePresets, tableHeight } from "@/lib/office/slides/ops";
import { changeLevel } from "@/lib/office/slides/text-ops";
import { ShapeGallery, LayoutGallery, ThemeGallery, VariantGallery, TableGridPicker, IconGallery, SymbolGrid, EffectButton, ShapeIcon } from "./galleries";
import { NumField, SLIDE_SIZES, toCm, fromCm } from "./dialogs";
import { ACCENT } from "./Canvas";
import { cssFont } from "./render";
import type { Ed } from "./SlideEditor";

const I = (C: LucideIcon, s = 15) => <C size={s} strokeWidth={1.75} />;

function LargeLabel({ icon, label }: { icon: ReactNode; label: string }) {
  return <>{icon}<span className="whitespace-nowrap">{label}</span></>;
}

// ─── Presets ─────────────────────────────────────────────────────────────────

const SHADOWS: { label: string; s: Shadow | undefined }[] = [
  { label: "Sense ombra", s: undefined },
  { label: "Exterior suau", s: { color: "#000000", alpha: 0.25, blur: 8, dist: 3, angle: 45 } },
  { label: "Exterior", s: { color: "#000000", alpha: 0.4, blur: 4, dist: 4, angle: 45 } },
  { label: "A sota", s: { color: "#000000", alpha: 0.3, blur: 10, dist: 6, angle: 90 } },
  { label: "Llarga", s: { color: "#000000", alpha: 0.35, blur: 0, dist: 8, angle: 45 } },
  { label: "Difusa", s: { color: "#000000", alpha: 0.18, blur: 18, dist: 0, angle: 0 } },
];

const BULLETS: { label: string; char: string; font?: string }[] = [
  { label: "Pic rodó", char: "•" }, { label: "Cercle buit", char: "○" }, { label: "Quadrat", char: "■" }, { label: "Quadrat buit", char: "□" },
  { label: "Fletxa", char: "➢" }, { label: "Marca de selecció", char: "✓" }, { label: "Guió", char: "–" }, { label: "Estrella", char: "★" }, { label: "Rombe", char: "◆" },
];

const NUMBERINGS: { label: string; scheme: NumberScheme }[] = [
  { label: "1. 2. 3.", scheme: "arabicPeriod" }, { label: "1) 2) 3)", scheme: "arabicParenR" }, { label: "a. b. c.", scheme: "alphaLcPeriod" },
  { label: "A. B. C.", scheme: "alphaUcPeriod" }, { label: "a) b) c)", scheme: "alphaLcParenR" }, { label: "i. ii. iii.", scheme: "romanLcPeriod" }, { label: "I. II. III.", scheme: "romanUcPeriod" },
];

const LINE_WIDTHS = [0.25, 0.5, 0.75, 1, 1.5, 2.25, 3, 4.5, 6];
const DASHES: { id: DashType; label: string; css: string }[] = [
  { id: "solid", label: "Continu", css: "" }, { id: "sysDot", label: "Punts", css: "2 3" }, { id: "sysDash", label: "Guions curts", css: "4 2" },
  { id: "dash", label: "Guions", css: "8 4" }, { id: "dashDot", label: "Guió i punt", css: "8 4 2 4" }, { id: "lgDash", label: "Guions llargs", css: "14 5" },
];

const TRANSITIONS: { id: TransitionType; label: string; icon: LucideIcon }[] = [
  { id: "none", label: "Cap", icon: Square }, { id: "fade", label: "Esvair", icon: Blend }, { id: "push", label: "Empènyer", icon: MoveHorizontal },
  { id: "wipe", label: "Barrar", icon: AlignHorizontalDistributeCenter }, { id: "cover", label: "Cobrir", icon: Layers }, { id: "split", label: "Dividir", icon: Columns2 },
  { id: "zoom", label: "Zoom", icon: Maximize }, { id: "dissolve", label: "Dissoldre", icon: Sparkles }, { id: "cut", label: "Tallar", icon: Scissors },
  { id: "flip", label: "Girar", icon: FlipHorizontal2 },
];

const ANIMATIONS: { id: AnimationType | "none"; label: string; icon: LucideIcon }[] = [
  { id: "none", label: "Cap", icon: Square }, { id: "appear", label: "Aparèixer", icon: Sparkles }, { id: "fade", label: "Esvair", icon: Blend },
  { id: "fly", label: "Entrar volant", icon: MoveVertical }, { id: "wipe", label: "Barrar", icon: AlignHorizontalDistributeCenter },
  { id: "zoom", label: "Zoom", icon: Maximize }, { id: "float", label: "Flotar", icon: ArrowUpToLine },
];

const DIRS: { id: "l" | "r" | "u" | "d"; label: string }[] = [
  { id: "l", label: "Des de la dreta" }, { id: "r", label: "Des de l'esquerra" }, { id: "u", label: "Des de baix" }, { id: "d", label: "Des de dalt" },
];
const ANIM_DIRS: { id: "l" | "r" | "u" | "d"; label: string }[] = [
  { id: "d", label: "Des de baix" }, { id: "u", label: "Des de dalt" }, { id: "l", label: "Des de l'esquerra" }, { id: "r", label: "Des de la dreta" },
];

const FONT_PAIRS: { label: string; heading: string; body: string }[] = [
  { label: "Office", heading: "Calibri Light", body: "Calibri" }, { label: "Arial", heading: "Arial", body: "Arial" },
  { label: "Clàssic", heading: "Georgia", body: "Georgia" }, { label: "Editorial", heading: "Georgia", body: "Lato" },
  { label: "Modern", heading: "Montserrat", body: "Open Sans" }, { label: "Elegant", heading: "Garamond", body: "Garamond" },
  { label: "Segoe", heading: "Segoe UI", body: "Segoe UI" }, { label: "Humanista", heading: "Trebuchet MS", body: "Verdana" },
  { label: "Geomètric", heading: "Century Gothic", body: "Century Gothic" }, { label: "Roboto", heading: "Roboto", body: "Roboto" },
];

// ─── Component ───────────────────────────────────────────────────────────────

export function SlideRibbon({ ed, trailing, tab, onTab, contextual }: { ed: Ed; trailing: ReactNode; tab: string; onTab: (t: string) => void; contextual: string | null }) {
  const r = ed.runStyle;
  const p = ed.para;
  const c = ed.deck.theme?.colors;
  const accents = c ? [c.accent1, c.accent2, c.accent3, c.accent4, c.accent5, c.accent6] : ["#4472C4", "#ED7D31", "#A5A5A5", "#FFC000", "#5B9BD5", "#70AD47"];
  const ro = ed.readOnly;
  const sel = ed.selected;
  const hasSel = sel.length > 0;
  const shapes = sel.filter((e): e is Extract<SlideElement, { type: "shape" | "text" }> => e.type === "shape" || e.type === "text");
  const firstShape = shapes[0];
  const img = ed.single?.type === "image" ? ed.single : null;
  const t = ed.table;
  const textDisabled = ro || !ed.hasText;

  // ─── Accions comunes ──────────────────────────────────────────────────────
  const setFill = (f: Fill) => ed.updateSelected((e) => (e.type === "shape" || e.type === "text" ? { ...e, fill: f } : e));
  const setLine = (patch: Partial<LineStyle> | null) => ed.updateSelected((e) => {
    if (e.type === "shape" || e.type === "text" || e.type === "image") {
      if (patch === null) return { ...e, line: undefined };
      const base: LineStyle = e.line ?? { color: e.type === "image" ? "#000000" : accents[0], width: 1 };
      return { ...e, line: { ...base, ...patch, color: patch.color !== undefined ? patch.color : base.color ?? accents[0] } };
    }
    return e;
  });
  const setShadow = (s: Shadow | undefined) => ed.updateSelected((e) => (e.type === "shape" || e.type === "text" || e.type === "image" ? { ...e, shadow: s } : e));
  const setOpacity = (v: number) => ed.updateSelected((e) => ({ ...e, opacity: v >= 1 ? undefined : Math.max(0, v) }));
  const rotateBy = (d: number) => ed.updateSelected((e) => (e.type === "table" ? e : { ...e, rotation: round2((((e.rotation ?? 0) + d) % 360 + 360) % 360) || undefined }));
  const flip = (axis: "h" | "v") => ed.updateSelected((e) => (axis === "h" ? { ...e, flipH: !e.flipH || undefined } : { ...e, flipV: !e.flipV || undefined }));
  const lineDisplay = firstShape?.line ?? img?.line;

  const fontSize = r.size ? String(round2(r.size)) : "";
  const fontStep = (dir: 1 | -1) => ed.applyRun((x) => {
    const s = x.size ?? 18;
    const steps = FONT_SIZES.map(Number);
    const n = dir > 0 ? steps.find((v) => v > s) ?? Math.round(s * 1.1) : [...steps].reverse().find((v) => v < s) ?? Math.max(1, Math.round(s / 1.1));
    return { size: n };
  });

  const setBullet = (kind: "none" | "bullet" | "number", opts: Partial<Paragraph> = {}) => ed.applyPara((pp) => {
    if (kind === "none") return { bullet: "none", bulletChar: undefined, bulletScheme: undefined, marginLeft: (pp.level ?? 0) * 24 || undefined, indent: undefined };
    return { bullet: kind, ...opts, marginLeft: 20 + (pp.level ?? 0) * 24, indent: -20 };
  });

  const indent = (d: number) => {
    if (ed.editing) {
      ed.applyPara((pp) => {
        const lvl = Math.max(0, Math.min(8, (pp.level ?? 0) + d));
        const bullet = pp.bullet && pp.bullet !== "none";
        return { level: lvl || undefined, marginLeft: (bullet ? 20 : 0) + lvl * 24 };
      });
    } else ed.updateSelected((e) => ((e.type === "shape" || e.type === "text") && e.text ? { ...e, text: { ...e.text, paragraphs: changeLevel(e.text.paragraphs, { start: { p: 0, o: 0 }, end: { p: e.text.paragraphs.length - 1, o: 0 } }, d) } } : e));
  };

  // ─── Taula ────────────────────────────────────────────────────────────────
  const cs = ed.cellSel;
  const range = t ? (cs ? { r0: Math.min(cs.r0, cs.r1), r1: Math.max(cs.r0, cs.r1), c0: Math.min(cs.c0, cs.c1), c1: Math.max(cs.c0, cs.c1) } : { r0: 0, r1: t.rows.length - 1, c0: 0, c1: t.cols.length - 1 }) : null;
  const updTable = (fn: (tb: TableElement) => TableElement | null) => {
    if (!t) return;
    ed.updateSlide((s) => {
      const out = fn(s.elements.find((e) => e.id === t.id) as TableElement);
      return { ...s, elements: out ? s.elements.map((e) => (e.id === t.id ? { ...out, h: round2(tableHeight(out)) } : e)) : s.elements.filter((e) => e.id !== t.id) };
    });
  };
  const inRange = (ri: number, ci: number) => !!range && ri >= range.r0 && ri <= range.r1 && ci >= range.c0 && ci <= range.c1;
  const setCellFill = (f: Fill | undefined) => updTable((tb) => ({ ...tb, rows: tb.rows.map((row, ri) => ({ ...row, cells: row.cells.map((cell, ci) => (inRange(ri, ci) ? { ...cell, fill: f } : cell)) })) }));
  const setBorders = (mode: "all" | "none" | "outer" | "inner" | "top" | "bottom" | "left" | "right", b: CellBorder | null) => updTable((tb) => ({
    ...tb,
    rows: tb.rows.map((row, ri) => ({
      ...row,
      cells: row.cells.map((cell, ci) => {
        if (!inRange(ri, ci) || !range) return cell;
        const cur = { ...(cell.borders ?? {}) };
        const top = ri === range.r0, bottom = ri === range.r1, left = ci === range.c0, right = ci === range.c1;
        const set = (k: "l" | "r" | "t" | "b") => { cur[k] = b; };
        if (mode === "all" || mode === "none") { set("l"); set("r"); set("t"); set("b"); }
        if (mode === "outer") { if (top) set("t"); if (bottom) set("b"); if (left) set("l"); if (right) set("r"); }
        if (mode === "inner") { if (!top) set("t"); if (!bottom) set("b"); if (!left) set("l"); if (!right) set("r"); }
        if (mode === "top" && top) set("t");
        if (mode === "bottom" && bottom) set("b");
        if (mode === "left" && left) set("l");
        if (mode === "right" && right) set("r");
        return { ...cell, borders: cur };
      }),
    })),
  }));
  const borderColor = c?.dk1 ?? "#000000";

  // ─── Transicions i animacions ─────────────────────────────────────────────
  const tr = ed.slide.transition;
  const setTransition = (patch: Partial<NonNullable<typeof tr>>, all = false) => ed.setDeck((d) => ({
    ...d,
    slides: d.slides.map((s, i) => (all || i === ed.index ? { ...s, transition: { type: "fade", durationMs: 700, ...(s.transition ?? {}), ...(all ? { ...tr } : {}), ...patch } } : s)),
  }));
  const anim = ed.single?.animation;
  const setAnim = (patch: Partial<Animation> | null) => {
    const maxOrder = Math.max(-1, ...ed.slide.elements.map((e) => e.animation?.order ?? -1));
    let k = 0;
    ed.updateSelected((e) => {
      if (patch === null) return { ...e, animation: undefined };
      const base: Animation = e.animation ?? { type: "fade", durationMs: 500, order: maxOrder + 1 + k++, trigger: "click" };
      return { ...e, animation: { ...base, ...patch } };
    });
  };
  const moveAnim = (dir: -1 | 1) => {
    if (!ed.single?.animation) return;
    const list = ed.slide.elements.filter((e) => e.animation).sort((a, b) => a.animation!.order - b.animation!.order);
    const i = list.findIndex((e) => e.id === ed.single!.id);
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    const a = list[i], b = list[j];
    ed.updateSlide((s) => ({ ...s, elements: s.elements.map((e) => (e.id === a.id ? { ...e, animation: { ...e.animation!, order: b.animation!.order } } : e.id === b.id ? { ...e, animation: { ...e.animation!, order: a.animation!.order } } : e)) }));
  };
  const animList = ed.slide.elements.filter((e) => e.animation).sort((a, b) => a.animation!.order - b.animation!.order);

  // ─── Pestanyes ────────────────────────────────────────────────────────────
  const fontCombo = (
    <RCombo
      value={r.font ?? ""}
      onCommit={(v) => ed.applyRun({ font: v })}
      options={Array.from(new Set([...(ed.deck.theme ? [ed.deck.theme.fonts.heading, ed.deck.theme.fonts.body] : []), ...FONT_FAMILIES]))}
      title="Tipus de lletra"
      width={138}
      renderOption={(o) => <span style={{ fontFamily: cssFont(o) }}>{o}{ed.deck.theme && (o === ed.deck.theme.fonts.heading || o === ed.deck.theme.fonts.body) ? <span className="text-[10px] text-text-tertiary"> (tema)</span> : null}</span>}
    />
  );
  const sizeCombo = <RCombo value={fontSize} onCommit={(v) => { const n = Number(v.replace(",", ".")); if (n > 0) ed.applyRun({ size: Math.min(400, n) }); }} options={FONT_SIZES} title="Mida de la lletra" width={58} inputMode="decimal" />;

  const fontGroup = (
    <RGroup label="Tipus de lletra">
      <RStack>
        <RRow>
          {fontCombo}{sizeCombo}
          <RBtn title="Augmentar la mida" shortcut="Ctrl+Maj+>" icon={<span className="text-[13px] font-semibold leading-none">A<sup className="text-[8px]">+</sup></span>} onClick={() => fontStep(1)} disabled={textDisabled} />
          <RBtn title="Reduir la mida" shortcut="Ctrl+Maj+<" icon={<span className="text-[11px] font-semibold leading-none">A<sup className="text-[8px]">−</sup></span>} onClick={() => fontStep(-1)} disabled={textDisabled} />
          <RBtn title="Esborrar el format" icon={I(RemoveFormatting)} onClick={ed.clearFormat} disabled={textDisabled} />
        </RRow>
        <RRow>
          <RBtn title="Negreta" shortcut="Ctrl+B" icon={I(Bold)} active={!!r.bold} onClick={() => ed.applyRun({ bold: !r.bold || undefined })} disabled={textDisabled} />
          <RBtn title="Cursiva" shortcut="Ctrl+I" icon={I(Italic)} active={!!r.italic} onClick={() => ed.applyRun({ italic: !r.italic || undefined })} disabled={textDisabled} />
          <RBtn title="Subratllat" shortcut="Ctrl+U" icon={I(Underline)} active={!!r.underline} onClick={() => ed.applyRun({ underline: !r.underline || undefined })} disabled={textDisabled} />
          <RBtn title="Ratllat" icon={I(Strikethrough)} active={!!r.strike} onClick={() => ed.applyRun({ strike: !r.strike || undefined })} disabled={textDisabled} />
          <RBtn title="Ombra del text" icon={<span className="text-[13px] font-bold leading-none" style={{ textShadow: "1px 1px 1px rgba(0,0,0,.45)" }}>S</span>} active={!!r.shadow} onClick={() => ed.applyRun({ shadow: !r.shadow || undefined })} disabled={textDisabled} />
          <RBtn title="Subíndex" icon={I(Subscript)} active={(r.baseline ?? 0) < 0} onClick={() => ed.applyRun({ baseline: (r.baseline ?? 0) < 0 ? undefined : -25 })} disabled={textDisabled} />
          <RBtn title="Superíndex" icon={I(Superscript)} active={(r.baseline ?? 0) > 0} onClick={() => ed.applyRun({ baseline: (r.baseline ?? 0) > 0 ? undefined : 30 })} disabled={textDisabled} />
          <RDropdown title="Majúscules i minúscules" trigger={I(CaseSensitive)} disabled={textDisabled} width={220}>
            <MenuItem label="Tipus oració." onSelect={() => ed.changeCase("sentence")} />
            <MenuItem label="minúscules" onSelect={() => ed.changeCase("lower")} />
            <MenuItem label="MAJÚSCULES" onSelect={() => ed.changeCase("upper")} />
            <MenuItem label="Majúscula A Cada Paraula" onSelect={() => ed.changeCase("title")} />
            <MenuItem label="iNVERTIR mAJÚSCULES" onSelect={() => ed.changeCase("toggle")} />
            <MenuSep />
            <MenuItem label="Versaletes" checked={r.caps === "small"} onSelect={() => ed.applyRun({ caps: r.caps === "small" ? undefined : "small" })} />
            <MenuItem label="Tot en majúscules (format)" checked={r.caps === "all"} onSelect={() => ed.applyRun({ caps: r.caps === "all" ? undefined : "all" })} />
          </RDropdown>
          <RDropdown title="Espaiat entre caràcters" trigger={<span className="text-[11px] font-semibold tracking-widest leading-none">AV</span>} disabled={textDisabled} width={200}>
            {[{ l: "Molt estret", v: -3 }, { l: "Estret", v: -1.5 }, { l: "Normal", v: 0 }, { l: "Ampli", v: 3 }, { l: "Molt ampli", v: 6 }].map((o) => (
              <MenuItem key={o.l} label={o.l} checked={(r.spacing ?? 0) === o.v} onSelect={() => ed.applyRun({ spacing: o.v || undefined })} />
            ))}
          </RDropdown>
          <ColorButton title="Color del text" icon={I(Baseline)} value={r.color} onPick={(h) => ed.applyRun({ color: h })} />
          <ColorButton title="Color de ressaltat" icon={I(Highlighter)} value={r.highlight} onPick={(h) => ed.applyRun({ highlight: h })} noneLabel="Sense ressaltat" onNone={() => ed.applyRun({ highlight: undefined })} />
        </RRow>
      </RStack>
    </RGroup>
  );

  const paraGroup = (
    <RGroup label="Paràgraf">
      <RStack>
        <RRow>
          <RBtn title="Pics" icon={I(List)} active={p?.bullet === "bullet"} onClick={() => setBullet(p?.bullet === "bullet" ? "none" : "bullet", { bulletChar: "•" })} disabled={textDisabled} />
          <RDropdown title="Estils de pics" trigger={null} disabled={textDisabled} width={210}>
            <MenuItem label="Cap" onSelect={() => setBullet("none")} checked={!p || p.bullet === "none"} />
            {BULLETS.map((b) => <MenuItem key={b.char} icon={<span className="text-[14px]">{b.char}</span>} label={b.label} checked={p?.bullet === "bullet" && p.bulletChar === b.char} onSelect={() => setBullet("bullet", { bulletChar: b.char, bulletFont: "Arial" })} />)}
            <MenuSep />
            <MenuLabel>Color del pic</MenuLabel>
            <ColorPalette value={p?.bulletColor} onPick={(h) => ed.applyPara({ bulletColor: h })} noneLabel="Automàtic" onNone={() => ed.applyPara({ bulletColor: undefined })} />
          </RDropdown>
          <RBtn title="Numeració" icon={I(ListOrdered)} active={p?.bullet === "number"} onClick={() => setBullet(p?.bullet === "number" ? "none" : "number", { bulletScheme: "arabicPeriod" })} disabled={textDisabled} />
          <RDropdown title="Estils de numeració" trigger={null} disabled={textDisabled} width={190}>
            <MenuItem label="Cap" onSelect={() => setBullet("none")} />
            {NUMBERINGS.map((n) => <MenuItem key={n.scheme} label={n.label} checked={p?.bullet === "number" && (p.bulletScheme ?? "arabicPeriod") === n.scheme} onSelect={() => setBullet("number", { bulletScheme: n.scheme })} />)}
            <MenuSep />
            <MenuItem label="Començar per…" onSelect={() => { const v = window.prompt("Començar la numeració per", String(p?.bulletStart ?? 1)); const n = Number(v); if (v && n > 0) ed.applyPara({ bulletStart: n === 1 ? undefined : Math.round(n) }); }} />
          </RDropdown>
          <RBtn title="Reduir el nivell de la llista" shortcut="Maj+Tab" icon={I(IndentDecrease)} onClick={() => indent(-1)} disabled={textDisabled} />
          <RBtn title="Augmentar el nivell de la llista" shortcut="Tab" icon={I(IndentIncrease)} onClick={() => indent(1)} disabled={textDisabled} />
          <RDropdown title="Interlineat" trigger={I(ArrowUpDown)} disabled={textDisabled} width={210}>
            {[1, 1.15, 1.5, 2, 2.5, 3].map((v) => <MenuItem key={v} label={v.toLocaleString("ca-ES")} checked={(p?.lineSpacing ?? 1) === v && !p?.lineSpacingPt} onSelect={() => ed.applyPara({ lineSpacing: v, lineSpacingPt: undefined })} />)}
            <MenuSep />
            <MenuLabel>Espai entre paràgrafs</MenuLabel>
            {[0, 6, 12, 18].map((v) => <MenuItem key={"b" + v} label={`Abans: ${v} pt`} checked={(p?.spaceBefore ?? 0) === v} onSelect={() => ed.applyPara({ spaceBefore: v || undefined })} />)}
            {[0, 6, 12].map((v) => <MenuItem key={"a" + v} label={`Després: ${v} pt`} checked={(p?.spaceAfter ?? 0) === v} onSelect={() => ed.applyPara({ spaceAfter: v || undefined })} />)}
          </RDropdown>
          <RDropdown title="Columnes" trigger={I(Columns2)} disabled={textDisabled} width={150}>
            {[1, 2, 3].map((n) => <MenuItem key={n} label={n === 1 ? "Una columna" : `${n} columnes`} checked={(ed.body?.columns ?? 1) === n} onSelect={() => ed.applyBody({ columns: n > 1 ? n : undefined })} />)}
          </RDropdown>
        </RRow>
        <RRow>
          <RBtn title="Alinear a l'esquerra" shortcut="Ctrl+L" icon={I(AlignLeft)} active={(p?.align ?? "left") === "left"} onClick={() => ed.applyPara({ align: "left" })} disabled={textDisabled} />
          <RBtn title="Centrar" shortcut="Ctrl+E" icon={I(AlignCenter)} active={p?.align === "center"} onClick={() => ed.applyPara({ align: "center" })} disabled={textDisabled} />
          <RBtn title="Alinear a la dreta" shortcut="Ctrl+R" icon={I(AlignRight)} active={p?.align === "right"} onClick={() => ed.applyPara({ align: "right" })} disabled={textDisabled} />
          <RBtn title="Justificar" shortcut="Ctrl+J" icon={I(AlignJustify)} active={p?.align === "justify"} onClick={() => ed.applyPara({ align: "justify" })} disabled={textDisabled} />
          <RDropdown title="Alinear el text verticalment" trigger={I(ed.body?.vAlign === "middle" ? AlignVerticalJustifyCenter : ed.body?.vAlign === "bottom" ? AlignVerticalJustifyEnd : AlignVerticalJustifyStart)} disabled={textDisabled} width={170}>
            <MenuItem icon={I(AlignVerticalJustifyStart, 14)} label="Dalt" checked={(ed.body?.vAlign ?? "top") === "top"} onSelect={() => ed.applyBody({ vAlign: "top" })} />
            <MenuItem icon={I(AlignVerticalJustifyCenter, 14)} label="Mig" checked={ed.body?.vAlign === "middle"} onSelect={() => ed.applyBody({ vAlign: "middle" })} />
            <MenuItem icon={I(AlignVerticalJustifyEnd, 14)} label="Baix" checked={ed.body?.vAlign === "bottom"} onSelect={() => ed.applyBody({ vAlign: "bottom" })} />
          </RDropdown>
          <RDropdown title="Direcció del text" trigger={<span className="text-[11px] font-semibold leading-none [writing-mode:vertical-rl]">A↓</span>} disabled={textDisabled} width={190}>
            <MenuItem label="Horitzontal" checked={(ed.body?.vert ?? "horz") === "horz"} onSelect={() => ed.applyBody({ vert: undefined })} />
            <MenuItem label="Girar el text 90°" checked={ed.body?.vert === "vert"} onSelect={() => ed.applyBody({ vert: "vert" })} />
            <MenuItem label="Girar el text 270°" checked={ed.body?.vert === "vert270"} onSelect={() => ed.applyBody({ vert: "vert270" })} />
          </RDropdown>
          <RDropdown title="Ajust automàtic" trigger={<span className="text-[10.5px] font-semibold leading-none">Aa↕</span>} disabled={textDisabled} width={250}>
            <MenuItem label="No ajustar automàticament" checked={(ed.body?.autofit ?? "none") === "none"} onSelect={() => ed.applyBody({ autofit: "none", fontScale: undefined })} />
            <MenuItem label="Reduir el text si no hi cap" checked={ed.body?.autofit === "shrink"} onSelect={() => ed.applyBody({ autofit: "shrink" })} />
            <MenuItem label="Ajustar la forma al text" checked={ed.body?.autofit === "resize"} onSelect={() => ed.applyBody({ autofit: "resize", fontScale: undefined })} />
            <MenuSep />
            <MenuItem label="Ajustar el text a la forma (salt de línia)" checked={ed.body?.wrap !== false} onSelect={() => ed.applyBody({ wrap: ed.body?.wrap === false ? true : false })} />
          </RDropdown>
        </RRow>
      </RStack>
    </RGroup>
  );

  const arrangeMenu = (
    <RDropdown title="Organitzar" large trigger={<LargeLabel icon={I(Layers, 20)} label="Organitzar" />} disabled={ro || !hasSel} width={260}>
      <MenuLabel>Ordenar</MenuLabel>
      <MenuItem icon={I(BringToFront, 14)} label="Portar al davant" onSelect={() => ed.arrange("front")} />
      <MenuItem icon={I(ArrowUpToLine, 14)} label="Portar endavant" onSelect={() => ed.arrange("forward")} />
      <MenuItem icon={I(ArrowDownToLine, 14)} label="Enviar enrere" onSelect={() => ed.arrange("backward")} />
      <MenuItem icon={I(SendToBack, 14)} label="Enviar al fons" onSelect={() => ed.arrange("back")} />
      <MenuSep />
      <MenuLabel>Agrupar</MenuLabel>
      <MenuItem icon={I(Group, 14)} label="Agrupar" shortcut="Ctrl+G" disabled={sel.length < 2} onSelect={ed.group} />
      <MenuItem icon={I(Ungroup, 14)} label="Desagrupar" shortcut="Ctrl+Maj+G" disabled={!sel.some((e) => e.groupId)} onSelect={ed.ungroup} />
      <MenuSep />
      <MenuLabel>{sel.length > 1 ? "Alinear els objectes" : "Alinear a la diapositiva"}</MenuLabel>
      <MenuItem icon={I(AlignStartVertical, 14)} label="Alinear a l'esquerra" onSelect={() => ed.align("left")} />
      <MenuItem icon={I(AlignCenterVertical, 14)} label="Alinear al centre" onSelect={() => ed.align("center")} />
      <MenuItem icon={I(AlignEndVertical, 14)} label="Alinear a la dreta" onSelect={() => ed.align("right")} />
      <MenuItem icon={I(AlignStartHorizontal, 14)} label="Alinear a dalt" onSelect={() => ed.align("top")} />
      <MenuItem icon={I(AlignCenterHorizontal, 14)} label="Alinear al mig" onSelect={() => ed.align("middle")} />
      <MenuItem icon={I(AlignEndHorizontal, 14)} label="Alinear a baix" onSelect={() => ed.align("bottom")} />
      <MenuItem icon={I(AlignHorizontalDistributeCenter, 14)} label="Distribuir horitzontalment" disabled={sel.length < 2} onSelect={() => ed.distribute("h")} />
      <MenuItem icon={I(AlignVerticalDistributeCenter, 14)} label="Distribuir verticalment" disabled={sel.length < 2} onSelect={() => ed.distribute("v")} />
      <MenuSep />
      <MenuLabel>Girar</MenuLabel>
      <MenuItem icon={I(RotateCw, 14)} label="Girar 90° a la dreta" onSelect={() => rotateBy(90)} />
      <MenuItem icon={I(RotateCcw, 14)} label="Girar 90° a l'esquerra" onSelect={() => rotateBy(-90)} />
      <MenuItem icon={I(FlipVertical2, 14)} label="Capgirar verticalment" onSelect={() => flip("v")} />
      <MenuItem icon={I(FlipHorizontal2, 14)} label="Capgirar horitzontalment" onSelect={() => flip("h")} />
      <MenuSep />
      <MenuItem icon={sel.every((e) => e.locked) ? I(Unlock, 14) : I(Lock, 14)} label={sel.every((e) => e.locked) ? "Desbloquejar" : "Bloquejar"} onSelect={ed.toggleLock} />
      <MenuItem icon={I(MousePointerClick, 14)} label="Panell de selecció" onSelect={() => ed.setSelPane(true)} />
    </RDropdown>
  );

  const quickStyles = (
    <RDropdown title="Estils ràpids" large trigger={<LargeLabel icon={I(Palette, 20)} label="Estils ràpids" />} disabled={ro || !shapes.length} width={262}>
      <div className="grid grid-cols-6 gap-6 px-10 py-6">
        {accents.flatMap((a, i) => [
          { key: `s${i}`, fill: { type: "solid", color: a } as Fill, line: { color: darken(a, 0.25), width: 1 } as LineStyle, text: "#FFFFFF" },
          { key: `l${i}`, fill: { type: "solid", color: lighten(a, 0.8) } as Fill, line: { color: a, width: 1 } as LineStyle, text: darken(a, 0.45) },
          { key: `o${i}`, fill: { type: "none" } as Fill, line: { color: a, width: 2 } as LineStyle, text: a },
          { key: `g${i}`, fill: { type: "gradient", kind: "linear", angle: 90, stops: [{ pos: 0, color: lighten(a, 0.35) }, { pos: 1, color: darken(a, 0.15) }] } as Fill, line: { color: null, width: 0 } as LineStyle, text: "#FFFFFF" },
        ]).sort((x, y) => x.key[0].localeCompare(y.key[0])).map((st) => (
          <button
            key={st.key}
            type="button"
            title="Aplicar l'estil"
            aria-label="Estil ràpid"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => ed.updateSelected((e) => (e.type === "shape" || e.type === "text") ? {
              ...e, fill: st.fill, line: st.line.color ? st.line : undefined,
              text: e.text ? { ...e.text, paragraphs: e.text.paragraphs.map((pp) => ({ ...pp, runs: pp.runs.map((x) => ({ ...x, color: st.text })), defaults: { ...(pp.defaults ?? {}), color: st.text } })) } : e.text,
            } : e)}
            className="w-[34px] h-[26px] rounded-[4px] text-[11px] font-semibold flex items-center justify-center hover:scale-105 transition-transform"
            style={{ background: st.fill.type === "solid" ? st.fill.color : st.fill.type === "gradient" ? `linear-gradient(180deg, ${st.fill.stops[0].color}, ${st.fill.stops[1].color})` : "#fff", border: st.line.color ? `${Math.min(2, st.line.width)}px solid ${st.line.color}` : "none", color: st.text }}
          >Abc</button>
        ))}
      </div>
    </RDropdown>
  );

  const fillMenu = (
    <RDropdown title="Emplenament de la forma" trigger={<span className="flex flex-col items-center leading-none">{I(PaintBucket)}<span className="block w-[16px] h-[3px] mt-[2px] rounded-[1px]" style={{ background: firstShape?.fill?.type === "solid" ? firstShape.fill.color : "transparent", outline: firstShape?.fill?.type === "solid" ? undefined : "1px dashed #cbd5e1" }} /></span>} disabled={ro || !shapes.length} width={250}>
      <ColorPalette value={firstShape?.fill?.type === "solid" ? firstShape.fill.color : null} onPick={(h) => setFill({ type: "solid", color: h })} noneLabel="Sense emplenament" onNone={() => setFill({ type: "none" })} />
      <MenuSep />
      <MenuLabel>Degradats</MenuLabel>
      <div className="grid grid-cols-6 gap-4 px-10 pb-6">
        {accents.map((a, i) => [
          { type: "gradient", kind: "linear", angle: 90, stops: [{ pos: 0, color: lighten(a, 0.5) }, { pos: 1, color: a }] },
          { type: "gradient", kind: "linear", angle: 0, stops: [{ pos: 0, color: a }, { pos: 1, color: lighten(a, 0.6) }] },
        ].map((g, k) => (
          <button key={`${i}-${k}`} type="button" aria-label="Degradat" onMouseDown={(e) => e.preventDefault()} onClick={() => setFill(g as Fill)} className="w-[30px] h-[20px] rounded-[3px] border border-black/10" style={{ background: `linear-gradient(${(g.angle + 90) % 360}deg, ${g.stops[0].color}, ${g.stops[1].color})` }} />
        ))).flat()}
      </div>
      <MenuItem label="Transparència: 0%" checked={(firstShape?.fill?.type === "solid" ? firstShape.fill.alpha ?? 1 : 1) === 1} onSelect={() => ed.updateSelected((e) => ((e.type === "shape" || e.type === "text") && e.fill?.type === "solid" ? { ...e, fill: { ...e.fill, alpha: undefined } } : e))} />
      {[0.25, 0.5, 0.75].map((v) => <MenuItem key={v} label={`Transparència: ${Math.round(v * 100)}%`} checked={firstShape?.fill?.type === "solid" && Math.abs((firstShape.fill.alpha ?? 1) - (1 - v)) < 0.01} onSelect={() => ed.updateSelected((e) => ((e.type === "shape" || e.type === "text") && e.fill?.type === "solid" ? { ...e, fill: { ...e.fill, alpha: 1 - v } } : e))} />)}
      <MenuSep />
      <MenuItem icon={I(PaintBucket, 14)} label="Fons de diapositiva…" onSelect={() => ed.openDialog({ kind: "background" })} />
    </RDropdown>
  );

  const lineMenu = (
    <RDropdown title="Contorn" trigger={<span className="flex flex-col items-center leading-none">{I(PenLine)}<span className="block w-[16px] h-[3px] mt-[2px] rounded-[1px]" style={{ background: lineDisplay?.color ?? "transparent", outline: lineDisplay?.color ? undefined : "1px dashed #cbd5e1" }} /></span>} disabled={ro || (!shapes.length && !img)} width={250}>
      <ColorPalette value={lineDisplay?.color} onPick={(h) => setLine({ color: h })} noneLabel="Sense contorn" onNone={() => setLine(null)} />
      <MenuSep />
      <MenuLabel>Gruix</MenuLabel>
      {LINE_WIDTHS.map((w) => (
        <MenuItem key={w} checked={lineDisplay?.width === w} onSelect={() => setLine({ width: w })} label={<span className="flex items-center gap-8"><span className="inline-block w-[60px] bg-current" style={{ height: Math.max(1, w) }} /> {w.toLocaleString("ca-ES")} pt</span>} />
      ))}
      <MenuSep />
      <MenuLabel>Guions</MenuLabel>
      {DASHES.map((d) => (
        <MenuItem key={d.id} checked={(lineDisplay?.dash ?? "solid") === d.id} onSelect={() => setLine({ dash: d.id === "solid" ? undefined : d.id })} label={<span className="flex items-center gap-8"><svg width="60" height="4"><line x1="0" y1="2" x2="60" y2="2" stroke="currentColor" strokeWidth="2" strokeDasharray={d.css} /></svg>{d.label}</span>} />
      ))}
      {firstShape && isLineGeometry(firstShape.geometry) && (
        <>
          <MenuSep />
          <MenuLabel>Fletxes</MenuLabel>
          <MenuItem label="Sense fletxes" onSelect={() => setLine({ head: undefined, tail: undefined })} />
          <MenuItem label="Fletxa al final" onSelect={() => setLine({ head: undefined, tail: "triangle" })} />
          <MenuItem label="Fletxa a l'inici" onSelect={() => setLine({ head: "triangle", tail: undefined })} />
          <MenuItem label="Fletxes als dos extrems" onSelect={() => setLine({ head: "triangle", tail: "triangle" })} />
          <MenuItem label="Punta oberta" onSelect={() => setLine({ tail: "arrow" })} />
          <MenuItem label="Punt rodó" onSelect={() => setLine({ tail: "oval" })} />
        </>
      )}
    </RDropdown>
  );

  const effectsMenu = (
    <RDropdown title="Efectes" trigger={I(Sparkles)} disabled={ro || (!shapes.length && !img)} width={230}>
      <MenuLabel>Ombra</MenuLabel>
      {SHADOWS.map((s) => <MenuItem key={s.label} label={s.label} checked={JSON.stringify((firstShape ?? img)?.shadow) === JSON.stringify(s.s)} onSelect={() => setShadow(s.s)} />)}
      <MenuSep />
      <MenuLabel>Opacitat de l&apos;objecte</MenuLabel>
      {[1, 0.85, 0.7, 0.5, 0.3].map((v) => <MenuItem key={v} label={`${Math.round(v * 100)}%`} checked={((sel[0]?.opacity ?? 1) === v)} onSelect={() => setOpacity(v)} />)}
    </RDropdown>
  );

  const newSlideBtn = (
    <div className="flex items-stretch">
      <RBtn large title="Diapositiva nova" shortcut="Ctrl+M" icon={I(Plus, 20)} label="Diapositiva nova" onClick={() => ed.newSlide()} disabled={ro} />
      <RDropdown title="Triar el disseny de la diapositiva nova" trigger={null} large disabled={ro} width={480} className="!min-w-[16px] !px-1">
        <LayoutGallery deck={ed.deck} onPick={(l) => ed.newSlide(l)} />
      </RDropdown>
    </div>
  );

  const editGroup = (
    <RGroup label="Edició">
      <RStack>
        <RBtn title="Cercar" shortcut="Ctrl+F" icon={I(Search)} label="Cercar" onClick={() => ed.openDialog({ kind: "find" })} />
        <RBtn title="Reemplaçar" shortcut="Ctrl+H" icon={I(Replace)} label="Reemplaçar" onClick={() => ed.openDialog({ kind: "find", replace: true })} disabled={ro} />
        <RDropdown title="Seleccionar" trigger={<span className="inline-flex items-center gap-5">{I(MousePointerClick)}<span>Seleccionar</span></span>} width={210}>
          <MenuItem label="Seleccionar-ho tot" shortcut="Ctrl+A" onSelect={ed.selectAll} />
          <MenuItem label="Panell de selecció" checked={ed.selPane} onSelect={() => ed.setSelPane(!ed.selPane)} />
        </RDropdown>
      </RStack>
    </RGroup>
  );

  const shapesDropdown = (large = true) => (
    <RDropdown title="Formes" large={large} trigger={large ? <LargeLabel icon={I(Shapes, 20)} label="Formes" /> : I(Shapes)} disabled={ro} width={330}>
      <ShapeGallery onPick={ed.startDraw} recent={ed.recentShapes} />
    </RDropdown>
  );

  const inici: RibbonTab = {
    id: "inici",
    label: "Inici",
    content: (
      <>
        <RGroup label="Desfer">
          <RStack>
            <RBtn title="Desfer" shortcut="Ctrl+Z" icon={I(Undo2)} onClick={ed.undo} disabled={!ed.canUndo || ro} />
            <RBtn title="Refer" shortcut="Ctrl+Y" icon={I(Redo2)} onClick={ed.redo} disabled={!ed.canRedo || ro} />
          </RStack>
        </RGroup>
        <RGroup label="Porta-retalls">
          <RBtn large title="Enganxar" shortcut="Ctrl+V" icon={I(ClipboardPaste, 20)} label="Enganxar" onClick={ed.paste} disabled={ro} />
          <RStack>
            <RBtn title="Retallar" shortcut="Ctrl+X" icon={I(Scissors)} onClick={ed.cut} disabled={ro} />
            <RBtn title="Copiar" shortcut="Ctrl+C" icon={I(Copy)} onClick={ed.copy} />
            <RBtn title="Copiar el format" icon={I(Paintbrush)} active={ed.painter} onClick={ed.togglePainter} disabled={ro || (!ed.single && !ed.painter)} />
          </RStack>
        </RGroup>
        <RGroup label="Diapositives">
          {newSlideBtn}
          <RStack>
            <RDropdown title="Disseny" trigger={<span className="inline-flex items-center gap-5">{I(LayoutTemplate)}<span className="hidden lg:inline">Disseny</span></span>} disabled={ro} width={480}>
              <LayoutGallery deck={ed.deck} onPick={ed.setLayout} current={ed.slide.layout} />
            </RDropdown>
            <RBtn title="Restablir la diapositiva" icon={I(RotateCcw)} label="Restablir" onClick={ed.resetSlide} disabled={ro} />
            <RDropdown title="Secció" trigger={<span className="inline-flex items-center gap-5">{I(Layers)}<span className="hidden lg:inline">Secció</span></span>} disabled={ro} width={220}>
              <MenuItem label={ed.slide.section ? "Canviar el nom de la secció…" : "Afegir una secció…"} onSelect={ed.addSection} />
              {ed.slide.section && <MenuItem label="Treure la secció" onSelect={() => ed.updateSlide((s) => ({ ...s, section: undefined }))} />}
            </RDropdown>
          </RStack>
        </RGroup>
        {fontGroup}
        {paraGroup}
        <RGroup label="Dibuix">
          {shapesDropdown()}
          {arrangeMenu}
          {quickStyles}
          <RStack>
            {fillMenu}
            {lineMenu}
            {effectsMenu}
          </RStack>
        </RGroup>
        {editGroup}
      </>
    ),
  };

  const wordArt: { label: string; run: RunStyle }[] = [
    { label: "Ombra", run: { bold: true, color: c?.dk1 ?? "#000000", shadow: true } },
    { label: "Accent amb contorn", run: { bold: true, color: accents[0], outline: { color: "#FFFFFF", width: 1.5 }, shadow: true } },
    { label: "Contorn", run: { bold: true, color: "#FFFFFF", outline: { color: accents[1], width: 2 } } },
    { label: "Elegant", run: { italic: true, color: accents[4], font: "Georgia" } },
    { label: "Impacte", run: { font: "Impact", caps: "all", color: accents[3], outline: { color: c?.dk1 ?? "#000000", width: 1 } } },
    { label: "Espaiat", run: { bold: true, caps: "all", spacing: 6, color: c?.dk2 ?? "#44546A" } },
    { label: "Neó", run: { bold: true, color: "#FFFFFF", outline: { color: accents[5], width: 1.5 }, shadow: true } },
    { label: "Subtil", run: { color: lighten(c?.dk1 ?? "#000000", 0.35), font: "Calibri Light" } },
  ];

  const inserir: RibbonTab = {
    id: "inserir",
    label: "Inserir",
    content: (
      <>
        <RGroup label="Diapositives">{newSlideBtn}</RGroup>
        <RGroup label="Taules">
          <RDropdown title="Taula" large trigger={<LargeLabel icon={I(Table2, 20)} label="Taula" />} disabled={ro}>
            <TableGridPicker onPick={ed.insertTable} onMore={() => ed.openDialog({ kind: "table" })} />
          </RDropdown>
        </RGroup>
        <RGroup label="Imatges">
          <RDropdown title="Imatges" large trigger={<LargeLabel icon={I(ImageIcon, 20)} label="Imatges" />} disabled={ro} width={230}>
            <MenuItem icon={I(ImagePlus, 14)} label="Aquest dispositiu…" onSelect={() => ed.pickImage()} />
            <MenuItem icon={I(Link2, 14)} label="Des d'una adreça…" onSelect={() => ed.openDialog({ kind: "imageUrl" })} />
            <MenuSep />
            <div className="px-10 pb-4 text-[11px] text-text-tertiary">També podeu arrossegar o enganxar imatges a la diapositiva.</div>
          </RDropdown>
          <RDropdown title="Icones" large trigger={<LargeLabel icon={I(Smile, 20)} label="Icones" />} disabled={ro} width={300}>
            <IconGallery onPick={ed.insertIcon} color={accents[0]} />
          </RDropdown>
        </RGroup>
        <RGroup label="Il·lustracions">
          {shapesDropdown()}
          <RBtn large title="Gràfic" icon={I(BarChart3, 20)} label="Gràfic" onClick={() => ed.openDialog({ kind: "chart" })} disabled={ro} />
        </RGroup>
        <RGroup label="Enllaços">
          <RBtn large title="Enllaç" shortcut="Ctrl+K" icon={I(Link2, 20)} label="Enllaç" onClick={() => ed.openDialog({ kind: "link" })} disabled={ro || !hasSel} />
        </RGroup>
        <RGroup label="Text">
          <RBtn large title="Quadre de text" icon={I(Type, 20)} label="Quadre de text" onClick={() => ed.startDraw("text")} active={ed.drawMode === "text"} disabled={ro} />
          <RDropdown title="WordArt" large trigger={<LargeLabel icon={<span className="text-[19px] font-black italic leading-none" style={{ color: ACCENT, textShadow: "1px 1px 0 rgba(0,0,0,.2)" }}>A</span>} label="WordArt" />} disabled={ro} width={300}>
            <div className="grid grid-cols-4 gap-6 p-10">
              {wordArt.map((w) => (
                <button
                  key={w.label}
                  type="button"
                  title={w.label}
                  aria-label={`WordArt: ${w.label}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    const W = ed.deck.widthPt, H = ed.deck.heightPt;
                    const size = Math.round(H / 7.5);
                    const run: RunStyle = { font: ed.deck.theme?.fonts.heading ?? "Calibri Light", size, ...w.run };
                    ed.addElements([{
                      type: "text", id: `wa${Date.now()}`, name: "WordArt", x: round2(W * 0.15), y: round2(H * 0.38), w: round2(W * 0.7), h: round2(size * 1.6),
                      geometry: "rect", fill: { type: "none" },
                      text: { paragraphs: [{ align: "center", bullet: "none", runs: [{ ...run, text: "El vostre text aquí" }], defaults: run }], vAlign: "middle", autofit: "resize", wrap: true, insets: { l: 7.2, t: 3.6, r: 7.2, b: 3.6 } },
                    }]);
                  }}
                  className="h-[46px] rounded-[6px] border border-border hover:border-[#b7472a] flex items-center justify-center"
                >
                  <span style={{ fontFamily: cssFont(w.run.font ?? ed.deck.theme?.fonts.heading), fontSize: 24, fontWeight: w.run.bold ? 700 : 400, fontStyle: w.run.italic ? "italic" : undefined, color: w.run.color, WebkitTextStroke: w.run.outline ? `${w.run.outline.width * 0.6}px ${w.run.outline.color}` : undefined, textShadow: w.run.shadow ? "1px 1px 2px rgba(0,0,0,.45)" : undefined, letterSpacing: w.run.spacing ? 2 : undefined, textTransform: w.run.caps === "all" ? "uppercase" : undefined }}>A</span>
                </button>
              ))}
            </div>
          </RDropdown>
          <RStack>
            <RBtn title="Capçalera i peu de pàgina" icon={I(Rows3)} label="Capçalera i peu" onClick={() => ed.openDialog({ kind: "headerFooter" })} disabled={ro} />
            <RBtn title="Data i hora" icon={I(CalendarDays)} label="Data i hora" onClick={() => ed.insertField("datetime")} disabled={ro} />
            <RBtn title="Número de diapositiva" icon={I(Hash)} label="Número" onClick={() => ed.insertField("slidenum")} disabled={ro} />
          </RStack>
        </RGroup>
        <RGroup label="Símbols">
          <RDropdown title="Símbol" large trigger={<LargeLabel icon={I(Omega, 20)} label="Símbol" />} disabled={ro} width={300}>
            <SymbolGrid onPick={ed.insertSymbol} />
          </RDropdown>
        </RGroup>
        <RGroup label="Multimèdia">
          <RBtn large title="Vídeo en línia (enllaç)" icon={I(Clapperboard, 20)} label="Vídeo" disabled={ro} onClick={() => {
            const url = window.prompt("Adreça del vídeo (YouTube, Vimeo…)");
            if (!url) return;
            const W = ed.deck.widthPt, H = ed.deck.heightPt;
            ed.addElements([{
              type: "shape", id: `v${Date.now()}`, name: "Vídeo en línia", x: round2(W * 0.25), y: round2(H * 0.25), w: round2(W * 0.5), h: round2(H * 0.5),
              geometry: "rect", fill: { type: "solid", color: "#1F1F1F" }, link: /^https?:/i.test(url) ? url : `https://${url}`,
              text: { paragraphs: [{ align: "center", bullet: "none", runs: [{ text: "▶", size: Math.round(H / 8), color: "#FFFFFF" }] }, { align: "center", bullet: "none", runs: [{ text: "Reproduir el vídeo", size: 14, color: "#DDDDDD" }] }], vAlign: "middle" },
            }]);
          }} />
        </RGroup>
      </>
    ),
  };

  const changeFonts = (pair: { heading: string; body: string }) => ed.setDeck((d) => {
    const old = d.theme?.fonts ?? { heading: "Calibri Light", body: "Calibri" };
    const map = (f: string | undefined, title: boolean) => (!f || f === old.heading || f === old.body ? (title ? pair.heading : pair.body) : f);
    const fixRuns = (paras: Paragraph[], title: boolean) => paras.map((pp) => ({ ...pp, runs: pp.runs.map((x) => ({ ...x, font: map(x.font, title) })), defaults: pp.defaults ? { ...pp.defaults, font: map(pp.defaults.font, title) } : pp.defaults }));
    return {
      ...d,
      theme: { ...(d.theme ?? { fonts: old, colors: { dk1: "#000000", lt1: "#FFFFFF", dk2: "#44546A", lt2: "#E7E6E6", accent1: "#4472C4", accent2: "#ED7D31", accent3: "#A5A5A5", accent4: "#FFC000", accent5: "#5B9BD5", accent6: "#70AD47", hlink: "#0563C1", folHlink: "#954F72" } }), fonts: { ...pair } },
      slides: d.slides.map((s) => ({
        ...s,
        elements: s.elements.map((e) => {
          const title = e.placeholder === "title" || e.placeholder === "ctrTitle";
          if ((e.type === "text" || e.type === "shape") && e.text) return { ...e, text: { ...e.text, paragraphs: fixRuns(e.text.paragraphs, title) } };
          if (e.type === "table") return { ...e, rows: e.rows.map((row) => ({ ...row, cells: row.cells.map((cell) => ({ ...cell, text: { ...cell.text, paragraphs: fixRuns(cell.text.paragraphs, false) } })) })) };
          return e;
        }),
      })),
    };
  });

  const disseny: RibbonTab = {
    id: "disseny",
    label: "Disseny",
    content: (
      <>
        <RGroup label="Temes">
          <div className="hidden md:block"><ThemeGallery deck={ed.deck} onPick={ed.applyTheme} compact /></div>
          <RDropdown title="Tots els temes" large trigger={<LargeLabel icon={I(Palette, 20)} label="Temes" />} disabled={ro} width={470}>
            <ThemeGallery deck={ed.deck} onPick={ed.applyTheme} />
          </RDropdown>
        </RGroup>
        <RGroup label="Variants">
          <RDropdown title="Colors" large trigger={<LargeLabel icon={<span className="flex">{accents.slice(0, 4).map((a, i) => <span key={i} className="w-[5px] h-[18px]" style={{ background: a }} />)}</span>} label="Colors" />} disabled={ro} width={230}>
            <VariantGallery onPick={ed.applyVariant} />
          </RDropdown>
          <RDropdown title="Tipus de lletra del tema" large trigger={<LargeLabel icon={<span className="text-[18px] leading-none" style={{ fontFamily: cssFont(ed.deck.theme?.fonts.heading) }}>Aa</span>} label="Lletres" />} disabled={ro} width={250}>
            {FONT_PAIRS.map((f) => (
              <MenuItem key={f.label} checked={ed.deck.theme?.fonts.heading === f.heading && ed.deck.theme?.fonts.body === f.body} onSelect={() => changeFonts(f)} label={<span><span className="block text-[14px]" style={{ fontFamily: cssFont(f.heading) }}>{f.label}</span><span className="block text-[11px] text-text-tertiary" style={{ fontFamily: cssFont(f.body) }}>{f.heading} / {f.body}</span></span>} />
            ))}
          </RDropdown>
        </RGroup>
        <RGroup label="Personalitzar">
          <RDropdown title="Mida de la diapositiva" large trigger={<LargeLabel icon={I(RectangleHorizontal, 20)} label="Mida" />} disabled={ro} width={280}>
            {SLIDE_SIZES.slice(0, 5).map((s) => (
              <MenuItem key={s.id} label={s.label} checked={Math.abs(ed.deck.widthPt - s.w) < 1 && Math.abs(ed.deck.heightPt - s.h) < 1} onSelect={() => ed.setSlideSize(s.w, s.h, "fit")} />
            ))}
            <MenuSep />
            <MenuItem label="Mida personalitzada…" onSelect={() => ed.openDialog({ kind: "size" })} />
          </RDropdown>
          <RBtn large title="Format del fons" icon={I(PaintBucket, 20)} label="Format del fons" onClick={() => ed.openDialog({ kind: "background" })} disabled={ro} />
        </RGroup>
      </>
    ),
  };

  const transicions: RibbonTab = {
    id: "transicions",
    label: "Transicions",
    content: (
      <>
        <RGroup label="Transició a aquesta diapositiva">
          <div className="flex items-center gap-2">
            {TRANSITIONS.map((x) => (
              <EffectButton key={x.id} label={x.label} icon={I(x.icon, 18)} active={(tr?.type ?? "none") === x.id} onClick={() => !ro && (x.id === "none" ? ed.updateSlide((s) => ({ ...s, transition: s.transition?.advanceAfterMs ? { ...s.transition, type: "none" } : undefined })) : setTransition({ type: x.id }))} />
            ))}
          </div>
          <RDropdown title="Opcions d'efecte" large trigger={<LargeLabel icon={I(Settings2, 20)} label="Opcions" />} disabled={ro || !tr || !["push", "wipe", "cover", "flip"].includes(tr.type)} width={200}>
            {DIRS.map((d) => <MenuItem key={d.id} label={d.label} checked={(tr?.dir ?? "l") === d.id} onSelect={() => setTransition({ dir: d.id })} />)}
          </RDropdown>
        </RGroup>
        <RGroup label="Intervals">
          <RStack>
            <NumField label="Durada" title="Durada de la transició (segons)" unit="s" step={0.25} min={0.05} max={20} value={tr ? round2(tr.durationMs / 1000) : undefined} disabled={ro || !tr || tr.type === "none"} onCommit={(v) => setTransition({ durationMs: Math.round(v * 1000) })} />
            <label className="inline-flex items-center gap-6 text-[11.5px] text-text-secondary">
              <input type="checkbox" disabled={ro} checked={!!tr?.advanceAfterMs} onChange={(e) => setTransition({ type: tr?.type ?? "none", advanceAfterMs: e.target.checked ? 5000 : undefined })} /> Avançar després de
            </label>
            <NumField title="Temps abans d'avançar (segons)" unit="s" step={1} min={0} max={3600} value={tr?.advanceAfterMs ? round2(tr.advanceAfterMs / 1000) : undefined} disabled={ro || !tr?.advanceAfterMs} onCommit={(v) => setTransition({ advanceAfterMs: Math.round(v * 1000) })} />
          </RStack>
          <RBtn large title="Aplicar a totes les diapositives" icon={I(CopyPlus, 20)} label="Aplicar a totes" disabled={ro || !tr} onClick={() => setTransition({}, true)} />
          <RBtn large title="Previsualitzar (presentació des d'aquesta diapositiva)" icon={I(Play, 20)} label="Previsualitzar" onClick={() => ed.present("current")} />
        </RGroup>
      </>
    ),
  };

  const animacions: RibbonTab = {
    id: "animacions",
    label: "Animacions",
    content: (
      <>
        <RGroup label="Animació d'entrada">
          <div className="flex items-center gap-2">
            {ANIMATIONS.map((x) => (
              <EffectButton key={x.id} label={x.label} icon={I(x.icon, 18)} active={(anim?.type ?? "none") === x.id && !!ed.single} onClick={() => { if (ro || !hasSel) return; if (x.id === "none") setAnim(null); else setAnim({ type: x.id, ...(x.id === "fly" || x.id === "wipe" ? { dir: anim?.dir ?? "d" } : {}) }); }} />
            ))}
          </div>
          <RDropdown title="Opcions d'efecte" large trigger={<LargeLabel icon={I(Settings2, 20)} label="Opcions" />} disabled={ro || !anim || !(anim.type === "fly" || anim.type === "wipe")} width={190}>
            {ANIM_DIRS.map((d) => <MenuItem key={d.id} label={d.label} checked={(anim?.dir ?? "d") === d.id} onSelect={() => setAnim({ dir: d.id })} />)}
          </RDropdown>
        </RGroup>
        <RGroup label="Intervals">
          <RStack>
            <label className="inline-flex items-center gap-6 text-[11.5px] text-text-secondary">
              Inici
              <select disabled={ro || !anim} value={anim?.trigger ?? "click"} onChange={(e) => setAnim({ trigger: e.target.value as Animation["trigger"] })} className="h-[24px] px-4 rounded-[6px] border border-border bg-surface text-[11.5px] text-text-primary">
                <option value="click">En fer clic</option>
                <option value="with">Amb l&apos;anterior</option>
                <option value="after">Després de l&apos;anterior</option>
              </select>
            </label>
            <NumField label="Durada" title="Durada de l'animació (segons)" unit="s" step={0.25} min={0.05} max={30} value={anim ? round2(anim.durationMs / 1000) : undefined} disabled={ro || !anim} onCommit={(v) => setAnim({ durationMs: Math.round(v * 1000) })} />
            <NumField label="Retard" title="Retard (segons)" unit="s" step={0.25} min={0} max={60} value={anim ? round2((anim.delayMs ?? 0) / 1000) : undefined} disabled={ro || !anim} onCommit={(v) => setAnim({ delayMs: v ? Math.round(v * 1000) : undefined })} />
          </RStack>
          <RStack>
            <RBtn title="Moure abans" icon={I(ArrowUpToLine)} label="Moure abans" onClick={() => moveAnim(-1)} disabled={ro || !anim} />
            <RBtn title="Moure després" icon={I(ArrowDownToLine)} label="Moure després" onClick={() => moveAnim(1)} disabled={ro || !anim} />
            <RDropdown title="Panell d'animació" trigger={<span className="inline-flex items-center gap-5">{I(List)}<span>Panell</span></span>} width={260}>
              <MenuLabel>Ordre de les animacions</MenuLabel>
              {animList.length ? animList.map((e, i) => (
                <MenuItem key={e.id} icon={<span className="text-[11px] tabular-nums">{i + 1}</span>} label={e.name ?? (elementPlainText(e).slice(0, 28) || e.type)} hint={`${ANIMATIONS.find((a) => a.id === e.animation!.type)?.label ?? ""} · ${e.animation!.trigger === "with" ? "amb l'anterior" : e.animation!.trigger === "after" ? "després de l'anterior" : "en fer clic"}`} />
              )) : <div className="px-10 py-6 text-[12px] text-text-tertiary">Aquesta diapositiva no té animacions.</div>}
            </RDropdown>
          </RStack>
          <RBtn large title="Previsualitzar" icon={I(Play, 20)} label="Previsualitzar" onClick={() => ed.present("current")} />
        </RGroup>
      </>
    ),
  };

  const presentacio: RibbonTab = {
    id: "presentacio",
    label: "Presentació",
    content: (
      <>
        <RGroup label="Iniciar la presentació">
          <RBtn large title="Des del principi" shortcut="F5" icon={I(Play, 20)} label="Des del principi" onClick={() => ed.present("start")} />
          <RBtn large title="Des de la diapositiva actual" shortcut="Maj+F5" icon={I(Presentation, 20)} label="Des d'aquí" onClick={() => ed.present("current")} />
          <RBtn large title="Vista del presentador" icon={I(Monitor, 20)} label="Presentador" onClick={() => ed.present("current", true)} />
          <RBtn large title="Vista de lectura" icon={I(BookOpen, 20)} label="Lectura" onClick={ed.reading} />
        </RGroup>
        <RGroup label="Configurar">
          <RBtn large title="Amagar la diapositiva" icon={I(EyeOff, 20)} label={ed.slide.hidden ? "Mostrar" : "Amagar"} active={!!ed.slide.hidden} onClick={ed.toggleHideSlides} disabled={ro} />
          <RBtn large title="Assajar els intervals: avançar automàticament totes les diapositives" icon={I(Timer, 20)} label="Intervals" disabled={ro} onClick={() => {
            const v = window.prompt("Segons per diapositiva (0 per desactivar l'avanç automàtic)", "10");
            if (v === null) return;
            const n = Number(v.replace(",", "."));
            if (!Number.isFinite(n) || n < 0) return;
            ed.setDeck((d) => ({ ...d, slides: d.slides.map((s) => ({ ...s, transition: n > 0 ? { type: s.transition?.type ?? "none", durationMs: s.transition?.durationMs ?? 700, ...s.transition, advanceAfterMs: Math.round(n * 1000) } : s.transition ? { ...s.transition, advanceAfterMs: undefined } : undefined })) }));
          }} />
        </RGroup>
        <RGroup label="Ajuda">
          <div className="max-w-[260px] text-[11px] leading-snug text-text-secondary px-4">→ / Espai: avançar · ←: enrere · B/W: pantalla negra/blanca · L: punter làser · número + Intro: anar a la diapositiva · Esc: sortir</div>
        </RGroup>
      </>
    ),
  };

  const words = () => {
    let n = 0;
    for (const s of ed.deck.slides) for (const e of s.elements) n += elementPlainText(e).split(/\s+/).filter(Boolean).length;
    return n;
  };

  const revisar: RibbonTab = {
    id: "revisar",
    label: "Revisar",
    content: (
      <>
        <RGroup label="Revisió">
          {/* Corrector ortogràfic integrat (components/office/common/ortografia) */}
          <RBtn large title="Ortografia i gramàtica" shortcut="F7" icon={I(SpellCheck, 20)} label="Ortografia" onClick={() => ed.openDialog({ kind: "spell" })} disabled={ro} />
          <RBtn large title="Recompte de paraules" icon={I(WholeWord, 20)} label={`${words().toLocaleString("ca-ES")} paraules`} onClick={() => undefined} />
        </RGroup>
        <RGroup label="Idioma">
          <div className="px-4"><SelectorIdiomaOrtografia value={ed.lang} onChange={ed.setLang} /></div>
        </RGroup>
        <RGroup label="Accessibilitat">
          <RBtn large title="Text alternatiu de l'objecte seleccionat" icon={I(ImageIcon, 20)} label="Text alternatiu" onClick={() => ed.openDialog({ kind: "alt" })} disabled={ro || !ed.single} />
        </RGroup>
      </>
    ),
  };

  const visualitza: RibbonTab = {
    id: "visualitza",
    label: "Visualitza",
    content: (
      <>
        <RGroup label="Visualitzacions">
          <RBtn large title="Normal" icon={I(Square, 20)} label="Normal" active={ed.view === "normal"} onClick={() => ed.setView("normal")} />
          <RBtn large title="Classificador de diapositives" icon={I(LayoutGrid, 20)} label="Classificador" active={ed.view === "sorter"} onClick={() => ed.setView("sorter")} />
          <RBtn large title="Pàgina de notes" icon={I(StickyNote, 20)} label="Notes" active={ed.view === "notes"} onClick={() => ed.setView("notes")} />
          <RBtn large title="Vista de lectura" icon={I(BookOpen, 20)} label="Lectura" onClick={ed.reading} />
        </RGroup>
        <RGroup label="Mostrar">
          <RStack>
            <RBtn title="Regle" icon={I(Ruler)} label="Regle" active={ed.showRuler} onClick={() => ed.setShowRuler(!ed.showRuler)} />
            <RBtn title="Quadrícula" icon={I(Grid3x3)} label="Quadrícula" active={ed.showGrid} onClick={() => ed.setShowGrid(!ed.showGrid)} />
            <RBtn title="Guies" icon={I(Frame)} label="Guies" active={ed.showGuides} onClick={() => ed.setShowGuides(!ed.showGuides)} />
          </RStack>
          <RStack>
            <RBtn title="Ajust magnètic i guies intel·ligents" icon={I(Magnet)} label="Ajust" active={ed.snap} onClick={() => ed.setSnap(!ed.snap)} />
            <RBtn title="Panell de notes" icon={I(StickyNote)} label="Notes" active={ed.notesOpen} onClick={() => ed.setNotesOpen(!ed.notesOpen)} />
            <RBtn title="Miniatures" icon={I(PanelLeft)} label="Miniatures" active={ed.thumbsOpen} onClick={() => ed.setThumbsOpen(!ed.thumbsOpen)} />
          </RStack>
          <RStack>
            <RBtn title="Panell de selecció" icon={I(MousePointerClick)} label="Selecció" active={ed.selPane} onClick={() => ed.setSelPane(!ed.selPane)} />
          </RStack>
        </RGroup>
        <RGroup label="Zoom">
          <RDropdown title="Zoom" large trigger={<LargeLabel icon={<span className="text-[13px] font-semibold tabular-nums leading-[20px]">{Math.round(ed.zoom * 100)}%</span>} label="Zoom" />} width={160}>
            {[25, 50, 75, 100, 125, 150, 200, 300].map((z) => <MenuItem key={z} label={`${z}%`} checked={Math.round(ed.zoom * 100) === z} onSelect={() => ed.setZoom(z / 100)} />)}
            <MenuSep />
            <MenuItem label="Ajustar a la finestra" onSelect={() => ed.setZoom(null)} />
          </RDropdown>
          <RBtn large title="Ajustar a la finestra" icon={I(Maximize, 20)} label="Ajustar" onClick={() => ed.setZoom(null)} />
        </RGroup>
      </>
    ),
  };

  // ─── Pestanyes contextuals ────────────────────────────────────────────────
  const sizeGroup = (
    <RGroup label="Mida i posició">
      <RStack>
        <NumField label="Al" title="Alçada" value={ed.single ? toCm(ed.single.h) : undefined} disabled={ro || !ed.single} min={0} onCommit={(v) => ed.updateSelected((e) => ({ ...e, h: round2(fromCm(v)) }))} />
        <NumField label="Am" title="Amplada" value={ed.single ? toCm(ed.single.w) : undefined} disabled={ro || !ed.single} min={0} onCommit={(v) => ed.updateSelected((e) => ({ ...e, w: round2(fromCm(v)) }))} />
        <NumField label="Gir" title="Rotació (graus)" unit="°" step={1} value={ed.single ? round2(ed.single.rotation ?? 0) : undefined} disabled={ro || !ed.single || ed.single.type === "table"} onCommit={(v) => ed.updateSelected((e) => ({ ...e, rotation: (((v % 360) + 360) % 360) || undefined }))} />
      </RStack>
      <RStack>
        <NumField label="X" title="Posició horitzontal (des de l'angle superior esquerre)" value={ed.single ? toCm(ed.single.x) : undefined} disabled={ro || !ed.single} onCommit={(v) => ed.updateSelected((e) => ({ ...e, x: round2(fromCm(v)) }))} />
        <NumField label="Y" title="Posició vertical" value={ed.single ? toCm(ed.single.y) : undefined} disabled={ro || !ed.single} onCommit={(v) => ed.updateSelected((e) => ({ ...e, y: round2(fromCm(v)) }))} />
        <NumField label="Op" title="Opacitat" unit="%" step={5} min={0} max={100} value={sel[0] ? Math.round((sel[0].opacity ?? 1) * 100) : undefined} disabled={ro || !hasSel} onCommit={(v) => setOpacity(v / 100)} />
      </RStack>
    </RGroup>
  );

  const formaTab: RibbonTab = {
    id: "forma",
    label: "Format de forma",
    contextual: true,
    content: (
      <>
        <RGroup label="Inserir formes">
          {shapesDropdown()}
          <RDropdown title="Canviar la forma" large trigger={<LargeLabel icon={firstShape ? <ShapeIcon id={firstShape.geometry === "custom" ? "rect" : firstShape.geometry} size={22} /> : I(Shapes, 20)} label="Canviar" />} disabled={ro || !shapes.length} width={330}>
            <ShapeGallery onPick={(g) => ed.updateSelected((e) => (e.type === "shape" || e.type === "text" ? { ...e, type: "shape", geometry: g, adj: undefined, paths: undefined } : e))} />
          </RDropdown>
          <RBtn large title="Quadre de text" icon={I(Type, 20)} label="Text" onClick={() => ed.startDraw("text")} disabled={ro} />
        </RGroup>
        <RGroup label="Estils de forma">
          {quickStyles}
          <RStack>{fillMenu}{lineMenu}{effectsMenu}</RStack>
        </RGroup>
        <RGroup label="Estils de WordArt">
          <RStack>
            <ColorButton title="Emplenament del text" icon={I(Baseline)} value={r.color} onPick={(h) => ed.applyRun({ color: h })} />
            <RDropdown title="Contorn del text" trigger={I(PenLine)} disabled={textDisabled} width={250}>
              <ColorPalette value={r.outline?.color} onPick={(h) => ed.applyRun((x) => ({ outline: { color: h, width: x.outline?.width ?? 1 } }))} noneLabel="Sense contorn" onNone={() => ed.applyRun({ outline: undefined })} />
              <MenuSep />
              {[0.5, 1, 1.5, 2.25, 3].map((w) => <MenuItem key={w} label={`${w.toLocaleString("ca-ES")} pt`} checked={r.outline?.width === w} onSelect={() => ed.applyRun((x) => ({ outline: { color: x.outline?.color ?? "#000000", width: w } }))} />)}
            </RDropdown>
            <RBtn title="Ombra del text" icon={I(Contrast)} active={!!r.shadow} onClick={() => ed.applyRun({ shadow: !r.shadow || undefined })} disabled={textDisabled} />
          </RStack>
        </RGroup>
        <RGroup label="Quadre de text">
          <RStack>
            <NumField label="Esq" title="Marge interior esquerre" value={ed.body?.insets ? toCm(ed.body.insets.l) : undefined} disabled={textDisabled} min={0} onCommit={(v) => ed.applyBody({ insets: { ...(ed.body?.insets ?? { l: 7.2, t: 3.6, r: 7.2, b: 3.6 }), l: round2(fromCm(v)) } })} />
            <NumField label="Dre" title="Marge interior dret" value={ed.body?.insets ? toCm(ed.body.insets.r) : undefined} disabled={textDisabled} min={0} onCommit={(v) => ed.applyBody({ insets: { ...(ed.body?.insets ?? { l: 7.2, t: 3.6, r: 7.2, b: 3.6 }), r: round2(fromCm(v)) } })} />
          </RStack>
          <RStack>
            <NumField label="Dalt" title="Marge interior superior" value={ed.body?.insets ? toCm(ed.body.insets.t) : undefined} disabled={textDisabled} min={0} onCommit={(v) => ed.applyBody({ insets: { ...(ed.body?.insets ?? { l: 7.2, t: 3.6, r: 7.2, b: 3.6 }), t: round2(fromCm(v)) } })} />
            <NumField label="Baix" title="Marge interior inferior" value={ed.body?.insets ? toCm(ed.body.insets.b) : undefined} disabled={textDisabled} min={0} onCommit={(v) => ed.applyBody({ insets: { ...(ed.body?.insets ?? { l: 7.2, t: 3.6, r: 7.2, b: 3.6 }), b: round2(fromCm(v)) } })} />
          </RStack>
        </RGroup>
        <RGroup label="Organitzar">
          {arrangeMenu}
          <RStack>
            <RBtn title="Girar 90° a la dreta" icon={I(RotateCw)} onClick={() => rotateBy(90)} disabled={ro || !hasSel} />
            <RBtn title="Capgirar horitzontalment" icon={I(FlipHorizontal2)} onClick={() => flip("h")} disabled={ro || !hasSel} />
            <RBtn title="Capgirar verticalment" icon={I(FlipVertical2)} onClick={() => flip("v")} disabled={ro || !hasSel} />
          </RStack>
        </RGroup>
        {sizeGroup}
      </>
    ),
  };

  const imatgeTab: RibbonTab = {
    id: "imatge",
    label: "Format d'imatge",
    contextual: true,
    content: (
      <>
        <RGroup label="Ajustar">
          <RDropdown title="Canviar la imatge" large trigger={<LargeLabel icon={I(ImagePlus, 20)} label="Substituir" />} disabled={ro || !img} width={220}>
            <MenuItem label="Des d'aquest dispositiu…" onSelect={() => ed.pickImage(true)} />
            <MenuItem label="Des d'una adreça…" onSelect={() => ed.openDialog({ kind: "imageUrl", replace: true })} />
          </RDropdown>
          <RBtn large title="Restablir la mida original" icon={I(RotateCcw, 20)} label="Restablir mida" disabled={ro || !img?.naturalW} onClick={() => ed.updateSelected((e) => {
            if (e.type !== "image" || !e.naturalW || !e.naturalH) return e;
            let w = e.naturalW * 0.75, h = e.naturalH * 0.75;
            const k = Math.min(1, ed.deck.widthPt / w, ed.deck.heightPt / h);
            w *= k; h *= k;
            return { ...e, w: round2(w), h: round2(h), crop: undefined, rotation: undefined, flipH: undefined, flipV: undefined };
          })} />
          <RBtn large title="Retallar" icon={I(Crop, 20)} label="Retallar" disabled={ro || !img} onClick={() => ed.openDialog({ kind: "crop" })} />
        </RGroup>
        <RGroup label="Estils d'imatge">
          <RDropdown title="Estils" large trigger={<LargeLabel icon={I(Wand2, 20)} label="Estils" />} disabled={ro || !img} width={230}>
            <MenuItem label="Simple" onSelect={() => ed.updateSelected((e) => (e.type === "image" ? { ...e, geometry: undefined, line: undefined, shadow: undefined } : e))} />
            <MenuItem label="Marc blanc amb ombra" onSelect={() => ed.updateSelected((e) => (e.type === "image" ? { ...e, geometry: undefined, line: { color: "#FFFFFF", width: 6 }, shadow: SHADOWS[1].s } : e))} />
            <MenuItem label="Cantonades arrodonides" onSelect={() => ed.updateSelected((e) => (e.type === "image" ? { ...e, geometry: "roundRect", shadow: SHADOWS[1].s } : e))} />
            <MenuItem label="El·lipse" onSelect={() => ed.updateSelected((e) => (e.type === "image" ? { ...e, geometry: "ellipse", line: undefined } : e))} />
            <MenuItem label="Marc fosc" onSelect={() => ed.updateSelected((e) => (e.type === "image" ? { ...e, geometry: undefined, line: { color: "#262626", width: 4 } } : e))} />
            <MenuItem label="Ombra suau" onSelect={() => ed.updateSelected((e) => (e.type === "image" ? { ...e, shadow: SHADOWS[5].s } : e))} />
          </RDropdown>
          <RStack>{lineMenu}{effectsMenu}</RStack>
        </RGroup>
        <RGroup label="Accessibilitat">
          <RBtn large title="Text alternatiu" icon={I(Type, 20)} label="Text alt." onClick={() => ed.openDialog({ kind: "alt" })} disabled={ro || !img} />
        </RGroup>
        <RGroup label="Organitzar">
          {arrangeMenu}
          <RStack>
            <RBtn title="Girar 90° a la dreta" icon={I(RotateCw)} onClick={() => rotateBy(90)} disabled={ro || !hasSel} />
            <RBtn title="Capgirar horitzontalment" icon={I(FlipHorizontal2)} onClick={() => flip("h")} disabled={ro || !hasSel} />
            <RBtn title="Capgirar verticalment" icon={I(FlipVertical2)} onClick={() => flip("v")} disabled={ro || !hasSel} />
          </RStack>
        </RGroup>
        {sizeGroup}
      </>
    ),
  };

  const presets = tableStylePresets(ed.deck);
  const taulaTab: RibbonTab = {
    id: "taula",
    label: "Taula",
    contextual: true,
    content: (
      <>
        <RGroup label="Opcions d'estil">
          <RStack>
            <label className="inline-flex items-center gap-6 text-[11.5px] text-text-secondary"><input type="checkbox" disabled={ro || !t} checked={!!t?.firstRow} onChange={(e) => updTable((tb) => (tb.styleId ? applyTableStyle(tb, presets.find((x) => x.id === tb.styleId) ?? presets[0], { firstRow: e.target.checked }) : { ...tb, firstRow: e.target.checked }))} /> Fila de capçalera</label>
            <label className="inline-flex items-center gap-6 text-[11.5px] text-text-secondary"><input type="checkbox" disabled={ro || !t} checked={!!t?.bandRow} onChange={(e) => updTable((tb) => (tb.styleId ? applyTableStyle(tb, presets.find((x) => x.id === tb.styleId) ?? presets[0], { bandRow: e.target.checked }) : { ...tb, bandRow: e.target.checked }))} /> Files amb bandes</label>
          </RStack>
        </RGroup>
        <RGroup label="Estils de taula">
          <RDropdown title="Estils de taula" large trigger={<LargeLabel icon={I(Table2, 20)} label="Estils" />} disabled={ro || !t} width={320}>
            <div className="grid grid-cols-5 gap-6 p-10">
              {presets.map((ps) => (
                <button key={ps.id} type="button" title={ps.label} aria-label={ps.label} onMouseDown={(e) => e.preventDefault()} onClick={() => updTable((tb) => applyTableStyle(tb, ps))} className={`w-[52px] h-[38px] rounded-[3px] overflow-hidden grid grid-rows-4 border ${t?.styleId === ps.id ? "border-[#b7472a] ring-1 ring-[#b7472a]" : "border-border"}`}>
                  {[0, 1, 2, 3].map((ri) => (
                    <span key={ri} className="block" style={{ background: ri === 0 ? (ps.header?.type === "solid" ? ps.header.color : "#fff") : (ri % 2 ? ps.band1 : ps.band2)?.type === "solid" ? ((ri % 2 ? ps.band1 : ps.band2) as { color: string }).color : "#fff", borderBottom: ps.border ? `1px solid ${ps.border.color}` : undefined }} />
                  ))}
                </button>
              ))}
            </div>
          </RDropdown>
          <RStack>
            <ColorButton title="Ombrejat de les cel·les" icon={I(PaintBucket)} value={t && range ? (t.rows[range.r0]?.cells[range.c0]?.fill?.type === "solid" ? (t.rows[range.r0].cells[range.c0].fill as { color: string }).color : null) : null} onPick={(h) => setCellFill({ type: "solid", color: h })} noneLabel="Sense emplenament" onNone={() => setCellFill(undefined)} />
            <RDropdown title="Vores" trigger={I(Grid3x3)} disabled={ro || !t} width={230}>
              <MenuItem label="Totes les vores" onSelect={() => setBorders("all", { color: borderColor, width: 1 })} />
              <MenuItem label="Sense vores" onSelect={() => setBorders("none", null)} />
              <MenuItem label="Vores exteriors" onSelect={() => setBorders("outer", { color: borderColor, width: 1 })} />
              <MenuItem label="Vores interiors" onSelect={() => setBorders("inner", { color: borderColor, width: 1 })} />
              <MenuSep />
              <MenuItem label="Vora superior" onSelect={() => setBorders("top", { color: borderColor, width: 1 })} />
              <MenuItem label="Vora inferior" onSelect={() => setBorders("bottom", { color: borderColor, width: 1 })} />
              <MenuItem label="Vora esquerra" onSelect={() => setBorders("left", { color: borderColor, width: 1 })} />
              <MenuItem label="Vora dreta" onSelect={() => setBorders("right", { color: borderColor, width: 1 })} />
              <MenuSep />
              <MenuItem label="Vores gruixudes (2,25 pt)" onSelect={() => setBorders("all", { color: borderColor, width: 2.25 })} />
            </RDropdown>
          </RStack>
        </RGroup>
        <RGroup label="Files i columnes">
          <RStack>
            <RBtn title="Inserir a dalt" icon={I(BetweenHorizontalStart)} label="A dalt" disabled={ro || !t} onClick={() => updTable((tb) => tableInsertRow(tb, range!.r0))} />
            <RBtn title="Inserir a sota" icon={I(BetweenHorizontalStart)} label="A sota" disabled={ro || !t} onClick={() => updTable((tb) => tableInsertRow(tb, range!.r1 + 1))} />
          </RStack>
          <RStack>
            <RBtn title="Inserir a l'esquerra" icon={I(BetweenVerticalStart)} label="Esquerra" disabled={ro || !t} onClick={() => updTable((tb) => tableInsertCol(tb, range!.c0))} />
            <RBtn title="Inserir a la dreta" icon={I(BetweenVerticalStart)} label="Dreta" disabled={ro || !t} onClick={() => updTable((tb) => tableInsertCol(tb, range!.c1 + 1))} />
          </RStack>
          <RDropdown title="Eliminar" large trigger={<LargeLabel icon={I(Trash2, 20)} label="Eliminar" />} disabled={ro || !t} width={200}>
            <MenuItem icon={I(Rows3, 14)} label="Eliminar les files" onSelect={() => updTable((tb) => tableDeleteRows(tb, range!.r0, range!.r1))} />
            <MenuItem icon={I(Columns3, 14)} label="Eliminar les columnes" onSelect={() => updTable((tb) => tableDeleteCols(tb, range!.c0, range!.c1))} />
            <MenuItem icon={I(Trash2, 14)} label="Eliminar la taula" danger onSelect={() => updTable(() => null)} />
          </RDropdown>
        </RGroup>
        <RGroup label="Combinar">
          <RStack>
            <RBtn title="Combinar les cel·les" icon={I(TableCellsMerge)} label="Combinar" disabled={ro || !t || !cs || (cs.r0 === cs.r1 && cs.c0 === cs.c1)} onClick={() => updTable((tb) => tableMerge(tb, range!.r0, range!.c0, range!.r1, range!.c1))} />
            <RBtn title="Dividir la cel·la" icon={I(TableCellsSplit)} label="Dividir" disabled={ro || !t || !cs || !(t.rows[cs.r0]?.cells[cs.c0]?.gridSpan || t.rows[cs.r0]?.cells[cs.c0]?.rowSpan)} onClick={() => updTable((tb) => tableSplit(tb, cs!.r0, cs!.c0))} />
          </RStack>
        </RGroup>
        <RGroup label="Mida de cel·la">
          <RStack>
            <NumField label="Al" title="Alçada de la fila" value={t && range ? toCm(t.rows[range.r0].h) : undefined} disabled={ro || !t} min={0.2} onCommit={(v) => updTable((tb) => ({ ...tb, rows: tb.rows.map((row, ri) => (ri >= range!.r0 && ri <= range!.r1 ? { ...row, h: round2(fromCm(v)) } : row)) }))} />
            <NumField label="Am" title="Amplada de la columna" value={t && range ? toCm(t.cols[range.c0]) : undefined} disabled={ro || !t} min={0.2} onCommit={(v) => updTable((tb) => { const cols = tb.cols.map((w, ci) => (ci >= range!.c0 && ci <= range!.c1 ? round2(fromCm(v)) : w)); return { ...tb, cols, w: round2(cols.reduce((a, b) => a + b, 0)) }; })} />
          </RStack>
          <RStack>
            <RBtn title="Distribuir les files" icon={I(Rows3)} label="Distribuir files" disabled={ro || !t} onClick={() => updTable((tb) => { const hh = tableHeight(tb) / tb.rows.length; return { ...tb, rows: tb.rows.map((row) => ({ ...row, h: round2(hh) })) }; })} />
            <RBtn title="Distribuir les columnes" icon={I(Columns3)} label="Distribuir columnes" disabled={ro || !t} onClick={() => updTable((tb) => { const w = tb.cols.reduce((a, b) => a + b, 0) / tb.cols.length; return { ...tb, cols: tb.cols.map(() => round2(w)) }; })} />
          </RStack>
        </RGroup>
        <RGroup label="Alineació">
          <RStack>
            <RRow>
              <RBtn title="Alinear a l'esquerra" icon={I(AlignLeft)} onClick={() => ed.applyPara({ align: "left" })} disabled={ro || !t} />
              <RBtn title="Centrar" icon={I(AlignCenter)} onClick={() => ed.applyPara({ align: "center" })} disabled={ro || !t} />
              <RBtn title="Alinear a la dreta" icon={I(AlignRight)} onClick={() => ed.applyPara({ align: "right" })} disabled={ro || !t} />
            </RRow>
            <RRow>
              <RBtn title="Alinear a dalt" icon={I(AlignVerticalJustifyStart)} onClick={() => ed.applyBody({ vAlign: "top" })} disabled={ro || !t} />
              <RBtn title="Centrar verticalment" icon={I(AlignVerticalJustifyCenter)} onClick={() => ed.applyBody({ vAlign: "middle" })} disabled={ro || !t} />
              <RBtn title="Alinear a baix" icon={I(AlignVerticalJustifyEnd)} onClick={() => ed.applyBody({ vAlign: "bottom" })} disabled={ro || !t} />
            </RRow>
          </RStack>
        </RGroup>
        {sizeGroup}
      </>
    ),
  };

  const tabs: RibbonTab[] = [inici, inserir, disseny, transicions, animacions, presentacio, revisar, visualitza];
  if (contextual === "forma") tabs.push(formaTab);
  if (contextual === "imatge") tabs.push(imatgeTab);
  if (contextual === "taula") tabs.push(taulaTab);

  const fileMenu = (
    <RDropdown
      title="Fitxer"
      caret={false}
      width={290}
      className="!h-[28px] !px-12 !text-[12.5px] !font-semibold !text-white hover:!opacity-90"
      trigger={<span className="text-white">Fitxer</span>}
    >
      <MenuItem icon={I(Save, 14)} label="Desar" shortcut="Ctrl+S" onSelect={ed.save} disabled={ro || ed.saving} hint={ed.format === "odp" ? "Es desa una còpia en format PPTX" : undefined} />
      <MenuItem icon={I(Check, 14)} label="Desat automàtic" checked={ed.autosave} onSelect={() => ed.setAutosave(!ed.autosave)} keepOpen disabled={ro || ed.format === "odp"} />
      {ed.saveAsPptx && <MenuItem icon={I(CopyPlus, 14)} label="Desar una còpia com a PPTX" onSelect={ed.saveAsPptx} disabled={ro} />}
      <MenuSep />
      <MenuLabel>Exportar</MenuLabel>
      <MenuItem icon={I(FileDown, 14)} label={ed.format === "pptx" ? "Descarregar (.pptx)" : "Descarregar l'original (.odp)"} hint={ed.format === "pptx" ? "Es desa abans si hi ha canvis" : undefined} onSelect={ed.downloadPptx} />
      <MenuItem icon={I(FileDown, 14)} label="Descarregar com a PDF" onSelect={() => ed.exportAs("pdf")} />
      <MenuItem icon={I(FileImage, 14)} label="Imatges PNG (totes, en ZIP)" onSelect={() => ed.exportAs("png-all")} />
      <MenuItem icon={I(FileImage, 14)} label="Diapositiva actual com a PNG" onSelect={() => ed.exportAs("png-slide")} />
      <MenuSep />
      <MenuLabel>Imprimir</MenuLabel>
      <MenuItem icon={I(Printer, 14)} label="Diapositives" onSelect={() => ed.print("slides")} />
      <MenuItem icon={I(Printer, 14)} label="Pàgines de notes" onSelect={() => ed.print("notes")} />
      <MenuItem icon={I(Printer, 14)} label="Documents (6 per pàgina)" onSelect={() => ed.print("handout")} />
      <MenuSep />
      <MenuItem icon={I(RectangleHorizontal, 14)} label="Configuració de la diapositiva…" onSelect={() => ed.openDialog({ kind: "size" })} disabled={ro} />
      <MenuItem icon={I(Keyboard, 14)} label="Dreceres de teclat" onSelect={() => ed.openDialog({ kind: "shortcuts" })} />
    </RDropdown>
  );

  return (
    <Ribbon
      tabs={tabs}
      active={tab}
      onActiveChange={onTab}
      accent={ACCENT}
      storageKey="clio-slides-ribbon-collapsed"
      leading={<span className="inline-flex rounded-[6px]" style={{ background: ACCENT }}>{fileMenu}</span>}
      trailing={trailing}
    />
  );
}
