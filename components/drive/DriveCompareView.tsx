"use client";

/**
 * Comparació de documents del Drive (full-screen): dues columnes alineades per
 * paràgraf amb desplaçament sincronitzat i ressaltat per paraules, vista
 * unificada opcional i panell "Explica els canvis (IA)".
 *
 * Ús autocontingut: <DriveCompareButton a="version:ID" b="node:ID" label="…" />
 * (el botó obre la vista; no cal cap estat al component pare).
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  X, GitCompare, Loader2, Sparkles, ArrowLeftRight, ChevronUp, ChevronDown, Columns2, Rows3, AlertTriangle,
} from "lucide-react";
import { btn, formatFullDate } from "./preview/ui";

// ─── Tipus (contracte de /api/drive/compare) ─────────────────────────────────

interface DiffPart { t: "=" | "-" | "+"; v: string }
interface Hunk { tipus: "igual" | "afegit" | "eliminat" | "canviat"; a: string | null; b: string | null; parts?: DiffPart[] }
interface DocInfo { ref: string; nodeId: string; nom: string; versio: number | "actual"; data: string; confidencial: boolean }
interface CompareData {
  a: DocInfo;
  b: DocInfo;
  hunks: Hunk[];
  stats: { iguals: number; afegits: number; eliminats: number; canviats: number };
  truncated: boolean;
}
interface Canvi { tipus: "compromis" | "xifra" | "termini" | "to" | "altre"; abans: string; despres: string; valoracio: string }
interface Explicacio { resum: string; canvisSubstancials: Canvi[]; veredicte: string }
interface ExplicaData { explicacio: Explicacio; model: string; cached: boolean; truncated: boolean }

const CANVI_LABEL: Record<Canvi["tipus"], { label: string; cls: string }> = {
  compromis: { label: "Compromís", cls: "bg-amber-100 text-amber-900" },
  xifra: { label: "Xifra", cls: "bg-sky-100 text-sky-900" },
  termini: { label: "Termini", cls: "bg-violet-100 text-violet-900" },
  to: { label: "To", cls: "bg-rose-100 text-rose-900" },
  altre: { label: "Altre", cls: "bg-slate-100 text-slate-700" },
};

/** Paràgrafs iguals seguits a partir dels quals es plega el bloc */
const COLLAPSE_MIN = 6;
const COLLAPSE_CONTEXT = 2;

function versioLabel(d: DocInfo): string {
  return d.versio === "actual" ? "actual" : `v${d.versio}`;
}

// ─── Botó d'entrada ──────────────────────────────────────────────────────────

export function DriveCompareButton({
  a, b, label, className, title, icon = true,
}: { a: string; b: string; label: string; className?: string; title?: string; icon?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className} title={title ?? label}>
        {icon && <GitCompare size={14} aria-hidden />}
        <span>{label}</span>
      </button>
      {open && <DriveCompareView a={a} b={b} onClose={() => setOpen(false)} />}
    </>
  );
}

// ─── Vista ───────────────────────────────────────────────────────────────────

type Row =
  | { kind: "hunk"; hunk: Hunk; index: number; changeIdx: number | null }
  | { kind: "fold"; id: number; count: number };

