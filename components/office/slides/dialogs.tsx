"use client";

/** Diàlegs de l'editor de presentacions. */

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, ImagePlus, Link2, Search, Replace, RectangleHorizontal } from "lucide-react";
import { OfficeDialog, Field, fieldInput } from "@/components/office/common/dialog";
import { fileToDataUrl } from "@/components/office/common/ribbon";
import { btn } from "@/components/drive/preview/ui";
import { safeImageSrc, type DeckModel, type Fill, type ImageElement } from "@/lib/office/slides/model";
import { chartToSvg, svgDataUri, type ChartData } from "@/lib/office/slides/chart-preview";
import { fillCss } from "./render";

export const PT_PER_CM = 72 / 2.54;
export const toCm = (pt: number) => Math.round((pt / PT_PER_CM) * 100) / 100;
export const fromCm = (cm: number) => cm * PT_PER_CM;

// ─── Camp numèric compacte (cinta) ───────────────────────────────────────────

export function NumField({ label, value, onCommit, step = 0.1, min, max, unit = "cm", width = 74, title, disabled }: {
  label?: string; value: number | undefined; onCommit: (v: number) => void; step?: number; min?: number; max?: number; unit?: string; width?: number; title: string; disabled?: boolean;
}) {
  const [draft, setDraft] = useState(value === undefined ? "" : String(value));
  useEffect(() => setDraft(value === undefined ? "" : String(value)), [value]);
  const commit = (v: string) => {
    const n = Number(v.replace(",", "."));
    if (!Number.isFinite(n)) { setDraft(value === undefined ? "" : String(value)); return; }
    const c = Math.max(min ?? -Infinity, Math.min(max ?? Infinity, n));
    if (c !== value) onCommit(c);
    setDraft(String(c));
  };
  const bump = (d: number) => commit(String(Math.round(((value ?? 0) + d) * 100) / 100));
  return (
    <label className="inline-flex items-center gap-4 text-[11.5px] text-text-secondary" title={title}>
      {label && <span className="whitespace-nowrap min-w-[14px]">{label}</span>}
      <span className={`inline-flex items-center h-[24px] rounded-[6px] border border-border bg-surface focus-within:border-[#b7472a] ${disabled ? "opacity-50" : ""}`} style={{ width }}>
        <input
          aria-label={title}
          disabled={disabled}
          value={draft}
          inputMode="decimal"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => commit(draft)}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); commit(draft); }
            if (e.key === "ArrowUp") { e.preventDefault(); bump(step); }
            if (e.key === "ArrowDown") { e.preventDefault(); bump(-step); }
            e.stopPropagation();
          }}
          className="w-full min-w-0 h-full pl-5 bg-transparent text-[11.5px] text-text-primary outline-none tabular-nums"
        />
        <span className="text-[10px] text-text-tertiary pr-2">{unit}</span>
        <span className="flex flex-col">
          <button type="button" tabIndex={-1} aria-label="Augmentar" onMouseDown={(e) => e.preventDefault()} onClick={() => bump(step)} className="h-[11px] px-2 text-text-tertiary hover:text-text-primary"><ChevronUp size={9} /></button>
          <button type="button" tabIndex={-1} aria-label="Reduir" onMouseDown={(e) => e.preventDefault()} onClick={() => bump(-step)} className="h-[11px] px-2 text-text-tertiary hover:text-text-primary"><ChevronDown size={9} /></button>
        </span>
      </span>
    </label>
  );
}

// ─── Cercar i reemplaçar ─────────────────────────────────────────────────────

export interface FindHit { slide: number; label: string; context: string }

