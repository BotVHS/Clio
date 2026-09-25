"use client";

import { isValidElement, useState, type ReactNode } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import { ACCENTS } from "@/lib/organigrama/types";

export const INPUT =
  "h-[32px] w-full rounded-small border border-border bg-surface px-10 text-[13px] text-text-primary outline-none focus:border-brand focus:ring-2 focus:ring-brand/15 disabled:opacity-60";
export const TEXTAREA =
  "w-full rounded-small border border-border bg-surface px-10 py-8 min-h-[64px] text-[13px] text-text-primary outline-none focus:border-brand focus:ring-2 focus:ring-brand/15 resize-y";
export const BTN_PRIMARY =
  "inline-flex items-center justify-center gap-6 h-[32px] px-14 rounded-small bg-brand text-white text-[13px] font-medium hover:bg-brand-hover disabled:opacity-50 transition-colors";
export const BTN_SECONDARY =
  "inline-flex items-center justify-center gap-6 h-[32px] px-12 rounded-small border border-border bg-surface text-text-primary text-[13px] font-medium hover:bg-background disabled:opacity-50 transition-colors";
export const ICON_BTN =
  "inline-flex items-center justify-center w-[32px] h-[32px] rounded-small text-text-secondary hover:text-text-primary hover:bg-background disabled:opacity-40 disabled:pointer-events-none transition-colors";
export const MENU_ITEM =
  "w-full flex items-center gap-10 px-12 h-[32px] text-[13px] text-text-primary hover:bg-background text-left disabled:opacity-40 disabled:pointer-events-none";

export function Section({ title, children, defaultOpen = true }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-t border-border first:border-t-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between px-16 pt-14 pb-8"
        aria-expanded={open}
      >
        <span className="text-section-label uppercase text-text-tertiary">{title}</span>
        <ChevronDown size={14} className={`text-text-tertiary transition-transform ${open ? "" : "-rotate-90"}`} />
      </button>
      {open && <div className="px-16 pb-16 space-y-10">{children}</div>}
    </div>
  );
}

export function Field({
  label,
  children,
  inline,
  group,
}: {
  label: string;
  children: ReactNode;
  inline?: boolean;
  /** El contingut és un grup de botons (no un camp): no es fa servir <label> */
  group?: boolean;
}) {
  // Un <label> associa el text al primer control que conté: si és un grup de
  // botons (segmentat, colors…) s'usa un grup amb aria-label.
  const isGroup =
    group || (isValidElement(children) && (children.type === Segmented || children.type === Swatches || children.type === Slider));
  const Wrapper = isGroup ? "div" : "label";
  const groupProps = isGroup ? { role: "group", "aria-label": label } : {};
  if (inline) {
    return (
      <Wrapper className="flex items-center gap-8" {...groupProps}>
        <span className="text-[12px] text-text-secondary w-[88px] shrink-0">{label}</span>
        <div className="flex-1 min-w-0">{children}</div>
      </Wrapper>
    );
  }
  return (
    <Wrapper className="block" {...groupProps}>
      <span className="block text-[12px] text-text-secondary mb-4">{label}</span>
      {children}
    </Wrapper>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = "md",
}: {
  value: T | undefined;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange: (v: T) => void;
  size?: "sm" | "md";
}) {
  return (
    <div className="p-2 rounded-small bg-background flex gap-2" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={`flex-1 min-w-0 flex items-center justify-center gap-4 ${size === "sm" ? "h-[26px] text-[11px]" : "h-[28px] text-[12px]"} rounded-[6px] font-medium truncate px-4 transition-colors ${
            value === o.value ? "bg-surface text-text-primary shadow-card" : "text-text-secondary hover:text-text-primary"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex items-center justify-between gap-8 cursor-pointer select-none">
      <span className="text-[12px] text-text-secondary">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative w-[32px] h-[18px] rounded-pill transition-colors shrink-0 ${checked ? "bg-brand" : "bg-[#D1D9E2]"}`}
      >
        <span
          className={`absolute top-2 left-2 w-[14px] h-[14px] rounded-full bg-white shadow-card transition-transform duration-150 ${checked ? "translate-x-[14px]" : ""}`}
        />
      </button>
    </label>
  );
}

export function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  label,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  label: string;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="flex items-center gap-8">
      <input
        type="range"
        className="org-range flex-1"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        style={{ ["--val" as string]: `${pct}%` }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v)));
        }}
        className="w-[52px] h-[28px] rounded-small border border-border text-[12px] tabular-nums text-center outline-none focus:border-brand"
      />
    </div>
  );
}