export function DriveCompareView({ a: initialA, b: initialB, onClose }: { a: string; b: string; onClose: () => void }) {
  const [refs, setRefs] = useState({ a: initialA, b: initialB });
  const [data, setData] = useState<CompareData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [unified, setUnified] = useState(false);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [current, setCurrent] = useState(-1);
  const [iaOpen, setIaOpen] = useState(false);
  const [ia, setIa] = useState<ExplicaData | null>(null);
  const [iaLoading, setIaLoading] = useState(false);
  const [iaError, setIaError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMounted(true);
    // En pantalles estretes, la vista unificada és més llegible
    if (typeof window !== "undefined" && window.innerWidth < 768) setUnified(true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setData(null);
    setIa(null);
    setIaError(null);
    setExpanded(new Set());
    setCurrent(-1);
    const qs = new URLSearchParams({ a: refs.a, b: refs.b });
    fetch(`/api/drive/compare?${qs}`)
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok) setError(body?.error ?? `No s'ha pogut comparar (error ${res.status})`);
        else setData(body as CompareData);
      })
      .catch(() => { if (!cancelled) setError("Error de xarxa"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [refs]);

  useEffect(() => { if (mounted) closeRef.current?.focus(); }, [mounted]);

  // Files a pintar: blocs iguals llargs es pleguen
  const { rows, changeCount } = useMemo(() => {
    const out: Row[] = [];
    let changeIdx = 0;
    const hunks = data?.hunks ?? [];
    let i = 0;
    while (i < hunks.length) {
      if (hunks[i].tipus !== "igual") {
        out.push({ kind: "hunk", hunk: hunks[i], index: i, changeIdx: changeIdx++ });
        i++;
        continue;
      }
      let j = i;
      while (j < hunks.length && hunks[j].tipus === "igual") j++;
      const run = j - i;
      const isStart = i === 0;
      const isEnd = j === hunks.length;
      const headCtx = isStart ? 0 : COLLAPSE_CONTEXT;
      const tailCtx = isEnd ? 0 : COLLAPSE_CONTEXT;
      if (run >= COLLAPSE_MIN && !expanded.has(i) && run > headCtx + tailCtx + 1) {
        for (let k = i; k < i + headCtx; k++) out.push({ kind: "hunk", hunk: hunks[k], index: k, changeIdx: null });
        out.push({ kind: "fold", id: i, count: run - headCtx - tailCtx });
        for (let k = j - tailCtx; k < j; k++) out.push({ kind: "hunk", hunk: hunks[k], index: k, changeIdx: null });
      } else {
        for (let k = i; k < j; k++) out.push({ kind: "hunk", hunk: hunks[k], index: k, changeIdx: null });
      }
      i = j;
    }
    return { rows: out, changeCount: changeIdx };
  }, [data, expanded]);

  const goTo = useCallback((idx: number) => {
    if (!changeCount) return;
    const n = ((idx % changeCount) + changeCount) % changeCount;
    setCurrent(n);
    scrollRef.current?.querySelector(`[data-change="${n}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [changeCount]);

  async function explica() {
    setIaOpen(true);
    if (ia || iaLoading) return;
    setIaLoading(true);
    setIaError(null);
    try {
      const res = await fetch("/api/drive/compare/explica", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(refs),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) setIaError(body?.error ?? `No s'ha pogut analitzar (error ${res.status})`);
      else setIa(body as ExplicaData);
    } catch {
      setIaError("Error de xarxa");
    } finally {
      setIaLoading(false);
    }
  }

  if (!mounted) return null;

  const hasChanges = !!data && changeCount > 0;

  const view = (
    <div
      className="fixed inset-0 z-[300] flex flex-col bg-background"
      role="dialog"
      aria-modal="true"
      aria-label="Comparació de documents"
    >
      {/* Capçalera */}
      <header className="flex flex-wrap items-center gap-8 px-12 sm:px-16 py-10 bg-surface border-b border-border">
        <GitCompare size={18} className="text-brand shrink-0" aria-hidden />
        <h2 className="text-[15px] font-semibold text-text-primary mr-4">Comparació</h2>
        {data && (
          <div className="flex items-center gap-6 min-w-0 flex-1 text-[12px]">
            <DocChip doc={data.a} side="A" />
            <button
              type="button"
              onClick={() => setRefs((r) => ({ a: r.b, b: r.a }))}
              className={btn.icon}
              title="Intercanviar A i B"
              aria-label="Intercanviar A i B"
            >
              <ArrowLeftRight size={15} />
            </button>
            <DocChip doc={data.b} side="B" />
          </div>
        )}
        <div className="flex items-center gap-6 ml-auto">
          {hasChanges && (
            <div className="flex items-center gap-2" role="group" aria-label="Navegació entre canvis">
              <button type="button" className={btn.icon} onClick={() => goTo(current - 1)} aria-label="Canvi anterior" title="Canvi anterior">
                <ChevronUp size={16} />
              </button>
              <span className="text-[12px] text-text-secondary tabular-nums min-w-[48px] text-center">
                {current >= 0 ? current + 1 : "–"} / {changeCount}
              </span>
              <button type="button" className={btn.icon} onClick={() => goTo(current + 1)} aria-label="Canvi següent" title="Canvi següent">
                <ChevronDown size={16} />
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => setUnified((u) => !u)}
            className={`${btn.secondary} !min-h-[34px] !px-10 !text-[12px]`}
            aria-pressed={unified}
            title={unified ? "Vista en dues columnes" : "Vista unificada"}
          >
            {unified ? <Columns2 size={14} /> : <Rows3 size={14} />}
            <span className="hidden sm:inline">{unified ? "Dues columnes" : "Vista unificada"}</span>
          </button>
          <button
            type="button"
            onClick={explica}
            disabled={!hasChanges}
            className={`${btn.primary} !min-h-[34px] !px-12 !text-[12px]`}
          >
            <Sparkles size={14} /> <span className="hidden sm:inline">Explica els canvis (IA)</span><span className="sm:hidden">IA</span>
          </button>
          <button ref={closeRef} type="button" onClick={onClose} className={btn.icon} aria-label="Tancar (Esc)" title="Tancar (Esc)">
            <X size={18} />
          </button>
        </div>
      </header>

      {data && (
        <div className="flex flex-wrap items-center gap-6 px-12 sm:px-16 py-6 bg-surface border-b border-border text-[11px]">
          <Stat cls="bg-amber-50 text-amber-900 border-amber-200" n={data.stats.canviats} label="canviats" />
          <Stat cls="bg-emerald-50 text-emerald-900 border-emerald-200" n={data.stats.afegits} label="afegits" />
          <Stat cls="bg-red-50 text-red-900 border-red-200" n={data.stats.eliminats} label="eliminats" />
          <Stat cls="bg-background text-text-secondary border-border" n={data.stats.iguals} label="iguals" />
          {data.truncated && (
            <span className="inline-flex items-center gap-4 text-amber-800">
              <AlertTriangle size={12} /> Documents molt llargs: només es compara l&apos;inici.
            </span>
          )}
        </div>
      )}

      <div className="flex-1 min-h-0 flex">
        {/* Diff */}
        <div ref={scrollRef} className="flex-1 min-w-0 overflow-auto">
          {loading ? (
            <div className="h-full flex items-center justify-center text-text-secondary text-[13px] gap-8">
              <Loader2 size={16} className="animate-spin" /> Comparant documents…
            </div>
          ) : error ? (
            <div className="h-full flex items-center justify-center p-24">
              <p className="text-[13px] text-red-700 bg-red-50 border border-red-200 rounded-small px-14 py-10 max-w-[520px]">{error}</p>
            </div>
          ) : data && !hasChanges ? (
            <div className="h-full flex items-center justify-center p-24">
              <p className="text-[13px] text-text-secondary">El text dels dos documents és idèntic.</p>
            </div>
          ) : data ? (
            <div className="max-w-[1400px] mx-auto p-12 sm:p-16">
              {!unified && (
                <div className="grid grid-cols-2 gap-8 sticky top-0 z-[1] bg-background pb-6 text-[11px] font-semibold text-text-tertiary uppercase tracking-wide">
                  <span className="truncate">A · {data.a.nom} ({versioLabel(data.a)})</span>
                  <span className="truncate">B · {data.b.nom} ({versioLabel(data.b)})</span>
                </div>
              )}
              <div className="bg-surface border border-border rounded-card shadow-card overflow-hidden">
                {rows.map((row) =>
                  row.kind === "fold" ? (
                    <button
                      key={`f${row.id}`}
                      type="button"
                      onClick={() => setExpanded((s) => new Set(s).add(row.id))}
                      className="w-full text-center text-[11px] text-brand bg-brand-light/40 hover:bg-brand-light py-6 border-y border-border"
                    >
                      Mostra {row.count} paràgrafs sense canvis
                    </button>
                  ) : unified ? (
                    <UnifiedRow key={row.index} hunk={row.hunk} changeIdx={row.changeIdx} active={row.changeIdx === current} />
                  ) : (
                    <SplitRow key={row.index} hunk={row.hunk} changeIdx={row.changeIdx} active={row.changeIdx === current} />
                  )
                )}
              </div>
            </div>
          ) : null}
        </div>

        {/* Panell IA */}
        {iaOpen && (
          <aside
            className="fixed inset-x-0 bottom-0 max-h-[70vh] md:static md:max-h-none md:w-[400px] shrink-0 bg-surface border-t md:border-t-0 md:border-l border-border flex flex-col z-[2] shadow-card-md"
            aria-label="Explicació dels canvis"
          >
            <div className="flex items-center gap-8 px-14 py-10 border-b border-border">
              <Sparkles size={15} className="text-brand" aria-hidden />
              <h3 className="text-[13px] font-semibold text-text-primary flex-1">Explicació política dels canvis</h3>
              <button type="button" className={btn.icon} onClick={() => setIaOpen(false)} aria-label="Tancar panell IA">
                <X size={16} />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-14 space-y-14 text-[13px]">
              {iaLoading ? (
                <p className="flex items-center gap-8 text-text-secondary"><Loader2 size={14} className="animate-spin" /> Analitzant els canvis…</p>
              ) : iaError ? (
                <div className="space-y-8">
                  <p className="text-red-700 bg-red-50 border border-red-200 rounded-small px-12 py-8">{iaError}</p>
                  <button type="button" className={btn.secondary} onClick={() => { setIa(null); setIaError(null); void explica(); }}>
                    Torna-ho a provar
                  </button>
                </div>
              ) : ia ? (
                <>
                  {ia.explicacio.veredicte && (
                    <p className="font-semibold text-text-primary bg-brand-light border border-brand/15 rounded-small px-12 py-8">{ia.explicacio.veredicte}</p>
                  )}
                  {ia.explicacio.resum && <p className="text-text-primary leading-relaxed">{ia.explicacio.resum}</p>}
                  {ia.explicacio.canvisSubstancials.length > 0 && (
                    <ul className="space-y-10">
                      {ia.explicacio.canvisSubstancials.map((c, i) => (
                        <li key={i} className="border border-border rounded-small p-10 space-y-6">
                          <span className={`inline-block text-[10px] font-semibold uppercase tracking-wide px-6 py-2 rounded-pill ${CANVI_LABEL[c.tipus].cls}`}>
                            {CANVI_LABEL[c.tipus].label}
                          </span>
                          {c.abans && <p className="text-[12px]"><span className="text-text-tertiary">Abans: </span><del className="bg-red-50 text-red-900 decoration-red-400">{c.abans}</del></p>}
                          {c.despres && <p className="text-[12px]"><span className="text-text-tertiary">Després: </span><ins className="bg-emerald-50 text-emerald-900 no-underline">{c.despres}</ins></p>}
                          {c.valoracio && <p className="text-[12px] text-text-secondary leading-relaxed">{c.valoracio}</p>}
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="text-[11px] text-text-tertiary">
                    Generat per IA ({ia.model}){ia.cached ? " · desat" : ""}{ia.truncated ? " · només s'han analitzat els primers canvis" : ""}. Revisa-ho abans d&apos;usar-ho.
                  </p>
                </>
              ) : null}
            </div>
          </aside>
        )}
      </div>
    </div>
  );

  return createPortal(view, document.body);
}

// ─── Peces ───────────────────────────────────────────────────────────────────

function DocChip({ doc, side }: { doc: DocInfo; side: "A" | "B" }) {
  return (
    <span className="inline-flex items-center gap-6 min-w-0 max-w-[40%] px-8 py-4 rounded-small bg-background border border-border" title={`${doc.nom} · ${formatFullDate(doc.data)}`}>
      <span className="text-[10px] font-bold text-text-tertiary">{side}</span>
      <span className="truncate text-text-primary font-medium">{doc.nom}</span>
      <span className="shrink-0 text-[10px] font-semibold text-brand bg-brand-light px-6 py-1 rounded-pill">{versioLabel(doc)}</span>
    </span>
  );
}

function Stat({ n, label, cls }: { n: number; label: string; cls: string }) {
  return (
    <span className={`inline-flex items-center gap-4 px-8 py-2 rounded-pill border ${cls}`}>
      <strong className="tabular-nums">{n}</strong> {label}
    </span>
  );
}

const CELL = "px-12 py-8 text-[13px] leading-relaxed whitespace-pre-wrap break-words";

function Parts({ parts, side }: { parts: DiffPart[]; side: "a" | "b" | "both" }): ReactNode {
  return parts.map((p, i) => {
    if (p.t === "=") return <span key={i}>{p.v}</span>;
    if (p.t === "-") {
      if (side === "b") return null;
      return <del key={i} className="bg-red-200/70 text-red-950 decoration-red-500 rounded-[2px]">{p.v}</del>;
    }
    if (side === "a") return null;
    return <ins key={i} className="bg-emerald-200/70 text-emerald-950 no-underline rounded-[2px]">{p.v}</ins>;
  });
}

function rowAttrs(changeIdx: number | null, active: boolean) {
  return {
    ...(changeIdx != null ? { "data-change": String(changeIdx) } : {}),
    className: `border-b border-border last:border-b-0 ${active ? "ring-2 ring-inset ring-brand" : ""}`,
  };
}

function SplitRow({ hunk, changeIdx, active }: { hunk: Hunk; changeIdx: number | null; active: boolean }) {
  const { className, ...attrs } = rowAttrs(changeIdx, active);
  const aCls =
    hunk.tipus === "eliminat" || hunk.tipus === "canviat" ? "bg-red-50/70" : hunk.tipus === "afegit" ? "bg-background/60" : "";
  const bCls =
    hunk.tipus === "afegit" || hunk.tipus === "canviat" ? "bg-emerald-50/70" : hunk.tipus === "eliminat" ? "bg-background/60" : "";
  return (
    <div {...attrs} className={`grid grid-cols-2 divide-x divide-border ${className}`}>
      <div className={`${CELL} ${aCls} ${hunk.tipus === "igual" ? "text-text-secondary" : "text-text-primary"}`}>
        {hunk.tipus === "canviat" && hunk.parts ? <Parts parts={hunk.parts} side="a" /> : hunk.a}
      </div>
      <div className={`${CELL} ${bCls} ${hunk.tipus === "igual" ? "text-text-secondary" : "text-text-primary"}`}>
        {hunk.tipus === "canviat" && hunk.parts ? <Parts parts={hunk.parts} side="b" /> : hunk.b}
      </div>
    </div>
  );
}

function UnifiedRow({ hunk, changeIdx, active }: { hunk: Hunk; changeIdx: number | null; active: boolean }) {
  const { className, ...attrs } = rowAttrs(changeIdx, active);
  if (hunk.tipus === "igual") {
    return <div {...attrs} className={`${CELL} text-text-secondary ${className}`}>{hunk.b}</div>;
  }
  if (hunk.tipus === "afegit") {
    return (
      <div {...attrs} className={`${CELL} bg-emerald-50/70 border-l-4 !border-l-emerald-400 ${className}`}>
        <ins className="no-underline text-emerald-950">{hunk.b}</ins>
      </div>
    );
  }
  if (hunk.tipus === "eliminat") {
    return (
      <div {...attrs} className={`${CELL} bg-red-50/70 border-l-4 !border-l-red-400 ${className}`}>
        <del className="text-red-950 decoration-red-400">{hunk.a}</del>
      </div>
    );
  }
  return (
    <div {...attrs} className={`${CELL} bg-amber-50/50 border-l-4 !border-l-amber-400 ${className}`}>
      {hunk.parts ? <Parts parts={hunk.parts} side="both" /> : hunk.b}
    </div>
  );
}