export function FindReplaceDialog({ initialReplace, onClose, onFind, onReplace, onReplaceAll, readOnly }: {
  initialReplace?: boolean;
  onClose: () => void;
  onFind: (q: string, opts: { matchCase: boolean; wholeWord: boolean }, dir: 1 | -1) => FindHit | null;
  onReplace: (q: string, rep: string, opts: { matchCase: boolean; wholeWord: boolean }) => boolean;
  onReplaceAll: (q: string, rep: string, opts: { matchCase: boolean; wholeWord: boolean }) => number;
  readOnly?: boolean;
}) {
  const [q, setQ] = useState("");
  const [rep, setRep] = useState("");
  const [showRep, setShowRep] = useState(!!initialReplace);
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const opts = { matchCase, wholeWord };
  const find = (dir: 1 | -1) => {
    const hit = onFind(q, opts, dir);
    setMsg(hit ? `Diapositiva ${hit.slide + 1} · ${hit.label}` : "No s'ha trobat el text");
  };
  return (
    <OfficeDialog title={showRep ? "Reemplaçar" : "Cercar"} icon={showRep ? <Replace size={18} /> : <Search size={18} />} onClose={onClose}
      footer={
        <div className="flex flex-wrap justify-end gap-8">
          {!showRep && !readOnly && <button type="button" className={btn.ghost} onClick={() => setShowRep(true)}>Reemplaçar…</button>}
          {showRep && <button type="button" className={btn.secondary} disabled={!q} onClick={() => { const n = onReplaceAll(q, rep, opts); setMsg(n ? `S'han fet ${n} reemplaçaments` : "No s'ha trobat el text"); }}>Reemplaçar-ho tot</button>}
          {showRep && <button type="button" className={btn.secondary} disabled={!q} onClick={() => { const ok = onReplace(q, rep, opts); if (!ok) find(1); else find(1); }}>Reemplaçar</button>}
          <button type="button" className={btn.secondary} disabled={!q} onClick={() => find(-1)}>Anterior</button>
          <button type="button" className={btn.primary} disabled={!q} onClick={() => find(1)}>Cercar el següent</button>
        </div>
      }
    >
      <Field label="Cercar"><input autoFocus className={fieldInput} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); find(e.shiftKey ? -1 : 1); } }} /></Field>
      {showRep && <Field label="Reemplaçar per"><input className={fieldInput} value={rep} onChange={(e) => setRep(e.target.value)} /></Field>}
      <div className="flex flex-wrap gap-16 text-[12.5px] text-text-secondary">
        <label className="inline-flex items-center gap-6"><input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} /> Coincidència de majúscules i minúscules</label>
        <label className="inline-flex items-center gap-6"><input type="checkbox" checked={wholeWord} onChange={(e) => setWholeWord(e.target.checked)} /> Només paraules senceres</label>
      </div>
      {msg && <p className="text-[12px] text-text-secondary" role="status">{msg}</p>}
    </OfficeDialog>
  );
}

// ─── Inserir taula ───────────────────────────────────────────────────────────

export function InsertTableDialog({ onClose, onSubmit }: { onClose: () => void; onSubmit: (r: number, c: number) => void }) {
  const [cols, setCols] = useState(5);
  const [rows, setRows] = useState(2);
  return (
    <OfficeDialog title="Inserir taula" onClose={onClose} onSubmit={() => { onSubmit(Math.max(1, Math.min(50, rows)), Math.max(1, Math.min(30, cols))); onClose(); }} submitLabel="Inserir">
      <div className="grid grid-cols-2 gap-12">
        <Field label="Nombre de columnes"><input type="number" min={1} max={30} className={fieldInput} value={cols} onChange={(e) => setCols(Number(e.target.value))} /></Field>
        <Field label="Nombre de files"><input type="number" min={1} max={50} className={fieldInput} value={rows} onChange={(e) => setRows(Number(e.target.value))} /></Field>
      </div>
    </OfficeDialog>
  );
}

// ─── Imatge des d'URL ────────────────────────────────────────────────────────

export async function loadImageSize(src: string): Promise<{ w: number; h: number }> {
  return new Promise((res) => {
    const im = new Image();
    im.onload = () => res({ w: im.naturalWidth || 300, h: im.naturalHeight || 200 });
    im.onerror = () => res({ w: 300, h: 200 });
    im.src = src;
  });
}

