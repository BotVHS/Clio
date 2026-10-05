"use client";

/**
 * Peces visuals del tauler (avatars, prioritat, etiquetes, dates, progrés,
 * modal i selectors). Totes les vistes (tauler, backlog, detall, informes)
 * les reutilitzen perquè el llenguatge visual sigui uniforme.
 */

import { forwardRef, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle, ArrowDown, ArrowUp, Bug, CalendarClock, Check, ChevronsUp, FlaskConical,
  Lightbulb, Loader2, Minus, Search, SquareCheckBig, X,
} from "lucide-react";
import {
  PRIORITAT_META,
  TIPUS_META,
  avatarClasses,
  estatDataLimit,
  etiquetaClasses,
  inicials,
  type MembreTauler,
  type TascaPrioritat,
  type TascaTipus,
} from "@/lib/parlament-espai-tauler";

// ─── Avatars ─────────────────────────────────────────────────────────────────

export function Avatar({ membre, size = 24, ring = true }: { membre: MembreTauler; size?: number; ring?: boolean }) {
  return (
    <span
      title={membre.name}
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.4)) }}
      className={`inline-flex items-center justify-center rounded-full font-semibold text-white shrink-0 select-none ${avatarClasses(membre.id)} ${ring ? "ring-2 ring-white" : ""}`}
    >
      {inicials(membre.name)}
    </span>
  );
}

export function AvatarStack({ membres, max = 3, size = 24 }: { membres: MembreTauler[]; max?: number; size?: number }) {
  if (membres.length === 0) return null;
  const visibles = membres.slice(0, max);
  const resta = membres.length - visibles.length;
  return (
    <span className="flex items-center -space-x-6">
      {visibles.map((m) => <Avatar key={m.id} membre={m} size={size} />)}
      {resta > 0 && (
        <span
          style={{ width: size, height: size }}
          className="inline-flex items-center justify-center rounded-full bg-slate-200 text-slate-600 text-[10px] font-semibold ring-2 ring-white"
          title={membres.slice(max).map((m) => m.name).join(", ")}
        >
          +{resta}
        </span>
      )}
    </span>
  );
}

// ─── Prioritat i tipus ───────────────────────────────────────────────────────

const PRIORITAT_ICON: Record<TascaPrioritat, typeof ArrowUp> = {
  BAIXA: ArrowDown,
  MITJANA: Minus,
  ALTA: ArrowUp,
  URGENT: ChevronsUp,
};
const PRIORITAT_TEXT: Record<TascaPrioritat, string> = {
  BAIXA: "text-slate-400",
  MITJANA: "text-sky-500",
  ALTA: "text-amber-500",
  URGENT: "text-rose-500",
};

export function PrioritatIcon({ prioritat, size = 14 }: { prioritat: TascaPrioritat; size?: number }) {
  const Icon = PRIORITAT_ICON[prioritat];
  return (
    <span title={`Prioritat ${PRIORITAT_META[prioritat].label.toLowerCase()}`} className={`inline-flex ${PRIORITAT_TEXT[prioritat]}`}>
      <Icon size={size} strokeWidth={2.5} />
    </span>
  );
}

export function PrioritatBadge({ prioritat }: { prioritat: TascaPrioritat }) {
  return (
    <span className={`inline-flex items-center gap-4 text-[11px] font-semibold px-8 py-[3px] rounded-pill ${PRIORITAT_META[prioritat].badge}`}>
      <PrioritatIcon prioritat={prioritat} size={12} />
      {PRIORITAT_META[prioritat].label}
    </span>
  );
}

const TIPUS_ICON: Record<TascaTipus, typeof Bug> = {
  TASCA: SquareCheckBig,
  INCIDENCIA: Bug,
  MILLORA: Lightbulb,
  INVESTIGACIO: FlaskConical,
};

export function TipusIcon({ tipus, size = 13 }: { tipus: TascaTipus; size?: number }) {
  const Icon = TIPUS_ICON[tipus];
  return (
    <span title={TIPUS_META[tipus].label} className={`inline-flex items-center justify-center rounded-[5px] p-[3px] ${TIPUS_META[tipus].badge}`}>
      <Icon size={size} strokeWidth={2.25} />
    </span>
  );
}

