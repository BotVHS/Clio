"use client";

/**
 * Diàlegs de dades: ordenació personalitzada, validació de dades, treure
 * duplicats, text en columnes i sèries.
 */

import { useMemo, useState } from "react";
import { ArrowDownAZ, ArrowDown, ArrowUp, Columns3, CopyMinus, ListChecks, Plus, Trash2, TrendingUp } from "lucide-react";
import { OfficeDialog, Field, fieldInput } from "@/components/office/common/dialog";
import { colName, type CfOperator, type DataValidation, type RangeAddr } from "@/lib/office/sheet/model";
import type { SortKey } from "@/lib/office/sheet/store";

export function SortDialog({ range, columnLabel, headerGuess, onSort, onClose }: {
  range: RangeAddr; columnLabel: (c: number, header: boolean) => string; headerGuess: boolean;
  onSort: (keys: SortKey[], header: boolean, caseSensitive: boolean) => void; onClose: () => void;
}) {
  const [header, setHeader] = useState(headerGuess);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [keys, setKeys] = useState<SortKey[]>([{ col: range.c1, asc: true }]);
  const cols = useMemo(() => Array.from({ length: Math.min(200, range.c2 - range.c1 + 1) }, (_, i) => range.c1 + i), [range]);
  const upd = (i: number, k: Partial<SortKey>) => setKeys((ks) => ks.map((x, j) => (j === i ? { ...x, ...k } : x)));
  return (
    <OfficeDialog title="Ordenació personalitzada" icon={<ArrowDownAZ size={17} />} onClose={onClose} onSubmit={() => { onSort(keys, header, caseSensitive); onClose(); }} submitLabel="Ordenar" width="sm:max-w-[560px]">
      <div className="flex flex-wrap items-center gap-14 text-[12.5px]">
        <label className="flex items-center gap-6"><input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} /> Les dades tenen capçaleres</label>
        <label className="flex items-center gap-6"><input type="checkbox" checked={caseSensitive} onChange={(e) => setCaseSensitive(e.target.checked)} /> Distingir majúscules</label>
      </div>
      <div className="space-y-8">
        {keys.map((k, i) => (
          <div key={i} className="grid grid-cols-[70px_1fr_150px_auto] items-center gap-8">
            <span className="text-[12px] text-text-secondary">{i === 0 ? "Ordenar per" : "Després per"}</span>
            <select className={fieldInput} value={k.col} onChange={(e) => upd(i, { col: Number(e.target.value) })} aria-label="Columna">
              {cols.map((c) => <option key={c} value={c}>{columnLabel(c, header)}</option>)}
            </select>
            <select className={fieldInput} value={k.asc ? "a" : "d"} onChange={(e) => upd(i, { asc: e.target.value === "a" })} aria-label="Ordre">
              <option value="a">De menor a major (A→Z)</option><option value="d">De major a menor (Z→A)</option>
            </select>
            <div className="flex">
              <button type="button" aria-label="Pujar" title="Pujar" className="w-[26px] h-[26px] inline-flex items-center justify-center rounded hover:bg-background" onClick={() => i > 0 && setKeys((ks) => { const n = [...ks]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })}><ArrowUp size={13} /></button>
              <button type="button" aria-label="Baixar" title="Baixar" className="w-[26px] h-[26px] inline-flex items-center justify-center rounded hover:bg-background" onClick={() => i < keys.length - 1 && setKeys((ks) => { const n = [...ks]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; return n; })}><ArrowDown size={13} /></button>
              <button type="button" aria-label="Eliminar nivell" title="Eliminar nivell" disabled={keys.length === 1} className="w-[26px] h-[26px] inline-flex items-center justify-center rounded hover:bg-red-50 text-red-600 disabled:opacity-30" onClick={() => setKeys((ks) => ks.filter((_, j) => j !== i))}><Trash2 size={13} /></button>
            </div>
          </div>
        ))}
      </div>
      <button type="button" className="inline-flex items-center gap-6 h-[30px] px-10 rounded-small border border-border text-[12.5px] hover:bg-background" onClick={() => setKeys((ks) => [...ks, { col: cols.find((c) => !ks.some((k) => k.col === c)) ?? range.c1, asc: true }])}>
        <Plus size={13} /> Afegir nivell
      </button>
    </OfficeDialog>
  );
}

const DV_OPS: { v: CfOperator; l: string }[] = [
  { v: "between", l: "entre" }, { v: "notBetween", l: "no entre" }, { v: "equal", l: "igual a" }, { v: "notEqual", l: "diferent de" },
  { v: "greaterThan", l: "més gran que" }, { v: "lessThan", l: "més petit que" }, { v: "greaterThanOrEqual", l: "més gran o igual que" }, { v: "lessThanOrEqual", l: "més petit o igual que" },
];