/** Redueix una imatge gran abans d'inserir-la (≤ 2400 px, JPEG si no té transparència) */
export async function prepareImageFile(file: File): Promise<{ src: string; w: number; h: number; svg: boolean }> {
  const src = await fileToDataUrl(file);
  const svg = file.type === "image/svg+xml";
  const { w, h } = await loadImageSize(src);
  if (svg || file.type === "image/gif" || (Math.max(w, h) <= 2400 && file.size < 2_500_000)) return { src, w, h, svg };
  const k = Math.min(1, 2400 / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
  const ctx = canvas.getContext("2d");
  const im = new Image();
  await new Promise((r) => { im.onload = r; im.onerror = r; im.src = src; });
  ctx?.drawImage(im, 0, 0, canvas.width, canvas.height);
  const png = file.type === "image/png" || file.type === "image/webp";
  return { src: canvas.toDataURL(png ? "image/png" : "image/jpeg", 0.88), w, h, svg: false };
}

export function ImageUrlDialog({ onClose, onSubmit }: { onClose: () => void; onSubmit: (src: string, w: number, h: number) => void }) {
  const [url, setUrl] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!/^https?:\/\//i.test(url) && !url.startsWith("data:image/")) { setErr("Introduïu una adreça http(s) vàlida"); return; }
    setBusy(true);
    setErr(null);
    try {
      // Es descarrega i s'incrusta (el PPTX ha de contenir la imatge)
      const res = await fetch(url);
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      if (!blob.type.startsWith("image/")) throw new Error();
      const f = new File([blob], "imatge", { type: blob.type });
      const r = await prepareImageFile(f);
      onSubmit(r.src, r.w, r.h);
      onClose();
    } catch {
      setErr("No s'ha pogut descarregar la imatge (pot ser que el servidor no ho permeti). Descarregueu-la i inseriu-la des del dispositiu.");
    } finally { setBusy(false); }
  };
  return (
    <OfficeDialog title="Inserir imatge des d'una adreça" icon={<ImagePlus size={18} />} onClose={onClose} onSubmit={submit} submitLabel={busy ? "Carregant…" : "Inserir"} submitDisabled={busy || !url}>
      <Field label="Adreça de la imatge (URL)"><input autoFocus className={fieldInput} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" /></Field>
      {err && <p className="text-[12px] text-red-600">{err}</p>}
    </OfficeDialog>
  );
}

// ─── Enllaç ──────────────────────────────────────────────────────────────────

export function LinkDialog({ initial, onClose, onSubmit, onRemove }: { initial?: string; onClose: () => void; onSubmit: (url: string) => void; onRemove?: () => void }) {
  const [url, setUrl] = useState(initial ?? "");
  const norm = (u: string) => (/^(https?:|mailto:|tel:)/i.test(u) ? u : u.includes("@") && !u.includes("/") ? `mailto:${u}` : `https://${u}`);
  return (
    <OfficeDialog title="Inserir un enllaç" icon={<Link2 size={18} />} onClose={onClose}
      footer={
        <div className="flex justify-end gap-8">
          {onRemove && initial && <button type="button" className={btn.ghost} onClick={() => { onRemove(); onClose(); }}>Treure l&apos;enllaç</button>}
          <button type="button" className={btn.secondary} onClick={onClose}>Cancel·lar</button>
          <button type="button" className={btn.primary} disabled={!url.trim()} onClick={() => { onSubmit(norm(url.trim())); onClose(); }}>D&apos;acord</button>
        </div>
      }
    >
      <Field label="Adreça" hint="Pàgina web, adreça electrònica (mailto:) o telèfon (tel:)"><input autoFocus className={fieldInput} value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && url.trim()) { e.preventDefault(); onSubmit(norm(url.trim())); onClose(); } }} /></Field>
    </OfficeDialog>
  );
}

// ─── Gràfic ──────────────────────────────────────────────────────────────────

const CHART_KINDS: { id: ChartData["kind"]; label: string }[] = [
  { id: "column", label: "Columnes" }, { id: "bar", label: "Barres" }, { id: "line", label: "Línies" },
  { id: "area", label: "Àrea" }, { id: "pie", label: "Pastís" }, { id: "doughnut", label: "Anell" },
];

