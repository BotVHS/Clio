"use client";

/**
 * Peces d'UI compartides per les pantalles secundàries del Drive (panell, modals,
 * editors, estadístiques…). Manté un llenguatge visual coherent amb la resta de l'app:
 * tokens de tailwind.config.ts (brand, border, text-*), rounded-small/card i shadow-card.
 */

import { useEffect, useId, useRef, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Check, Loader2, X } from "lucide-react";

// ─── Classes de botó ─────────────────────────────────────────────────────────

const BTN_BASE =
  "inline-flex items-center justify-center gap-6 rounded-small text-[13px] font-medium transition-all duration-150 " +
  "min-h-[40px] sm:min-h-[34px] px-14 disabled:opacity-50 disabled:pointer-events-none select-none " +
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

export const btn = {
  primary: `${BTN_BASE} bg-brand text-white hover:bg-brand-hover shadow-sm active:scale-[0.98]`,
  secondary: `${BTN_BASE} bg-surface border border-border text-text-primary hover:bg-background hover:border-text-tertiary shadow-card active:scale-[0.98]`,
  ghost: `${BTN_BASE} text-text-secondary hover:text-text-primary hover:bg-background`,
  danger: `${BTN_BASE} bg-red-600 text-white hover:bg-red-700 shadow-sm active:scale-[0.98]`,
  /** Botó d'icona quadrat (≥40px en mòbil) */
  icon:
    "inline-flex items-center justify-center w-[40px] h-[40px] sm:w-[34px] sm:h-[34px] shrink-0 rounded-small " +
    "text-text-tertiary hover:text-text-primary hover:bg-background transition-colors disabled:opacity-40 disabled:pointer-events-none " +
    "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
} as const;

export const inputClass =
  "w-full min-h-[40px] px-12 py-8 bg-surface border border-border rounded-small text-[13px] text-text-primary " +
  "placeholder:text-text-tertiary outline-none transition-colors hover:border-text-tertiary focus:border-brand " +
  "focus:ring-2 focus:ring-brand/15 disabled:opacity-60";

// ─── Dates ───────────────────────────────────────────────────────────────────