export function Swatches({
  value,
  onChange,
  allowNone,
}: {
  value: string | undefined;
  onChange: (v: string | undefined) => void;
  allowNone?: boolean;
}) {
  const custom = value && !ACCENTS.some((a) => a.id === value) ? value : "";
  return (
    <div className="grid grid-cols-6 gap-6">
      {allowNone && (
        <button
          type="button"
          onClick={() => onChange(undefined)}
          title="Per defecte del tema"
          aria-label="Color per defecte del tema"
          className={`relative w-[28px] h-[28px] rounded-full bg-surface ring-1 ring-inset ring-black/15 hover:scale-110 transition-transform overflow-hidden ${
            !value ? "ring-2 ring-offset-2 ring-brand" : ""
          }`}
        >
          <span className="absolute left-1/2 top-[-2px] h-[34px] w-[1.5px] bg-red-400 rotate-45" />
        </button>
      )}
      {ACCENTS.map((a) => (
        <button
          key={a.id}
          type="button"
          onClick={() => onChange(a.id)}
          title={a.nom}
          aria-label={a.nom}
          className={`w-[28px] h-[28px] rounded-full ring-1 ring-inset ring-black/10 hover:scale-110 transition-transform flex items-center justify-center ${
            value === a.id ? "ring-2 ring-offset-2 ring-offset-surface" : ""
          }`}
          style={{ background: a.base, ...(value === a.id ? { ["--tw-ring-color" as string]: a.base } : {}) }}
        >
          {value === a.id && <Check size={14} className="text-white" />}
        </button>
      ))}
      <label
        title="Color personalitzat"
        className={`relative w-[28px] h-[28px] rounded-full cursor-pointer hover:scale-110 transition-transform ${custom ? "ring-2 ring-offset-2 ring-brand" : ""}`}
        style={{ background: custom || "conic-gradient(#ef4444, #f59e0b, #22c55e, #06b6d4, #6366f1, #d946ef, #ef4444)" }}
      >
        <input
          type="color"
          className="absolute inset-0 opacity-0 cursor-pointer"
          value={custom || "#0f4c81"}
          onChange={(e) => onChange(e.target.value)}
          aria-label="Color personalitzat"
        />
      </label>
    </div>
  );
}

export function Menu({
  children,
  onClose,
  className = "",
  style,
}: {
  children: ReactNode;
  onClose: () => void;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <>
      <div className="fixed inset-0 z-[70]" onClick={onClose} onContextMenu={(e) => { e.preventDefault(); onClose(); }} />
      <div
        role="menu"
        className={`z-[71] min-w-[200px] py-6 rounded-small bg-surface border border-border shadow-card-hover ${className}`}
        style={style}
      >
        {children}
      </div>
    </>
  );
}

export function MenuItem({
  icon,
  label,
  shortcut,
  onClick,
  danger,
  disabled,
  active,
}: {
  icon?: ReactNode;
  label: string;
  shortcut?: string;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={`${MENU_ITEM} ${danger ? "text-red-600 hover:bg-red-50" : ""} ${active ? "text-brand font-medium" : ""}`}
    >
      <span className="w-[16px] flex justify-center shrink-0">{icon ?? (active ? <Check size={14} /> : null)}</span>
      <span className="flex-1 truncate">{label}</span>
      {shortcut && <kbd className="text-[11px] text-text-tertiary font-sans">{shortcut}</kbd>}
    </button>
  );
}

export function MenuSeparator() {
  return <div className="my-4 h-1 bg-border" />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className="px-12 pt-6 pb-4 text-[10px] font-semibold uppercase tracking-[1px] text-text-tertiary">{children}</div>;
}

export function Modal({
  title,
  onClose,
  children,
  footer,
  width = 560,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}) {
  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-16 bg-[#0D1B2A]/40 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-h-[calc(100vh-32px)] flex flex-col rounded-card bg-surface shadow-card-hover"
        style={{ maxWidth: width }}
      >
        <div className="px-20 py-14 border-b border-border flex items-center justify-between shrink-0">
          <h2 className="text-[16px] font-semibold text-text-primary">{title}</h2>
          <button type="button" onClick={onClose} className={ICON_BTN} aria-label="Tancar">
            <X size={16} />
          </button>
        </div>
        <div className="p-20 overflow-y-auto">{children}</div>
        {footer && <div className="px-20 py-12 border-t border-border flex justify-end gap-8 shrink-0">{footer}</div>}
      </div>
    </div>
  );
}
