"use client";

/**
 * Format condicional: diàleg de regla nova (més gran que, entre, text que conté,
 * duplicats, top 10, mitjana, buides, fórmula, escales de color, barres de
 * dades) i gestor de regles del full.
 */

import { useState } from "react";
import { ArrowDown, ArrowUp, Paintbrush, Plus, Trash2, Pencil } from "lucide-react";
import { OfficeDialog, Field, fieldInput } from "@/components/office/common/dialog";
import type { CfOperator, CfStyle, ConditionalFormat, ConditionalRule } from "@/lib/office/sheet/model";

export type CfKind = ConditionalRule["type"];

export const CF_STYLE_PRESETS: { label: string; style: CfStyle }[] = [
  { label: "Emplenament vermell clar amb text vermell fosc", style: { fill: "#FFC7CE", color: "#9C0006" } },
  { label: "Emplenament groc amb text groc fosc", style: { fill: "#FFEB9C", color: "#9C5700" } },
  { label: "Emplenament verd amb text verd fosc", style: { fill: "#C6EFCE", color: "#006100" } },
  { label: "Emplenament vermell clar", style: { fill: "#FFC7CE" } },
  { label: "Text vermell", style: { color: "#C00000" } },
  { label: "Negreta", style: { bold: true } },
  { label: "Vora vermella (emplenament)", style: { fill: "#F8CBAD", color: "#833C0B", bold: true } },
];

export const COLOR_SCALES: { label: string; colors: string[] }[] = [
  { label: "Verd - Groc - Vermell", colors: ["#63BE7B", "#FFEB84", "#F8696B"] },
  { label: "Vermell - Groc - Verd", colors: ["#F8696B", "#FFEB84", "#63BE7B"] },
  { label: "Verd - Blanc - Vermell", colors: ["#63BE7B", "#FCFCFF", "#F8696B"] },
  { label: "Blau - Blanc - Vermell", colors: ["#5A8AC6", "#FCFCFF", "#F8696B"] },
  { label: "Blanc - Verd", colors: ["#FCFCFF", "#63BE7B"] },
  { label: "Blanc - Vermell", colors: ["#FCFCFF", "#F8696B"] },
  { label: "Groc - Verd", colors: ["#FFEF9C", "#63BE7B"] },
];

export const DATA_BAR_COLORS = ["#638EC6", "#63C384", "#FF555A", "#FFB628", "#008AEF", "#D6007B"];

const OPS: { v: CfOperator; l: string }[] = [
  { v: "greaterThan", l: "més gran que" }, { v: "lessThan", l: "més petit que" }, { v: "between", l: "entre" },
  { v: "equal", l: "igual a" }, { v: "notEqual", l: "diferent de" }, { v: "greaterThanOrEqual", l: "més gran o igual que" },
  { v: "lessThanOrEqual", l: "més petit o igual que" }, { v: "notBetween", l: "no entre" },
];

export function describeRule(r: ConditionalRule): string {
  switch (r.type) {
    case "cellIs": return `Valor de la cel·la ${OPS.find((o) => o.v === r.operator)?.l ?? r.operator} ${r.values.slice(0, r.operator === "between" || r.operator === "notBetween" ? 2 : 1).join(" i ")}`;
    case "containsText": return `Text que ${r.operator === "contains" ? "conté" : r.operator === "notContains" ? "no conté" : r.operator === "beginsWith" ? "comença per" : "acaba en"} «${r.text}»`;
    case "duplicates": return r.unique ? "Valors únics" : "Valors duplicats";
    case "top10": return `${r.bottom ? "Inferiors" : "Superiors"} ${r.rank}${r.percent ? "%" : ""}`;
    case "aboveAverage": return r.below ? "Per sota de la mitjana" : "Per sobre de la mitjana";
    case "blanks": return r.not ? "Cel·les no buides" : "Cel·les buides";
    case "expression": return `Fórmula: =${r.formula}`;
    case "colorScale": return `Escala de ${r.colors.length} colors`;
    case "dataBar": return "Barra de dades";
  }
}

function StylePreview({ style }: { style?: CfStyle }) {
  return (
    <span className="inline-flex items-center justify-center w-[86px] h-[22px] rounded-[3px] border border-border text-[11.5px]" style={{ background: style?.fill ?? "#fff", color: style?.color ?? "#000", fontWeight: style?.bold ? 700 : 400, fontStyle: style?.italic ? "italic" : undefined }}>
      AaBbCc
    </span>
  );
}

