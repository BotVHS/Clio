"use client";

/**
 * Kit d'UI compartit del Programa electoral (Municipi).
 * Segueix el llenguatge visual de Municipi/Decrets: tokens semàntics
 * (bg-surface, border-border, text-text-*), gradient slate als heros,
 * xips rounded-pill amb icona + etiqueta (mai només color).
 * Espaiat: 1 unitat = 1px (tailwind.config.ts).
 */

import { useEffect, useId, useMemo, useRef, type ReactNode } from "react";
import MarkdownIt from "markdown-it";
import * as Icons from "lucide-react";
import {
  CheckCircle, ClipboardCheck, Hammer, PencilLine, XCircle, Flame, CircleAlert, CircleDot, X, Sparkles, Plug, Bot,
  type LucideIcon,
} from "lucide-react";
import {
  PUNT_ESTAT_LABEL, PRIORITAT_LABEL, PROGRAMA_ESTAT_LABEL,
  type PuntEstatT, type PrioritatT, type ProgramaEstatT, type ElementEstatT, type OrigenT,
} from "@/lib/programa/constants";
import { TIPUS_CATALEG, type TipusElementT } from "@/lib/programa/tipus";

// ─── Configuració de colors ──────────────────────────────────────────────────

export const PUNT_ESTAT_CFG: Record<PuntEstatT, { color: string; icon: LucideIcon; border: string; bar: string; tile: string }> = {
  ESBORRANY: { color: "text-text-secondary bg-background border-border", icon: PencilLine, border: "border-l-slate-300", bar: "bg-slate-400", tile: "bg-slate-500" },
  EN_DESENVOLUPAMENT: { color: "text-blue-600 bg-blue-50 border-blue-200", icon: Hammer, border: "border-l-blue-400", bar: "bg-blue-500", tile: "bg-blue-500" },
  EN_REVISIO: { color: "text-amber-700 bg-amber-50 border-amber-200", icon: ClipboardCheck, border: "border-l-amber-400", bar: "bg-amber-500", tile: "bg-amber-500" },
  APROVAT: { color: "text-green-700 bg-green-50 border-green-200", icon: CheckCircle, border: "border-l-green-500", bar: "bg-green-500", tile: "bg-green-600" },
  DESCARTAT: { color: "text-red-600 bg-red-50 border-red-200", icon: XCircle, border: "border-l-red-300", bar: "bg-red-400", tile: "bg-red-500" },
};

export const PRIORITAT_CFG: Record<PrioritatT, { color: string; icon: LucideIcon }> = {
  ALTA: { color: "text-red-700 bg-red-50 border-red-200", icon: Flame },
  MITJANA: { color: "text-amber-700 bg-amber-50 border-amber-200", icon: CircleAlert },
  BAIXA: { color: "text-text-secondary bg-background border-border", icon: CircleDot },
};

export const PROGRAMA_ESTAT_CFG: Record<ProgramaEstatT, string> = {
  EN_PREPARACIO: "text-blue-600 bg-blue-50 border-blue-200",
  EN_REVISIO: "text-amber-700 bg-amber-50 border-amber-200",
  APROVAT: "text-green-700 bg-green-50 border-green-200",
  PUBLICAT: "text-violet-700 bg-violet-50 border-violet-200",
  ARXIVAT: "text-text-secondary bg-background border-border",
};

export const ELEMENT_ESTAT_CFG: Record<ElementEstatT, string> = {
  PENDENT: "text-text-secondary bg-background border-border",
  EN_CURS: "text-blue-600 bg-blue-50 border-blue-200",
  ACCEPTAT: "text-green-700 bg-green-50 border-green-200",
  DESCARTAT: "text-red-600 bg-red-50 border-red-200",
};

export const CHIP = "inline-flex items-center gap-4 text-[10px] font-semibold px-8 py-[3px] rounded-pill border whitespace-nowrap";

/** Icona lucide pel nom (catàleg de tipus). */
export function IconaTipus({ tipus, size = 14, className = "" }: { tipus: TipusElementT; size?: number; className?: string }) {
  const I = ((Icons as unknown as Record<string, LucideIcon>)[TIPUS_CATALEG[tipus].icona] ?? Icons.Circle) as LucideIcon;
  return <I size={size} className={className} aria-hidden />;
}

// ─── Xips ────────────────────────────────────────────────────────────────────

