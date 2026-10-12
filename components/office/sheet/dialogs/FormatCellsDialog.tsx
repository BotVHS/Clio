"use client";

/**
 * Diàleg «Format de cel·les» (Ctrl+1): Número, Alineació, Tipus de lletra,
 * Vora, Emplenament i Protecció.
 */

import { useMemo, useState } from "react";
import { Grid3x3 } from "lucide-react";
import { OfficeDialog, Field, fieldInput } from "@/components/office/common/dialog";
import { ColorPalette, FONT_FAMILIES, FONT_SIZES } from "@/components/office/common/ribbon";
import type { BorderLineStyle, BorderSide, CellStyle, HAlign, VAlign } from "@/lib/office/sheet/model";
import { FORMAT_CATEGORIES, formatCategory, formatValue } from "@/lib/office/sheet/numfmt";
import type { Scalar } from "@/lib/office/sheet/formula/types";

export type BorderOp = { kind: "all" | "outer" | "inner" | "none" | "top" | "bottom" | "left" | "right"; line: { style: BorderLineStyle; color?: string } };

export interface FormatCellsResult {
  style: (st: CellStyle) => CellStyle;
  borders: BorderOp[];
  merge?: boolean;
}

const TABS = [
  { id: "number", label: "Número" },
  { id: "align", label: "Alineació" },
  { id: "font", label: "Tipus de lletra" },
  { id: "border", label: "Vora" },
  { id: "fill", label: "Emplenament" },
  { id: "protect", label: "Protecció" },
] as const;

export type FormatTab = (typeof TABS)[number]["id"];

export const LINE_STYLES: { id: BorderLineStyle; label: string }[] = [
  { id: "thin", label: "Fina" },
  { id: "medium", label: "Mitjana" },
  { id: "thick", label: "Gruixuda" },
  { id: "dashed", label: "Discontínua" },
  { id: "dotted", label: "Puntejada" },
  { id: "double", label: "Doble" },
  { id: "hair", label: "Molt fina" },
  { id: "dashDot", label: "Ratlla i punt" },
];

export function LineSample({ style, color = "#000" }: { style: BorderLineStyle; color?: string }) {
  const w = style === "thick" ? 3 : style.startsWith("medium") ? 2 : 1;
  const dash = style === "dashed" ? "5 3" : style === "dotted" ? "1 2" : style === "hair" ? "1 1" : style === "dashDot" ? "6 2 2 2" : undefined;
  return (
    <svg width="60" height="10" aria-hidden>
      {style === "double"
        ? <><line x1="0" x2="60" y1="3.5" y2="3.5" stroke={color} /><line x1="0" x2="60" y1="6.5" y2="6.5" stroke={color} /></>
        : <line x1="0" x2="60" y1="5" y2="5" stroke={color} strokeWidth={w} strokeDasharray={dash} />}
    </svg>
  );
}

const H_OPTIONS: { v: HAlign; l: string }[] = [
  { v: "general", l: "General" }, { v: "left", l: "Esquerra (sagnat)" }, { v: "center", l: "Centre" }, { v: "right", l: "Dreta (sagnat)" },
  { v: "fill", l: "Emplenar" }, { v: "justify", l: "Justificar" }, { v: "centerContinuous", l: "Centrar en la selecció" }, { v: "distributed", l: "Distribuït" },
];
const V_OPTIONS: { v: VAlign; l: string }[] = [
  { v: "top", l: "Superior" }, { v: "middle", l: "Centre" }, { v: "bottom", l: "Inferior" }, { v: "justify", l: "Justificar" }, { v: "distributed", l: "Distribuït" },
];