export function parseChartCsv(text: string, kind: ChartData["kind"], title: string, colors: string[]): ChartData | null {
  const rows = text.trim().split(/\r?\n/).map((l) => l.split(/[;\t,]/).map((c) => c.trim()));
  if (rows.length < 2 || rows[0].length < 2) return null;
  const head = rows[0];
  const body = rows.slice(1).filter((r) => r.some(Boolean));
  const series = head.slice(1).map((name, si) => ({ name: name || `Sèrie ${si + 1}`, values: body.map((r) => Number((r[si + 1] ?? "0").replace(",", ".")) || 0), color: colors[si % colors.length] }));
  return { kind, title: title || undefined, categories: body.map((r) => r[0] ?? ""), series };
}

export function ChartDialog({ deck, onClose, onSubmit }: { deck: DeckModel; onClose: () => void; onSubmit: (svg: string, title: string) => void }) {
  const c = deck.theme?.colors;
  const colors = useMemo(() => (c ? [c.accent1, c.accent2, c.accent3, c.accent4, c.accent5, c.accent6] : ["#4472C4", "#ED7D31", "#A5A5A5", "#FFC000", "#5B9BD5", "#70AD47"]), [c]);
  const [kind, setKind] = useState<ChartData["kind"]>("column");
  const [title, setTitle] = useState("Títol del gràfic");
  const [data, setData] = useState("Categoria;Sèrie 1;Sèrie 2\nCategoria 1;4,3;2,4\nCategoria 2;2,5;4,4\nCategoria 3;3,5;1,8\nCategoria 4;4,5;2,8");
  const parsed = useMemo(() => parseChartCsv(data, kind, title, colors), [data, kind, title, colors]);
  const svg = parsed ? chartToSvg(parsed, 520, 320, { font: deck.theme?.fonts.body }) : null;
  return (
    <OfficeDialog title="Inserir gràfic" onClose={onClose} width="sm:max-w-[760px]" onSubmit={() => { if (svg) { onSubmit(svg, title); onClose(); } }} submitLabel="Inserir" submitDisabled={!svg}>
      <div className="flex flex-wrap gap-6">
        {CHART_KINDS.map((k) => (
          <button key={k.id} type="button" onClick={() => setKind(k.id)} className={`h-[30px] px-12 rounded-pill text-[12.5px] border ${kind === k.id ? "border-[#b7472a] text-[#b7472a] bg-[#b7472a]/5" : "border-border text-text-secondary hover:bg-background"}`}>{k.label}</button>
        ))}
      </div>
      <div className="grid sm:grid-cols-2 gap-14">
        <div className="space-y-10">
          <Field label="Títol"><input className={fieldInput} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="Dades" hint="Una fila per categoria; columnes separades per punt i coma o tabulador. La primera fila són els noms de les sèries.">
            <textarea className={`${fieldInput} h-[180px] py-8 font-mono text-[12px]`} value={data} onChange={(e) => setData(e.target.value)} spellCheck={false} />
          </Field>
        </div>
        <div className="rounded-small border border-border bg-white flex items-center justify-center min-h-[200px] p-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {svg ? <img src={svgDataUri(svg)} alt="Previsualització del gràfic" className="max-w-full" /> : <span className="text-[12px] text-text-tertiary">Dades insuficients</span>}
        </div>
      </div>
    </OfficeDialog>
  );
}

// ─── Mida de la diapositiva ──────────────────────────────────────────────────

export const SLIDE_SIZES: { id: string; label: string; w: number; h: number }[] = [
  { id: "16:9", label: "Panoràmica (16:9)", w: 720, h: 405 },
  { id: "16:9w", label: "Panoràmica gran (33,867 × 19,05 cm)", w: 960, h: 540 },
  { id: "4:3", label: "Estàndard (4:3)", w: 720, h: 540 },
  { id: "16:10", label: "Panoràmica (16:10)", w: 720, h: 450 },
  { id: "a4", label: "Paper A4 (27,5 × 19 cm)", w: 780, h: 540 },
  { id: "letter", label: "Paper Carta (25,4 × 19,05 cm)", w: 720, h: 540 },
  { id: "a4p", label: "A4 vertical (21 × 29,7 cm)", w: 595.28, h: 841.89 },
];