export function EstatPuntChip({ estat, className = "" }: { estat: PuntEstatT; className?: string }) {
  const c = PUNT_ESTAT_CFG[estat];
  const I = c.icon;
  return <span className={`${CHIP} ${c.color} ${className}`}><I size={11} aria-hidden />{PUNT_ESTAT_LABEL[estat]}</span>;
}

export function PrioritatChip({ prioritat, curt = false }: { prioritat: PrioritatT; curt?: boolean }) {
  const c = PRIORITAT_CFG[prioritat];
  const I = c.icon;
  return <span className={`${CHIP} ${c.color}`}><I size={11} aria-hidden />{curt ? PRIORITAT_LABEL[prioritat] : `Prioritat ${PRIORITAT_LABEL[prioritat].toLowerCase()}`}</span>;
}

export function EstatProgramaChip({ estat }: { estat: ProgramaEstatT }) {
  return <span className={`${CHIP} ${PROGRAMA_ESTAT_CFG[estat]}`}>{PROGRAMA_ESTAT_LABEL[estat]}</span>;
}

export function EstatElementChip({ tipus, estat }: { tipus: TipusElementT; estat: ElementEstatT }) {
  return <span className={`${CHIP} ${ELEMENT_ESTAT_CFG[estat]}`}>{TIPUS_CATALEG[tipus].estats[estat]}</span>;
}

/** Procedència IA / MCP (traçabilitat i cua de revisió). */
export function OrigenBadge({ origen, detall }: { origen: OrigenT; detall?: string | null }) {
  if (origen === "IA") return <span className={`${CHIP} text-violet-700 bg-violet-50 border-violet-200`} title={detall ?? undefined}><Sparkles size={10} aria-hidden />IA</span>;
  if (origen === "MCP") return <span className={`${CHIP} text-cyan-700 bg-cyan-50 border-cyan-200`} title={detall ?? undefined}><Plug size={10} aria-hidden />MCP</span>;
  if (origen === "IMPORTAT" || origen === "PLANTILLA") return <span className={`${CHIP} text-text-secondary bg-background border-border`}><Bot size={10} aria-hidden />{origen === "IMPORTAT" ? "Importat" : "Plantilla"}</span>;
  return null;
}

export function EixDot({ color, size = 8 }: { color: string | null | undefined; size?: number }) {
  return <span className="inline-block rounded-full flex-shrink-0" style={{ width: size, height: size, background: color ?? "#94A3B8" }} aria-hidden />;
}

// ─── Progrés i avatars ───────────────────────────────────────────────────────

export function ProgressBar({ value, className = "", color = "bg-slate-600", label = "Completesa" }: { value: number; className?: string; color?: string; label?: string }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className={`w-full h-[5px] bg-border rounded-full overflow-hidden ${className}`} role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={`h-full ${color} transition-all duration-300`} style={{ width: `${v}%` }} />
    </div>
  );
}

export function CompletesaAnell({ value, size = 44, onDark = false }: { value: number; size?: number; onDark?: boolean }) {
  const r = (size - 6) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  const color = v >= 80 ? "#16A34A" : v >= 50 ? "#D97706" : "#94A3B8";
  return (
    <div className="relative flex-shrink-0" style={{ width: size, height: size }} role="img" aria-label={`Completesa ${v}%`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={onDark ? "rgba(255,255,255,0.15)" : "#E5E9EF"} strokeWidth={5} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={onDark ? "#fff" : color} strokeWidth={5} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c - (c * v) / 100} />
      </svg>
      <span className={`absolute inset-0 flex items-center justify-center text-[11px] font-bold tabular-nums ${onDark ? "text-white" : "text-text-primary"}`}>{v}</span>
    </div>
  );
}

export function inicials(nom: string | null | undefined): string {
  if (!nom) return "?";
  return nom.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
}

export function Avatar({ nom, size = 22 }: { nom: string | null | undefined; size?: 18 | 22 | 28 | 32 }) {
  const font = size <= 18 ? "text-[8px]" : size <= 22 ? "text-[9px]" : "text-[11px]";
  return (
    <span className={`inline-flex items-center justify-center rounded-full bg-brand text-white font-bold select-none flex-shrink-0 ring-2 ring-surface ${font}`} style={{ width: size, height: size }} title={nom ?? undefined} aria-label={nom ?? undefined}>
      {inicials(nom)}
    </span>
  );
}

// ─── Estructura ──────────────────────────────────────────────────────────────