export function ValidationDialog({ initial, defaultRef, onSave, onClose }: {
  initial?: DataValidation; defaultRef: string; onSave: (dv: DataValidation | null) => void; onClose: () => void;
}) {
  const [dv, setDv] = useState<DataValidation>(initial ?? { ref: defaultRef, type: "list", formulae: [""], allowBlank: true, showDropdown: true });
  const [tab, setTab] = useState<"config" | "input" | "error">("config");
  const two = dv.operator === "between" || dv.operator === "notBetween" || (!dv.operator && dv.type !== "list" && dv.type !== "custom");
  const set = (p: Partial<DataValidation>) => setDv((d) => ({ ...d, ...p }));
  return (
    <OfficeDialog title="Validació de dades" icon={<ListChecks size={17} />} onClose={onClose} onSubmit={() => { onSave({ ...dv, ref: dv.ref.trim().toUpperCase() }); onClose(); }} width="sm:max-w-[540px]"
      footer={
        <div className="flex justify-between gap-8">
          <button type="button" className="h-[34px] px-12 rounded-small text-[13px] text-red-600 hover:bg-red-50" onClick={() => { onSave(null); onClose(); }}>Esborrar-ho tot</button>
          <div className="flex gap-8">
            <button type="button" className="h-[34px] px-14 rounded-small border border-border text-[13px] hover:bg-background" onClick={onClose}>Cancel·lar</button>
            <button type="button" className="h-[34px] px-14 rounded-small bg-brand text-white text-[13px] font-medium hover:bg-brand-hover" onClick={() => { onSave({ ...dv, ref: dv.ref.trim().toUpperCase() }); onClose(); }}>D&apos;acord</button>
          </div>
        </div>
      }>
      <div role="tablist" className="flex gap-2 border-b border-border -mt-6">
        {([["config", "Configuració"], ["input", "Missatge d'entrada"], ["error", "Avís d'error"]] as const).map(([id, l]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`px-10 h-[32px] text-[12.5px] font-medium border-b-2 ${tab === id ? "border-[#217346] text-[#217346]" : "border-transparent text-text-secondary"}`}>{l}</button>
        ))}
      </div>
      {tab === "config" && (
        <div className="space-y-12">
          <Field label="S'aplica a"><input className={fieldInput} value={dv.ref} onChange={(e) => set({ ref: e.target.value })} /></Field>
          <Field label="Permetre">
            <select className={fieldInput} value={dv.type} onChange={(e) => set({ type: e.target.value as DataValidation["type"], operator: e.target.value === "list" || e.target.value === "custom" ? undefined : dv.operator ?? "between", formulae: [""] })}>
              <option value="list">Llista</option><option value="whole">Nombre enter</option><option value="decimal">Decimal</option><option value="date">Data</option><option value="textLength">Longitud del text</option><option value="custom">Personalitzat (fórmula)</option>
            </select>
          </Field>
          {dv.type === "list" ? (
            <>
              <Field label="Origen" hint="Valors separats per comes (Sí, No, Potser) o un rang: =$A$1:$A$10">
                <input className={fieldInput} value={(dv.formulae[0] ?? "").replace(/^"|"$/g, "")} onChange={(e) => set({ formulae: [e.target.value] })} />
              </Field>
              <label className="flex items-center gap-6 text-[12.5px]"><input type="checkbox" checked={dv.showDropdown !== false} onChange={(e) => set({ showDropdown: e.target.checked })} /> Mostrar la llista desplegable a la cel·la</label>
            </>
          ) : dv.type === "custom" ? (
            <Field label="Fórmula" hint="Ha de retornar VERTADER per als valors vàlids. P. ex. =LEN(A1)<=10">
              <input className={`${fieldInput} font-mono`} value={"=" + (dv.formulae[0] ?? "").replace(/^=/, "")} onChange={(e) => set({ formulae: [e.target.value.replace(/^=/, "")] })} />
            </Field>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-8 items-end">
              <Field label="Dades">
                <select className={fieldInput} value={dv.operator ?? "between"} onChange={(e) => set({ operator: e.target.value as CfOperator })}>
                  {DV_OPS.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
                </select>
              </Field>
              <Field label={two ? "Mínim" : "Valor"}><input className={fieldInput} value={dv.formulae[0] ?? ""} onChange={(e) => set({ formulae: [e.target.value, dv.formulae[1] ?? ""] })} placeholder={dv.type === "date" ? "01/01/2024" : "0"} /></Field>
              {two && <Field label="Màxim"><input className={fieldInput} value={dv.formulae[1] ?? ""} onChange={(e) => set({ formulae: [dv.formulae[0] ?? "", e.target.value] })} placeholder={dv.type === "date" ? "31/12/2024" : "100"} /></Field>}
            </div>
          )}
          <label className="flex items-center gap-6 text-[12.5px]"><input type="checkbox" checked={dv.allowBlank !== false} onChange={(e) => set({ allowBlank: e.target.checked })} /> Ometre les cel·les en blanc</label>
        </div>
      )}
      {tab === "input" && (
        <div className="space-y-12">
          <Field label="Títol"><input className={fieldInput} value={dv.promptTitle ?? ""} onChange={(e) => set({ promptTitle: e.target.value || undefined })} /></Field>
          <Field label="Missatge d'entrada"><textarea className={`${fieldInput} !h-[90px] py-6`} value={dv.prompt ?? ""} onChange={(e) => set({ prompt: e.target.value || undefined })} /></Field>
        </div>
      )}
      {tab === "error" && (
        <div className="space-y-12">
          <Field label="Títol"><input className={fieldInput} value={dv.errorTitle ?? ""} onChange={(e) => set({ errorTitle: e.target.value || undefined })} /></Field>
          <Field label="Missatge d'error"><textarea className={`${fieldInput} !h-[90px] py-6`} value={dv.error ?? ""} onChange={(e) => set({ error: e.target.value || undefined })} /></Field>
        </div>
      )}
    </OfficeDialog>
  );
}