export function SlideSizeDialog({ deck, onClose, onSubmit }: { deck: DeckModel; onClose: () => void; onSubmit: (w: number, h: number, mode: "fit" | "scale" | "none") => void }) {
  const [w, setW] = useState(toCm(deck.widthPt));
  const [h, setH] = useState(toCm(deck.heightPt));
  const [mode, setMode] = useState<"fit" | "scale" | "none">("fit");
  return (
    <OfficeDialog title="Mida de la diapositiva" icon={<RectangleHorizontal size={18} />} onClose={onClose} onSubmit={() => { onSubmit(fromCm(w), fromCm(h), mode); onClose(); }}>
      <Field label="Mides predefinides">
        <select className={fieldInput} value="" onChange={(e) => { const s = SLIDE_SIZES.find((x) => x.id === e.target.value); if (s) { setW(toCm(s.w)); setH(toCm(s.h)); } }}>
          <option value="">Personalitzada…</option>
          {SLIDE_SIZES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-12">
        <Field label="Amplada (cm)"><input type="number" step={0.01} min={2.54} max={142} className={fieldInput} value={w} onChange={(e) => setW(Number(e.target.value))} /></Field>
        <Field label="Alçada (cm)"><input type="number" step={0.01} min={2.54} max={142} className={fieldInput} value={h} onChange={(e) => setH(Number(e.target.value))} /></Field>
      </div>
      <button type="button" className="text-[12px] text-[#b7472a] hover:underline" onClick={() => { setW(h); setH(w); }}>Canviar l&apos;orientació</button>
      <Field label="Contingut existent">
        <div className="space-y-4 text-[12.5px]">
          <label className="flex items-center gap-6"><input type="radio" checked={mode === "fit"} onChange={() => setMode("fit")} /> Assegurar l&apos;ajust (escala proporcional)</label>
          <label className="flex items-center gap-6"><input type="radio" checked={mode === "scale"} onChange={() => setMode("scale")} /> Maximitzar (estirar a la mida nova)</label>
          <label className="flex items-center gap-6"><input type="radio" checked={mode === "none"} onChange={() => setMode("none")} /> No escalar</label>
        </div>
      </Field>
    </OfficeDialog>
  );
}

// ─── Format del fons ─────────────────────────────────────────────────────────

export function BackgroundDialog({ initial, onClose, onApply }: { initial?: Fill; onClose: () => void; onApply: (f: Fill | undefined, all: boolean) => void }) {
  const [kind, setKind] = useState<"solid" | "gradient" | "image">(initial?.type === "gradient" ? "gradient" : initial?.type === "image" ? "image" : "solid");
  const [color, setColor] = useState(initial?.type === "solid" ? initial.color : "#FFFFFF");
  const [g1, setG1] = useState(initial?.type === "gradient" ? initial.stops[0]?.color ?? "#FFFFFF" : "#FFFFFF");
  const [g2, setG2] = useState(initial?.type === "gradient" ? initial.stops[initial.stops.length - 1]?.color ?? "#DDE3EA" : "#DDE3EA");
  const [angle, setAngle] = useState(initial?.type === "gradient" ? initial.angle : 90);
  const [radial, setRadial] = useState(initial?.type === "gradient" && initial.kind === "radial");
  const [img, setImg] = useState<string>(initial?.type === "image" ? initial.src : "");
  const [imgRef] = useState<string | undefined>(initial?.type === "image" ? initial.mediaRef : undefined);
  const [tile, setTile] = useState(initial?.type === "image" && initial.mode === "tile");
  const fill: Fill | undefined = kind === "solid" ? { type: "solid", color } : kind === "gradient" ? { type: "gradient", kind: radial ? "radial" : "linear", angle, stops: [{ pos: 0, color: g1 }, { pos: 1, color: g2 }] } : img || imgRef ? { type: "image", src: img, ...(imgRef && initial?.type === "image" && img === initial.src ? { mediaRef: imgRef } : {}), mode: tile ? "tile" : "stretch" } : undefined;
  const swatch = (v: string, set: (c: string) => void, label: string) => (
    <label className="inline-flex items-center gap-6 text-[12.5px]">
      <input type="color" value={v} onChange={(e) => set(e.target.value.toUpperCase())} aria-label={label} className="w-[34px] h-[28px] p-0 border border-border rounded-[4px] bg-surface" />
      {label}
    </label>
  );
  return (
    <OfficeDialog title="Format del fons" onClose={onClose} width="sm:max-w-[560px]"
      footer={
        <div className="flex flex-wrap justify-end gap-8">
          <button type="button" className={btn.ghost} onClick={() => { onApply(undefined, false); onClose(); }}>Restablir el fons</button>
          <button type="button" className={btn.secondary} onClick={() => { onApply(fill, true); onClose(); }}>Aplicar a totes</button>
          <button type="button" className={btn.primary} onClick={() => { onApply(fill, false); onClose(); }}>Aplicar</button>
        </div>
      }
    >
      <div className="flex gap-6">
        {(["solid", "gradient", "image"] as const).map((k) => (
          <button key={k} type="button" onClick={() => setKind(k)} className={`h-[30px] px-12 rounded-pill text-[12.5px] border ${kind === k ? "border-[#b7472a] text-[#b7472a] bg-[#b7472a]/5" : "border-border text-text-secondary hover:bg-background"}`}>
            {k === "solid" ? "Emplenament sòlid" : k === "gradient" ? "Degradat" : "Imatge"}
          </button>
        ))}
      </div>
      <div className="flex gap-14 items-start">
        <div className="flex-1 space-y-10">
          {kind === "solid" && swatch(color, setColor, "Color")}
          {kind === "gradient" && (
            <>
              <div className="flex flex-wrap gap-12">{swatch(g1, setG1, "Inici")}{swatch(g2, setG2, "Final")}</div>
              <label className="flex items-center gap-6 text-[12.5px]"><input type="checkbox" checked={radial} onChange={(e) => setRadial(e.target.checked)} /> Radial</label>
              {!radial && <Field label={`Angle: ${angle}°`}><input type="range" min={0} max={359} value={angle} onChange={(e) => setAngle(Number(e.target.value))} className="w-full accent-[#b7472a]" /></Field>}
            </>
          )}
          {kind === "image" && (
            <>
              <label className={`${btn.secondary} cursor-pointer`}>
                <ImagePlus size={14} /> Triar una imatge…
                <input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setImg((await prepareImageFile(f)).src); }} />
              </label>
              <label className="flex items-center gap-6 text-[12.5px]"><input type="checkbox" checked={tile} onChange={(e) => setTile(e.target.checked)} /> Mosaic</label>
            </>
          )}
        </div>
        <div className="w-[160px] h-[90px] rounded-[4px] border border-border shrink-0" style={{ background: fillCss(fill) ?? "#fff" }} aria-label="Previsualització" />
      </div>
    </OfficeDialog>
  );
}