export function TipusBadge({ tipus }: { tipus: TascaTipus }) {
  const Icon = TIPUS_ICON[tipus];
  return (
    <span className={`inline-flex items-center gap-4 text-[11px] font-semibold px-8 py-[3px] rounded-pill ${TIPUS_META[tipus].badge}`}>
      <Icon size={12} />
      {TIPUS_META[tipus].label}
    </span>
  );
}

// ─── Etiquetes, punts i dates ────────────────────────────────────────────────

export function EtiquetaChip({ text, onRemove }: { text: string; onRemove?: () => void }) {
  return (
    <span className={`inline-flex items-center gap-3 text-[10px] font-semibold px-6 py-[1px] rounded-pill border ${etiquetaClasses(text)}`}>
      {text}
      {onRemove && (
        <button type="button" onClick={onRemove} className="opacity-60 hover:opacity-100" aria-label={`Treure ${text}`}>
          <X size={10} />
        </button>
      )}
    </span>
  );
}

export function PuntsPill({ punts }: { punts: number | null }) {
  if (punts === null || punts === undefined) return null;
  return (
    <span title={`${punts} punts`} className="inline-flex items-center justify-center min-w-[20px] h-[18px] px-5 rounded-pill bg-slate-100 text-slate-600 text-[10px] font-bold tabular-nums">
      {punts}
    </span>
  );
}

const DATA_CLASSES = {
  vencuda: "bg-rose-50 text-rose-700 border-rose-200",
  aviat: "bg-amber-50 text-amber-700 border-amber-200",
  ok: "bg-background text-text-secondary border-border",
  feta: "bg-emerald-50 text-emerald-700 border-emerald-200",
  cap: "",
} as const;

export function formatDia(d: string | Date, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }): string {
  return new Date(d).toLocaleDateString("ca-ES", { timeZone: "UTC", ...opts });
}

export function DataLimitChip({ dataLimit, finalitzada }: { dataLimit: string | null; finalitzada: boolean }) {
  const estat = estatDataLimit(dataLimit, finalitzada);
  if (estat === "cap" || !dataLimit) return null;
  return (
    <span
      title={estat === "vencuda" ? "Data límit vençuda" : "Data límit"}
      className={`inline-flex items-center gap-3 text-[10px] font-semibold px-6 py-[1px] rounded-pill border ${DATA_CLASSES[estat]}`}
    >
      {estat === "vencuda" ? <AlertTriangle size={10} /> : estat === "feta" ? <Check size={10} /> : <CalendarClock size={10} />}
      {formatDia(dataLimit)}
    </span>
  );
}

// ─── Progrés ─────────────────────────────────────────────────────────────────

export function ProgressRing({ value, size = 52, stroke = 5, label }: { value: number; size?: number; stroke?: number; label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <span className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity={0.18} strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - v) }}
          transition={{ duration: 0.8, ease: "easeOut" }}
        />
      </svg>
      <span className="absolute text-[12px] font-bold tabular-nums">{label ?? `${Math.round(v * 100)}%`}</span>
    </span>
  );
}

export function ProgressBar({ value, className = "bg-emerald-500" }: { value: number; className?: string }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <span className="block w-full h-[4px] rounded-full bg-slate-200/80 overflow-hidden">
      <span className={`block h-full rounded-full transition-all duration-500 ${className}`} style={{ width: `${v * 100}%` }} />
    </span>
  );
}

// ─── Portal ──────────────────────────────────────────────────────────────────

/**
 * Renderitza a document.body: els elements fixed (modals, panells) no han
 * d'heretar marges ni contextos d'apilament dels contenidors de la pàgina.
 */
