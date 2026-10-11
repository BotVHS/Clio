"use client";

/**
 * Controls del mode estudi fosc: interruptor, lliscador, camp numèric
 * arrossegable, control segmentat, selector de color, seccions de panell.
 */

import { useId, useRef } from "react";
import { ESTUDI } from "../estudi";

export function Seccio({ titol, dreta, children, className = "" }: { titol?: string; dreta?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`border-t border-slate-800 first:border-t-0 px-16 py-14 space-y-10 ${className}`}>
      {(titol || dreta) && (
        <div className="flex items-center gap-8 min-h-[20px]">
          {titol && <h3 className={`flex-1 ${ESTUDI.seccio}`}>{titol}</h3>}
          {dreta}
        </div>
      )}
      {children}
    </section>
  );
}

export function Camp({ label, hint, children, className = "" }: { label: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className={ESTUDI.etiqueta}>{label}</span>
      {children}
      {hint && <span className="block mt-4 text-[11px] text-slate-400 leading-snug">{hint}</span>}
    </label>
  );
}

export function Interruptor({ on, onChange, label, disabled, gran = false }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; gran?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative shrink-0 rounded-full transition-colors disabled:opacity-40 ${ESTUDI.focus} ${gran ? "w-[44px] h-[26px]" : "w-[32px] h-[18px]"} ${on ? "bg-sky-500" : "bg-slate-700"}`}
    >
      <span
        className={`absolute top-1/2 -translate-y-1/2 rounded-full bg-white shadow transition-all motion-reduce:transition-none ${gran ? "w-[20px] h-[20px]" : "w-[14px] h-[14px]"} ${
          on ? (gran ? "left-[21px]" : "left-[16px]") : "left-[2px]"
        }`}
      />
    </button>
  );
}

/** Fila «Etiqueta ........ [interruptor]» */
export function FilaInterruptor({ label, hint, on, onChange, disabled }: { label: string; hint?: string; on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="flex items-center gap-10 min-h-[32px]">
      <div className="flex-1 min-w-0">
        <p className="text-[13px] text-slate-100">{label}</p>
        {hint && <p className="text-[11px] text-slate-400 leading-snug">{hint}</p>}
      </div>
      <Interruptor on={on} onChange={onChange} label={label} disabled={disabled} />
    </div>
  );
}

export function Lliscador({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  onCommit,
  format = (v) => String(v),
  disabled,
  marca,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  /** En deixar anar (tanca l'agrupació de l'historial) */
  onCommit?: () => void;
  format?: (v: number) => string;
  disabled?: boolean;
  /** Valor marcat a la pista (p. ex. 0 dB) */
  marca?: number;
}) {
  const id = useId();
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-8 mb-4">
        <label htmlFor={id} className="text-[11px] font-semibold text-slate-400">
          {label}
        </label>
        <span className="w-[56px] text-right tabular-nums text-[12px] text-slate-200">{format(value)}</span>
      </div>
      <div className="relative h-[24px] flex items-center">
        <div className="absolute inset-x-0 h-[4px] rounded-full bg-slate-700" />
        <div className="absolute left-0 h-[4px] rounded-full bg-sky-400" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
        {marca != null && <div className="absolute w-px h-[10px] bg-slate-400" style={{ left: `${((marca - min) / (max - min)) * 100}%` }} aria-hidden />}
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          onPointerUp={onCommit}
          onKeyUp={onCommit}
          aria-valuetext={format(value)}
          className="relative w-full h-[24px] appearance-none bg-transparent cursor-pointer disabled:opacity-40 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-[14px] [&::-webkit-slider-thumb]:h-[14px] [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow [&::-moz-range-thumb]:w-[14px] [&::-moz-range-thumb]:h-[14px] [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-0 [&::-moz-range-track]:bg-transparent focus-visible:outline-none focus-visible:[&::-webkit-slider-thumb]:ring-2 focus-visible:[&::-webkit-slider-thumb]:ring-sky-400"
        />
      </div>
    </div>
  );
}

/**
 * Camp numèric amb arrossegament (scrubbable): arrossegar l'etiqueta
 * horitzontalment canvia el valor; ↑/↓ ±pas, Maj ×10. Sempre editable.
 */
export function CampNumeric({
  label,
  value,
  onChange,
  onCommit,
  pas = 0.1,
  min = -Infinity,
  max = Infinity,
  format,
  parse,
  hint,
  pxPerPas = 4,
  disabled,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  onCommit?: () => void;
  pas?: number;
  min?: number;
  max?: number;
  format: (v: number) => string;
  parse: (s: string) => number | null;
  hint?: React.ReactNode;
  pxPerPas?: number;
  disabled?: boolean;
}) {
  const id = useId();
  const drag = useRef<{ x: number; v: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const cl = (v: number) => Math.min(max, Math.max(min, v));
  return (
    <div className="min-w-0">
      <label
        htmlFor={id}
        className={`block text-[11px] font-semibold text-slate-400 mb-5 select-none ${disabled ? "" : "cursor-ew-resize touch-none"}`}
        onPointerDown={(e) => {
          if (disabled) return;
          drag.current = { x: e.clientX, v: value };
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const d = Math.round((e.clientX - drag.current.x) / pxPerPas) * pas * (e.shiftKey ? 10 : 1);
          onChange(cl(drag.current.v + d));
        }}
        onPointerUp={() => {
          if (drag.current) onCommit?.();
          drag.current = null;
        }}
      >
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        key={format(value)}
        defaultValue={format(value)}
        disabled={disabled}
        inputMode="decimal"
        onBlur={(e) => {
          const v = parse(e.target.value);
          if (v != null && Number.isFinite(v)) {
            onChange(cl(v));
            onCommit?.();
          } else e.target.value = format(value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            onChange(cl(value + (e.key === "ArrowUp" ? 1 : -1) * pas * (e.shiftKey ? 10 : 1)));
          }
        }}
        onKeyUp={(e) => (e.key === "ArrowUp" || e.key === "ArrowDown") && onCommit?.()}
        className={`${ESTUDI.camp} tabular-nums`}
      />
      {hint && <span className="block mt-4 text-[11px] text-slate-400">{hint}</span>}
    </div>
  );
}

export function Segmentat<T extends string | number>({
  opcions,
  value,
  onChange,
  label,
  gran = false,
  className = "",
}: {
  opcions: Array<{ id: T; label: React.ReactNode; title?: string; icon?: React.ReactNode }>;
  value: T;
  onChange: (v: T) => void;
  label: string;
  gran?: boolean;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={`flex gap-2 p-2 rounded-small bg-slate-800 border border-slate-700 ${className}`}>
      {opcions.map((o) => {
        const on = o.id === value;
        return (
          <button
            key={String(o.id)}
            type="button"
            role="radio"
            aria-checked={on}
            title={o.title}
            onClick={() => onChange(o.id)}
            className={`flex-1 min-w-0 inline-flex items-center justify-center gap-5 rounded-[6px] text-[12px] font-semibold whitespace-nowrap transition-colors ${ESTUDI.focus} ${
              gran ? "h-[40px] px-8" : "h-[28px] px-6"
            } ${on ? "bg-slate-950 text-white ring-1 ring-white/10" : "text-slate-400 hover:text-white"}`}
          >
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

const PALETA = ["#FFFFFF", "#000000", "#FACC15", "#F97316", "#EF4444", "#22C55E", "#0EA5E9", "#0F4C81", "#A855F7"];

export function SelectorColor({ label, value, onChange, extra = [] }: { label: string; value: string; onChange: (v: string) => void; extra?: string[] }) {
  const id = useId();
  const colors = Array.from(new Set([...extra, ...PALETA]));
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={ESTUDI.etiqueta}>
        {label}
      </label>
      <div className="flex flex-wrap items-center gap-6">
        {colors.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onChange(c)}
            aria-label={`${label}: ${c}`}
            aria-pressed={c.toLowerCase() === value.toLowerCase()}
            className={`w-[24px] h-[24px] rounded-full ring-1 ring-inset ring-white/20 ${ESTUDI.focus} ${c.toLowerCase() === value.toLowerCase() ? "outline outline-2 outline-sky-400 outline-offset-2" : ""}`}
            style={{ background: c }}
          />
        ))}
        <span className="relative inline-flex">
          <input
            id={id}
            type="color"
            value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#ffffff"}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
            className="w-[32px] h-[24px] rounded-[6px] bg-slate-800 border border-slate-700 cursor-pointer p-0"
            title="Un altre color"
          />
        </span>
      </div>
    </div>
  );
}

export function BotoPetit({ children, className = "", actiu, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { actiu?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex items-center justify-center gap-4 h-[30px] px-8 rounded-small text-[12px] font-medium tabular-nums transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${ESTUDI.focus} ${
        actiu ? "bg-sky-500/15 text-sky-200 ring-1 ring-inset ring-sky-400/40" : "bg-slate-800 text-slate-200 hover:bg-slate-700"
      } ${className}`}
    >
      {children}
    </button>
  );
}

export function Avis({ to = "avis", children, accio }: { to?: "avis" | "error" | "exit" | "curs"; children: React.ReactNode; accio?: React.ReactNode }) {
  const cls = { avis: ESTUDI.avis, error: ESTUDI.error, exit: ESTUDI.exit, curs: ESTUDI.curs }[to];
  return (
    <div className={`flex flex-wrap items-center gap-x-8 gap-y-4 rounded-small px-10 py-8 text-[12px] leading-snug ${cls}`}>
      <div className="flex-1 min-w-[160px]">{children}</div>
      {accio}
    </div>
  );
}

/** Parseja «1:23,4», «83,4», «1:02:03.5» a segons. */
export function parseTemps(s: string): number | null {
  const t = s.trim().replace(",", ".").replace("−", "-");
  if (!t) return null;
  const neg = t.startsWith("-");
  const parts = t.replace(/^-/, "").split(":").map(Number);
  if (parts.some((x) => !Number.isFinite(x))) return null;
  const v = parts.reduce((acc, x) => acc * 60 + x, 0);
  return neg ? -v : v;
}
