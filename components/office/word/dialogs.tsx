"use client";

/** Diàlegs de l'editor de documents. */

import { useMemo, useState, type ReactNode } from "react";
import {
  Link2, FileText, Table2, ImagePlus, BarChart3, Keyboard, Droplets, CalendarClock, StickyNote, Info, Maximize2,
} from "lucide-react";
import { OfficeDialog, Field, fieldInput } from "@/components/office/common/dialog";
import type { PageSetup } from "@/lib/office/docx/types";
import { MARGIN_PRESETS, PAGE_SIZES, normalizePage } from "@/lib/office/docx/types";
import { round } from "@/lib/office/docx/units";

function NumIn({ value, onChange, step = 0.1, min = 0, max = 1000, suffix }: { value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; suffix?: string }) {
  return (
    <div className="relative">
      <input type="number" inputMode="decimal" className={`${fieldInput} pr-36`} value={Number.isFinite(value) ? value : ""} step={step} min={min} max={max}
        onChange={(e) => onChange(parseFloat(e.target.value))} />
      {suffix && <span className="absolute right-10 top-1/2 -translate-y-1/2 text-[12px] text-text-tertiary pointer-events-none">{suffix}</span>}
    </div>
  );
}

export function PageSetupDialog({ page, onApply, onClose }: { page: PageSetup; onApply: (p: PageSetup) => void; onClose: () => void }) {
  const [p, setP] = useState<PageSetup>(page);
  const cmv = (mm: number) => round(mm / 10, 2);
  const set = (k: keyof PageSetup, cm: number) => setP((x) => ({ ...x, [k]: Number.isFinite(cm) ? cm * 10 : 0 }));
  const sizeId = PAGE_SIZES.find((s) => (Math.abs(s.widthMm - Math.min(p.widthMm, p.heightMm)) < 1 && Math.abs(s.heightMm - Math.max(p.widthMm, p.heightMm)) < 1))?.id ?? "custom";
  return (
    <OfficeDialog title="Configurar pàgina" icon={<FileText size={18} />} onClose={onClose} onSubmit={() => { onApply(normalizePage(p)); onClose(); }} submitLabel="Aplicar">
      <div className="grid grid-cols-2 gap-12">
        <Field label="Mida del paper">
          <select className={fieldInput} value={sizeId} onChange={(e) => {
            const s = PAGE_SIZES.find((x) => x.id === e.target.value);
            if (!s) return;
            setP((x) => x.orientation === "landscape" ? { ...x, widthMm: s.heightMm, heightMm: s.widthMm } : { ...x, widthMm: s.widthMm, heightMm: s.heightMm });
          }}>
            {PAGE_SIZES.map((s) => <option key={s.id} value={s.id}>{s.label} ({cmv(s.widthMm)} × {cmv(s.heightMm)} cm)</option>)}
            <option value="custom">Personalitzada</option>
          </select>
        </Field>
        <Field label="Orientació">
          <select className={fieldInput} value={p.orientation} onChange={(e) => {
            const o = e.target.value as PageSetup["orientation"];
            setP((x) => {
              const w = Math.min(x.widthMm, x.heightMm), h = Math.max(x.widthMm, x.heightMm);
              return o === "landscape" ? { ...x, orientation: o, widthMm: h, heightMm: w } : { ...x, orientation: o, widthMm: w, heightMm: h };
            });
          }}>
            <option value="portrait">Vertical</option>
            <option value="landscape">Horitzontal</option>
          </select>
        </Field>
        <Field label="Amplada"><NumIn value={cmv(p.widthMm)} onChange={(v) => set("widthMm", v)} suffix="cm" /></Field>
        <Field label="Alçada"><NumIn value={cmv(p.heightMm)} onChange={(v) => set("heightMm", v)} suffix="cm" /></Field>
      </div>
      <div>
        <div className="text-[12px] font-medium text-text-secondary mb-6">Marges</div>
        <div className="flex flex-wrap gap-6 mb-10">
          {MARGIN_PRESETS.map((m) => (
            <button key={m.id} type="button" className="px-10 h-[28px] rounded-pill border border-border text-[12px] hover:border-brand"
              onClick={() => setP((x) => ({ ...x, marginTopMm: m.top, marginBottomMm: m.bottom, marginLeftMm: m.left, marginRightMm: m.right }))}>
              {m.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-12">
          <Field label="Superior"><NumIn value={cmv(p.marginTopMm)} onChange={(v) => set("marginTopMm", v)} suffix="cm" /></Field>
          <Field label="Inferior"><NumIn value={cmv(p.marginBottomMm)} onChange={(v) => set("marginBottomMm", v)} suffix="cm" /></Field>
          <Field label="Esquerre"><NumIn value={cmv(p.marginLeftMm)} onChange={(v) => set("marginLeftMm", v)} suffix="cm" /></Field>
          <Field label="Dret"><NumIn value={cmv(p.marginRightMm)} onChange={(v) => set("marginRightMm", v)} suffix="cm" /></Field>
          <Field label="Capçalera des de la vora"><NumIn value={cmv(p.headerMm ?? 12.5)} onChange={(v) => set("headerMm", v)} suffix="cm" /></Field>
          <Field label="Peu des de la vora"><NumIn value={cmv(p.footerMm ?? 12.5)} onChange={(v) => set("footerMm", v)} suffix="cm" /></Field>
        </div>
      </div>
    </OfficeDialog>
  );
}

export function LinkDialog({ initialText, initialHref, onApply, onRemove, onClose }: {
  initialText: string; initialHref: string; onApply: (text: string, href: string) => void; onRemove?: () => void; onClose: () => void;
}) {
  const [text, setText] = useState(initialText);
  const [href, setHref] = useState(initialHref);
  const ok = href.trim().length > 0;
  const normalized = () => {
    const h = href.trim();
    if (/^(https?:|mailto:|tel:|#|\/)/i.test(h)) return h;
    if (/^[\w.+-]+@[\w-]+\.[\w.]+$/.test(h)) return `mailto:${h}`;
    return `https://${h}`;
  };
  return (
    <OfficeDialog title={initialHref ? "Editar l'enllaç" : "Inserir enllaç"} icon={<Link2 size={18} />} onClose={onClose}
      footer={
        <div className="flex justify-between gap-8">
          <div>{onRemove && <button type="button" className="h-[34px] px-12 rounded-small text-[13px] text-red-600 hover:bg-red-50" onClick={() => { onRemove(); onClose(); }}>Treure l&apos;enllaç</button>}</div>
          <div className="flex gap-8">
            <button type="button" className="h-[34px] px-14 rounded-small border border-border text-[13px] hover:bg-background" onClick={onClose}>Cancel·lar</button>
            <button type="button" disabled={!ok} className="h-[34px] px-14 rounded-small bg-brand text-white text-[13px] font-medium disabled:opacity-50" onClick={() => { onApply(text, normalized()); onClose(); }}>D&apos;acord</button>
          </div>
        </div>
      }
      onSubmit={() => { if (ok) { onApply(text, normalized()); onClose(); } }}
    >
      <Field label="Text que es mostra"><input className={fieldInput} value={text} onChange={(e) => setText(e.target.value)} placeholder="(el text seleccionat)" /></Field>
      <Field label="Adreça (URL, correu o #marcador)"><input className={fieldInput} value={href} autoFocus onChange={(e) => setHref(e.target.value)} placeholder="https://…" /></Field>
    </OfficeDialog>
  );
}

export function TableDialog({ onApply, onClose }: { onApply: (rows: number, cols: number, header: boolean) => void; onClose: () => void }) {
  const [rows, setRows] = useState(3);
  const [cols, setCols] = useState(3);
  const [header, setHeader] = useState(true);
  return (
    <OfficeDialog title="Inserir taula" icon={<Table2 size={18} />} onClose={onClose} onSubmit={() => { onApply(Math.max(1, Math.min(200, rows || 1)), Math.max(1, Math.min(40, cols || 1)), header); onClose(); }}>
      <div className="grid grid-cols-2 gap-12">
        <Field label="Columnes"><NumIn value={cols} onChange={setCols} step={1} min={1} max={40} /></Field>
        <Field label="Files"><NumIn value={rows} onChange={setRows} step={1} min={1} max={200} /></Field>
      </div>
      <label className="flex items-center gap-8 text-[13px]"><input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} /> Fila de capçalera</label>
    </OfficeDialog>
  );
}

export function PromptDialog({ title, label, initial = "", onApply, onClose, icon, multiline, placeholder, submitLabel }: {
  title: string; label: string; initial?: string; onApply: (v: string) => void; onClose: () => void; icon?: ReactNode; multiline?: boolean; placeholder?: string; submitLabel?: string;
}) {
  const [v, setV] = useState(initial);
  return (
    <OfficeDialog title={title} icon={icon} onClose={onClose} submitLabel={submitLabel} onSubmit={() => { onApply(v); onClose(); }}>
      <Field label={label}>
        {multiline
          ? <textarea className={`${fieldInput} h-[96px] py-8 resize-y`} value={v} autoFocus onChange={(e) => setV(e.target.value)} placeholder={placeholder} />
          : <input className={fieldInput} value={v} autoFocus onChange={(e) => setV(e.target.value)} placeholder={placeholder} />}
      </Field>
    </OfficeDialog>
  );
}

export function ImageUrlDialog({ onApply, onClose }: { onApply: (url: string) => Promise<void>; onClose: () => void }) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <OfficeDialog title="Imatge des d'una adreça" icon={<ImagePlus size={18} />} onClose={onClose} submitDisabled={busy || !url.trim()}
      submitLabel={busy ? "Carregant…" : "Inserir"}
      onSubmit={async () => {
        setBusy(true); setErr(null);
        try { await onApply(url.trim()); onClose(); } catch (e) { setErr(e instanceof Error ? e.message : "No s'ha pogut carregar la imatge"); } finally { setBusy(false); }
      }}>
      <Field label="URL de la imatge" hint="La imatge s'incrusta al document (cal que el servidor d'origen permeti descarregar-la).">
        <input className={fieldInput} value={url} autoFocus onChange={(e) => setUrl(e.target.value)} placeholder="https://…/imatge.png" />
      </Field>
      {err && <p className="text-[12px] text-red-600">{err}</p>}
    </OfficeDialog>
  );
}

export function ImageSizeDialog({ width, height, natural, onApply, onClose }: {
  width: number; height: number; natural?: { w: number; h: number }; onApply: (w: number, h: number) => void; onClose: () => void;
}) {
  const [w, setW] = useState(round(width / 37.795, 2));
  const [h, setH] = useState(round(height / 37.795, 2));
  const [lock, setLock] = useState(true);
  const ratio = height / Math.max(1, width);
  return (
    <OfficeDialog title="Mida de la imatge" icon={<Maximize2 size={18} />} onClose={onClose} onSubmit={() => { onApply(Math.round(w * 37.795), Math.round(h * 37.795)); onClose(); }}>
      <div className="grid grid-cols-2 gap-12">
        <Field label="Amplada"><NumIn value={w} onChange={(v) => { setW(v); if (lock) setH(round(v * ratio, 2)); }} suffix="cm" /></Field>
        <Field label="Alçada"><NumIn value={h} onChange={(v) => { setH(v); if (lock) setW(round(v / ratio, 2)); }} suffix="cm" /></Field>
      </div>
      <label className="flex items-center gap-8 text-[13px]"><input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} /> Mantenir la proporció</label>
      {natural && (
        <button type="button" className="text-[12.5px] text-brand hover:underline" onClick={() => { setW(round(natural.w / 37.795, 2)); setH(round(natural.h / 37.795, 2)); }}>
          Restablir la mida original ({natural.w} × {natural.h} px)
        </button>
      )}
    </OfficeDialog>
  );
}

export interface DocStats { words: number; chars: number; charsNoSpaces: number; paragraphs: number; pages: number; lines: number; headings: number; images: number; tables: number }

export function StatsDialog({ stats, onClose, title, author, onProps, format, pageLabel }: {
  stats: DocStats; onClose: () => void; title?: string; author?: string; onProps?: (title: string, author: string) => void; format: string; pageLabel: string;
}) {
  const [t, setT] = useState(title ?? "");
  const [a, setA] = useState(author ?? "");
  const rows: [string, string | number][] = [
    ["Pàgines (aprox.)", stats.pages], ["Paraules", stats.words.toLocaleString("ca-ES")], ["Caràcters (sense espais)", stats.charsNoSpaces.toLocaleString("ca-ES")],
    ["Caràcters (amb espais)", stats.chars.toLocaleString("ca-ES")], ["Paràgrafs", stats.paragraphs], ["Línies (aprox.)", stats.lines],
    ["Títols", stats.headings], ["Imatges", stats.images], ["Taules", stats.tables],
    ["Temps de lectura", `${Math.max(1, Math.round(stats.words / 230))} min`],
  ];
  return (
    <OfficeDialog title={onProps ? "Propietats del document" : "Recompte de paraules"} icon={onProps ? <Info size={18} /> : <BarChart3 size={18} />} onClose={onClose}
      onSubmit={() => { onProps?.(t, a); onClose(); }} submitLabel={onProps ? "Desar propietats" : "Tancar"}>
      {onProps && (
        <div className="grid grid-cols-1 gap-10">
          <Field label="Títol"><input className={fieldInput} value={t} onChange={(e) => setT(e.target.value)} /></Field>
          <Field label="Autor"><input className={fieldInput} value={a} onChange={(e) => setA(e.target.value)} /></Field>
          <div className="text-[12px] text-text-secondary">Format: <strong className="text-text-primary">{format.toUpperCase()}</strong> · Pàgina: {pageLabel}</div>
        </div>
      )}
      <dl className="grid grid-cols-2 gap-x-16 gap-y-6 text-[13px]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-text-secondary">{k}</dt>
            <dd className="text-right tabular-nums font-medium">{v}</dd>
          </div>
        ))}
      </dl>
    </OfficeDialog>
  );
}