/** "Ara mateix", "Fa 5 min", "Ahir", "Fa 3 dies", "12 de març" … */
export function formatRelativeTime(date: string | number | Date | null | undefined): string {
  if (date === null || date === undefined || date === "") return "";
  const t = new Date(date).getTime();
  if (isNaN(t)) return "";
  const diff = Date.now() - t;
  const min = 60_000, hour = 3_600_000, day = 86_400_000;
  if (diff < min) return "Ara mateix";
  if (diff < hour) return `Fa ${Math.floor(diff / min)} min`;
  if (diff < day) return `Fa ${Math.floor(diff / hour)} h`;
  if (diff < 2 * day) return "Ahir";
  if (diff < 7 * day) return `Fa ${Math.floor(diff / day)} dies`;
  const d = new Date(t);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString("ca-ES", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}

/** Data completa per a tooltips: "12 de març de 2026, 10:42" */
export function formatFullDate(date: string | number | Date | null | undefined): string {
  if (date === null || date === undefined || date === "") return "";
  const d = new Date(date);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleString("ca-ES", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

// ─── Avatar ──────────────────────────────────────────────────────────────────

const AVATAR_COLORS = ["#0f4c81", "#7c3aed", "#0d9488", "#c2410c", "#be185d", "#4d7c0f", "#1d4ed8", "#a16207"];

export function initials(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/[\s@._-]+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function colorFor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}

export function Avatar({ name, size = 28, className = "" }: { name: string | null | undefined; size?: number; className?: string }) {
  const label = name?.trim() || "?";
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center rounded-full text-white font-semibold shrink-0 select-none ${className}`}
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.38)), background: colorFor(label) }}
    >
      {initials(label)}
    </span>
  );
}

// ─── Estats buits / d'error ──────────────────────────────────────────────────

export function EmptyState({
  icon, title, description, action, tone = "neutral", compact = false,
}: {
  icon: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  tone?: "neutral" | "error";
  compact?: boolean;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : undefined}
      className={`flex flex-col items-center justify-center text-center ${compact ? "py-24 px-12 gap-10" : "py-40 px-16 gap-12"}`}
    >
      <div
        className={`flex items-center justify-center rounded-full ${compact ? "w-[44px] h-[44px]" : "w-[56px] h-[56px]"} ${
          tone === "error" ? "bg-red-50 text-red-500" : "bg-brand-light text-brand"
        }`}
      >
        {icon}
      </div>
      <div className="space-y-4 max-w-[320px]">
        <p className={`${compact ? "text-[13px]" : "text-[14px]"} font-semibold text-text-primary`}>{title}</p>
        {description && <p className="text-[12px] text-text-secondary leading-relaxed">{description}</p>}
      </div>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// ─── Estat de desat dels editors ─────────────────────────────────────────────

export function SaveStatus({ saving, saved, dirty, error }: { saving?: boolean; saved?: boolean; dirty?: boolean; error?: string | null }) {
  let content: ReactNode = null;
  if (error) {
    content = (
      <span className="inline-flex items-center gap-6 text-[11px] font-medium text-red-700 bg-red-50 border border-red-100 px-8 py-3 rounded-pill max-w-[260px]" title={error}>
        <span className="w-[6px] h-[6px] rounded-full bg-red-500 shrink-0" />
        <span className="truncate">{error}</span>
      </span>
    );
  } else if (saving) {
    content = (
      <span className="inline-flex items-center gap-6 text-[11px] font-medium text-text-secondary px-8 py-3">
        <Loader2 size={11} className="animate-spin" /> Desant…
      </span>
    );
  } else if (dirty) {
    content = (
      <span className="inline-flex items-center gap-6 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-100 px-8 py-3 rounded-pill whitespace-nowrap">
        <span className="w-[6px] h-[6px] rounded-full bg-amber-500" /> Canvis sense desar
      </span>
    );
  } else if (saved) {
    content = (
      <span className="inline-flex items-center gap-6 text-[11px] font-medium text-green-700 bg-green-50 border border-green-100 px-8 py-3 rounded-pill whitespace-nowrap">
        <Check size={11} /> Desat
      </span>
    );
  }
  return <span role="status" aria-live="polite" className="inline-flex shrink-0">{content}</span>;
}

// ─── Full / diàleg modal (pantalla completa en mòbil) ───────────────────────

interface DriveSheetProps {
  onClose: () => void;
  /** Títol visible (també etiqueta accessible del diàleg) */
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  /** Botons extra a la capçalera (abans del botó de tancar) */
  headerActions?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  /** Amplada màxima a partir de sm (p.ex. "max-w-[480px]") */
  widthClass?: string;
  zClass?: string;
  /** No es pot tancar (p.ex. mentre es desa) */
  locked?: boolean;
  /** Alçada fixa del cos a sm+ en lloc d'ajustar-se al contingut */
  bodyClassName?: string;
  /** Mòbil: pantalla completa (per defecte) o full inferior */
  mobile?: "fullscreen" | "bottom";
  /** Classes extra del panell (p.ex. una alçada fixa a sm+) */
  panelClassName?: string;
  /** Etiqueta accessible alternativa (si el títol no és prou descriptiu) */
  ariaLabel?: string;
}

/**
 * Diàleg amb fons enfosquit. En mòbil ocupa tota la pantalla (o és un full inferior);
 * a partir de `sm` és una targeta centrada. Gestiona el focus inicial i el retorn del focus.
 * L'Esc el gestiona cada modal (tenen lògica pròpia de captura).
 */
export function DriveSheet({
  onClose, title, subtitle, icon, headerActions, footer, children,
  widthClass = "sm:max-w-[480px]", zClass = "z-[300]", locked = false, bodyClassName = "", mobile = "fullscreen",
  panelClassName = "", ariaLabel,
}: DriveSheetProps) {
  const reduce = useReducedMotion();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    // Focus al primer element interactiu del cos (o al panell) sense fer scroll
    const panel = panelRef.current;
    const first = panel?.querySelector<HTMLElement>("[data-autofocus]") ?? panel;
    first?.focus({ preventScroll: true });
    return () => { prevFocus?.focus?.({ preventScroll: true }); };
  }, []);

  // Trampa de focus simple (Tab / Shift+Tab dins el diàleg)
  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key !== "Tab" || !panelRef.current) return;
    const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter((el) => el.offsetParent !== null);
    if (items.length === 0) return;
    const firstEl = items[0], lastEl = items[items.length - 1];
    if (e.shiftKey && document.activeElement === firstEl) { e.preventDefault(); lastEl.focus(); }
    else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); firstEl.focus(); }
  }

  const mobileLayout = mobile === "bottom"
    ? "inset-x-0 bottom-0 max-h-[92dvh] rounded-t-[16px]"
    : "inset-0";

  return (
    <div className={`fixed inset-0 ${zClass}`}>
      <motion.div
        className="absolute inset-0 bg-text-primary/50 backdrop-blur-[2px]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: reduce ? 0 : 0.15 }}
        onClick={() => { if (!locked) onClose(); }}
        aria-hidden="true"
      />
      <div className="absolute inset-0 pointer-events-none sm:flex sm:items-center sm:justify-center sm:p-24">
        <motion.div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={ariaLabel ? undefined : titleId}
          aria-label={ariaLabel}
          tabIndex={-1}
          onKeyDown={onKeyDown}
          initial={reduce ? false : { opacity: 0, y: 16, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className={`pointer-events-auto absolute ${mobileLayout} sm:static sm:inset-auto sm:w-full ${widthClass} sm:max-h-[88vh] sm:rounded-card flex flex-col bg-surface shadow-2xl sm:border sm:border-border overflow-hidden outline-none ${panelClassName}`}
        >
          <div className="flex items-center gap-12 px-16 sm:px-20 py-12 sm:py-14 border-b border-border shrink-0 pt-[max(12px,env(safe-area-inset-top))] sm:pt-14">
            {icon && (
              <div className="w-[36px] h-[36px] rounded-full bg-brand-light text-brand flex items-center justify-center shrink-0">
                {icon}
              </div>
            )}
            <div className="flex-1 min-w-0">
              <h2 id={titleId} className="text-[15px] font-semibold text-text-primary leading-tight truncate">{title}</h2>
              {subtitle && <div className="text-[12px] text-text-secondary truncate mt-2">{subtitle}</div>}
            </div>
            {headerActions}
            <button type="button" onClick={onClose} disabled={locked} aria-label="Tancar" title="Tancar (Esc)" className={btn.icon}>
              <X size={17} />
            </button>
          </div>
          <div className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${bodyClassName}`}>{children}</div>
          {footer && (
            <div className="px-16 sm:px-20 py-12 border-t border-border bg-background/60 shrink-0 pb-[max(12px,env(safe-area-inset-bottom))] sm:pb-12">
              {footer}
            </div>
          )}
        </motion.div>
      </div>
    </div>
  );
}

// ─── Kbd ─────────────────────────────────────────────────────────────────────

export function Kbd({ children, dark = false }: { children: ReactNode; dark?: boolean }) {
  return (
    <kbd
      className={`inline-flex items-center justify-center min-w-[20px] h-[20px] px-5 rounded-[5px] text-[10px] font-mono font-medium border ${
        dark ? "bg-white/10 border-white/20 text-white/80" : "bg-surface border-border text-text-secondary shadow-[0_1px_0_#E8EDF3]"
      }`}
    >
      {children}
    </kbd>
  );
}
