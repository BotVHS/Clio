"use client";

/**
 * Kit d'UI compartit pels editors ofimàtics del Drive (Word, Excel, PowerPoint):
 * cinta d'opcions amb pestanyes, grups, botons, desplegables en portal, selector
 * de color, combos editables, barra d'estat i control de zoom.
 *
 * Els botons fan preventDefault al mousedown per defecte (`keepFocus`), perquè
 * clicar una eina no tregui el focus ni la selecció de l'editor (TipTap, cel·la
 * activa, quadre de text…).
 */

import {
  createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState,
  type CSSProperties, type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronUp, Check, Minus, Plus } from "lucide-react";

const useLayoutEffectIso = typeof window !== "undefined" ? useLayoutEffect : useEffect;

// ─── Cinta d'opcions ─────────────────────────────────────────────────────────

export interface RibbonTab {
  id: string;
  label: string;
  content: ReactNode;
  /** Pestanya contextual (p.ex. «Taula» quan el cursor és dins una taula) */
  contextual?: boolean;
}

interface RibbonProps {
  tabs: RibbonTab[];
  /** Contingut a l'esquerra de les pestanyes (p.ex. menú «Fitxer») */
  leading?: ReactNode;
  /** Contingut a la dreta de les pestanyes (estat de desat, botó Desar…) */
  trailing?: ReactNode;
  /** Pestanya controlada (opcional) */
  active?: string;
  onActiveChange?: (id: string) => void;
  /** Color d'accent de l'aplicació (Word blau, Excel verd, PowerPoint taronja) */
  accent?: string;
  /** Clau de localStorage per recordar si la cinta està plegada */
  storageKey?: string;
}

export function Ribbon({ tabs, leading, trailing, active, onActiveChange, accent = "#0f4c81", storageKey }: RibbonProps) {
  const [inner, setInner] = useState(tabs[0]?.id ?? "");
  const current = active ?? inner;
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    if (!storageKey) return;
    try { setCollapsed(localStorage.getItem(storageKey) === "1"); } catch { /* sense storage */ }
  }, [storageKey]);
  const toggleCollapsed = () => {
    setCollapsed((c) => {
      const n = !c;
      if (storageKey) { try { localStorage.setItem(storageKey, n ? "1" : "0"); } catch { /* sense storage */ } }
      return n;
    });
  };
  const select = (id: string) => {
    if (collapsed) toggleCollapsed();
    setInner(id);
    onActiveChange?.(id);
  };
  // Si la pestanya activa desapareix (contextual), torna a la primera
  useEffect(() => {
    if (tabs.length && !tabs.some((t) => t.id === current)) select(tabs[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabs.map((t) => t.id).join("|")]);

  const tab = tabs.find((t) => t.id === current) ?? tabs[0];
  return (
    <div className="shrink-0 bg-surface border-b border-border select-none" style={{ ["--office-accent" as string]: accent } as CSSProperties}>
      <div className="flex items-center gap-2 px-6 sm:px-10 h-[38px] border-b border-border/70">
        {leading}
        <div role="tablist" aria-label="Cinta d'opcions" className="flex items-center gap-2 min-w-0 overflow-x-auto hide-scrollbar [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {tabs.map((t) => {
            const on = t.id === tab?.id && !collapsed;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={on}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => (t.id === tab?.id && !collapsed ? toggleCollapsed() : select(t.id))}
                className={`relative h-[30px] px-10 sm:px-12 rounded-small text-[12.5px] font-medium whitespace-nowrap transition-colors ${
                  on ? "text-[color:var(--office-accent)] bg-background" : t.contextual ? "text-[color:var(--office-accent)] hover:bg-background" : "text-text-secondary hover:text-text-primary hover:bg-background"
                }`}
              >
                {t.label}
                {on && <span className="absolute left-8 right-8 -bottom-[5px] h-[2px] rounded-full bg-[color:var(--office-accent)]" />}
              </button>
            );
          })}
        </div>
        <div className="flex-1" />
        {trailing}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={toggleCollapsed}
          title={collapsed ? "Mostrar la cinta" : "Plegar la cinta"}
          aria-label={collapsed ? "Mostrar la cinta" : "Plegar la cinta"}
          className="hidden sm:inline-flex items-center justify-center w-[28px] h-[28px] rounded-small text-text-tertiary hover:text-text-primary hover:bg-background"
        >
          {collapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
        </button>
      </div>
      {!collapsed && tab && (
        <div
          role="tabpanel"
          aria-label={tab.label}
          className="flex items-stretch gap-0 px-4 sm:px-8 min-h-[64px] overflow-x-auto overflow-y-hidden [scrollbar-width:thin]"
        >
          {tab.content}
        </div>
      )}
    </div>
  );
}