export function BodyPortal({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? createPortal(children, document.body) : null;
}

// ─── Modal ───────────────────────────────────────────────────────────────────

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  width = 520,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  width?: number;
}) {
  const titleId = useId();
  const subId = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <BodyPortal>
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[200] flex items-center justify-center p-16 bg-slate-900/40 backdrop-blur-[2px]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={subtitle ? subId : undefined}
            className="w-full bg-surface rounded-[16px] shadow-2xl border border-border max-h-[90vh] overflow-y-auto overscroll-contain"
            style={{ maxWidth: width }}
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-12 px-20 pt-18 pb-14 bg-surface/95 backdrop-blur-sm border-b border-border rounded-t-[16px]">
              <div className="min-w-0">
                <h2 id={titleId} className="text-[16px] font-bold text-text-primary leading-snug">{title}</h2>
                {subtitle && <p id={subId} className="text-[12px] text-text-secondary mt-3 leading-relaxed">{subtitle}</p>}
              </div>
              <IconButton label="Tancar" onClick={onClose} className="-mr-6 -mt-2">
                <X size={16} />
              </IconButton>
            </div>
            <div className="px-20 py-18">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
    </BodyPortal>
  );
}

// ─── Popover simple ──────────────────────────────────────────────────────────

export function Popover({
  trigger,
  children,
  align = "left",
  side = "bottom",
  block = false,
  width = 240,
}: {
  trigger: (open: boolean, toggle: () => void) => React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  align?: "left" | "right";
  /** "top" per a disparadors a la part baixa de la pantalla (p. ex. barres fixades) */
  side?: "top" | "bottom";
  /** El contenidor ocupa tota l'amplada (disparadors que han de truncar el text) */
  block?: boolean;
  width?: number;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div ref={ref} className={block ? "relative block w-full min-w-0" : "relative inline-block"}>
      {trigger(open, () => setOpen((o) => !o))}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: side === "top" ? 4 : -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: side === "top" ? 4 : -4, scale: 0.98 }}
            transition={{ duration: 0.12, ease: "easeOut" }}
            style={{ width, maxWidth: "calc(100vw - 24px)" }}
            className={`absolute z-[150] ${side === "top" ? "bottom-full mb-6 origin-bottom" : "top-full mt-6 origin-top"} ${
              align === "right" ? "right-0" : "left-0"
            } bg-surface text-text-primary border border-border rounded-card shadow-[0_12px_32px_-8px_rgba(13,27,42,0.22),0_2px_6px_-2px_rgba(13,27,42,0.08)] p-6`}
          >
            {children(() => setOpen(false))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Llista de membres amb check (selecció múltiple o única). */
export function MembresPicker({
  membres,
  selected,
  onToggle,
}: {
  membres: MembreTauler[];
  selected: string[];
  onToggle: (id: string) => void;
}) {
  const [q, setQ] = useState("");
  const filtered = membres.filter((m) => m.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="space-y-4">
      {membres.length > 6 && (
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cerca..."
          aria-label="Cerca membres"
          className={`${fieldCls} h-[30px] text-[12px] mb-2`}
        />
      )}
      <div className="max-h-[240px] overflow-y-auto">
        {filtered.map((m) => {
          const on = selected.includes(m.id);
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onToggle(m.id)}
              aria-pressed={on}
              className={`w-full flex items-center gap-8 px-8 py-6 rounded-small text-left text-[13px] transition-colors ${on ? "bg-brand-light" : "hover:bg-background"}`}
            >
              <Avatar membre={m} size={22} ring={false} />
              <span className="flex-1 truncate text-text-primary">{m.name}</span>
              {on && <Check size={14} className="text-brand" />}
            </button>
          );
        })}
        {filtered.length === 0 && <p className="text-[12px] text-text-tertiary px-8 py-8 text-center">Cap membre</p>}
      </div>
    </div>
  );
}