const SHORTCUTS: [string, string][] = [
  ["Ctrl+S", "Desar"], ["Ctrl+P", "Imprimir / PDF"], ["Ctrl+Z / Ctrl+Y", "Desfer / Refer"], ["Ctrl+F", "Cercar"], ["Ctrl+H", "Reemplaçar"],
  ["Ctrl+K", "Inserir enllaç"], ["Ctrl+Intro", "Salt de pàgina"], ["Ctrl+B / I / U", "Negreta / Cursiva / Subratllat"], ["Ctrl+Maj+S", "Ratllat"],
  ["Ctrl+, / Ctrl+.", "Subíndex / Superíndex"], ["Ctrl+Maj+> / <", "Augmentar / reduir la mida"], ["Ctrl+] / Ctrl+[", "Augmentar / reduir la mida 1 pt"],
  ["Ctrl+Maj+L / E / R / J", "Alinear esquerra / centre / dreta / justificat"], ["Ctrl+Alt+1…6", "Títol 1…6"], ["Ctrl+Alt+0", "Text normal"],
  ["Ctrl+Maj+7 / 8 / 9", "Llista numerada / vinyetes / tasques"], ["Tab / Maj+Tab", "Tabulació o sagnat de llista"], ["Ctrl+M / Ctrl+Maj+M", "Augmentar / reduir sagnat"],
  ["Ctrl+1 / 2 / 5", "Interlineat 1 / 2 / 1,5"], ["Ctrl+Maj+H", "Ressaltat"], ["Ctrl+\\ o Ctrl+Espai", "Esborrar format"], ["Ctrl+A", "Seleccionar tot"],
  ["F7", "Ortografia i gramàtica"], ["Ctrl+roda", "Zoom"], ["Maj+Intro", "Salt de línia"],
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <OfficeDialog title="Dreceres de teclat" icon={<Keyboard size={18} />} onClose={onClose} width="sm:max-w-[620px]" onSubmit={onClose} submitLabel="Tancar">
      <div className="grid sm:grid-cols-2 gap-x-20 gap-y-6">
        {SHORTCUTS.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-12 text-[12.5px] py-3 border-b border-border/60">
            <span className="text-text-secondary">{v}</span>
            <kbd className="shrink-0 px-6 py-2 rounded-[4px] bg-background border border-border font-mono text-[11px]">{k}</kbd>
          </div>
        ))}
      </div>
    </OfficeDialog>
  );
}