export function RemoveDuplicatesDialog({ range, columnLabel, headerGuess, onApply, onClose }: {
  range: RangeAddr; columnLabel: (c: number, header: boolean) => string; headerGuess: boolean;
  onApply: (cols: number[], header: boolean) => void; onClose: () => void;
}) {
  const cols = Array.from({ length: Math.min(200, range.c2 - range.c1 + 1) }, (_, i) => range.c1 + i);
  const [header, setHeader] = useState(headerGuess);
  const [sel, setSel] = useState<Set<number>>(new Set(cols));
  return (
    <OfficeDialog title="Treure duplicats" icon={<CopyMinus size={17} />} onClose={onClose} onSubmit={() => { onApply(cols.filter((c) => sel.has(c)), header); onClose(); }} submitDisabled={!sel.size}>
      <p className="text-[12.5px] text-text-secondary">Tria les columnes que cal comparar. Es conserva la primera aparició de cada fila.</p>
      <div className="flex gap-8">
        <button type="button" className="h-[28px] px-10 rounded-small border border-border text-[12px] hover:bg-background" onClick={() => setSel(new Set(cols))}>Seleccionar-ho tot</button>
        <button type="button" className="h-[28px] px-10 rounded-small border border-border text-[12px] hover:bg-background" onClick={() => setSel(new Set())}>Deseleccionar-ho tot</button>
        <label className="ml-auto flex items-center gap-6 text-[12.5px]"><input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} /> Les dades tenen capçaleres</label>
      </div>
      <div className="border border-border rounded-small max-h-[260px] overflow-y-auto py-4">
        {cols.map((c) => (
          <label key={c} className="flex items-center gap-8 px-10 py-4 text-[12.5px] hover:bg-background">
            <input type="checkbox" checked={sel.has(c)} onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(c); else n.delete(c); return n; })} />
            {columnLabel(c, header)}
          </label>
        ))}
      </div>
    </OfficeDialog>
  );
}