function RulePreview({ rule }: { rule: ConditionalRule }) {
  if (rule.type === "colorScale") return <span className="inline-flex w-[86px] h-[22px] rounded-[3px] border border-border" style={{ background: `linear-gradient(90deg, ${rule.colors.join(", ")})` }} />;
  if (rule.type === "dataBar") return <span className="inline-flex w-[86px] h-[22px] rounded-[3px] border border-border bg-white p-2"><span className="w-2/3 h-full rounded-[2px]" style={{ background: `linear-gradient(90deg, ${rule.color}, ${rule.color}33)` }} /></span>;
  return <StylePreview style={"style" in rule ? rule.style : undefined} />;
}

export function RuleEditor({ rule, onChange }: { rule: ConditionalRule; onChange: (r: ConditionalRule) => void }) {
  const style = "style" in rule ? rule.style : undefined;
  const setStyle = (s: CfStyle) => { if ("style" in rule) onChange({ ...rule, style: s } as ConditionalRule); };
  const kinds: { v: CfKind; l: string }[] = [
    { v: "cellIs", l: "Valor de la cel·la" }, { v: "containsText", l: "Text específic" }, { v: "duplicates", l: "Duplicats o únics" },
    { v: "top10", l: "Superiors o inferiors" }, { v: "aboveAverage", l: "Per sobre o per sota de la mitjana" }, { v: "blanks", l: "Cel·les buides" },
    { v: "expression", l: "Utilitzar una fórmula" }, { v: "colorScale", l: "Escala de colors" }, { v: "dataBar", l: "Barra de dades" },
  ];
  const changeKind = (k: CfKind) => {
    const st = style ?? CF_STYLE_PRESETS[0].style;
    switch (k) {
      case "cellIs": onChange({ type: "cellIs", operator: "greaterThan", values: ["0"], style: st }); break;
      case "containsText": onChange({ type: "containsText", operator: "contains", text: "", style: st }); break;
      case "duplicates": onChange({ type: "duplicates", style: st }); break;
      case "top10": onChange({ type: "top10", rank: 10, style: st }); break;
      case "aboveAverage": onChange({ type: "aboveAverage", style: st }); break;
      case "blanks": onChange({ type: "blanks", style: st }); break;
      case "expression": onChange({ type: "expression", formula: "", style: st }); break;
      case "colorScale": onChange({ type: "colorScale", colors: COLOR_SCALES[0].colors }); break;
      case "dataBar": onChange({ type: "dataBar", color: DATA_BAR_COLORS[0] }); break;
    }
  };
  return (
    <div className="space-y-12">
      <Field label="Tipus de regla">
        <select className={fieldInput} value={rule.type} onChange={(e) => changeKind(e.target.value as CfKind)}>
          {kinds.map((k) => <option key={k.v} value={k.v}>{k.l}</option>)}
        </select>
      </Field>
      {rule.type === "cellIs" && (
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_1fr] gap-8 items-end">
          <Field label="Condició">
            <select className={fieldInput} value={rule.operator} onChange={(e) => onChange({ ...rule, operator: e.target.value as CfOperator })}>
              {OPS.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
            </select>
          </Field>
          <Field label="Valor"><input className={fieldInput} value={rule.values[0] ?? ""} onChange={(e) => onChange({ ...rule, values: [e.target.value, rule.values[1] ?? ""] })} placeholder="p. ex. 100 o =$B$1" /></Field>
          {(rule.operator === "between" || rule.operator === "notBetween") && (
            <Field label="i"><input className={fieldInput} value={rule.values[1] ?? ""} onChange={(e) => onChange({ ...rule, values: [rule.values[0] ?? "", e.target.value] })} /></Field>
          )}
        </div>
      )}
      {rule.type === "containsText" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
          <Field label="Condició">
            <select className={fieldInput} value={rule.operator} onChange={(e) => onChange({ ...rule, operator: e.target.value as typeof rule.operator })}>
              <option value="contains">conté</option><option value="notContains">no conté</option><option value="beginsWith">comença per</option><option value="endsWith">acaba en</option>
            </select>
          </Field>
          <Field label="Text"><input className={fieldInput} value={rule.text} onChange={(e) => onChange({ ...rule, text: e.target.value })} /></Field>
        </div>
      )}
      {rule.type === "duplicates" && (
        <Field label="Format per a">
          <select className={fieldInput} value={rule.unique ? "u" : "d"} onChange={(e) => onChange({ ...rule, unique: e.target.value === "u" })}>
            <option value="d">Valors duplicats</option><option value="u">Valors únics</option>
          </select>
        </Field>
      )}
      {rule.type === "top10" && (
        <div className="grid grid-cols-3 gap-8 items-end">
          <Field label="Elements">
            <select className={fieldInput} value={rule.bottom ? "b" : "t"} onChange={(e) => onChange({ ...rule, bottom: e.target.value === "b" })}>
              <option value="t">Superiors</option><option value="b">Inferiors</option>
            </select>
          </Field>
          <Field label="Quantitat"><input type="number" min={1} className={fieldInput} value={rule.rank} onChange={(e) => onChange({ ...rule, rank: Math.max(1, Number(e.target.value) || 1) })} /></Field>
          <label className="flex items-center gap-6 text-[12.5px] pb-8"><input type="checkbox" checked={!!rule.percent} onChange={(e) => onChange({ ...rule, percent: e.target.checked })} /> % del rang</label>
        </div>
      )}
      {rule.type === "aboveAverage" && (
        <Field label="Valors">
          <select className={fieldInput} value={rule.below ? "b" : "a"} onChange={(e) => onChange({ ...rule, below: e.target.value === "b" })}>
            <option value="a">Per sobre de la mitjana</option><option value="b">Per sota de la mitjana</option>
          </select>
        </Field>
      )}
      {rule.type === "blanks" && (
        <Field label="Cel·les">
          <select className={fieldInput} value={rule.not ? "n" : "b"} onChange={(e) => onChange({ ...rule, not: e.target.value === "n" })}>
            <option value="b">Buides</option><option value="n">No buides</option>
          </select>
        </Field>
      )}
      {rule.type === "expression" && (
        <Field label="Fórmula" hint="Relativa a la cel·la superior esquerra del rang. P. ex. =$C2>100 o =MOD(ROW();2)=0">
          <input className={`${fieldInput} font-mono`} value={"=" + rule.formula} onChange={(e) => onChange({ ...rule, formula: e.target.value.replace(/^=/, "") })} />
        </Field>
      )}
      {rule.type === "colorScale" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          {COLOR_SCALES.map((s) => (
            <button key={s.label} type="button" onClick={() => onChange({ type: "colorScale", colors: s.colors })}
              className={`flex items-center gap-8 px-8 py-6 rounded-small border text-left text-[12px] ${JSON.stringify(s.colors) === JSON.stringify(rule.colors) ? "border-[#217346] bg-[#217346]/5" : "border-border hover:bg-background"}`}>
              <span className="w-[60px] h-[16px] rounded-[3px] shrink-0" style={{ background: `linear-gradient(90deg, ${s.colors.join(", ")})` }} />
              {s.label}
            </button>
          ))}
        </div>
      )}
      {rule.type === "dataBar" && (
        <div className="flex flex-wrap gap-8">
          {DATA_BAR_COLORS.map((c) => (
            <button key={c} type="button" title={c} aria-label={`Barra ${c}`} onClick={() => onChange({ type: "dataBar", color: c })}
              className={`w-[64px] h-[26px] rounded-small border p-3 ${rule.color === c ? "border-[#217346] ring-2 ring-[#217346]/30" : "border-border"}`}>
              <span className="block w-3/4 h-full rounded-[2px]" style={{ background: `linear-gradient(90deg, ${c}, ${c}33)` }} />
            </button>
          ))}
          <input type="color" value={rule.color} onChange={(e) => onChange({ type: "dataBar", color: e.target.value.toUpperCase() })} className="w-[40px] h-[26px] border border-border rounded-small" aria-label="Color personalitzat" />
        </div>
      )}
      {style && (
        <div className="space-y-8">
          <div className="text-[12px] font-medium text-text-secondary">Format</div>
          <div className="grid grid-cols-1 gap-4">
            {CF_STYLE_PRESETS.map((p) => (
              <button key={p.label} type="button" onClick={() => setStyle(p.style)}
                className={`flex items-center gap-10 px-8 py-4 rounded-small border text-left text-[12px] ${JSON.stringify(p.style) === JSON.stringify(style) ? "border-[#217346] bg-[#217346]/5" : "border-border hover:bg-background"}`}>
                <StylePreview style={p.style} /> {p.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-12 text-[12px]">
            <label className="flex items-center gap-6">Fons <input type="color" value={style.fill ?? "#ffffff"} onChange={(e) => setStyle({ ...style, fill: e.target.value.toUpperCase() })} className="w-[34px] h-[24px] border border-border rounded" /></label>
            <label className="flex items-center gap-6">Text <input type="color" value={style.color ?? "#000000"} onChange={(e) => setStyle({ ...style, color: e.target.value.toUpperCase() })} className="w-[34px] h-[24px] border border-border rounded" /></label>
            <label className="flex items-center gap-6"><input type="checkbox" checked={!!style.bold} onChange={(e) => setStyle({ ...style, bold: e.target.checked || undefined })} /> Negreta</label>
            <label className="flex items-center gap-6"><input type="checkbox" checked={!!style.italic} onChange={(e) => setStyle({ ...style, italic: e.target.checked || undefined })} /> Cursiva</label>
            <span className="ml-auto"><StylePreview style={style} /></span>
          </div>
        </div>
      )}
    </div>
  );
}

export function NewRuleDialog({ initialRule, defaultRef, onSave, onClose }: {
  initialRule: ConditionalRule; defaultRef: string; onSave: (ref: string, rule: ConditionalRule) => void; onClose: () => void;
}) {
  const [rule, setRule] = useState<ConditionalRule>(initialRule);
  const [ref, setRef] = useState(defaultRef);
  return (
    <OfficeDialog title="Nova regla de format" icon={<Paintbrush size={17} />} onClose={onClose} onSubmit={() => { onSave(ref.trim(), rule); onClose(); }} submitDisabled={!ref.trim()} width="sm:max-w-[560px]">
      <Field label="S'aplica a"><input className={fieldInput} value={ref} onChange={(e) => setRef(e.target.value.toUpperCase())} /></Field>
      <RuleEditor rule={rule} onChange={setRule} />
    </OfficeDialog>
  );
}

export function RulesManagerDialog({ list, defaultRef, onSave, onClose }: {
  list: ConditionalFormat[]; defaultRef: string; onSave: (list: ConditionalFormat[]) => void; onClose: () => void;
}) {
  // Llista plana (una regla per fila) per poder reordenar
  const [rules, setRules] = useState(() => list.flatMap((cf) => cf.rules.map((rule) => ({ ref: cf.ref, rule }))));
  const [editing, setEditing] = useState<number | null>(null);
  const move = (i: number, d: -1 | 1) => setRules((rs) => {
    const j = i + d;
    if (j < 0 || j >= rs.length) return rs;
    const n = [...rs];
    [n[i], n[j]] = [n[j], n[i]];
    return n;
  });
  const submit = () => { onSave(rules.map((r) => ({ ref: r.ref, rules: [r.rule] }))); onClose(); };
  return (
    <OfficeDialog title="Gestor de regles de format condicional" icon={<Paintbrush size={17} />} onClose={onClose} onSubmit={submit} width="sm:max-w-[700px]">
      <div className="flex gap-8">
        <button type="button" className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small border border-border text-[12.5px] hover:bg-background"
          onClick={() => { setRules((r) => [...r, { ref: defaultRef, rule: { type: "cellIs", operator: "greaterThan", values: ["0"], style: CF_STYLE_PRESETS[0].style } }]); setEditing(rules.length); }}>
          <Plus size={14} /> Regla nova
        </button>
        {rules.length > 0 && (
          <button type="button" className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small border border-border text-[12.5px] text-red-600 hover:bg-red-50" onClick={() => { setRules([]); setEditing(null); }}>
            <Trash2 size={14} /> Esborrar-les totes
          </button>
        )}
      </div>
      {rules.length === 0 ? (
        <p className="text-[12.5px] text-text-tertiary py-16 text-center">Aquest full no té regles de format condicional.</p>
      ) : (
        <div className="border border-border rounded-small divide-y divide-border">
          {rules.map((r, i) => (
            <div key={i} className="p-8">
              <div className="flex items-center gap-8">
                <span className="flex-1 min-w-0 text-[12.5px] truncate">{describeRule(r.rule)}</span>
                <RulePreview rule={r.rule} />
                <input aria-label="S'aplica a" className={`${fieldInput} !h-[28px] !w-[120px] !text-[12px]`} value={r.ref} onChange={(e) => setRules((rs) => rs.map((x, k) => (k === i ? { ...x, ref: e.target.value.toUpperCase() } : x)))} />
                <button type="button" title="Editar" aria-label="Editar" className="w-[26px] h-[26px] inline-flex items-center justify-center rounded hover:bg-background" onClick={() => setEditing(editing === i ? null : i)}><Pencil size={13} /></button>
                <button type="button" title="Pujar" aria-label="Pujar" className="w-[26px] h-[26px] inline-flex items-center justify-center rounded hover:bg-background" onClick={() => move(i, -1)}><ArrowUp size={13} /></button>
                <button type="button" title="Baixar" aria-label="Baixar" className="w-[26px] h-[26px] inline-flex items-center justify-center rounded hover:bg-background" onClick={() => move(i, 1)}><ArrowDown size={13} /></button>
                <button type="button" title="Eliminar" aria-label="Eliminar" className="w-[26px] h-[26px] inline-flex items-center justify-center rounded hover:bg-red-50 text-red-600" onClick={() => { setRules((rs) => rs.filter((_, k) => k !== i)); setEditing(null); }}><Trash2 size={13} /></button>
              </div>
              {editing === i && (
                <div className="mt-10 p-10 rounded-small bg-background">
                  <RuleEditor rule={r.rule} onChange={(nr) => setRules((rs) => rs.map((x, k) => (k === i ? { ...x, rule: nr } : x)))} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <p className="text-[11.5px] text-text-tertiary">Les regles de dalt tenen prioritat sobre les de sota.</p>
    </OfficeDialog>
  );
}