export function SectionHeader({ icon: I, title, count, children }: { icon?: LucideIcon; title: string; count?: number; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-10">
      {I && <div className="w-[26px] h-[26px] rounded-card bg-slate-100 text-slate-700 flex items-center justify-center flex-shrink-0"><I size={13} aria-hidden /></div>}
      <h2 className="text-[14px] font-bold text-text-primary">{title}</h2>
      {count != null && <span className="text-[10px] font-semibold tabular-nums text-text-tertiary bg-background border border-border px-7 py-[2px] rounded-pill">{count}</span>}
      <div className="flex-1 h-[1px] bg-border" />
      {children}
    </div>
  );
}

export function CardLabel({ icon: I, children }: { icon?: LucideIcon; children: ReactNode }) {
  return (
    <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-8 flex items-center gap-6">
      {I && <I size={11} className="text-slate-500" aria-hidden />}
      {children}
    </p>
  );
}

export function EmptyState({ icon: I, title, children, action }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-10 py-40 px-16 text-center border border-dashed border-border rounded-card">
      <div className="w-[48px] h-[48px] rounded-card border flex items-center justify-center bg-background border-border text-text-tertiary"><I size={22} aria-hidden /></div>
      <div>
        <p className="text-[14px] font-medium text-text-primary">{title}</p>
        {children && <p className="text-[12px] text-text-secondary mt-3 max-w-[420px] mx-auto">{children}</p>}
      </div>
      {action}
    </div>
  );
}

// ─── Pestanyes accessibles ───────────────────────────────────────────────────

export interface TabDef<K extends string> {
  key: K;
  label: string;
  icon?: LucideIcon;
  count?: number;
  hidden?: boolean;
}