/** Botó compacte d'eina (barra de filtres, capçaleres). */
export function ToolButton({
  active,
  children,
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex items-center gap-6 h-[32px] px-10 rounded-small border text-[12px] font-medium whitespace-nowrap shrink-0 transition-colors disabled:opacity-40 ${
        active
          ? "bg-brand-light text-brand border-brand/30 hover:border-brand/50"
          : "bg-surface text-text-secondary border-border hover:border-slate-300 hover:text-text-primary hover:bg-slate-50"
      } ${className}`}
    >
      {children}
    </button>
  );
}

// ─── Botons ──────────────────────────────────────────────────────────────────

type BotoVariant = "primary" | "secondary" | "ghost" | "danger" | "success" | "dark";
const BOTO_VARIANT: Record<BotoVariant, string> = {
  primary: "bg-brand text-white shadow-sm hover:bg-brand-hover",
  secondary: "bg-surface text-text-primary border border-border shadow-sm hover:border-slate-300 hover:bg-slate-50",
  ghost: "text-text-secondary hover:text-text-primary hover:bg-background",
  danger: "bg-rose-600 text-white shadow-sm hover:bg-rose-700",
  success: "bg-emerald-600 text-white shadow-sm hover:bg-emerald-700",
  dark: "bg-slate-800 text-white shadow-sm hover:bg-slate-900",
};
const BOTO_SIZE = {
  sm: "h-[28px] px-10 text-[12px] gap-5",
  /** Alçada de les barres d'eines (igual que ToolButton) */
  bar: "h-[32px] px-12 text-[13px] gap-6",
  md: "h-[34px] px-14 text-[13px] gap-6",
} as const;

/** Botó d'acció del mòdul (primari, secundari, perill...). Mostra un spinner amb `loading`. */
export function ActionButton({
  variant = "primary",
  size = "md",
  loading,
  className = "",
  children,
  disabled,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BotoVariant; size?: keyof typeof BOTO_SIZE; loading?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center rounded-small font-semibold whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${BOTO_SIZE[size]} ${BOTO_VARIANT[variant]} ${className}`}
    >
      {loading && <Loader2 size={size === "sm" ? 12 : 14} className="animate-spin" />}
      {children}
    </button>
  );
}

/** Botó només d'icona: sempre amb etiqueta accessible (aria-label + title). */
export function IconButton({
  label,
  tone = "default",
  size = 30,
  className = "",
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; tone?: "default" | "danger" | "onDark"; size?: number }) {
  const tones = {
    default: "text-text-tertiary hover:text-text-primary hover:bg-background",
    danger: "text-text-tertiary hover:text-rose-600 hover:bg-rose-50",
    onDark: "text-white/70 hover:text-white hover:bg-white/15",
  } as const;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...props}
      style={{ width: size, height: size }}
      className={`inline-flex items-center justify-center shrink-0 rounded-small transition-colors disabled:opacity-35 disabled:pointer-events-none ${tones[tone]} ${className}`}
    >
      {children}
    </button>
  );
}

// ─── Formularis ──────────────────────────────────────────────────────────────

/** Base comuna de tots els camps (inputs, selects, textareas) del mòdul. */
export const fieldCls =
  "w-full px-10 bg-surface border border-border rounded-small text-[13px] text-text-primary placeholder:text-text-tertiary outline-none focus-visible:outline-none transition-[border-color,box-shadow] hover:border-slate-300 focus:border-brand/60 focus:ring-[3px] focus:ring-brand/15 disabled:opacity-60 disabled:cursor-not-allowed";
/** Camps d'una línia: alçada fixa perquè inputs, selects i dates quedin alineats. */
export const controlCls = `${fieldCls} h-[38px]`;
export const textareaCls = `${fieldCls} py-8 resize-none leading-relaxed`;
export const labelCls = "block text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary mb-5";

/** Etiqueta + camp. L'etiqueta embolcalla el control, així queden associats. */
export function Field({ label, hint, children, className = "" }: { label: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className={labelCls}>{label}</span>
      {children}
      {hint && <span className="block mt-4 text-[11px] text-text-tertiary">{hint}</span>}
    </label>
  );
}