// ─── Capçalera i peu de pàgina ───────────────────────────────────────────────

export interface HeaderFooterOpts { date: boolean; fixedDate: boolean; dateText: string; number: boolean; footer: boolean; footerText: string; skipTitle: boolean }

export function HeaderFooterDialog({ initial, onClose, onApply }: { initial: Partial<HeaderFooterOpts>; onClose: () => void; onApply: (o: HeaderFooterOpts, all: boolean) => void }) {
  const [o, setO] = useState<HeaderFooterOpts>({ date: false, fixedDate: false, dateText: new Date().toLocaleDateString("ca-ES"), number: true, footer: false, footerText: "", skipTitle: true, ...initial });
  const set = (p: Partial<HeaderFooterOpts>) => setO((x) => ({ ...x, ...p }));
  return (
    <OfficeDialog title="Capçalera i peu de pàgina" onClose={onClose}
      footer={
        <div className="flex justify-end gap-8">
          <button type="button" className={btn.secondary} onClick={() => { onApply(o, false); onClose(); }}>Aplicar</button>
          <button type="button" className={btn.primary} onClick={() => { onApply(o, true); onClose(); }}>Aplicar a totes</button>
        </div>
      }
    >
      <div className="space-y-10 text-[13px]">
        <label className="flex items-center gap-8"><input type="checkbox" checked={o.date} onChange={(e) => set({ date: e.target.checked })} /> Data i hora</label>
        {o.date && (
          <div className="pl-24 space-y-6">
            <label className="flex items-center gap-6"><input type="radio" checked={!o.fixedDate} onChange={() => set({ fixedDate: false })} /> Actualitzar automàticament</label>
            <label className="flex items-center gap-6"><input type="radio" checked={o.fixedDate} onChange={() => set({ fixedDate: true })} /> Fixa: <input className={`${fieldInput} h-[28px] w-[160px]`} value={o.dateText} onChange={(e) => set({ dateText: e.target.value, fixedDate: true })} /></label>
          </div>
        )}
        <label className="flex items-center gap-8"><input type="checkbox" checked={o.number} onChange={(e) => set({ number: e.target.checked })} /> Número de diapositiva</label>
        <label className="flex items-center gap-8"><input type="checkbox" checked={o.footer} onChange={(e) => set({ footer: e.target.checked })} /> Peu de pàgina</label>
        {o.footer && <input className={fieldInput} value={o.footerText} onChange={(e) => set({ footerText: e.target.value })} placeholder="Text del peu" />}
        <label className="flex items-center gap-8"><input type="checkbox" checked={o.skipTitle} onChange={(e) => set({ skipTitle: e.target.checked })} /> No mostrar a la diapositiva de títol</label>
      </div>
    </OfficeDialog>
  );
}

