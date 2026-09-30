"use client";

/**
 * Peces visuals del tauler (avatars, prioritat, etiquetes, dates, progrés,
 * modal i selectors). Totes les vistes (tauler, backlog, detall, informes)
 * les reutilitzen perquè el llenguatge visual sigui uniforme.
 */

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle, ArrowDown, ArrowUp, Bug, CalendarClock, Check, ChevronsUp, FlaskConical,
  Lightbulb, Minus, SquareCheckBig, X,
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
} from "@/lib/municipi-tauler";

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
            aria-label={title}
            className="w-full bg-surface rounded-[16px] shadow-2xl border border-border max-h-[90vh] overflow-y-auto"
            style={{ maxWidth: width }}
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18 }}
          >
            <div className="flex items-start justify-between gap-12 px-20 pt-18 pb-12 border-b border-border">
              <div>
                <h2 className="text-[16px] font-bold text-text-primary">{title}</h2>
                {subtitle && <p className="text-[12px] text-text-tertiary mt-2">{subtitle}</p>}
              </div>
              <button onClick={onClose} className="p-4 rounded-small text-text-tertiary hover:text-text-primary hover:bg-background" aria-label="Tancar">
                <X size={16} />
              </button>
            </div>
            <div className="px-20 py-16">{children}</div>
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
  width = 240,
}: {
  trigger: (open: boolean, toggle: () => void) => React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  align?: "left" | "right";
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
    <div ref={ref} className="relative inline-block">
      {trigger(open, () => setOpen((o) => !o))}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.12 }}
            style={{ width }}
            className={`absolute z-[150] mt-6 ${align === "right" ? "right-0" : "left-0"} bg-surface border border-border rounded-card shadow-card-hover p-6`}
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
          className="w-full px-8 py-5 text-[12px] bg-background border border-border rounded-small outline-none focus:border-text-tertiary"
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
              className={`w-full flex items-center gap-8 px-6 py-5 rounded-small text-left text-[13px] transition-colors ${on ? "bg-brand-light" : "hover:bg-background"}`}
            >
              <Avatar membre={m} size={22} ring={false} />
              <span className="flex-1 truncate text-text-primary">{m.name}</span>
              {on && <Check size={14} className="text-brand" />}
            </button>
          );
        })}
        {filtered.length === 0 && <p className="text-[12px] text-text-tertiary px-6 py-6">Cap membre</p>}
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
      className={`inline-flex items-center gap-6 h-[32px] px-10 rounded-small border text-[12px] font-medium transition-colors ${
        active ? "bg-text-primary text-white border-text-primary" : "bg-surface text-text-secondary border-border hover:border-text-tertiary hover:text-text-primary"
      } ${className}`}
    >
      {children}
    </button>
  );
}