function buildNumberCode(cat: string, dec: number, thousands: boolean, negRed: boolean, symbol: string): string | null {
  const d = dec > 0 ? "." + "0".repeat(dec) : "";
  const base = (thousands ? "#,##0" : "0") + d;
  switch (cat) {
    case "number": return negRed ? `${base};[Red]-${base}` : base;
    case "currency": {
      const s = symbol === "€" ? `${base} €` : symbol === "$" ? `$${base}` : symbol === "£" ? `£${base}` : `${base} ${symbol}`;
      return negRed ? `${s};[Red]-${s}` : s;
    }
    case "accounting": return `_-* #,##0${d} ${symbol}_-;-* #,##0${d} ${symbol}_-;_-* "-"${"?".repeat(Math.max(0, dec))} ${symbol}_-;_-@_-`;
    case "percent": return `0${d}%`;
    case "scientific": return `0${d}E+00`;
    default: return null;
  }
}

export function FormatCellsDialog({ initial, sample, initialTab = "number", onApply, onClose }: {
  initial: CellStyle;
  sample: Scalar;
  initialTab?: FormatTab;
  onApply: (res: FormatCellsResult) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<FormatTab>(initialTab);
  const [st, setSt] = useState<CellStyle>({ ...initial });
  const [touched, setTouched] = useState<Set<keyof CellStyle>>(new Set());
  const [borders, setBorders] = useState<BorderOp[]>([]);
  const [line, setLine] = useState<{ style: BorderLineStyle; color: string }>({ style: "thin", color: "#000000" });
  const [merge, setMerge] = useState<boolean | undefined>(undefined);
  const set = <K extends keyof CellStyle>(k: K, v: CellStyle[K]) => {
    setSt((s) => ({ ...s, [k]: v }));
    setTouched((t) => new Set(t).add(k));
  };

  // Número
  const [cat, setCat] = useState(formatCategory(initial.numFmt));
  const [dec, setDec] = useState(() => { const m = /\.([0#?]+)/.exec(initial.numFmt ?? ""); return m ? m[1].length : 2; });
  const [thousands, setThousands] = useState(() => /#,##/.test(initial.numFmt ?? "#,##"));
  const [negRed, setNegRed] = useState(() => /\[Red\]/i.test(initial.numFmt ?? ""));
  const [symbol, setSymbol] = useState(() => (/\$/.test(initial.numFmt ?? "") ? "$" : /£/.test(initial.numFmt ?? "") ? "£" : "€"));
  const code = st.numFmt ?? "General";
  const updateCode = (next: { cat?: string; dec?: number; thousands?: boolean; negRed?: boolean; symbol?: string }) => {
    const c = next.cat ?? cat, d = next.dec ?? dec, t = next.thousands ?? thousands, n = next.negRed ?? negRed, sy = next.symbol ?? symbol;
    const built = buildNumberCode(c, d, t, n, sy);
    if (built) set("numFmt", built);
  };
  const catInfo = FORMAT_CATEGORIES.find((x) => x.id === cat) ?? FORMAT_CATEGORIES[0];
  const preview = useMemo(() => {
    const v = sample === null || sample === undefined ? 1234.5678 : sample;
    if (v instanceof Object) return String(v);
    try { return formatValue(v as string | number | boolean, code).text; } catch { return "—"; }
  }, [sample, code]);

  const submit = () => {
    const keys = [...touched];
    onApply({
      style: (cur) => {
        const out: CellStyle = { ...cur };
        for (const k of keys) {
          const v = st[k];
          if (v === undefined || v === false || v === "" || (k === "numFmt" && v === "General")) delete out[k];
          else (out as Record<string, unknown>)[k] = v;
        }
        return out;
      },
      borders,
      merge,
    });
    onClose();
  };

  const tabBtn = (t: (typeof TABS)[number]) => (
    <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
      className={`px-10 h-[32px] text-[12.5px] font-medium whitespace-nowrap border-b-2 ${tab === t.id ? "border-[#217346] text-[#217346]" : "border-transparent text-text-secondary hover:text-text-primary"}`}>
      {t.label}
    </button>
  );

  const fontStyle = st.bold && st.italic ? "bi" : st.bold ? "b" : st.italic ? "i" : "n";

  return (
    <OfficeDialog title="Format de cel·les" icon={<Grid3x3 size={17} />} onClose={onClose} onSubmit={submit} width="sm:max-w-[640px]">
      <div role="tablist" className="flex gap-2 border-b border-border -mt-6 overflow-x-auto">{TABS.map(tabBtn)}</div>
      <div className="min-h-[300px]">
        {tab === "number" && (
          <div className="grid grid-cols-1 sm:grid-cols-[170px_1fr] gap-14">
            <div role="listbox" aria-label="Categoria" className="border border-border rounded-small max-h-[300px] overflow-y-auto py-2">
              {FORMAT_CATEGORIES.map((c) => (
                <button key={c.id} type="button" role="option" aria-selected={cat === c.id}
                  onClick={() => {
                    setCat(c.id);
                    if (["number", "currency", "accounting", "percent", "scientific"].includes(c.id)) updateCode({ cat: c.id });
                    else set("numFmt", c.codes[0]);
                  }}
                  className={`w-full text-left px-10 py-5 text-[12.5px] ${cat === c.id ? "bg-[#217346]/10 text-[#217346] font-medium" : "hover:bg-background"}`}>
                  {c.label}
                </button>
              ))}
              <button type="button" role="option" aria-selected={cat === "custom"} onClick={() => setCat("custom")}
                className={`w-full text-left px-10 py-5 text-[12.5px] ${cat === "custom" ? "bg-[#217346]/10 text-[#217346] font-medium" : "hover:bg-background"}`}>Personalitzat</button>
            </div>
            <div className="space-y-12">
              <div className="rounded-small border border-border bg-background px-12 py-8">
                <div className="text-[11px] text-text-tertiary">Mostra</div>
                <div className="text-[15px] text-text-primary tabular-nums truncate">{preview || " "}</div>
              </div>
              {["number", "currency", "accounting", "percent", "scientific"].includes(cat) && (
                <div className="grid grid-cols-2 gap-10">
                  <Field label="Decimals">
                    <input type="number" min={0} max={10} value={dec} className={fieldInput} onChange={(e) => { const d = Math.max(0, Math.min(10, Number(e.target.value) || 0)); setDec(d); updateCode({ dec: d }); }} />
                  </Field>
                  {(cat === "currency" || cat === "accounting") && (
                    <Field label="Símbol">
                      <select className={fieldInput} value={symbol} onChange={(e) => { setSymbol(e.target.value); updateCode({ symbol: e.target.value }); }}>
                        <option value="€">€ Euro</option><option value="$">$ Dòlar</option><option value="£">£ Lliura</option><option value="CHF">CHF</option>
                      </select>
                    </Field>
                  )}
                  {cat === "number" && (
                    <label className="flex items-center gap-8 text-[12.5px] mt-20"><input type="checkbox" checked={thousands} onChange={(e) => { setThousands(e.target.checked); updateCode({ thousands: e.target.checked }); }} /> Separador de milers (.)</label>
                  )}
                  {(cat === "number" || cat === "currency") && (
                    <label className="flex items-center gap-8 text-[12.5px] col-span-2"><input type="checkbox" checked={negRed} onChange={(e) => { setNegRed(e.target.checked); updateCode({ negRed: e.target.checked }); }} /> Nombres negatius en vermell</label>
                  )}
                </div>
              )}
              {!["number", "currency", "accounting", "percent", "scientific", "custom"].includes(cat) && (
                <Field label="Tipus">
                  <div className="border border-border rounded-small max-h-[170px] overflow-y-auto py-2">
                    {catInfo.codes.map((c) => (
                      <button key={c} type="button" onClick={() => set("numFmt", c)}
                        className={`w-full text-left px-10 py-4 text-[12.5px] flex justify-between gap-8 ${code === c ? "bg-[#217346]/10 text-[#217346]" : "hover:bg-background"}`}>
                        <span className="truncate">{formatValue(typeof sample === "number" ? sample : cat === "date" || cat === "time" ? 45356.5847 : cat === "text" ? "Text" : 1234.5678, c).text}</span>
                        <span className="text-[11px] text-text-tertiary font-mono truncate">{c}</span>
                      </button>
                    ))}
                  </div>
                </Field>
              )}
              <Field label="Codi de format" hint="Sintaxi d'Excel: 0, #,##0.00, 0%, dd/mm/yyyy, hh:mm, «;» separa positius;negatius;zero;text">
                <input className={`${fieldInput} font-mono`} value={code} onChange={(e) => { setCat("custom"); set("numFmt", e.target.value || "General"); }} />
              </Field>
            </div>
          </div>
        )}
        {tab === "align" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-14">
            <Field label="Horitzontal">
              <select className={fieldInput} value={st.h ?? "general"} onChange={(e) => set("h", e.target.value as HAlign)}>
                {H_OPTIONS.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
              </select>
            </Field>
            <Field label="Vertical">
              <select className={fieldInput} value={st.v ?? "bottom"} onChange={(e) => set("v", e.target.value as VAlign)}>
                {V_OPTIONS.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
              </select>
            </Field>
            <Field label="Sagnat">
              <input type="number" min={0} max={15} className={fieldInput} value={st.indent ?? 0} onChange={(e) => set("indent", Math.max(0, Math.min(15, Number(e.target.value) || 0)) || undefined)} />
            </Field>
            <Field label="Orientació (graus)" hint="-90 a 90; activa «Text vertical» per apilar-lo">
              <div className="flex items-center gap-8">
                <input type="range" min={-90} max={90} value={st.rotation === 255 ? 90 : st.rotation ?? 0} onChange={(e) => set("rotation", Number(e.target.value) || undefined)} className="flex-1 accent-[#217346]" />
                <input type="number" min={-90} max={90} className={`${fieldInput} !w-[70px]`} value={st.rotation === 255 ? 90 : st.rotation ?? 0} onChange={(e) => set("rotation", Math.max(-90, Math.min(90, Number(e.target.value) || 0)) || undefined)} />
              </div>
            </Field>
            <div className="sm:col-span-2 space-y-8 pt-4">
              <div className="text-[12px] font-medium text-text-secondary">Control del text</div>
              <label className="flex items-center gap-8 text-[12.5px]"><input type="checkbox" checked={!!st.wrap} onChange={(e) => set("wrap", e.target.checked || undefined)} /> Ajustar el text</label>
              <label className="flex items-center gap-8 text-[12.5px]"><input type="checkbox" checked={!!st.shrink} onChange={(e) => set("shrink", e.target.checked || undefined)} /> Reduir fins a ajustar</label>
              <label className="flex items-center gap-8 text-[12.5px]"><input type="checkbox" checked={!!merge} onChange={(e) => setMerge(e.target.checked)} /> Combinar cel·les</label>
              <label className="flex items-center gap-8 text-[12.5px]"><input type="checkbox" checked={st.rotation === 255} onChange={(e) => set("rotation", e.target.checked ? 255 : undefined)} /> Text vertical</label>
            </div>
          </div>
        )}
        {tab === "font" && (
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_150px_90px] gap-12">
            <Field label="Tipus de lletra">
              <select className={fieldInput} value={st.font ?? "Calibri"} onChange={(e) => set("font", e.target.value === "Calibri" ? undefined : e.target.value)}>
                {FONT_FAMILIES.map((f) => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
              </select>
            </Field>
            <Field label="Estil">
              <select className={fieldInput} value={fontStyle} onChange={(e) => { const v = e.target.value; set("bold", v === "b" || v === "bi" || undefined); set("italic", v === "i" || v === "bi" || undefined); }}>
                <option value="n">Normal</option><option value="i">Cursiva</option><option value="b">Negreta</option><option value="bi">Negreta cursiva</option>
              </select>
            </Field>
            <Field label="Mida">
              <input list="fmt-font-sizes" className={fieldInput} value={st.size ?? 11} onChange={(e) => { const n = parseFloat(e.target.value.replace(",", ".")); if (n > 0 && n < 410) set("size", n === 11 ? undefined : n); }} />
              <datalist id="fmt-font-sizes">{FONT_SIZES.map((s) => <option key={s} value={s} />)}</datalist>
            </Field>
            <Field label="Subratllat">
              <select className={fieldInput} value={st.underline === "double" ? "double" : st.underline ? "single" : "none"} onChange={(e) => set("underline", e.target.value === "double" ? "double" : e.target.value === "single" ? true : undefined)}>
                <option value="none">Cap</option><option value="single">Simple</option><option value="double">Doble</option>
              </select>
            </Field>
            <div className="sm:col-span-2 flex items-end gap-16 pb-6">
              <label className="flex items-center gap-8 text-[12.5px]"><input type="checkbox" checked={!!st.strike} onChange={(e) => set("strike", e.target.checked || undefined)} /> Ratllat</label>
            </div>
            <div className="sm:col-span-3">
              <div className="text-[12px] font-medium text-text-secondary mb-5">Color</div>
              <ColorPalette value={st.color ?? "#000000"} onPick={(c) => set("color", c === "#000000" ? undefined : c)} noneLabel="Automàtic" onNone={() => set("color", undefined)} />
            </div>
            <div className="sm:col-span-3 rounded-small border border-border bg-white h-[56px] flex items-center justify-center overflow-hidden">
              <span style={{ fontFamily: st.font ?? "Calibri, Carlito, Arial", fontSize: `${Math.min(36, (st.size ?? 11) * 4 / 3)}px`, fontWeight: st.bold ? 700 : 400, fontStyle: st.italic ? "italic" : "normal", textDecoration: [st.underline ? "underline" : "", st.strike ? "line-through" : ""].join(" ").trim() || undefined, textDecorationStyle: st.underline === "double" ? "double" : undefined, color: st.color ?? "#000" }}>AaBbCcYyZz · 123</span>
            </div>
          </div>
        )}
        {tab === "border" && (
          <div className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-16">
            <div className="space-y-10">
              <div className="text-[12px] font-medium text-text-secondary">Estil de línia</div>
              <div className="border border-border rounded-small py-2">
                {LINE_STYLES.map((l) => (
                  <button key={l.id} type="button" onClick={() => setLine((x) => ({ ...x, style: l.id }))}
                    className={`w-full flex items-center gap-8 px-10 py-4 ${line.style === l.id ? "bg-[#217346]/10" : "hover:bg-background"}`} title={l.label}>
                    <LineSample style={l.id} /><span className="text-[11.5px] text-text-secondary">{l.label}</span>
                  </button>
                ))}
              </div>
              <Field label="Color">
                <input type="color" value={line.color} onChange={(e) => setLine((x) => ({ ...x, color: e.target.value.toUpperCase() }))} className="w-full h-[30px] border border-border rounded-small" />
              </Field>
            </div>
            <div className="space-y-12">
              <div className="text-[12px] font-medium text-text-secondary">Predefinits</div>
              <div className="flex flex-wrap gap-8">
                {([["none", "Cap"], ["outer", "Contorn"], ["inner", "Interior"], ["all", "Totes"]] as const).map(([k, l]) => (
                  <button key={k} type="button" onClick={() => setBorders((b) => (k === "none" ? [{ kind: "none", line }] : [...b, { kind: k, line }]))}
                    className="h-[32px] px-12 rounded-small border border-border text-[12.5px] hover:bg-background">{l}</button>
                ))}
              </div>
              <div className="text-[12px] font-medium text-text-secondary pt-6">Vores individuals (de la selecció)</div>
              <div className="flex flex-wrap gap-8">
                {([["top", "Superior"], ["bottom", "Inferior"], ["left", "Esquerra"], ["right", "Dreta"]] as const).map(([k, l]) => (
                  <button key={k} type="button" onClick={() => setBorders((b) => [...b, { kind: k, line }])}
                    className="h-[32px] px-12 rounded-small border border-border text-[12.5px] hover:bg-background">{l}</button>
                ))}
              </div>
              <BorderPreview initial={initial} ops={borders} />
              {borders.length > 0 && (
                <button type="button" className="text-[12px] text-[#217346] hover:underline" onClick={() => setBorders([])}>Desfer els canvis de vora</button>
              )}
            </div>
          </div>
        )}
        {tab === "fill" && (
          <div className="flex flex-col sm:flex-row gap-16">
            <ColorPalette value={st.fill} onPick={(c) => set("fill", c)} noneLabel="Sense color" onNone={() => set("fill", undefined)} />
            <div className="flex-1">
              <div className="text-[12px] font-medium text-text-secondary mb-5">Mostra</div>
              <div className="h-[90px] rounded-small border border-border" style={{ background: st.fill ?? "#FFFFFF" }} />
            </div>
          </div>
        )}
        {tab === "protect" && (
          <div className="space-y-10">
            <label className="flex items-center gap-8 text-[12.5px]"><input type="checkbox" checked={st.locked !== false} onChange={(e) => set("locked", e.target.checked ? undefined : false)} /> Bloquejada</label>
            <label className="flex items-center gap-8 text-[12.5px]"><input type="checkbox" checked={!!st.hidden} onChange={(e) => set("hidden", e.target.checked || undefined)} /> Amagada (amaga la fórmula)</label>
            <p className="text-[12px] text-text-tertiary leading-relaxed">El bloqueig i l&apos;ocultació només tenen efecte quan el full està protegit a Excel. Aquí es conserven al fitxer.</p>
          </div>
        )}
      </div>
    </OfficeDialog>
  );
}

function BorderPreview({ initial, ops }: { initial: CellStyle; ops: BorderOp[] }) {
  // Vista prèvia de 2×2 cel·les
  const sides = { top: initial.borderTop, bottom: initial.borderBottom, left: initial.borderLeft, right: initial.borderRight, innerH: undefined as BorderSide | undefined, innerV: undefined as BorderSide | undefined };
  for (const o of ops) {
    const b: BorderSide = { style: o.line.style, color: o.line.color };
    if (o.kind === "none") { sides.top = sides.bottom = sides.left = sides.right = sides.innerH = sides.innerV = undefined; }
    if (o.kind === "outer" || o.kind === "all") { sides.top = sides.bottom = sides.left = sides.right = b; }
    if (o.kind === "inner" || o.kind === "all") { sides.innerH = sides.innerV = b; }
    if (o.kind === "top") sides.top = b;
    if (o.kind === "bottom") sides.bottom = b;
    if (o.kind === "left") sides.left = b;
    if (o.kind === "right") sides.right = b;
  }
  const ln = (b: BorderSide | undefined, x1: number, y1: number, x2: number, y2: number) => b ? (
    <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={b.color ?? "#000"} strokeWidth={b.style === "thick" ? 3 : b.style.startsWith("medium") ? 2 : 1} strokeDasharray={b.style === "dashed" ? "5 3" : b.style === "dotted" ? "1 2" : undefined} />
  ) : null;
  return (
    <svg width="200" height="110" className="border border-border rounded-small bg-white" aria-label="Vista prèvia de les vores">
      <g stroke="#e6e6e6">
        <line x1="100" y1="10" x2="100" y2="100" /><line x1="10" y1="55" x2="190" y2="55" />
      </g>
      <text x="55" y="38" fontSize="11" fill="#999" textAnchor="middle">Text</text>
      <text x="145" y="83" fontSize="11" fill="#999" textAnchor="middle">Text</text>
      {ln(sides.top, 10, 10, 190, 10)}
      {ln(sides.bottom, 10, 100, 190, 100)}
      {ln(sides.left, 10, 10, 10, 100)}
      {ln(sides.right, 190, 10, 190, 100)}
      {ln(sides.innerH, 10, 55, 190, 55)}
      {ln(sides.innerV, 100, 10, 100, 100)}
    </svg>
  );
}