/** Camp de cerca amb lupa. */
export const SearchInput = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { wrapperClassName?: string }>(
  function SearchInput({ wrapperClassName = "", className = "", ...props }, ref) {
    return (
      <span className={`relative flex items-center ${wrapperClassName}`}>
        <Search size={14} className="absolute left-10 text-text-tertiary pointer-events-none" aria-hidden />
        <input ref={ref} type="search" {...props} className={`${fieldCls} h-[32px] pl-32 pr-10 [&::-webkit-search-cancel-button]:hidden ${className}`} />
      </span>
    );
  }
);

// ─── Menús (contingut dels popovers) ────────────────────────────────────────

export function MenuLabel({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-8 px-8 pt-4 pb-6">
      <p className="flex-1 text-[10px] font-bold uppercase tracking-[0.8px] text-text-tertiary">{children}</p>
      {right}
    </div>
  );
}

export function MenuItem({
  selected,
  tone = "default",
  className = "",
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean; tone?: "default" | "danger" }) {
  return (
    <button
      type="button"
      {...props}
      className={`w-full flex items-center gap-8 px-8 py-6 rounded-small text-left text-[13px] transition-colors disabled:opacity-40 ${
        tone === "danger" ? "text-rose-600 hover:bg-rose-50" : selected ? "bg-brand-light text-text-primary" : "text-text-primary hover:bg-background"
      } ${className}`}
    >
      {children}
      {selected && <Check size={13} className="ml-auto text-brand shrink-0" />}
    </button>
  );
}

// ─── Estats buits ────────────────────────────────────────────────────────────

export function EmptyState({
  icon,
  title,
  text,
  action,
  compact,
  className = "",
}: {
  icon?: React.ReactNode;
  title: string;
  text?: React.ReactNode;
  action?: React.ReactNode;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div className={`flex flex-col items-center justify-center text-center ${compact ? "gap-6 py-20 px-16" : "gap-10 py-40 px-20"} ${className}`}>
      {icon && (
        <span className={`${compact ? "w-[36px] h-[36px]" : "w-[48px] h-[48px]"} rounded-full bg-background border border-border flex items-center justify-center text-text-tertiary`}>
          {icon}
        </span>
      )}
      <div className="max-w-[360px]">
        <p className={`${compact ? "text-[13px]" : "text-[14px]"} font-semibold text-text-primary`}>{title}</p>
        {text && <p className="text-[12px] text-text-secondary mt-3 leading-relaxed">{text}</p>}
      </div>
      {action}
    </div>
  );
}

// ─── Capçaleres de pàgina ────────────────────────────────────────────────────

/**
 * Banda de capçalera fosca comuna (selector de municipis, decrets, tauler sense
 * sprint). Les icones es passen com a element perquè també la puguin fer servir
 * components de servidor.
 */
export function HeroCard({
  icon,
  eyebrow,
  title,
  subtitle,
  right,
  titleAs: Titol = "h1",
  className = "",
}: {
  icon: React.ReactNode;
  /** Nivell del títol: h2 dins de l'espai (la capçalera del municipi ja és l'h1) */
  titleAs?: "h1" | "h2";
  eyebrow?: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`relative overflow-hidden rounded-[16px] bg-gradient-to-br from-slate-600 via-slate-700 to-slate-900 px-20 sm:px-24 py-20 shadow-card-md ${className}`}>
      <div className="absolute -top-16 -right-16 w-[180px] h-[180px] rounded-full bg-white/[0.06] pointer-events-none" />
      <div className="absolute -bottom-20 left-[35%] w-[120px] h-[120px] rounded-full bg-white/[0.04] pointer-events-none" />
      <div className="relative flex flex-wrap items-center gap-x-16 gap-y-12">
        <span className="w-[44px] h-[44px] rounded-card bg-white/15 ring-1 ring-inset ring-white/10 flex items-center justify-center text-white shrink-0">{icon}</span>
        <div className="flex-1 min-w-[180px]">
          {eyebrow && <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-white/60">{eyebrow}</p>}
          <Titol className="text-[20px] font-bold text-white leading-tight">{title}</Titol>
          {subtitle && <p className="text-[12px] text-white/75 mt-3 leading-relaxed">{subtitle}</p>}
        </div>
        {right}
      </div>
    </div>
  );
}