export function Tabs<K extends string>({ tabs, active, onChange, ariaLabel }: { tabs: TabDef<K>[]; active: K; onChange: (k: K) => void; ariaLabel: string }) {
  const visibles = tabs.filter((t) => !t.hidden);
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const id = useId();
  useEffect(() => {
    refs.current[active]?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [active]);
  const onKey = (e: React.KeyboardEvent, i: number) => {
    let n = -1;
    if (e.key === "ArrowRight") n = (i + 1) % visibles.length;
    if (e.key === "ArrowLeft") n = (i - 1 + visibles.length) % visibles.length;
    if (e.key === "Home") n = 0;
    if (e.key === "End") n = visibles.length - 1;
    if (n >= 0) {
      e.preventDefault();
      onChange(visibles[n].key);
      refs.current[visibles[n].key]?.focus();
    }
  };
  return (
    <div className="overflow-x-auto hide-scrollbar border-b border-border print:hidden">
      <div role="tablist" aria-label={ariaLabel} className="flex min-w-max">
        {visibles.map((t, i) => {
          const sel = t.key === active;
          const I = t.icon;
          return (
            <button
              key={t.key}
              ref={(el) => { refs.current[t.key] = el; }}
              role="tab"
              id={`${id}-${t.key}`}
              aria-selected={sel}
              tabIndex={sel ? 0 : -1}
              onClick={() => onChange(t.key)}
              onKeyDown={(e) => onKey(e, i)}
              className={`flex items-center gap-6 px-14 py-10 text-[13px] font-medium border-b-2 -mb-px transition-colors whitespace-nowrap ${
                sel ? "border-brand text-brand-text" : "border-transparent text-text-secondary hover:text-text-primary hover:border-text-tertiary"
              }`}
            >
              {I && <I size={14} aria-hidden />}
              {t.label}
              {t.count != null && t.count > 0 && (
                <span className={`text-[10px] font-semibold rounded-pill px-6 py-[1px] min-w-[18px] text-center tabular-nums ${sel ? "bg-brand text-white" : "bg-background border border-border text-text-tertiary"}`}>{t.count}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Segmented<K extends string>({ options, value, onChange, size = "sm" }: { options: { key: K; label: string; icon?: LucideIcon }[]; value: K; onChange: (k: K) => void; size?: "sm" | "xs" }) {
  return (
    <div className="inline-flex items-center bg-surface border border-border rounded-card overflow-hidden shadow-card p-[3px]" role="radiogroup">
      {options.map((o) => {
        const I = o.icon;
        const sel = o.key === value;
        return (
          <button key={o.key} type="button" role="radio" aria-checked={sel} onClick={() => onChange(o.key)}
            className={`flex items-center gap-5 ${size === "xs" ? "px-8 py-4 text-[11px]" : "px-12 py-6 text-[12px]"} rounded-small font-medium transition-all ${sel ? "bg-brand text-white shadow-sm" : "text-text-secondary hover:text-text-primary"}`}>
            {I && <I size={12} aria-hidden />}{o.label}
          </button>
        );
      })}
    </div>
  );
}

// ─── Modal / drawer ──────────────────────────────────────────────────────────

export function Modal({
  open, onClose, title, subtitle, children, footer, width = 520, drawer = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
  /** Panell lateral dret en lloc de modal centrat */
  drawer?: boolean;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // onClose via ref: evita re-executar l'efecte (i perdre el focus) quan el pare torna a renderitzar
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); onCloseRef.current(); }
      if (e.key === "Tab" && panelRef.current) {
        const f = panelRef.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),textarea,input,select,[tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    setTimeout(() => {
      const el = panelRef.current?.querySelector<HTMLElement>("[data-autofocus]") ?? panelRef.current?.querySelector<HTMLElement>("input,textarea,select");
      (el ?? panelRef.current)?.focus();
    }, 30);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus?.();
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className={`fixed inset-0 z-[300] flex ${drawer ? "justify-end" : "items-end sm:items-center justify-center sm:p-16"}`}>
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} aria-hidden />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={
          drawer
            ? "relative bg-surface border-l border-border shadow-2xl w-full flex flex-col h-full animate-slide-in-right outline-none"
            : "relative bg-surface border border-border rounded-t-card sm:rounded-card shadow-2xl w-full flex flex-col max-h-[92vh] animate-slide-up outline-none"
        }
        style={{ maxWidth: width }}
      >
        <div className="flex items-start justify-between gap-12 px-20 py-14 border-b border-border shrink-0">
          <div className="min-w-0">
            <h2 id={titleId} className="text-[14px] font-semibold text-text-primary">{title}</h2>
            {subtitle && <p className="text-[11px] text-text-tertiary mt-1">{subtitle}</p>}
          </div>
          <button onClick={onClose} aria-label="Tancar" title="Tancar" className="p-6 rounded-small text-text-tertiary hover:text-text-primary hover:bg-background transition-colors"><X size={15} /></button>
        </div>
        <div className="overflow-y-auto flex-1 px-20 py-16 space-y-16">{children}</div>
        {footer && <div className="flex items-center justify-end gap-8 px-20 py-14 border-t border-border shrink-0 pb-[max(14px,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  );
}

// ─── Markdown ────────────────────────────────────────────────────────────────

const md = new MarkdownIt({ html: false, linkify: true, breaks: true });
// Enllaços externs en una pestanya nova
const defaultLink = md.renderer.rules.link_open ?? ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const href = tokens[idx].attrGet("href") ?? "";
  if (/^https?:/.test(href)) {
    tokens[idx].attrSet("target", "_blank");
    tokens[idx].attrSet("rel", "noopener noreferrer");
  }
  return defaultLink(tokens, idx, options, env, self);
};

export function renderMarkdown(text: string): string {
  return md.render(text);
}

/** Render segur de Markdown (html:false: el HTML de l'usuari s'escapa). */
export function MarkdownView({ text, className = "", empty }: { text: string | null | undefined; className?: string; empty?: string }) {
  const html = useMemo(() => (text?.trim() ? md.render(text) : ""), [text]);
  if (!html) return empty ? <p className="text-[13px] text-text-tertiary italic">{empty}</p> : null;
  return <div className={`programa-md ${className}`} dangerouslySetInnerHTML={{ __html: html }} />;
}

// ─── Format ──────────────────────────────────────────────────────────────────

export function formatData(d: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }): string {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("ca-ES", opts);
}

export function fa(d: string | null | undefined): string {
  if (!d) return "";
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return "ara mateix";
  if (s < 3600) return `fa ${Math.floor(s / 60)} min`;
  if (s < 86400) return `fa ${Math.floor(s / 3600)} h`;
  if (s < 86400 * 30) return `fa ${Math.floor(s / 86400)} d`;
  return formatData(d);
}

export function esVencuda(d: string | null | undefined): boolean {
  return !!d && new Date(d).getTime() < Date.now() - 86400_000;
}

/** Ignora dreceres quan el focus és en un camp editable. */
export function esCampEditable(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  return ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable;
}
