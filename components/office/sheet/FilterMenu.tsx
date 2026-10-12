"use client";

/**
 * Menú del filtre automàtic d'una columna: ordenar, filtre per condició (text o
 * nombre), cerca i llista de valors amb caselles.
 */

import { useMemo, useState } from "react";
import { ArrowDownAZ, ArrowUpZA, FilterX, Search } from "lucide-react";
import { Popover } from "@/components/office/common/ribbon";
import type { ColumnFilter } from "@/lib/office/sheet/model";

type Op = Extract<ColumnFilter, { kind: "condition" }>["op"];

const OPS: { v: Op; l: string }[] = [
  { v: "eq", l: "És igual a" }, { v: "neq", l: "No és igual a" }, { v: "gt", l: "Més gran que" }, { v: "gte", l: "Més gran o igual que" },
  { v: "lt", l: "Més petit que" }, { v: "lte", l: "Més petit o igual que" }, { v: "contains", l: "Conté" }, { v: "notContains", l: "No conté" },
  { v: "begins", l: "Comença per" }, { v: "ends", l: "Acaba en" },
];

export function FilterMenu({ point, values, current, onApply, onSort, onClose }: {
  point: { x: number; y: number };
  values: { text: string; count: number; blank: boolean }[];
  current?: ColumnFilter;
  onApply: (f: ColumnFilter | null) => void;
  onSort: (asc: boolean) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [mode, setMode] = useState<"values" | "condition">(current?.kind === "condition" ? "condition" : "values");
  const all = useMemo(() => values.filter((v) => !v.blank).map((v) => v.text), [values]);
  const hasBlanks = values.some((v) => v.blank);
  const [checked, setChecked] = useState<Set<string>>(() => (current?.kind === "values" ? new Set(current.values) : new Set(all)));
  const [blanks, setBlanks] = useState(current?.kind === "values" ? !!current.blanks : true);
  const [cond, setCond] = useState<Extract<ColumnFilter, { kind: "condition" }>>(current?.kind === "condition" ? current : { kind: "condition", op: "eq", value: "", join: "and" });
  const shown = values.filter((v) => !v.blank && v.text.toLowerCase().includes(q.toLowerCase()));
  const allChecked = all.every((t) => checked.has(t)) && (!hasBlanks || blanks);

  const apply = () => {
    if (mode === "condition") { onApply(cond.value.trim() ? cond : null); onClose(); return; }
    if (allChecked && !q) { onApply(null); onClose(); return; }
    const vals = q ? shown.filter((v) => checked.has(v.text)).map((v) => v.text) : [...checked];
    onApply({ kind: "values", values: vals, blanks: q ? false : blanks });
    onClose();
  };

  return (
    <Popover anchor={null} point={point} onClose={onClose} width={270}>
      <div className="px-6 pb-4">
        <button type="button" className="w-full flex items-center gap-8 px-8 py-6 rounded-small text-[12.5px] hover:bg-background" onClick={() => { onSort(true); onClose(); }}><ArrowDownAZ size={14} className="text-text-secondary" /> Ordenar de la A a la Z</button>
        <button type="button" className="w-full flex items-center gap-8 px-8 py-6 rounded-small text-[12.5px] hover:bg-background" onClick={() => { onSort(false); onClose(); }}><ArrowUpZA size={14} className="text-text-secondary" /> Ordenar de la Z a la A</button>
        <button type="button" disabled={!current} className="w-full flex items-center gap-8 px-8 py-6 rounded-small text-[12.5px] hover:bg-background disabled:opacity-40" onClick={() => { onApply(null); onClose(); }}><FilterX size={14} className="text-text-secondary" /> Esborrar el filtre</button>
        <div className="h-px bg-border my-4" />
        <div className="flex gap-2 mb-6">
          <button type="button" onClick={() => setMode("values")} className={`flex-1 h-[26px] rounded-small text-[12px] ${mode === "values" ? "bg-[#217346]/10 text-[#217346] font-medium" : "hover:bg-background text-text-secondary"}`}>Per valors</button>
          <button type="button" onClick={() => setMode("condition")} className={`flex-1 h-[26px] rounded-small text-[12px] ${mode === "condition" ? "bg-[#217346]/10 text-[#217346] font-medium" : "hover:bg-background text-text-secondary"}`}>Per condició</button>
        </div>
        {mode === "values" ? (
          <>
            <div className="relative mb-6">
              <Search size={12} className="absolute left-7 top-1/2 -translate-y-1/2 text-text-tertiary" />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cercar" aria-label="Cercar valors" className="w-full h-[28px] pl-24 pr-6 rounded-small border border-border text-[12px] outline-none focus:border-[#217346]" />
            </div>
            <div className="border border-border rounded-small max-h-[220px] overflow-y-auto py-2">
              <label className="flex items-center gap-6 px-8 py-3 text-[12px] font-medium hover:bg-background">
                <input type="checkbox" checked={allChecked} onChange={(e) => { setChecked(e.target.checked ? new Set(all) : new Set()); setBlanks(e.target.checked); }} />
                (Seleccionar-ho tot)
              </label>
              {shown.slice(0, 1000).map((v) => (
                <label key={v.text} className="flex items-center gap-6 px-8 py-3 text-[12px] hover:bg-background">
                  <input type="checkbox" checked={checked.has(v.text)} onChange={(e) => setChecked((s) => { const n = new Set(s); if (e.target.checked) n.add(v.text); else n.delete(v.text); return n; })} />
                  <span className="flex-1 truncate">{v.text}</span>
                  <span className="text-[10.5px] text-text-tertiary tabular-nums">{v.count}</span>
                </label>
              ))}
              {hasBlanks && !q && (
                <label className="flex items-center gap-6 px-8 py-3 text-[12px] hover:bg-background">
                  <input type="checkbox" checked={blanks} onChange={(e) => setBlanks(e.target.checked)} /> (En blanc)
                </label>
              )}
              {shown.length > 1000 && <div className="px-8 py-3 text-[11px] text-text-tertiary">Es mostren els 1.000 primers valors</div>}
            </div>
          </>
        ) : (
          <div className="space-y-6">
            <select aria-label="Condició" value={cond.op} onChange={(e) => setCond({ ...cond, op: e.target.value as Op })} className="w-full h-[28px] px-6 rounded-small border border-border text-[12px]">
              {OPS.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
            </select>
            <input autoFocus aria-label="Valor" value={cond.value} onChange={(e) => setCond({ ...cond, value: e.target.value })} className="w-full h-[28px] px-6 rounded-small border border-border text-[12px]" />
            <div className="flex gap-10 text-[12px]">
              <label className="flex items-center gap-4"><input type="radio" checked={cond.join !== "or"} onChange={() => setCond({ ...cond, join: "and" })} /> I</label>
              <label className="flex items-center gap-4"><input type="radio" checked={cond.join === "or"} onChange={() => setCond({ ...cond, join: "or" })} /> O</label>
            </div>
            <select aria-label="Segona condició" value={cond.op2 ?? ""} onChange={(e) => setCond({ ...cond, op2: (e.target.value || undefined) as Op | undefined })} className="w-full h-[28px] px-6 rounded-small border border-border text-[12px]">
              <option value="">(cap)</option>
              {OPS.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
            </select>
            {cond.op2 && <input aria-label="Segon valor" value={cond.value2 ?? ""} onChange={(e) => setCond({ ...cond, value2: e.target.value })} className="w-full h-[28px] px-6 rounded-small border border-border text-[12px]" />}
          </div>
        )}
        <div className="flex justify-end gap-6 mt-8">
          <button type="button" onClick={onClose} className="h-[28px] px-10 rounded-small border border-border text-[12px] hover:bg-background">Cancel·lar</button>
          <button type="button" onClick={apply} className="h-[28px] px-12 rounded-small bg-[#217346] text-white text-[12px] font-medium hover:bg-[#1b5e3a]">D&apos;acord</button>
        </div>
      </div>
    </Popover>
  );
}