/** Grup d'eines amb etiqueta a sota (com a Office). */
export function RGroup({ label, children, className = "" }: { label?: string; children: ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col justify-between shrink-0 px-6 py-4 border-r border-border/80 last:border-r-0 ${className}`} role="group" aria-label={label}>
      <div className="flex items-center gap-2 flex-1">{children}</div>
      {label && <div className="hidden sm:block text-center text-[10px] text-text-tertiary leading-none pt-3 pb-1 whitespace-nowrap">{label}</div>}
    </div>
  );
}

/** Columna de botons petits dins un grup (2–3 files). */
export function RStack({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`flex flex-col gap-1 justify-center ${className}`}>{children}</div>;
}

export function RRow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`flex items-center gap-1 ${className}`}>{children}</div>;
}

export function RSep() {
  return <div className="w-px self-stretch my-6 bg-border shrink-0 mx-2" aria-hidden="true" />;
}

interface RBtnProps {
  onClick?: () => void;
  title: string;
  icon?: ReactNode;
  /** Text visible (en botons grans va a sota de la icona) */
  label?: string;
  active?: boolean;
  disabled?: boolean;
  /** Botó gran (icona a dalt + etiqueta), com els de la cinta d'Office */
  large?: boolean;
  /** No treure el focus de l'editor (per defecte true) */
  keepFocus?: boolean;
  className?: string;
  /** Drecera mostrada al tooltip */
  shortcut?: string;
}

export function RBtn({ onClick, title, icon, label, active, disabled, large, keepFocus = true, className = "", shortcut }: RBtnProps) {
  const tip = shortcut ? `${title} (${shortcut})` : title;
  return (
    <button
      type="button"
      title={tip}
      aria-label={label ? undefined : tip}
      aria-pressed={active === undefined ? undefined : active}
      disabled={disabled}
      onMouseDown={keepFocus ? (e) => e.preventDefault() : undefined}
      onClick={onClick}
      className={[
        "inline-flex items-center justify-center shrink-0 rounded-[6px] transition-colors duration-100 select-none",
        "disabled:opacity-35 disabled:pointer-events-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--office-accent,#0f4c81)]",
        large
          ? "flex-col gap-3 min-w-[52px] h-[54px] px-6 text-[11px] leading-tight"
          : label ? "gap-5 h-[28px] px-7 text-[12px]" : "w-[28px] h-[28px]",
        active
          ? "bg-[color:var(--office-accent,#0f4c81)]/10 text-[color:var(--office-accent,#0f4c81)] ring-1 ring-inset ring-[color:var(--office-accent,#0f4c81)]/25"
          : "text-text-primary/80 hover:bg-background hover:text-text-primary",
        className,
      ].join(" ")}
    >
      {icon}
      {label && <span className={large ? "whitespace-nowrap" : "whitespace-nowrap"}>{label}</span>}
    </button>
  );
}

// ─── Desplegable (popover en portal) ─────────────────────────────────────────

const PopoverCloseCtx = createContext<() => void>(() => {});
/** Tanca el desplegable que conté el component (per a ítems personalitzats). */
export function usePopoverClose() { return useContext(PopoverCloseCtx); }

interface RDropdownProps {
  /** Contingut del botó (icona i/o text). Si no s'indica, només la fletxa. */
  trigger: ReactNode;
  title: string;
  children: ReactNode | ((close: () => void) => ReactNode);
  disabled?: boolean;
  large?: boolean;
  active?: boolean;
  /** Amplada del panell */
  width?: number;
  /** Mostrar la fletxa ▾ al costat */
  caret?: boolean;
  keepFocus?: boolean;
  className?: string;
  align?: "start" | "end";
}

export function RDropdown({
  trigger, title, children, disabled, large, active, width, caret = true, keepFocus = true, className = "", align = "start",
}: RDropdownProps) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button
        ref={btnRef}
        type="button"
        title={title}
        aria-label={title}
        aria-haspopup="true"
        aria-expanded={open}
        disabled={disabled}
        onMouseDown={keepFocus ? (e) => e.preventDefault() : undefined}
        onClick={() => setOpen((o) => !o)}
        className={[
          "inline-flex items-center justify-center shrink-0 rounded-[6px] transition-colors select-none disabled:opacity-35 disabled:pointer-events-none",
          large ? "flex-col gap-3 min-w-[52px] h-[54px] px-6 text-[11px] leading-tight" : "gap-3 h-[28px] px-5 text-[12px]",
          active || open ? "bg-[color:var(--office-accent,#0f4c81)]/10 text-[color:var(--office-accent,#0f4c81)]" : "text-text-primary/80 hover:bg-background hover:text-text-primary",
          className,
        ].join(" ")}
      >
        {large ? (
          <>
            {trigger}
            {caret && <ChevronDown size={11} className="opacity-60 -mt-2" />}
          </>
        ) : (
          <>
            {trigger}
            {caret && <ChevronDown size={11} className="opacity-60" />}
          </>
        )}
      </button>
      {open && (
        <Popover anchor={btnRef.current} onClose={close} width={width} align={align}>
          <PopoverCloseCtx.Provider value={close}>
            {typeof children === "function" ? children(close) : children}
          </PopoverCloseCtx.Provider>
        </Popover>
      )}
    </>
  );
}

/** Panell flotant posicionat sota (o sobre) un element, tancable amb Esc o clic fora. */
export function Popover({
  anchor, onClose, children, width, align = "start", point,
}: {
  anchor: HTMLElement | null;
  onClose: () => void;
  children: ReactNode;
  width?: number;
  align?: "start" | "end";
  /** Posició absoluta en lloc d'un ancoratge (menú contextual) */
  point?: { x: number; y: number };
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useLayoutEffectIso(() => {
    const place = () => {
      const el = ref.current;
      if (!el) return;
      const pw = el.offsetWidth, ph = el.offsetHeight;
      const vw = window.innerWidth, vh = window.innerHeight;
      let top: number, left: number;
      if (point) {
        top = point.y; left = point.x;
      } else if (anchor) {
        const r = anchor.getBoundingClientRect();
        top = r.bottom + 4;
        left = align === "end" ? r.right - pw : r.left;
        if (top + ph > vh - 8 && r.top - ph - 4 > 8) top = r.top - ph - 4;
      } else { top = 80; left = 80; }
      if (point && top + ph > vh - 8) top = Math.max(8, top - ph);
      left = Math.max(8, Math.min(left, vw - pw - 8));
      top = Math.max(8, Math.min(top, vh - ph - 8));
      setPos({ top, left });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [anchor, mounted, point?.x, point?.y]);

  useEffect(() => {
    const onDown = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchor?.contains(t)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    document.addEventListener("mousedown", onDown, true);
    document.addEventListener("touchstart", onDown, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown, true);
      document.removeEventListener("touchstart", onDown, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [anchor, onClose]);

  if (!mounted) return null;
  return createPortal(
    <div
      ref={ref}
      role="dialog"
      className="fixed z-[500] bg-surface border border-border rounded-[10px] shadow-[0_12px_32px_-8px_rgba(13,27,42,0.25)] py-4 max-h-[min(70vh,560px)] overflow-y-auto overscroll-contain text-text-primary"
      style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, width, visibility: pos ? "visible" : "hidden" }}
    >
      {children}
    </div>,
    document.body,
  );
}

/** Ítem de menú dins un RDropdown / Popover. */
export function MenuItem({
  onSelect, icon, label, hint, shortcut, checked, disabled, danger, keepOpen,
}: {
  onSelect?: () => void;
  icon?: ReactNode;
  label: ReactNode;
  hint?: string;
  shortcut?: string;
  checked?: boolean;
  disabled?: boolean;
  danger?: boolean;
  /** No tancar el menú en triar-lo */
  keepOpen?: boolean;
}) {
  const close = usePopoverClose();
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => { onSelect?.(); if (!keepOpen) close(); }}
      className={`w-full flex items-center gap-8 px-10 py-6 text-left text-[12.5px] disabled:opacity-40 disabled:pointer-events-none ${
        danger ? "text-red-600 hover:bg-red-50" : "hover:bg-background"
      }`}
    >
      <span className="w-[16px] flex items-center justify-center shrink-0 text-text-secondary">
        {checked ? <Check size={14} className="text-[color:var(--office-accent,#0f4c81)]" /> : icon}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block truncate">{label}</span>
        {hint && <span className="block text-[11px] text-text-tertiary truncate">{hint}</span>}
      </span>
      {shortcut && <span className="text-[11px] text-text-tertiary shrink-0 pl-8">{shortcut}</span>}
    </button>
  );
}

export function MenuSep() {
  return <div className="h-px bg-border my-4 mx-6" role="separator" />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className="px-10 pt-6 pb-3 text-[10.5px] font-semibold uppercase tracking-wide text-text-tertiary">{children}</div>;
}

// ─── Select i combo compactes ────────────────────────────────────────────────

export function RSelect<T extends string>({
  value, onChange, options, title, width = 120, disabled,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; style?: CSSProperties }[];
  title: string;
  width?: number;
  disabled?: boolean;
}) {
  return (
    <select
      title={title}
      aria-label={title}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as T)}
      className="h-[26px] px-6 pr-18 rounded-[6px] border border-border bg-surface text-[12px] text-text-primary outline-none hover:border-text-tertiary focus:border-[color:var(--office-accent,#0f4c81)] disabled:opacity-50"
      style={{ width }}
    >
      {options.map((o) => <option key={o.value} value={o.value} style={o.style}>{o.label}</option>)}
    </select>
  );
}

/**
 * Combo editable (input + llista de suggeriments): mides de lletra, tipus de lletra…
 * Aplica el valor en prémer Intro, en triar un suggeriment o en perdre el focus.
 */
export function RCombo({
  value, onCommit, options, title, width = 64, inputMode, renderOption, disabled,
}: {
  value: string;
  onCommit: (v: string) => void;
  options: string[];
  title: string;
  width?: number;
  inputMode?: "numeric" | "text" | "decimal";
  renderOption?: (o: string) => ReactNode;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  useEffect(() => setDraft(value), [value]);
  const commit = (v: string) => { setOpen(false); if (v.trim() && v !== value) onCommit(v.trim()); else setDraft(value); };
  return (
    <div ref={wrapRef} className="relative inline-flex items-center h-[26px] rounded-[6px] border border-border bg-surface hover:border-text-tertiary focus-within:border-[color:var(--office-accent,#0f4c81)]" style={{ width }}>
      <input
        title={title}
        aria-label={title}
        aria-controls={listId}
        value={draft}
        disabled={disabled}
        inputMode={inputMode}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); commit(draft); }
          if (e.key === "Escape") { setDraft(value); setOpen(false); }
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); }
        }}
        // En perdre el focus es descarta l'esborrany: quan s'executaria, la selecció de
        // l'editor ja podria ser una altra (s'aplicaria a un altre text o cel·la)
        onBlur={() => setTimeout(() => { if (!wrapRef.current?.contains(document.activeElement)) { setOpen(false); setDraft(value); } }, 120)}
        className="w-full min-w-0 h-full pl-6 bg-transparent text-[12px] outline-none text-text-primary"
      />
      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        aria-label={`Opcions: ${title}`}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((o) => !o)}
        className="h-full px-3 text-text-tertiary hover:text-text-primary"
      >
        <ChevronDown size={11} />
      </button>
      {open && (
        <Popover anchor={wrapRef.current} onClose={() => setOpen(false)} width={Math.max(width, renderOption ? 200 : width)}>
          <div id={listId} role="listbox">
            {options.map((o) => (
              <button
                key={o}
                type="button"
                role="option"
                aria-selected={o === value}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { setDraft(o); commit(o); }}
                className={`w-full text-left px-10 py-4 text-[12.5px] hover:bg-background ${o === value ? "text-[color:var(--office-accent,#0f4c81)] font-medium" : ""}`}
              >
                {renderOption ? renderOption(o) : o}
              </button>
            ))}
          </div>
        </Popover>
      )}
    </div>
  );
}

// ─── Selector de color ───────────────────────────────────────────────────────

/** Paleta tipus Office: fila de colors de tema + 5 tons de cadascun + estàndard. */
const THEME_BASE = ["#FFFFFF", "#000000", "#E7E6E6", "#44546A", "#4472C4", "#ED7D31", "#A5A5A5", "#FFC000", "#5B9BD5", "#70AD47"];
const STANDARD = ["#C00000", "#FF0000", "#FFC000", "#FFFF00", "#92D050", "#00B050", "#00B0F0", "#0070C0", "#002060", "#7030A0"];

function mix(hex: string, target: number, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(c + (target - c) * amount));
  return "#" + ch.map((c) => c.toString(16).padStart(2, "0")).join("").toUpperCase();
}

function themeShades(base: string): string[] {
  const dark = base === "#000000";
  const white = base === "#FFFFFF";
  if (white) return [mix(base, 0, 0.05), mix(base, 0, 0.15), mix(base, 0, 0.25), mix(base, 0, 0.35), mix(base, 0, 0.5)];
  if (dark) return [mix(base, 255, 0.5), mix(base, 255, 0.35), mix(base, 255, 0.25), mix(base, 255, 0.15), mix(base, 255, 0.05)];
  return [mix(base, 255, 0.8), mix(base, 255, 0.6), mix(base, 255, 0.4), mix(base, 0, 0.25), mix(base, 0, 0.5)];
}

const RECENT_KEY = "clio-office-recent-colors";

export function ColorPalette({
  value, onPick, noneLabel, onNone,
}: {
  value?: string | null;
  onPick: (hex: string) => void;
  /** Text de l'opció «sense color / automàtic» */
  noneLabel?: string;
  onNone?: () => void;
}) {
  const close = usePopoverClose();
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    try { setRecent(JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]").slice(0, 10)); } catch { /* sense storage */ }
  }, []);
  const pick = (hex: string) => {
    const h = hex.toUpperCase();
    try {
      const next = [h, ...recent.filter((c) => c !== h)].slice(0, 10);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch { /* sense storage */ }
    onPick(h);
    close();
  };
  const swatch = (c: string, key: string) => (
    <button
      key={key}
      type="button"
      title={c}
      aria-label={`Color ${c}`}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => pick(c)}
      className={`w-[18px] h-[18px] rounded-[3px] border hover:scale-110 transition-transform ${value?.toUpperCase() === c ? "ring-2 ring-offset-1 ring-[color:var(--office-accent,#0f4c81)]" : ""}`}
      style={{ background: c, borderColor: c === "#FFFFFF" ? "#d1d5db" : "rgba(0,0,0,0.08)" }}
    />
  );
  return (
    <div className="px-10 py-6 w-[236px]">
      {onNone && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => { onNone(); close(); }}
          className="w-full flex items-center gap-8 px-6 py-5 mb-6 rounded-[6px] text-[12px] hover:bg-background"
        >
          <span className="w-[18px] h-[18px] rounded-[3px] border border-border bg-[linear-gradient(135deg,transparent_45%,#ef4444_45%,#ef4444_55%,transparent_55%)]" />
          {noneLabel ?? "Sense color"}
        </button>
      )}
      <div className="text-[10.5px] font-semibold text-text-tertiary mb-4">Colors del tema</div>
      <div className="grid grid-cols-10 gap-[4px]">{THEME_BASE.map((c) => swatch(c, "t" + c))}</div>
      <div className="grid grid-cols-10 gap-[4px] mt-4">
        {[0, 1, 2, 3, 4].map((row) => THEME_BASE.map((c) => swatch(themeShades(c)[row], `s${row}${c}`)))}
      </div>
      <div className="text-[10.5px] font-semibold text-text-tertiary mt-8 mb-4">Colors estàndard</div>
      <div className="grid grid-cols-10 gap-[4px]">{STANDARD.map((c) => swatch(c, "e" + c))}</div>
      {recent.length > 0 && (
        <>
          <div className="text-[10.5px] font-semibold text-text-tertiary mt-8 mb-4">Recents</div>
          <div className="grid grid-cols-10 gap-[4px]">{recent.map((c) => swatch(c, "r" + c))}</div>
        </>
      )}
      <label className="mt-8 flex items-center gap-8 px-6 py-5 rounded-[6px] text-[12px] hover:bg-background cursor-pointer">
        <span className="relative w-[18px] h-[18px] rounded-[3px] border border-border bg-[conic-gradient(red,yellow,lime,aqua,blue,magenta,red)]">
          <input
            type="color"
            className="absolute inset-0 opacity-0 cursor-pointer"
            defaultValue={value && /^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"}
            onChange={(e) => onPick(e.target.value.toUpperCase())}
            onBlur={(e) => pick(e.target.value)}
          />
        </span>
        Més colors…
      </label>
    </div>
  );
}

/** Botó de color amb barra del color actual a sota de la icona + desplegable de paleta. */
export function ColorButton({
  icon, title, value, onPick, noneLabel, onNone, large,
}: {
  icon: ReactNode;
  title: string;
  value?: string | null;
  onPick: (hex: string) => void;
  noneLabel?: string;
  onNone?: () => void;
  large?: boolean;
}) {
  return (
    <RDropdown
      title={title}
      large={large}
      trigger={
        <span className="flex flex-col items-center leading-none">
          {icon}
          <span className="block w-[16px] h-[3px] rounded-[1px] mt-[2px]" style={{ background: value || "transparent", outline: value ? undefined : "1px dashed #cbd5e1" }} />
        </span>
      }
    >
      <ColorPalette value={value} onPick={onPick} noneLabel={noneLabel} onNone={onNone} />
    </RDropdown>
  );
}

// ─── Barra d'estat i zoom ────────────────────────────────────────────────────

export function StatusBar({ children, right }: { children?: ReactNode; right?: ReactNode }) {
  return (
    <div className="shrink-0 flex items-center gap-12 h-[28px] px-10 sm:px-14 border-t border-border bg-surface text-[11.5px] text-text-secondary select-none overflow-hidden">
      <div className="flex items-center gap-12 min-w-0 overflow-hidden whitespace-nowrap">{children}</div>
      <div className="flex-1" />
      <div className="flex items-center gap-8 shrink-0">{right}</div>
    </div>
  );
}

export const ZOOM_STEPS = [25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400];

export function ZoomControl({ value, onChange, min = 25, max = 400 }: { value: number; onChange: (z: number) => void; min?: number; max?: number }) {
  const step = (dir: 1 | -1) => {
    const steps = ZOOM_STEPS.filter((z) => z >= min && z <= max);
    const next = dir > 0 ? steps.find((z) => z > value) : [...steps].reverse().find((z) => z < value);
    if (next) onChange(next);
  };
  return (
    <div className="flex items-center gap-4">
      <button type="button" onClick={() => step(-1)} className="w-[20px] h-[20px] inline-flex items-center justify-center rounded hover:bg-background" aria-label="Reduir zoom" title="Reduir zoom">
        <Minus size={12} />
      </button>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label="Zoom"
        className="hidden sm:block w-[90px] accent-[color:var(--office-accent,#0f4c81)]"
      />
      <button type="button" onClick={() => step(1)} className="w-[20px] h-[20px] inline-flex items-center justify-center rounded hover:bg-background" aria-label="Augmentar zoom" title="Augmentar zoom">
        <Plus size={12} />
      </button>
      <button type="button" onClick={() => onChange(100)} className="tabular-nums w-[42px] text-right hover:text-text-primary" title="Restablir zoom al 100%">
        {Math.round(value)}%
      </button>
    </div>
  );
}

// ─── Utilitats ───────────────────────────────────────────────────────────────

/** Descarrega un Blob al navegador amb un nom de fitxer. */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Nom del fitxer sense extensió. */
export function baseName(nom: string): string {
  const i = nom.lastIndexOf(".");
  return i > 0 ? nom.slice(0, i) : nom;
}

/** Llegeix un File com a data URI (imatges inserides als documents). */
export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

/** Tipus de lletra oferts pels tres editors (amb alternatives web). */
export const FONT_FAMILIES = [
  "Calibri", "Arial", "Helvetica", "Times New Roman", "Georgia", "Garamond", "Cambria", "Verdana",
  "Tahoma", "Trebuchet MS", "Segoe UI", "Roboto", "Open Sans", "Lato", "Montserrat", "Courier New",
  "Consolas", "Comic Sans MS", "Impact", "Palatino Linotype", "Book Antiqua", "Century Gothic",
];

export const FONT_SIZES = ["8", "9", "10", "10.5", "11", "12", "14", "16", "18", "20", "22", "24", "26", "28", "32", "36", "40", "48", "54", "60", "72", "96"];