// ─── Retallar imatge ─────────────────────────────────────────────────────────

export function CropDialog({ el, onClose, onApply }: { el: ImageElement; onClose: () => void; onApply: (crop: ImageElement["crop"], geometry?: string) => void }) {
  const [c, setC] = useState(el.crop ?? { l: 0, t: 0, r: 0, b: 0 });
  const [geo, setGeo] = useState(el.geometry ?? "rect");
  const slider = (k: "l" | "t" | "r" | "b", label: string) => (
    <Field label={`${label}: ${Math.round(c[k] * 100)}%`}>
      <input type="range" min={0} max={90} value={Math.round(c[k] * 100)} onChange={(e) => setC((x) => ({ ...x, [k]: Math.min(0.9 - (k === "l" ? x.r : k === "r" ? x.l : k === "t" ? x.b : x.t), Number(e.target.value) / 100) }))} className="w-full accent-[#b7472a]" />
    </Field>
  );
  const fw = 220 / Math.max(0.05, 1 - c.l - c.r);
  const ratio = el.h / Math.max(1, el.w);
  return (
    <OfficeDialog title="Retallar la imatge" onClose={onClose} width="sm:max-w-[620px]" onSubmit={() => { onApply(c.l || c.t || c.r || c.b ? c : undefined, geo === "rect" ? undefined : geo); onClose(); }} submitLabel="Retallar">
      <div className="flex gap-16 flex-col sm:flex-row">
        <div className="flex-1 grid grid-cols-2 gap-x-12">
          {slider("l", "Esquerra")}{slider("r", "Dreta")}{slider("t", "Dalt")}{slider("b", "Baix")}
          <Field label="Forma">
            <select className={fieldInput} value={geo} onChange={(e) => setGeo(e.target.value)}>
              <option value="rect">Rectangle</option><option value="roundRect">Rectangle arrodonit</option><option value="ellipse">El·lipse</option>
              <option value="triangle">Triangle</option><option value="diamond">Rombe</option><option value="hexagon">Hexàgon</option><option value="star5">Estrella</option><option value="heart">Cor</option>
            </select>
          </Field>
          <button type="button" className="self-end mb-4 text-[12px] text-[#b7472a] hover:underline text-left" onClick={() => setC({ l: 0, t: 0, r: 0, b: 0 })}>Restablir</button>
        </div>
        <div className="relative overflow-hidden rounded-[4px] border border-border bg-[repeating-conic-gradient(#eee_0_25%,#fff_0_50%)] bg-[length:16px_16px] shrink-0" style={{ width: 220, height: 220 * ratio, borderRadius: geo === "ellipse" ? "50%" : geo === "roundRect" ? 18 : 4 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {el.src && <img src={safeImageSrc(el.src)} alt="" style={{ position: "absolute", left: -c.l * fw, top: -c.t * (220 * ratio) / Math.max(0.05, 1 - c.t - c.b), width: fw, height: (220 * ratio) / Math.max(0.05, 1 - c.t - c.b), maxWidth: "none" }} />}
        </div>
      </div>
    </OfficeDialog>
  );
}

// ─── Text alternatiu ─────────────────────────────────────────────────────────

export function AltTextDialog({ initial, onClose, onSubmit }: { initial?: string; onClose: () => void; onSubmit: (t: string) => void }) {
  const [t, setT] = useState(initial ?? "");
  return (
    <OfficeDialog title="Text alternatiu" onClose={onClose} onSubmit={() => { onSubmit(t); onClose(); }}>
      <Field label="Descripció" hint="Descriviu l'objecte per a les persones que no el poden veure (lectors de pantalla).">
        <textarea autoFocus className={`${fieldInput} h-[100px] py-8`} value={t} onChange={(e) => setT(e.target.value)} />
      </Field>
    </OfficeDialog>
  );
}

// ─── Dreceres de teclat ──────────────────────────────────────────────────────

const SHORTCUTS: [string, string][] = [
  ["Ctrl+S", "Desar"], ["Ctrl+Z / Ctrl+Y", "Desfer / Refer"], ["Ctrl+M", "Diapositiva nova"], ["Ctrl+D", "Duplicar"],
  ["Ctrl+C / X / V", "Copiar / Retallar / Enganxar"], ["Ctrl+A", "Seleccionar-ho tot"], ["Supr", "Eliminar"],
  ["Fletxes (Maj)", "Moure 1 pt (10 pt)"], ["Ctrl+G / Ctrl+Maj+G", "Agrupar / Desagrupar"], ["F2 o Intro", "Editar el text"],
  ["Ctrl+B / I / U", "Negreta / Cursiva / Subratllat"], ["Ctrl+Maj+> / <", "Augmentar / reduir la lletra"], ["Ctrl+E / L / R / J", "Centrar / Esquerra / Dreta / Justificar"],
  ["Tab / Maj+Tab", "Augmentar / reduir el nivell de la llista"], ["Ctrl+K", "Enllaç"], ["Ctrl+F / Ctrl+H", "Cercar / Reemplaçar"],
  ["F5 / Maj+F5", "Presentar des del principi / des d'aquí"], ["F7", "Ortografia"], ["Ctrl+Roda", "Zoom"],
  ["Presentació: → Espai ←", "Avançar / retrocedir"], ["Presentació: B / W", "Pantalla negra / blanca"], ["Presentació: número + Intro", "Anar a la diapositiva"],
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <OfficeDialog title="Dreceres de teclat" onClose={onClose} width="sm:max-w-[560px]">
      <div className="grid grid-cols-[auto_1fr] gap-x-16 gap-y-6 text-[12.5px]">
        {SHORTCUTS.map(([k, v]) => (
          <Kbd key={k} k={k}>{v}</Kbd>
        ))}
      </div>
    </OfficeDialog>
  );
}

function Kbd({ k, children }: { k: string; children: ReactNode }) {
  return (
    <>
      <span className="font-mono text-[11.5px] text-text-secondary whitespace-nowrap">{k}</span>
      <span className="text-text-primary">{children}</span>
    </>
  );
}