export function TextToColumnsDialog({ sample, onApply, onClose }: { sample: string[]; onApply: (delims: string[], consecutive: boolean) => void; onClose: () => void }) {
  const [d, setD] = useState({ tab: false, semicolon: true, comma: false, space: false, other: "" });
  const [consecutive, setConsecutive] = useState(false);
  const delims = [d.tab ? "\t" : "", d.semicolon ? ";" : "", d.comma ? "," : "", d.space ? " " : "", d.other].filter(Boolean);
  const esc = delims.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const re = esc ? new RegExp(consecutive ? `(?:${esc})+` : esc) : null;
  const preview = sample.slice(0, 6).map((s) => (re ? s.split(re) : [s]));
  const w = Math.max(1, ...preview.map((p) => p.length));
  return (
    <OfficeDialog title="Text en columnes" icon={<Columns3 size={17} />} onClose={onClose} onSubmit={() => { onApply(delims, consecutive); onClose(); }} submitDisabled={!delims.length} width="sm:max-w-[600px]">
      <div className="text-[12px] font-medium text-text-secondary">Separadors</div>
      <div className="flex flex-wrap gap-14 text-[12.5px]">
        <label className="flex items-center gap-6"><input type="checkbox" checked={d.tab} onChange={(e) => setD({ ...d, tab: e.target.checked })} /> Tabulació</label>
        <label className="flex items-center gap-6"><input type="checkbox" checked={d.semicolon} onChange={(e) => setD({ ...d, semicolon: e.target.checked })} /> Punt i coma</label>
        <label className="flex items-center gap-6"><input type="checkbox" checked={d.comma} onChange={(e) => setD({ ...d, comma: e.target.checked })} /> Coma</label>
        <label className="flex items-center gap-6"><input type="checkbox" checked={d.space} onChange={(e) => setD({ ...d, space: e.target.checked })} /> Espai</label>
        <label className="flex items-center gap-6">Altre <input className={`${fieldInput} !w-[50px] !h-[26px]`} maxLength={3} value={d.other} onChange={(e) => setD({ ...d, other: e.target.value })} /></label>
      </div>
      <label className="flex items-center gap-6 text-[12.5px]"><input type="checkbox" checked={consecutive} onChange={(e) => setConsecutive(e.target.checked)} /> Tractar els separadors consecutius com un de sol</label>
      <div className="text-[12px] font-medium text-text-secondary">Vista prèvia</div>
      <div className="border border-border rounded-small overflow-auto max-h-[200px]">
        <table className="text-[12px] border-collapse">
          <thead><tr>{Array.from({ length: w }, (_, i) => <th key={i} className="px-8 py-3 bg-background border border-border font-medium text-text-secondary">{colName(i)}</th>)}</tr></thead>
          <tbody>{preview.map((row, i) => <tr key={i}>{Array.from({ length: w }, (_, j) => <td key={j} className="px-8 py-3 border border-border whitespace-nowrap">{row[j] ?? ""}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </OfficeDialog>
  );
}

export function SeriesDialog({ defaultRows, onApply, onClose }: {
  defaultRows: boolean;
  onApply: (o: { byRows: boolean; type: "linear" | "growth" | "date"; unit: "day" | "weekday" | "month" | "year"; step: number; stop?: number }) => void;
  onClose: () => void;
}) {
  const [byRows, setByRows] = useState(defaultRows);
  const [type, setType] = useState<"linear" | "growth" | "date">("linear");
  const [unit, setUnit] = useState<"day" | "weekday" | "month" | "year">("day");
  const [step, setStep] = useState("1");
  const [stop, setStop] = useState("");
  const num = (s: string) => Number(s.replace(",", "."));
  return (
    <OfficeDialog title="Sèrie" icon={<TrendingUp size={17} />} onClose={onClose} onSubmit={() => { onApply({ byRows, type, unit, step: num(step) || 1, stop: stop.trim() ? num(stop) : undefined }); onClose(); }}>
      <div className="grid grid-cols-2 gap-12 text-[12.5px]">
        <div className="space-y-6">
          <div className="text-[12px] font-medium text-text-secondary">Sèrie en</div>
          <label className="flex items-center gap-6"><input type="radio" checked={!byRows} onChange={() => setByRows(false)} /> Columnes</label>
          <label className="flex items-center gap-6"><input type="radio" checked={byRows} onChange={() => setByRows(true)} /> Files</label>
        </div>
        <div className="space-y-6">
          <div className="text-[12px] font-medium text-text-secondary">Tipus</div>
          <label className="flex items-center gap-6"><input type="radio" checked={type === "linear"} onChange={() => setType("linear")} /> Lineal</label>
          <label className="flex items-center gap-6"><input type="radio" checked={type === "growth"} onChange={() => setType("growth")} /> Geomètrica</label>
          <label className="flex items-center gap-6"><input type="radio" checked={type === "date"} onChange={() => setType("date")} /> Cronològica</label>
        </div>
      </div>
      {type === "date" && (
        <Field label="Unitat de temps">
          <select className={fieldInput} value={unit} onChange={(e) => setUnit(e.target.value as typeof unit)}>
            <option value="day">Dia</option><option value="weekday">Dia laborable</option><option value="month">Mes</option><option value="year">Any</option>
          </select>
        </Field>
      )}
      <div className="grid grid-cols-2 gap-12">
        <Field label="Increment"><input className={fieldInput} value={step} onChange={(e) => setStep(e.target.value)} /></Field>
        <Field label="Límit (opcional)"><input className={fieldInput} value={stop} onChange={(e) => setStop(e.target.value)} /></Field>
      </div>
      <p className="text-[11.5px] text-text-tertiary">El primer valor de cada fila o columna de la selecció és el valor inicial.</p>
    </OfficeDialog>
  );
}