const WATERMARKS = ["CONFIDENCIAL", "ESBORRANY", "NO COPIAR", "URGENT", "MOSTRA", "ÚS INTERN"];

export function WatermarkDialog({ value, onApply, onClose }: { value?: string; onApply: (v: string | undefined) => void; onClose: () => void }) {
  const [v, setV] = useState(value ?? "");
  return (
    <OfficeDialog title="Filigrana" icon={<Droplets size={18} />} onClose={onClose} onSubmit={() => { onApply(v.trim() || undefined); onClose(); }} submitLabel="Aplicar">
      <div className="flex flex-wrap gap-6">
        {WATERMARKS.map((w) => (
          <button key={w} type="button" onClick={() => setV(w)} className={`px-10 h-[28px] rounded-pill border text-[12px] ${v === w ? "border-brand text-brand" : "border-border hover:border-text-tertiary"}`}>{w}</button>
        ))}
      </div>
      <Field label="Text personalitzat"><input className={fieldInput} value={v} onChange={(e) => setV(e.target.value)} maxLength={40} /></Field>
      <div className="h-[110px] rounded-small border border-border bg-white relative overflow-hidden flex items-center justify-center">
        <span className="-rotate-[30deg] text-[34px] font-bold tracking-wide text-black/10 whitespace-nowrap">{v || "—"}</span>
      </div>
      {value && <button type="button" className="text-[12.5px] text-red-600 hover:underline" onClick={() => { onApply(undefined); onClose(); }}>Treure la filigrana</button>}
    </OfficeDialog>
  );
}

