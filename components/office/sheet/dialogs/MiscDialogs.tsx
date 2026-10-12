"use client";

/**
 * Diàlegs diversos de l'editor de fulls: cercar i reemplaçar (flotant), funcions,
 * noms definits, configuració de pàgina, propietats, símbols, enllaços, notes,
 * mides, enganxament especial, inserir/eliminar cel·les, gràfics i avisos.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, BarChart3, ClipboardPaste, FileText, Info, Link2, Omega, Printer, Ruler, Search, StickyNote, Tag, Trash2, X,
  ChevronDown, ChevronUp, Sigma, Plus, Rows3,
} from "lucide-react";
import { OfficeDialog, Field, fieldInput } from "@/components/office/common/dialog";
import { ALL_FUNCTIONS, CATEGORY_LABELS, fnSyntax, type FnCategory, type FnSpec } from "@/lib/office/sheet/formula/functions";
import type { ChartModel, DefinedName, PageSetup, WorkbookProps } from "@/lib/office/sheet/model";
import type { PasteMode } from "@/lib/office/sheet/store";
import { CHART_TYPES } from "../ChartView";

// ─── Cercar i reemplaçar ────────────────────────────────────────────────────

export interface FindOptions { matchCase: boolean; wholeCell: boolean; inFormulas: boolean; inNotes: boolean; scope: "sheet" | "book" }

export function FindPanel({ initialReplace, onFind, onReplace, onReplaceAll, onClose, status }: {
  initialReplace: boolean;
  onFind: (q: string, o: FindOptions, dir: 1 | -1) => void;
  onReplace: (q: string, rep: string, o: FindOptions) => void;
  onReplaceAll: (q: string, rep: string, o: FindOptions) => void;
  onClose: () => void;
  status: string | null;
}) {
  const [replace, setReplace] = useState(initialReplace);
  const [q, setQ] = useState("");
  const [rep, setRep] = useState("");
  const [more, setMore] = useState(false);
  const [o, setO] = useState<FindOptions>({ matchCase: false, wholeCell: false, inFormulas: false, inNotes: false, scope: "sheet" });
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { inputRef.current?.focus(); inputRef.current?.select(); }, []);
  useEffect(() => setReplace(initialReplace), [initialReplace]);
  return (
    <div role="dialog" aria-label="Cercar i reemplaçar" className="absolute right-12 top-8 z-[60] w-[min(360px,calc(100%-24px))] bg-surface border border-border rounded-[10px] shadow-[0_14px_36px_-10px_rgba(13,27,42,0.35)] p-12 space-y-8"
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}>
      <div className="flex items-center gap-6">
        <div role="tablist" className="flex gap-2">
          <button type="button" role="tab" aria-selected={!replace} onClick={() => setReplace(false)} className={`px-8 h-[26px] rounded-small text-[12px] font-medium ${!replace ? "bg-[#217346]/10 text-[#217346]" : "text-text-secondary hover:bg-background"}`}>Cercar</button>
          <button type="button" role="tab" aria-selected={replace} onClick={() => setReplace(true)} className={`px-8 h-[26px] rounded-small text-[12px] font-medium ${replace ? "bg-[#217346]/10 text-[#217346]" : "text-text-secondary hover:bg-background"}`}>Reemplaçar</button>
        </div>
        <div className="flex-1" />
        <button type="button" aria-label="Tancar" title="Tancar (Esc)" onClick={onClose} className="w-[26px] h-[26px] inline-flex items-center justify-center rounded hover:bg-background text-text-tertiary"><X size={14} /></button>
      </div>
      <div className="relative">
        <Search size={13} className="absolute left-8 top-1/2 -translate-y-1/2 text-text-tertiary" />
        <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cercar…" aria-label="Text a cercar"
          className={`${fieldInput} !pl-26`} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onFind(q, o, e.shiftKey ? -1 : 1); } }} />
      </div>
      {replace && (
        <input value={rep} onChange={(e) => setRep(e.target.value)} placeholder="Reemplaçar per…" aria-label="Text de reemplaçament" className={fieldInput}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onReplace(q, rep, o); } }} />
      )}
      <button type="button" onClick={() => setMore((m) => !m)} className="inline-flex items-center gap-4 text-[11.5px] text-text-secondary hover:text-text-primary">
        {more ? <ChevronUp size={12} /> : <ChevronDown size={12} />} Opcions
      </button>
      {more && (
        <div className="grid grid-cols-2 gap-6 text-[12px]">
          <label className="flex items-center gap-6"><input type="checkbox" checked={o.matchCase} onChange={(e) => setO({ ...o, matchCase: e.target.checked })} /> Majúscules</label>
          <label className="flex items-center gap-6"><input type="checkbox" checked={o.wholeCell} onChange={(e) => setO({ ...o, wholeCell: e.target.checked })} /> Cel·la sencera</label>
          <label className="flex items-center gap-6"><input type="checkbox" checked={o.inFormulas} onChange={(e) => setO({ ...o, inFormulas: e.target.checked, inNotes: false })} /> Cercar a fórmules</label>
          <label className="flex items-center gap-6"><input type="checkbox" checked={o.inNotes} onChange={(e) => setO({ ...o, inNotes: e.target.checked, inFormulas: false })} /> Cercar a notes</label>
          <label className="col-span-2 flex items-center gap-6">Àmbit
            <select className={`${fieldInput} !h-[26px] !w-auto`} value={o.scope} onChange={(e) => setO({ ...o, scope: e.target.value as "sheet" | "book" })}>
              <option value="sheet">Full</option><option value="book">Llibre</option>
            </select>
          </label>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-6">
        {replace && <>
          <button type="button" disabled={!q} className="h-[28px] px-10 rounded-small border border-border text-[12px] hover:bg-background disabled:opacity-40" onClick={() => onReplaceAll(q, rep, o)}>Reemplaçar-ho tot</button>
          <button type="button" disabled={!q} className="h-[28px] px-10 rounded-small border border-border text-[12px] hover:bg-background disabled:opacity-40" onClick={() => onReplace(q, rep, o)}>Reemplaçar</button>
        </>}
        <div className="flex-1" />
        <button type="button" disabled={!q} title="Anterior (Maj+Intro)" aria-label="Anterior" className="h-[28px] w-[30px] inline-flex items-center justify-center rounded-small border border-border hover:bg-background disabled:opacity-40" onClick={() => onFind(q, o, -1)}><ChevronUp size={14} /></button>
        <button type="button" disabled={!q} className="h-[28px] px-12 rounded-small bg-[#217346] text-white text-[12px] font-medium hover:bg-[#1b5e3a] disabled:opacity-40" onClick={() => onFind(q, o, 1)}>Cercar següent</button>
      </div>
      {status && <div role="status" className="text-[11.5px] text-text-secondary">{status}</div>}
    </div>
  );
}

// ─── Funcions ───────────────────────────────────────────────────────────────

export function FunctionDialog({ initialCategory, onPick, onClose }: { initialCategory?: FnCategory | "all" | "recent"; onPick: (spec: FnSpec) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<FnCategory | "all" | "recent">(initialCategory ?? "recent");
  const recent = useMemo(() => {
    try { return JSON.parse(localStorage.getItem("clio-sheet-recent-fns") ?? "[]") as string[]; } catch { return []; }
  }, []);
  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    let fns = ALL_FUNCTIONS;
    if (ql) fns = fns.filter((f) => f.name.toLowerCase().includes(ql) || f.desc.toLowerCase().includes(ql));
    else if (cat === "recent") fns = (recent.length ? recent : ["SUM", "AVERAGE", "IF", "COUNT", "MAX", "MIN", "VLOOKUP", "ROUND", "SUMIF", "CONCAT"]).map((n) => ALL_FUNCTIONS.find((f) => f.name === n)).filter((f): f is FnSpec => !!f);
    else if (cat !== "all") fns = fns.filter((f) => f.cat === cat);
    return ql || cat !== "recent" ? [...fns].sort((a, b) => a.name.localeCompare(b.name)) : fns;
  }, [q, cat, recent]);
  const [sel, setSel] = useState<string | null>(null);
  const spec = list.find((f) => f.name === sel) ?? list[0];
  const pick = (f: FnSpec) => {
    try { localStorage.setItem("clio-sheet-recent-fns", JSON.stringify([f.name, ...recent.filter((n) => n !== f.name)].slice(0, 10))); } catch { /* sense storage */ }
    onPick(f);
    onClose();
  };
  return (
    <OfficeDialog title="Inserir una funció" icon={<Sigma size={17} />} onClose={onClose} onSubmit={() => spec && pick(spec)} submitDisabled={!spec} width="sm:max-w-[620px]">
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_200px] gap-8">
        <div className="relative">
          <Search size={13} className="absolute left-8 top-1/2 -translate-y-1/2 text-text-tertiary" />
          <input data-autofocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca una funció (nom o descripció)…" className={`${fieldInput} !pl-26`} aria-label="Cercar funció" />
        </div>
        <select className={fieldInput} value={cat} onChange={(e) => setCat(e.target.value as typeof cat)} aria-label="Categoria">
          <option value="recent">Utilitzades recentment</option>
          <option value="all">Totes</option>
          {(Object.keys(CATEGORY_LABELS) as FnCategory[]).map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
        </select>
      </div>
      <div role="listbox" aria-label="Funcions" className="border border-border rounded-small h-[220px] overflow-y-auto py-2">
        {list.map((f) => (
          <button key={f.name} type="button" role="option" aria-selected={spec?.name === f.name}
            onClick={() => setSel(f.name)} onDoubleClick={() => pick(f)}
            className={`w-full flex items-baseline gap-10 text-left px-10 py-4 ${spec?.name === f.name ? "bg-[#217346]/10" : "hover:bg-background"}`}>
            <span className="text-[12.5px] font-semibold text-text-primary w-[130px] shrink-0">{f.name}</span>
            <span className="text-[11.5px] text-text-tertiary truncate">{f.desc}</span>
          </button>
        ))}
        {!list.length && <p className="text-center text-[12px] text-text-tertiary py-16">Cap funció coincideix amb la cerca.</p>}
      </div>
      {spec && (
        <div className="rounded-small bg-background px-12 py-10">
          <div className="font-mono text-[12.5px] font-semibold text-text-primary">{fnSyntax(spec)}</div>
          <div className="text-[12.5px] text-text-secondary mt-4 leading-snug">{spec.desc}</div>
          <div className="text-[11px] text-text-tertiary mt-4">{CATEGORY_LABELS[spec.cat]} · {ALL_FUNCTIONS.length} funcions disponibles</div>
        </div>
      )}
    </OfficeDialog>
  );
}

