"use client";

/**
 * Capes del mòdul Parlament: panell lateral (drawer) accessible, diàleg de
 * confirmació i indicador de passos per a diàlegs de diversos passos.
 * El diàleg modal genèric és `Modal` (tauler/ui), reexportat des de l'índex.
 */

import { useEffect, useId, useRef } from "react";
import { Check, X } from "lucide-react";
import { ActionButton, BodyPortal, IconButton, Modal } from "../tauler/ui";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Atrapa el focus dins de `ref` mentre `active`: l'envia al primer element en
 * obrir, el fa circular amb Tab i el retorna a l'element anterior en tancar.
 */
export function useFocusTrap(ref: React.RefObject<HTMLElement>, active: boolean) {
  useEffect(() => {
    if (!active) return;
    const previ = document.activeElement as HTMLElement | null;
    // El contingut pot arribar un instant després (portal): es llegeix la ref en el moment
    const t = window.setTimeout(() => {
      const el = ref.current;
      const first = el?.querySelector<HTMLElement>("[data-autofocus]") ?? el?.querySelector<HTMLElement>(FOCUSABLE);
      (first ?? el)?.focus();
    }, 50);
    const onKey = (e: KeyboardEvent) => {
      const el = ref.current;
      if (e.key !== "Tab" || !el) return;
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((n) => n.offsetParent !== null);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      previ?.focus?.();
    };
  }, [active, ref]);
}

/**
 * Panell lateral (a mòbil, a pantalla completa): role="dialog", Escape per
 * tancar, focus atrapat, bloqueig del scroll del fons i animació d'entrada
 * que respecta prefers-reduced-motion.
 */
export function Drawer({
  open,
  onClose,
  label,
  header,
  children,
  footer,
  width = 480,
}: {
  open: boolean;
  onClose: () => void;
  /** Nom accessible del panell */
  label: string;
  /** Capçalera (es dibuixa enganxosa, amb el botó de tancar a la dreta) */
  header?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, open);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <BodyPortal>
      <div className="fixed inset-0 z-[150] bg-slate-900/30 animate-[fade-in_150ms_ease-out] motion-reduce:animate-none" onMouseDown={onClose} aria-hidden />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        style={{ maxWidth: width }}
        className="fixed inset-y-0 right-0 z-[151] w-full flex flex-col bg-surface shadow-2xl border-l border-border outline-none animate-[drawer-in_200ms_cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:animate-none"
      >
        <style>{`@keyframes drawer-in{from{transform:translateX(24px);opacity:.4}to{transform:none;opacity:1}}@keyframes fade-in{from{opacity:0}to{opacity:1}}`}</style>
        <div className="relative shrink-0 border-b border-border">
          {header}
          <IconButton label="Tancar" onClick={onClose} className="absolute top-12 right-12" size={32}>
            <X size={16} />
          </IconButton>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain">{children}</div>
        {footer && <div className="shrink-0 flex flex-wrap items-center justify-end gap-8 px-20 py-12 border-t border-border bg-background/60">{footer}</div>}
      </div>
    </BodyPortal>
  );
}

/** Diàleg de confirmació per a accions destructives o importants. */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  children,
  confirmLabel,
  confirmIcon,
  tone = "danger",
  loading,
  disabled,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  children: React.ReactNode;
  confirmLabel: string;
  confirmIcon?: React.ReactNode;
  tone?: "danger" | "primary";
  loading?: boolean;
  disabled?: boolean;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} width={460}>
      <div className="space-y-16">
        <div className="text-[13px] text-text-secondary leading-relaxed">{children}</div>
        <div className="flex flex-wrap justify-end gap-8">
          <ActionButton variant="ghost" onClick={onClose}>Cancel·lar</ActionButton>
          <ActionButton variant={tone === "danger" ? "danger" : "primary"} loading={loading} disabled={disabled} onClick={onConfirm}>
            {confirmIcon}
            {confirmLabel}
          </ActionButton>
        </div>
      </div>
    </Modal>
  );
}

/** Indicador de passos (1 Fitxer → 2 Previsualització → 3 Confirmació). */
export function Stepper({ steps, current, className = "" }: { steps: string[]; current: number; className?: string }) {
  const id = useId();
  return (
    <ol className={`flex items-center gap-6 ${className}`} aria-label="Passos">
      {steps.map((s, i) => {
        const done = i < current;
        const on = i === current;
        return (
          <li key={`${id}-${s}`} className="flex items-center gap-6 min-w-0" aria-current={on ? "step" : undefined}>
            <span
              className={`w-[22px] h-[22px] rounded-full flex items-center justify-center text-[11px] font-semibold shrink-0 tabular-nums transition-colors motion-reduce:transition-none ${
                done ? "bg-emerald-600 text-white" : on ? "bg-brand text-white" : "bg-surface border border-border text-text-tertiary"
              }`}
              aria-hidden
            >
              {done ? <Check size={12} strokeWidth={3} /> : i + 1}
            </span>
            <span className={`text-[12px] truncate ${on ? "font-semibold text-text-primary" : done ? "text-text-secondary" : "text-text-tertiary"} ${on ? "" : "hidden sm:inline"}`}>
              {s}
              {done && <span className="sr-only"> (fet)</span>}
            </span>
            {i < steps.length - 1 && <span className={`w-[24px] sm:w-[36px] h-px shrink-0 ${done ? "bg-emerald-300" : "bg-border"}`} aria-hidden />}
          </li>
        );
      })}
    </ol>
  );
}