export function DateTimeDialog({ onApply, onClose, lang }: { onApply: (s: string) => void; onClose: () => void; lang: string }) {
  const now = useMemo(() => new Date(), []);
  const loc = lang === "es" ? "es-ES" : lang === "en" ? "en-GB" : "ca-ES";
  const opts = useMemo(() => {
    const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(loc, o).format(now);
    const iso = now.toISOString().slice(0, 10);
    return Array.from(new Set([
      f({ day: "2-digit", month: "2-digit", year: "numeric" }), f({ dateStyle: "long" }), f({ dateStyle: "full" }),
      f({ day: "numeric", month: "long" }), f({ month: "long", year: "numeric" }), iso,
      f({ hour: "2-digit", minute: "2-digit" }), f({ dateStyle: "short", timeStyle: "short" }), f({ dateStyle: "long", timeStyle: "short" }),
    ]));
  }, [loc, now]);
  const [sel, setSel] = useState(opts[1]);
  return (
    <OfficeDialog title="Data i hora" icon={<CalendarClock size={18} />} onClose={onClose} onSubmit={() => { onApply(sel); onClose(); }} submitLabel="Inserir">
      <div className="space-y-4" role="listbox">
        {opts.map((o) => (
          <button key={o} type="button" role="option" aria-selected={o === sel} onClick={() => setSel(o)} onDoubleClick={() => { onApply(o); onClose(); }}
            className={`w-full text-left px-10 py-6 rounded-small text-[13px] ${o === sel ? "bg-brand/10 text-brand" : "hover:bg-background"}`}>{o}</button>
        ))}
      </div>
    </OfficeDialog>
  );
}

export function FootnoteDialog({ initial, onApply, onRemove, onClose }: { initial?: string; onApply: (t: string) => void; onRemove?: () => void; onClose: () => void }) {
  const [v, setV] = useState(initial ?? "");
  return (
    <OfficeDialog title={initial !== undefined ? "Editar la nota al peu" : "Inserir nota al peu"} icon={<StickyNote size={18} />} onClose={onClose}
      onSubmit={() => { if (v.trim()) onApply(v.trim()); onClose(); }} submitLabel="D'acord">
      <Field label="Text de la nota"><textarea className={`${fieldInput} h-[96px] py-8 resize-y`} value={v} autoFocus onChange={(e) => setV(e.target.value)} /></Field>
      {onRemove && <button type="button" className="text-[12.5px] text-red-600 hover:underline" onClick={() => { onRemove(); onClose(); }}>Eliminar la nota</button>}
    </OfficeDialog>
  );
}