// ─── Noms definits ──────────────────────────────────────────────────────────

export function NamesDialog({ names, defaultRef, sheets, onSave, onClose }: { names: DefinedName[]; defaultRef: string; sheets: string[]; onSave: (n: DefinedName[]) => void; onClose: () => void }) {
  const [list, setList] = useState<DefinedName[]>(names.map((n) => ({ ...n })));
  const [error, setError] = useState<string | null>(null);
  const valid = (n: string) => /^[A-Za-z_À-ɏ\\][A-Za-z0-9_.À-ɏ]*$/.test(n) && !/^[A-Za-z]{1,3}\d+$/.test(n) && !/^(R|C)$/i.test(n);
  const submit = () => {
    for (const n of list) {
      if (!valid(n.name)) { setError(`El nom «${n.name}» no és vàlid (sense espais, no pot semblar una referència).`); return; }
      if (!n.ref.trim()) { setError(`El nom «${n.name}» no té referència.`); return; }
    }
    const seen = new Set<string>();
    for (const n of list) { const k = `${n.sheet ?? ""}!${n.name.toLowerCase()}`; if (seen.has(k)) { setError(`El nom «${n.name}» està repetit.`); return; } seen.add(k); }
    onSave(list.map((n) => ({ ...n, ref: n.ref.trim().replace(/^=/, "") })));
    onClose();
  };
  return (
    <OfficeDialog title="Gestor de noms" icon={<Tag size={17} />} onClose={onClose} onSubmit={submit} width="sm:max-w-[680px]">
      <button type="button" className="inline-flex items-center gap-6 h-[30px] px-10 rounded-small border border-border text-[12.5px] hover:bg-background" onClick={() => setList((l) => [...l, { name: `Nom${l.length + 1}`, ref: defaultRef }])}>
        <Plus size={13} /> Nom nou
      </button>
      {list.length === 0 ? <p className="text-[12.5px] text-text-tertiary text-center py-16">No hi ha noms definits. Els noms permeten escriure =SUM(Vendes) en lloc de =SUM(B2:B50).</p> : (
        <div className="space-y-6">
          <div className="grid grid-cols-[1fr_1.4fr_120px_28px] gap-6 text-[11px] font-semibold text-text-tertiary uppercase tracking-wide px-2"><span>Nom</span><span>Fa referència a</span><span>Àmbit</span><span /></div>
          {list.map((n, i) => (
            <div key={i} className="grid grid-cols-[1fr_1.4fr_120px_28px] gap-6">
              <input aria-label="Nom" className={`${fieldInput} !h-[30px]`} value={n.name} onChange={(e) => setList((l) => l.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
              <input aria-label="Referència" className={`${fieldInput} !h-[30px] font-mono !text-[12px]`} value={"=" + n.ref.replace(/^=/, "")} onChange={(e) => setList((l) => l.map((x, k) => (k === i ? { ...x, ref: e.target.value.replace(/^=/, "") } : x)))} />
              <select aria-label="Àmbit" className={`${fieldInput} !h-[30px] !text-[12px]`} value={n.sheet ?? ""} onChange={(e) => setList((l) => l.map((x, k) => (k === i ? { ...x, sheet: e.target.value || undefined } : x)))}>
                <option value="">Llibre</option>
                {sheets.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <button type="button" aria-label="Eliminar" title="Eliminar" className="w-[28px] h-[30px] inline-flex items-center justify-center rounded hover:bg-red-50 text-red-600" onClick={() => setList((l) => l.filter((_, k) => k !== i))}><Trash2 size={13} /></button>
            </div>
          ))}
        </div>
      )}
      {error && <p role="alert" className="text-[12px] text-red-600">{error}</p>}
    </OfficeDialog>
  );
}

// ─── Configuració de pàgina ─────────────────────────────────────────────────

export function PageSetupDialog({ initial, selectionRef, onSave, onClose }: { initial: PageSetup; selectionRef: string; onSave: (p: PageSetup) => void; onClose: () => void }) {
  const [p, setP] = useState<PageSetup>({ orientation: "portrait", paperSize: "A4", margins: { top: 0.75, right: 0.7, bottom: 0.75, left: 0.7 }, ...initial });
  const m = p.margins ?? { top: 0.75, right: 0.7, bottom: 0.75, left: 0.7 };
  const cm = (inch: number) => Math.round(inch * 2.54 * 100) / 100;
  const setM = (k: "top" | "right" | "bottom" | "left", v: string) => {
    const n = parseFloat(v.replace(",", "."));
    if (!isNaN(n)) setP({ ...p, margins: { ...m, [k]: n / 2.54 } });
  };
  return (
    <OfficeDialog title="Configuració de pàgina" icon={<Printer size={17} />} onClose={onClose} onSubmit={() => { onSave(p); onClose(); }} width="sm:max-w-[540px]">
      <div className="grid grid-cols-2 gap-12">
        <Field label="Orientació">
          <select className={fieldInput} value={p.orientation} onChange={(e) => setP({ ...p, orientation: e.target.value as PageSetup["orientation"] })}>
            <option value="portrait">Vertical</option><option value="landscape">Horitzontal</option>
          </select>
        </Field>
        <Field label="Mida del paper">
          <select className={fieldInput} value={p.paperSize} onChange={(e) => setP({ ...p, paperSize: e.target.value })}>
            <option value="A4">A4 (21 × 29,7 cm)</option><option value="A3">A3</option><option value="A5">A5</option><option value="Letter">Carta</option><option value="Legal">Legal</option>
          </select>
        </Field>
      </div>
      <div className="text-[12px] font-medium text-text-secondary">Marges (cm)</div>
      <div className="grid grid-cols-4 gap-8">
        {(["top", "bottom", "left", "right"] as const).map((k) => (
          <Field key={k} label={{ top: "Superior", bottom: "Inferior", left: "Esquerre", right: "Dret" }[k]}>
            <input className={fieldInput} defaultValue={String(cm(m[k])).replace(".", ",")} onBlur={(e) => setM(k, e.target.value)} />
          </Field>
        ))}
      </div>
      <div className="flex flex-wrap gap-8">
        {([["Normals", 0.75, 0.7], ["Estrets", 0.75, 0.25], ["Amples", 1, 1]] as const).map(([l, tb, lr]) => (
          <button key={l} type="button" className="h-[28px] px-10 rounded-small border border-border text-[12px] hover:bg-background" onClick={() => setP({ ...p, margins: { top: tb, bottom: tb, left: lr, right: lr } })}>{l}</button>
        ))}
      </div>
      <Field label="Àrea d'impressió" hint="Buit = tot el contingut del full">
        <div className="flex gap-8">
          <input className={fieldInput} value={p.printArea ?? ""} onChange={(e) => setP({ ...p, printArea: e.target.value.toUpperCase() || undefined })} placeholder="A1:H40" />
          <button type="button" className="h-[34px] px-10 rounded-small border border-border text-[12px] whitespace-nowrap hover:bg-background" onClick={() => setP({ ...p, printArea: selectionRef })}>Selecció</button>
        </div>
      </Field>
      <div className="grid grid-cols-2 gap-8 text-[12.5px]">
        <label className="flex items-center gap-6"><input type="checkbox" checked={!!p.printGridlines} onChange={(e) => setP({ ...p, printGridlines: e.target.checked })} /> Imprimir la quadrícula</label>
        <label className="flex items-center gap-6"><input type="checkbox" checked={!!p.printHeadings} onChange={(e) => setP({ ...p, printHeadings: e.target.checked })} /> Imprimir les capçaleres</label>
        <label className="flex items-center gap-6"><input type="checkbox" checked={!!p.fitToWidth} onChange={(e) => setP({ ...p, fitToWidth: e.target.checked })} /> Ajustar a l&apos;amplada de la pàgina</label>
        <label className="flex items-center gap-6"><input type="checkbox" checked={!!p.horizontalCentered} onChange={(e) => setP({ ...p, horizontalCentered: e.target.checked })} /> Centrar horitzontalment</label>
      </div>
      <Field label="Escala (%)">
        <input type="number" min={10} max={400} className={fieldInput} value={p.scale ?? 100} onChange={(e) => setP({ ...p, scale: Math.max(10, Math.min(400, Number(e.target.value) || 100)) })} />
      </Field>
    </OfficeDialog>
  );
}

// ─── Propietats ─────────────────────────────────────────────────────────────

export function PropertiesDialog({ props, stats, onSave, onClose }: { props: WorkbookProps; stats: { sheets: number; cells: number; formulas: number }; onSave: (p: WorkbookProps) => void; onClose: () => void }) {
  const [p, setP] = useState<WorkbookProps>({ ...props });
  const fmtDate = (s?: string) => (s ? new Date(s).toLocaleString("ca-ES", { dateStyle: "medium", timeStyle: "short" }) : "—");
  return (
    <OfficeDialog title="Propietats del llibre" icon={<FileText size={17} />} onClose={onClose} onSubmit={() => { onSave(p); onClose(); }} width="sm:max-w-[520px]">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-10">
        <Field label="Títol"><input className={fieldInput} value={p.title ?? ""} onChange={(e) => setP({ ...p, title: e.target.value || undefined })} /></Field>
        <Field label="Assumpte"><input className={fieldInput} value={p.subject ?? ""} onChange={(e) => setP({ ...p, subject: e.target.value || undefined })} /></Field>
        <Field label="Autor"><input className={fieldInput} value={p.creator ?? ""} onChange={(e) => setP({ ...p, creator: e.target.value || undefined })} /></Field>
        <Field label="Empresa"><input className={fieldInput} value={p.company ?? ""} onChange={(e) => setP({ ...p, company: e.target.value || undefined })} /></Field>
        <Field label="Paraules clau"><input className={fieldInput} value={p.keywords ?? ""} onChange={(e) => setP({ ...p, keywords: e.target.value || undefined })} /></Field>
        <Field label="Descripció"><input className={fieldInput} value={p.description ?? ""} onChange={(e) => setP({ ...p, description: e.target.value || undefined })} /></Field>
      </div>
      <dl className="grid grid-cols-2 gap-x-12 gap-y-4 text-[12px] rounded-small bg-background px-12 py-10">
        <dt className="text-text-tertiary">Creat</dt><dd>{fmtDate(p.created)}</dd>
        <dt className="text-text-tertiary">Modificat</dt><dd>{fmtDate(p.modified)}</dd>
        <dt className="text-text-tertiary">Darrera modificació per</dt><dd>{p.lastModifiedBy ?? "—"}</dd>
        <dt className="text-text-tertiary">Fulls</dt><dd>{stats.sheets}</dd>
        <dt className="text-text-tertiary">Cel·les amb dades</dt><dd>{stats.cells.toLocaleString("ca-ES")}</dd>
        <dt className="text-text-tertiary">Fórmules</dt><dd>{stats.formulas.toLocaleString("ca-ES")}</dd>
      </dl>
    </OfficeDialog>
  );
}

// ─── Símbols ────────────────────────────────────────────────────────────────

const SYMBOLS: Record<string, string> = {
  "Habituals": "€$£¥¢©®™°±×÷≠≈≤≥∞√∑∏πµΩ§¶•…‰′″←↑→↓↔⇒⇔✓✗★☆♥♦♣♠",
  "Lletres": "àèéíïòóúüçÀÈÉÍÏÒÓÚÜÇl·lL·LñáâêîôûäëöÿßæœøåÆŒØÅ",
  "Matemàtics": "±×÷−∓√∛∜∑∏∫∂∆∇∈∉∩∪⊂⊃⊆⊇∧∨¬∀∃∅∝∠⊥∥≅≡≪≫½⅓⅔¼¾⅛¹²³ⁿ",
  "Fletxes": "←↑→↓↔↕↖↗↘↙⇐⇑⇒⇓⇔⇕➔➜➝➞▲▼◀▶△▽◁▷",
  "Formes": "■□▪▫▬▭▮▯●○◆◇◉◎☐☑☒✔✘❖✦✧❤☀☁☂☎✉✈⌚⌛",
};

export function SymbolDialog({ onPick, onClose }: { onPick: (s: string) => void; onClose: () => void }) {
  const [cat, setCat] = useState(Object.keys(SYMBOLS)[0]);
  return (
    <OfficeDialog title="Inserir un símbol" icon={<Omega size={17} />} onClose={onClose} width="sm:max-w-[480px]">
      <div className="flex flex-wrap gap-4">
        {Object.keys(SYMBOLS).map((c) => (
          <button key={c} type="button" onClick={() => setCat(c)} className={`h-[28px] px-10 rounded-pill text-[12px] ${cat === c ? "bg-[#217346] text-white" : "bg-background hover:bg-border"}`}>{c}</button>
        ))}
      </div>
      <div className="grid grid-cols-10 gap-4">
        {Array.from(SYMBOLS[cat]).map((s, i) => (
          <button key={i} type="button" title={`U+${s.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`} onClick={() => { onPick(s); onClose(); }}
            className="h-[34px] rounded-small border border-border text-[16px] hover:bg-[#217346]/10 hover:border-[#217346]">{s}</button>
        ))}
      </div>
    </OfficeDialog>
  );
}

// ─── Enllaç ─────────────────────────────────────────────────────────────────

export function LinkDialog({ initialUrl, initialText, sheets, onSave, onRemove, onClose }: {
  initialUrl?: string; initialText: string; sheets: string[]; onSave: (url: string, text: string) => void; onRemove?: () => void; onClose: () => void;
}) {
  const internal = initialUrl?.startsWith("#");
  const [kind, setKind] = useState<"web" | "sheet" | "mail">(internal ? "sheet" : initialUrl?.startsWith("mailto:") ? "mail" : "web");
  const [url, setUrl] = useState(internal ? "" : initialUrl?.replace(/^mailto:/, "") ?? "");
  const [sheet, setSheet] = useState(internal ? (initialUrl!.slice(1).split("!")[0].replace(/^'|'$/g, "")) : sheets[0]);
  const [cell, setCell] = useState(internal ? (initialUrl!.split("!")[1] ?? "A1") : "A1");
  const [text, setText] = useState(initialText);
  const target = kind === "web" ? (/^[a-z]+:/i.test(url) ? url : url ? `https://${url}` : "") : kind === "mail" ? (url ? `mailto:${url}` : "") : `#'${sheet.replace(/'/g, "''")}'!${cell.toUpperCase()}`;
  return (
    <OfficeDialog title="Inserir un enllaç" icon={<Link2 size={17} />} onClose={onClose} onSubmit={() => { if (target) { onSave(target, text); onClose(); } }} submitDisabled={!target}
      footer={
        <div className="flex justify-between">
          {onRemove ? <button type="button" className="h-[34px] px-12 rounded-small text-[13px] text-red-600 hover:bg-red-50" onClick={() => { onRemove(); onClose(); }}>Treure l&apos;enllaç</button> : <span />}
          <div className="flex gap-8">
            <button type="button" className="h-[34px] px-14 rounded-small border border-border text-[13px] hover:bg-background" onClick={onClose}>Cancel·lar</button>
            <button type="button" disabled={!target} className="h-[34px] px-14 rounded-small bg-brand text-white text-[13px] font-medium hover:bg-brand-hover disabled:opacity-50" onClick={() => { if (target) { onSave(target, text); onClose(); } }}>D&apos;acord</button>
          </div>
        </div>
      }>
      <div className="flex gap-4">
        {([["web", "Pàgina web"], ["sheet", "Lloc del llibre"], ["mail", "Correu"]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setKind(k)} className={`h-[28px] px-10 rounded-pill text-[12px] ${kind === k ? "bg-[#217346] text-white" : "bg-background hover:bg-border"}`}>{l}</button>
        ))}
      </div>
      <Field label="Text que es mostra"><input data-autofocus className={fieldInput} value={text} onChange={(e) => setText(e.target.value)} /></Field>
      {kind === "web" && <Field label="Adreça"><input className={fieldInput} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" /></Field>}
      {kind === "mail" && <Field label="Adreça electrònica"><input type="email" className={fieldInput} value={url} onChange={(e) => setUrl(e.target.value)} /></Field>}
      {kind === "sheet" && (
        <div className="grid grid-cols-2 gap-8">
          <Field label="Full"><select className={fieldInput} value={sheet} onChange={(e) => setSheet(e.target.value)}>{sheets.map((s) => <option key={s}>{s}</option>)}</select></Field>
          <Field label="Cel·la"><input className={fieldInput} value={cell} onChange={(e) => setCell(e.target.value)} /></Field>
        </div>
      )}
    </OfficeDialog>
  );
}

// ─── Nota ───────────────────────────────────────────────────────────────────

export function NoteDialog({ address, initial, onSave, onClose }: { address: string; initial?: string; onSave: (note: string | undefined) => void; onClose: () => void }) {
  const [text, setText] = useState(initial ?? "");
  return (
    <OfficeDialog title={initial ? "Editar la nota" : "Nova nota"} subtitle={`Cel·la ${address}`} icon={<StickyNote size={17} />} onClose={onClose}
      footer={
        <div className="flex justify-between">
          {initial ? <button type="button" className="h-[34px] px-12 rounded-small text-[13px] text-red-600 hover:bg-red-50" onClick={() => { onSave(undefined); onClose(); }}>Eliminar la nota</button> : <span />}
          <div className="flex gap-8">
            <button type="button" className="h-[34px] px-14 rounded-small border border-border text-[13px] hover:bg-background" onClick={onClose}>Cancel·lar</button>
            <button type="button" className="h-[34px] px-14 rounded-small bg-brand text-white text-[13px] font-medium hover:bg-brand-hover" onClick={() => { onSave(text.trim() ? text : undefined); onClose(); }}>Desar</button>
          </div>
        </div>
      }>
      <textarea data-autofocus value={text} onChange={(e) => setText(e.target.value)} rows={6} aria-label="Text de la nota"
        className="w-full rounded-small border border-[#d6c46c] bg-[#FFFDE7] p-10 text-[13px] outline-none focus:ring-2 focus:ring-[#d6c46c]/40" />
    </OfficeDialog>
  );
}

// ─── Mida de files / columnes ───────────────────────────────────────────────

export function SizeDialog({ axis, initial, onSave, onClose }: { axis: "row" | "col"; initial: number; onSave: (px: number) => void; onClose: () => void }) {
  const [v, setV] = useState(String(Math.round(initial)));
  const n = Number(v.replace(",", "."));
  return (
    <OfficeDialog title={axis === "row" ? "Alçada de fila" : "Amplada de columna"} icon={<Ruler size={17} />} onClose={onClose} onSubmit={() => { if (n >= 0) { onSave(n); onClose(); } }} submitDisabled={!(n >= 0 && n <= 2000)}>
      <Field label={axis === "row" ? "Alçada (píxels)" : "Amplada (píxels)"} hint={axis === "row" ? `${Math.round(n * 0.75 * 10) / 10} punts` : `≈ ${Math.max(0, Math.round(((n - 5) / 7) * 100) / 100)} caràcters`}>
        <input data-autofocus type="number" min={0} max={2000} className={fieldInput} value={v} onChange={(e) => setV(e.target.value)} />
      </Field>
    </OfficeDialog>
  );
}

// ─── Enganxament especial ───────────────────────────────────────────────────

export function PasteSpecialDialog({ hasInternal, onPaste, onClose }: { hasInternal: boolean; onPaste: (m: PasteMode) => void; onClose: () => void }) {
  const [mode, setMode] = useState<PasteMode>("all");
  const opts: { v: PasteMode; l: string; internal?: boolean }[] = [
    { v: "all", l: "Tot" }, { v: "values", l: "Només valors" }, { v: "formulas", l: "Fórmules", internal: true }, { v: "formats", l: "Només formats", internal: true },
    { v: "valuesFormats", l: "Valors i formats de número", internal: true }, { v: "noBorders", l: "Tot excepte les vores", internal: true },
    { v: "columnWidths", l: "Amplades de columna", internal: true }, { v: "transpose", l: "Transposar", internal: true },
  ];
  return (
    <OfficeDialog title="Enganxament especial" icon={<ClipboardPaste size={17} />} onClose={onClose} onSubmit={() => { onPaste(mode); onClose(); }} submitLabel="Enganxar">
      <div className="grid grid-cols-2 gap-6 text-[12.5px]">
        {opts.map((o) => (
          <label key={o.v} className={`flex items-center gap-6 ${o.internal && !hasInternal ? "opacity-40" : ""}`}>
            <input type="radio" name="ps" disabled={o.internal && !hasInternal} checked={mode === o.v} onChange={() => setMode(o.v)} /> {o.l}
          </label>
        ))}
      </div>
      {!hasInternal && <p className="text-[11.5px] text-text-tertiary">Algunes opcions només estan disponibles quan el contingut s&apos;ha copiat d&apos;aquest llibre.</p>}
    </OfficeDialog>
  );
}

// ─── Inserir / eliminar cel·les ─────────────────────────────────────────────

export function InsertCellsDialog({ mode, onApply, onClose }: { mode: "insert" | "delete"; onApply: (o: "shiftRight" | "shiftDown" | "shiftLeft" | "shiftUp" | "row" | "col") => void; onClose: () => void }) {
  const opts = mode === "insert"
    ? [["shiftRight", "Desplaçar les cel·les a la dreta"], ["shiftDown", "Desplaçar les cel·les cap avall"], ["row", "Tota la fila"], ["col", "Tota la columna"]] as const
    : [["shiftLeft", "Desplaçar les cel·les a l'esquerra"], ["shiftUp", "Desplaçar les cel·les cap amunt"], ["row", "Tota la fila"], ["col", "Tota la columna"]] as const;
  const [v, setV] = useState<(typeof opts)[number][0]>(opts[1][0]);
  return (
    <OfficeDialog title={mode === "insert" ? "Inserir cel·les" : "Eliminar cel·les"} icon={<Rows3 size={17} />} onClose={onClose} onSubmit={() => { onApply(v); onClose(); }}>
      <div className="space-y-6 text-[12.5px]">
        {opts.map(([k, l]) => <label key={k} className="flex items-center gap-6"><input type="radio" checked={v === k} onChange={() => setV(k)} /> {l}</label>)}
      </div>
    </OfficeDialog>
  );
}

// ─── Gràfic ─────────────────────────────────────────────────────────────────

export function ChartDialog({ initial, onSave, onClose }: { initial: ChartModel; onSave: (c: ChartModel) => void; onClose: () => void }) {
  const [c, setC] = useState<ChartModel>({ ...initial });
  return (
    <OfficeDialog title="Gràfic" icon={<BarChart3 size={17} />} onClose={onClose} onSubmit={() => { onSave(c); onClose(); }} width="sm:max-w-[520px]">
      <div className="grid grid-cols-4 gap-6">
        {CHART_TYPES.map((t) => (
          <button key={t.id} type="button" onClick={() => setC({ ...c, type: t.id })} className={`h-[34px] rounded-small border text-[12px] ${c.type === t.id ? "border-[#217346] bg-[#217346]/10 text-[#217346] font-medium" : "border-border hover:bg-background"}`}>{t.label}</button>
        ))}
      </div>
      <Field label="Títol"><input className={fieldInput} value={c.title ?? ""} onChange={(e) => setC({ ...c, title: e.target.value || undefined })} /></Field>
      <Field label="Rang de dades" hint="P. ex. A1:C10 o Vendes!A1:D12"><input className={fieldInput} value={c.range} onChange={(e) => setC({ ...c, range: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-6 text-[12.5px]">
        <label className="flex items-center gap-6"><input type="checkbox" checked={!!c.byRows} onChange={(e) => setC({ ...c, byRows: e.target.checked })} /> Sèries en files</label>
        <label className="flex items-center gap-6"><input type="checkbox" checked={c.legend !== false} onChange={(e) => setC({ ...c, legend: e.target.checked })} /> Llegenda</label>
        <label className="flex items-center gap-6"><input type="checkbox" checked={!!c.stacked} onChange={(e) => setC({ ...c, stacked: e.target.checked })} /> Apilat</label>
        <label className="flex items-center gap-6"><input type="checkbox" checked={c.headers !== false} onChange={(e) => setC({ ...c, headers: e.target.checked ? undefined : false })} /> Primera fila com a noms</label>
      </div>
    </OfficeDialog>
  );
}

// ─── Avisos ─────────────────────────────────────────────────────────────────

export function AlertDialog({ title, message, tone = "info", onClose, actions }: { title: string; message: string; tone?: "info" | "error"; onClose: () => void; actions?: { label: string; onClick: () => void; primary?: boolean }[] }) {
  return (
    <OfficeDialog title={title} icon={tone === "error" ? <AlertTriangle size={17} /> : <Info size={17} />} onClose={onClose}
      footer={
        <div className="flex justify-end gap-8">
          {(actions ?? [{ label: "D'acord", onClick: onClose, primary: true }]).map((a) => (
            <button key={a.label} type="button" onClick={a.onClick} className={a.primary ? "h-[34px] px-14 rounded-small bg-brand text-white text-[13px] font-medium hover:bg-brand-hover" : "h-[34px] px-14 rounded-small border border-border text-[13px] hover:bg-background"}>{a.label}</button>
          ))}
        </div>
      }>
      <p className="text-[13px] text-text-primary leading-relaxed whitespace-pre-wrap">{message}</p>
    </OfficeDialog>
  );
}

export function PromptDialog({ title, label, initial, onSave, onClose, validate }: { title: string; label: string; initial: string; onSave: (v: string) => void; onClose: () => void; validate?: (v: string) => string | null }) {
  const [v, setV] = useState(initial);
  const err = validate?.(v) ?? null;
  return (
    <OfficeDialog title={title} onClose={onClose} onSubmit={() => { if (!err) { onSave(v); onClose(); } }} submitDisabled={!!err}>
      <Field label={label}><input data-autofocus className={fieldInput} value={v} onChange={(e) => setV(e.target.value)} onFocus={(e) => e.currentTarget.select()} /></Field>
      {err && <p className="text-[12px] text-red-600">{err}</p>}
    </OfficeDialog>
  );
}
