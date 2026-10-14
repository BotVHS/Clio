"use client";

/**
 * Dia D (Clio) — peces d'interfície compartides: pills d'estat, barres de progrés
 * accessibles, panells, estats buit/error/càrrega, diàlegs amb focus atrapat i camps de
 * formulari amb etiqueta associada. Sistema visual de Clio (tailwind.config.ts, 1 unitat = 1 px).
 */

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Circle,
  CircleDot,
  CloudOff,
  Lock,
  RefreshCw,
  Siren,
  X,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { BARRA_TO, CLASSES_TO, type To } from "./etiquetes";
import { missatgeError } from "./api";

// ─────────────────────────────────────────────────────────────────────────────
// Pills, etiquetes i barres
// ─────────────────────────────────────────────────────────────────────────────

const ICONA_TO: Record<To, LucideIcon> = {
  ok: CheckCircle2,
  avis: AlertTriangle,
  error: AlertOctagon,
  curs: CircleDot,
  neutre: Circle,
  local: CloudOff,
  critic: Siren,
  marca: CircleDot,
};

export function StatusPill({
  to,
  children,
  icona,
  senseIcona,
  petita,
  title,
}: {
  to: To;
  children: React.ReactNode;
  icona?: LucideIcon;
  senseIcona?: boolean;
  petita?: boolean;
  title?: string;
}) {
  const Icona = icona ?? ICONA_TO[to];
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-4 rounded-pill border font-semibold whitespace-nowrap ${petita ? "px-6 py-[1px] text-[11px]" : "px-8 py-[3px] text-[12px]"} ${CLASSES_TO[to]}`}
    >
      {!senseIcona && <Icona size={petita ? 11 : 12} aria-hidden="true" className="shrink-0" />}
      {children}
    </span>
  );
}

export function Etiqueta({ children, className = "", as: Tag = "p", id }: { children: React.ReactNode; className?: string; as?: "p" | "h2" | "h3" | "span"; id?: string }) {
  return (
    <Tag id={id} className={`text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary ${className}`}>
      {children}
    </Tag>
  );
}

export function BarraProgres({
  valor,
  max = 100,
  to = "marca",
  etiqueta,
  alcada = "h-[8px]",
  className = "",
  textValor,
}: {
  valor: number;
  max?: number;
  to?: To;
  /** Nom accessible (obligatori: què mesura) */
  etiqueta: string;
  alcada?: string;
  className?: string;
  /** Text alternatiu de la xifra (aria-valuetext) */
  textValor?: string;
}) {
  const p = max > 0 ? Math.max(0, Math.min(100, (valor / max) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={etiqueta}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(valor)}
      aria-valuetext={textValor}
      className={`w-full ${alcada} rounded-pill bg-border overflow-hidden ${className}`}
    >
      <div className={`h-full rounded-pill ${BARRA_TO[to]} transition-all duration-300 motion-reduce:transition-none`} style={{ width: `${p}%` }} />
    </div>
  );
}

/** Barra apilada (p. ex. cobertes / assignades / sense interventor). */
export function BarraSegmentada({
  segments,
  total,
  etiqueta,
  textValor,
  alcada = "h-[8px]",
}: {
  segments: { valor: number; to: To; nom: string }[];
  total: number;
  etiqueta: string;
  textValor: string;
  alcada?: string;
}) {
  const primer = segments[0]?.valor ?? 0;
  return (
    <div
      role="progressbar"
      aria-label={etiqueta}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={primer}
      aria-valuetext={textValor}
      className={`w-full ${alcada} rounded-pill bg-border overflow-hidden flex`}
    >
      {segments.map((s) =>
        s.valor > 0 && total > 0 ? (
          <div key={s.nom} title={s.nom} className={`h-full ${BARRA_TO[s.to]} transition-all duration-300 motion-reduce:transition-none`} style={{ width: `${(s.valor / total) * 100}%` }} />
        ) : null
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Estructura: capçaleres i panells
// ─────────────────────────────────────────────────────────────────────────────

export function CapcaleraPagina({ titol, descripcio, accions, icona: Icona }: { titol: string; descripcio?: React.ReactNode; accions?: React.ReactNode; icona?: LucideIcon }) {
  return (
    <div className="flex flex-col gap-12 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h2 className="flex items-center gap-8 text-[18px] font-bold tracking-tight text-text-primary">
          {Icona && <Icona size={18} className="text-brand shrink-0" aria-hidden="true" />}
          {titol}
        </h2>
        {descripcio && <p className="mt-4 text-[13px] text-text-secondary leading-relaxed max-w-[720px]">{descripcio}</p>}
      </div>
      {accions && <div className="flex flex-wrap items-center gap-8 shrink-0">{accions}</div>}
    </div>
  );
}

export function Panell({
  titol,
  icona: Icona,
  accions,
  children,
  className = "",
  peu,
  id,
  sub,
  padding = "p-16",
}: {
  titol?: React.ReactNode;
  icona?: LucideIcon;
  accions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  peu?: React.ReactNode;
  id?: string;
  sub?: React.ReactNode;
  padding?: string;
}) {
  const hid = useId();
  return (
    <section aria-labelledby={titol ? hid : undefined} id={id} className={`bg-surface border border-border rounded-card shadow-card min-w-0 ${className}`}>
      {titol && (
        <header className="flex items-start justify-between gap-8 px-16 pt-14 pb-10 border-b border-border">
          <div className="min-w-0">
            <h3 id={hid} className="flex items-center gap-6 text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary">
              {Icona && <Icona size={13} className="text-text-tertiary shrink-0" aria-hidden="true" />}
              {titol}
            </h3>
            {sub && <div className="mt-2 text-[12px] text-text-secondary">{sub}</div>}
          </div>
          {accions && <div className="flex items-center gap-6 shrink-0">{accions}</div>}
        </header>
      )}
      <div className={padding}>{children}</div>
      {peu && <footer className="px-16 py-10 border-t border-border">{peu}</footer>}
    </section>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Estats: buit, error, càrrega, sense permís, avisos
// ─────────────────────────────────────────────────────────────────────────────

export function EstatBuit({ icona: Icona = Circle, titol, text, accio, compacte }: { icona?: LucideIcon; titol: string; text?: React.ReactNode; accio?: React.ReactNode; compacte?: boolean }) {
  return (
    <div className={`flex flex-col items-center text-center ${compacte ? "py-20 px-12" : "py-40 px-16"}`}>
      <div className="w-[44px] h-[44px] rounded-pill bg-background flex items-center justify-center mb-10">
        <Icona size={20} className="text-text-tertiary" aria-hidden="true" />
      </div>
      <p className="text-[14px] font-semibold text-text-primary">{titol}</p>
      {text && <p className="mt-4 text-[13px] text-text-secondary max-w-[440px] leading-relaxed">{text}</p>}
      {accio && <div className="mt-14 flex flex-wrap items-center justify-center gap-8">{accio}</div>}
    </div>
  );
}

export function EstatError({ error, onRetry, compacte, titol = "No s'ha pogut carregar" }: { error: unknown; onRetry?: () => void; compacte?: boolean; titol?: string }) {
  return (
    <div role="alert" className={`rounded-card border border-red-200 bg-red-50 text-red-700 ${compacte ? "px-12 py-10" : "px-16 py-16"} flex flex-col gap-8 sm:flex-row sm:items-center sm:justify-between`}>
      <div className="flex items-start gap-8 min-w-0">
        <AlertOctagon size={16} className="shrink-0 mt-[1px]" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-[13px] font-semibold">{titol}</p>
          <p className="text-[12px] leading-relaxed">{missatgeError(error)}</p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center justify-center gap-6 h-[32px] px-12 rounded-small border border-red-200 bg-surface text-[12px] font-semibold text-red-700 hover:bg-red-100 shrink-0"
        >
          <RefreshCw size={13} aria-hidden="true" /> Torna-ho a provar
        </button>
      )}
    </div>
  );
}

export function EsqueletLlista({ files = 5, alcada = "h-[56px]", etiqueta = "Carregant…" }: { files?: number; alcada?: string; etiqueta?: string }) {
  return (
    <div className="space-y-8" aria-busy="true" aria-live="polite">
      <span className="sr-only">{etiqueta}</span>
      {Array.from({ length: files }).map((_, i) => (
        <Skeleton key={i} className={`w-full ${alcada} motion-reduce:animate-none`} />
      ))}
    </div>
  );
}

export function SensePermis({ text = "No tens permís per veure aquesta secció del Dia D. Demana-ho a un administrador." }: { text?: string }) {
  return (
    <div className="max-w-[520px] mx-auto mt-24 rounded-card border border-border bg-surface shadow-card px-24 py-28 text-center">
      <div className="w-[48px] h-[48px] mx-auto rounded-card bg-background flex items-center justify-center">
        <Lock size={20} className="text-text-secondary" aria-hidden="true" />
      </div>
      <p className="mt-12 text-[15px] font-semibold text-text-primary">Sense permís</p>
      <p className="mt-4 text-[13px] text-text-secondary leading-relaxed">{text}</p>
    </div>
  );
}

export function Avis({ to, icona, children, accio, role }: { to: To; icona?: LucideIcon; children: React.ReactNode; accio?: React.ReactNode; role?: "alert" | "status" }) {
  const Icona = icona ?? ICONA_TO[to];
  return (
    <div role={role} className={`flex flex-col gap-8 sm:flex-row sm:items-center sm:justify-between rounded-card border px-12 py-10 text-[13px] ${CLASSES_TO[to]}`}>
      <div className="flex items-start gap-8 min-w-0">
        <Icona size={15} className="shrink-0 mt-[2px]" aria-hidden="true" />
        <div className="min-w-0 leading-relaxed">{children}</div>
      </div>
      {accio && <div className="flex items-center gap-6 shrink-0">{accio}</div>}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Botons d'icona i segmentats
// ─────────────────────────────────────────────────────────────────────────────

export function BotoIcona({
  etiqueta,
  onClick,
  children,
  perill,
  disabled,
  mida = "w-[32px] h-[32px]",
  pressed,
}: {
  etiqueta: string;
  onClick?: () => void;
  children: React.ReactNode;
  perill?: boolean;
  disabled?: boolean;
  mida?: string;
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={etiqueta}
      title={etiqueta}
      aria-pressed={pressed}
      className={`inline-flex items-center justify-center ${mida} rounded-small border transition-colors disabled:opacity-40 disabled:pointer-events-none shrink-0 ${
        perill
          ? "border-red-200 bg-surface text-red-700 hover:bg-red-50"
          : pressed
            ? "border-brand bg-brand-light text-brand"
            : "border-border bg-surface text-text-secondary hover:text-text-primary hover:border-text-tertiary"
      }`}
    >
      {children}
    </button>
  );
}

export function Segmentat<T extends string>({
  opcions,
  valor,
  onChange,
  etiqueta,
  mida = "md",
}: {
  opcions: { valor: T; text: React.ReactNode; comptador?: number | null }[];
  valor: T;
  onChange: (v: T) => void;
  etiqueta: string;
  mida?: "sm" | "md";
}) {
  return (
    <div role="group" aria-label={etiqueta} className="inline-flex flex-wrap items-center gap-2 p-2 rounded-small bg-background border border-border max-w-full">
      {opcions.map((o) => {
        const actiu = o.valor === valor;
        return (
          <button
            key={o.valor}
            type="button"
            aria-pressed={actiu}
            onClick={() => onChange(o.valor)}
            className={`inline-flex items-center gap-6 rounded-[6px] font-medium whitespace-nowrap transition-colors ${mida === "sm" ? "h-[28px] px-8 text-[12px]" : "h-[32px] px-12 text-[13px]"} ${
              actiu ? "bg-surface text-text-primary shadow-card font-semibold" : "text-text-secondary hover:text-text-primary"
            }`}
          >
            {o.text}
            {o.comptador != null && (
              <span className={`tabular-nums text-[11px] px-6 rounded-pill ${actiu ? "bg-brand-light text-brand" : "bg-surface text-text-secondary"}`}>{o.comptador}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Camps de formulari
// ─────────────────────────────────────────────────────────────────────────────

const CLASSE_CONTROL =
  "w-full h-[36px] px-10 bg-surface border border-border rounded-small text-[13px] text-text-primary placeholder:text-text-tertiary outline-none transition-colors focus:border-brand focus:ring-2 focus:ring-brand/15 disabled:bg-background disabled:text-text-secondary aria-[invalid=true]:border-red-400";

export function Camp({ etiqueta, ajuda, error, children, id, obligatori }: { etiqueta: string; ajuda?: React.ReactNode; error?: string | null; children: (props: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean; className: string }) => React.ReactNode; id?: string; obligatori?: boolean }) {
  const autoId = useId();
  const cid = id ?? autoId;
  const ajudaId = ajuda ? `${cid}-ajuda` : undefined;
  const errorId = error ? `${cid}-error` : undefined;
  const desc = [ajudaId, errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex flex-col gap-4 min-w-0">
      <label htmlFor={cid} className="block text-[12px] font-semibold text-text-primary">
        {etiqueta}
        {obligatori && <span className="text-red-700" aria-hidden="true"> *</span>}
      </label>
      {children({ id: cid, "aria-describedby": desc, "aria-invalid": error ? true : undefined, className: CLASSE_CONTROL })}
      {ajuda && !error && (
        <p id={ajudaId} className="text-[11px] text-text-secondary leading-relaxed">
          {ajuda}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-[12px] font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

export const classeControl = CLASSE_CONTROL;

/**
 * Normalitza una hora escrita a mà a "HH:MM" (24 h): "9" → "09:00", "930" → "09:30",
 * "9.30" → "09:30", "20:5" → "20:05". Retorna null si no és una hora vàlida.
 */
export function normalitzaHora(text: string): string | null {
  const t = text.trim().replace(/[.,h]/gi, ":");
  let h: number, m: number;
  const amb = /^(\d{1,2}):(\d{1,2})$/.exec(t);
  if (amb) {
    h = +amb[1];
    m = +amb[2];
  } else if (/^\d{1,4}$/.test(t)) {
    if (t.length <= 2) {
      h = +t;
      m = 0;
    } else {
      h = +t.slice(0, t.length - 2);
      m = +t.slice(-2);
    }
  } else return null;
  if (h > 23 || m > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Hora en format de 24 h independent de l'idioma del navegador. L'`<input type="time">` natiu
 * mostra «08:00 PM» si el navegador és en anglès; aquí sempre és «20:00».
 */
export function InputHora({
  value,
  onChange,
  disabled,
  className = CLASSE_CONTROL,
  ...props
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  className?: string;
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}) {
  return (
    <input
      {...props}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      placeholder="hh:mm"
      maxLength={5}
      pattern="([01][0-9]|2[0-3]):[0-5][0-9]"
      title="Hora en format de 24 hores (hh:mm)"
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/[^0-9:.,h]/gi, ""))}
      onBlur={(e) => {
        const n = normalitzaHora(e.target.value);
        if (n && n !== e.target.value) onChange(n);
      }}
      className={`${className} tabular-nums`}
    />
  );
}

/**
 * Data i hora (valor "YYYY-MM-DDTHH:MM", com un datetime-local) amb l'hora sempre en 24 h.
 * Sense hora, s'agafa les 00:00.
 */
export function InputDataHora({
  value,
  onChange,
  etiquetaHora,
  ...props
}: {
  value: string;
  onChange: (v: string) => void;
  etiquetaHora: string;
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  className?: string;
}) {
  const [data, setData] = useState(value.slice(0, 10));
  const [hora, setHora] = useState(value.slice(11, 16));
  const emet = (d: string, h: string) => {
    const hn = h ? normalitzaHora(h) : "00:00";
    onChange(/^\d{4}-\d{2}-\d{2}$/.test(d) && hn ? `${d}T${hn}` : "");
  };
  return (
    <div className="flex gap-6">
      <input
        {...props}
        type="date"
        value={data}
        onChange={(e) => {
          setData(e.target.value);
          emet(e.target.value, hora);
        }}
        className={`${CLASSE_CONTROL} min-w-0 flex-1`}
      />
      <InputHora
        aria-label={etiquetaHora}
        aria-invalid={props["aria-invalid"]}
        value={hora}
        onChange={(h) => {
          setHora(h);
          emet(data, h);
        }}
        className={`${CLASSE_CONTROL} w-[76px] shrink-0`}
      />
    </div>
  );
}

export function Interruptor({ actiu, onChange, etiqueta, descripcio, disabled }: { actiu: boolean; onChange: (v: boolean) => void; etiqueta: string; descripcio?: React.ReactNode; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-12">
      <div className="min-w-0">
        <p id={`${id}-l`} className="text-[13px] font-semibold text-text-primary">
          {etiqueta}
        </p>
        {descripcio && (
          <p id={`${id}-d`} className="mt-2 text-[12px] text-text-secondary leading-relaxed">
            {descripcio}
          </p>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={actiu}
        aria-labelledby={`${id}-l`}
        aria-describedby={descripcio ? `${id}-d` : undefined}
        disabled={disabled}
        onClick={() => onChange(!actiu)}
        className={`relative inline-flex h-[24px] w-[42px] shrink-0 items-center rounded-pill border transition-colors disabled:opacity-50 ${actiu ? "bg-brand border-brand" : "bg-border border-border"}`}
      >
        <span className={`inline-block h-[18px] w-[18px] rounded-pill bg-white shadow-card transition-transform motion-reduce:transition-none ${actiu ? "translate-x-[20px]" : "translate-x-[2px]"}`} />
      </button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Diàlegs
// ─────────────────────────────────────────────────────────────────────────────

const FOCUSABLES = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function useFocusAtrapat(ref: React.RefObject<HTMLElement>, actiu: boolean, onEsc: () => void) {
  const escRef = useRef(onEsc);
  escRef.current = onEsc;
  useEffect(() => {
    if (!actiu) return;
    const previ = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => {
      const el = ref.current;
      const primer = el?.querySelector<HTMLElement>("[data-autofocus]") ?? el?.querySelector<HTMLElement>(FOCUSABLES);
      (primer ?? el)?.focus();
    }, 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        escRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const el = ref.current;
      if (!el) return;
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLES)).filter((n) => n.offsetParent !== null);
      if (!items.length) return;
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
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      previ?.focus?.();
    };
  }, [actiu, ref]);
}

export function Dialeg({
  obert,
  onTanca,
  titol,
  descripcio,
  children,
  peu,
  amplada = "max-w-[520px]",
  tancable = true,
}: {
  obert: boolean;
  onTanca: () => void;
  titol: string;
  descripcio?: React.ReactNode;
  children?: React.ReactNode;
  peu?: React.ReactNode;
  amplada?: string;
  /** Si és fals, ni Esc ni el fons el tanquen (p. ex. secrets mostrats una sola vegada) */
  tancable?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const tid = useId();
  const did = useId();
  const [muntat, setMuntat] = useState(false);
  useEffect(() => setMuntat(true), []);
  useFocusAtrapat(ref, obert, () => {
    if (tancable) onTanca();
  });
  if (!obert || !muntat) return null;
  return createPortal(
    <div className="fixed inset-0 z-[300] flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-text-primary/40" aria-hidden="true" onClick={tancable ? onTanca : undefined} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={tid}
        aria-describedby={descripcio ? did : undefined}
        tabIndex={-1}
        className={`relative w-full ${amplada} max-h-[92dvh] flex flex-col bg-surface rounded-t-card sm:rounded-card shadow-card-md border border-border outline-none`}
      >
        <div className="flex items-start justify-between gap-12 px-20 pt-18 pb-12 border-b border-border">
          <div className="min-w-0">
            <h2 id={tid} className="text-[16px] font-bold text-text-primary">
              {titol}
            </h2>
            {descripcio && (
              <div id={did} className="mt-4 text-[13px] text-text-secondary leading-relaxed">
                {descripcio}
              </div>
            )}
          </div>
          {tancable && (
            <BotoIcona etiqueta="Tanca" onClick={onTanca}>
              <X size={16} aria-hidden="true" />
            </BotoIcona>
          )}
        </div>
        {children && <div className="px-20 py-16 overflow-y-auto">{children}</div>}
        {peu && <div className="px-20 py-12 border-t border-border flex flex-col-reverse gap-8 sm:flex-row sm:justify-end pb-[calc(12px+env(safe-area-inset-bottom))] sm:pb-12">{peu}</div>}
      </div>
    </div>,
    document.body
  );
}

/** Confirmació d'accions destructives o irreversibles (opcionalment amb motiu obligatori). */
export function ConfirmDialeg({
  obert,
  onTanca,
  titol,
  text,
  textConfirma,
  perill,
  motiu,
  ocupat,
  onConfirma,
  children,
}: {
  obert: boolean;
  onTanca: () => void;
  titol: string;
  text?: React.ReactNode;
  textConfirma: string;
  perill?: boolean;
  /** Demana un motiu: { etiqueta, obligatori, placeholder } */
  motiu?: { etiqueta: string; obligatori?: boolean; placeholder?: string; inicial?: string };
  ocupat?: boolean;
  onConfirma: (motiu: string) => void;
  children?: React.ReactNode;
}) {
  const [valor, setValor] = useState(motiu?.inicial ?? "");
  useEffect(() => {
    if (obert) setValor(motiu?.inicial ?? "");
  }, [obert, motiu?.inicial]);
  const falta = !!motiu?.obligatori && !valor.trim();
  return (
    <Dialeg
      obert={obert}
      onTanca={onTanca}
      titol={titol}
      descripcio={text}
      peu={
        <>
          <Button variant="secondary" onClick={onTanca} disabled={ocupat}>
            Cancel·la
          </Button>
          <Button
            variant={perill ? "danger" : "primary"}
            loading={ocupat}
            disabled={falta}
            onClick={() => onConfirma(valor.trim())}
            className={perill ? "!bg-red-600 !text-white !border-red-600 hover:!bg-red-700" : ""}
          >
            {textConfirma}
          </Button>
        </>
      }
    >
      {children || motiu ? (
        <>
          {children}
          {motiu && (
            <Camp etiqueta={motiu.etiqueta} obligatori={motiu.obligatori}>
              {(p) => <textarea {...p} data-autofocus rows={3} value={valor} onChange={(e) => setValor(e.target.value)} placeholder={motiu.placeholder} className={`${p.className} h-auto py-8 resize-y`} />}
            </Camp>
          )}
        </>
      ) : null}
    </Dialeg>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Hooks
// ─────────────────────────────────────────────────────────────────────────────

/** Rellotge per als temps relatius (actualitza cada `ms`). */
export function useAra(ms = 30_000): number {
  const [ara, setAra] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setAra(Date.now()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return ara;
}

/** Retorna true durant `ms` cada vegada que canvia `valor` (ressalt de deltes en directe). */
export function useRessalt(valor: unknown, ms = 1500): boolean {
  const [actiu, setActiu] = useState(false);
  const previ = useRef(valor);
  useEffect(() => {
    if (previ.current === valor) return;
    previ.current = valor;
    setActiu(true);
    const t = window.setTimeout(() => setActiu(false), ms);
    return () => window.clearTimeout(t);
  }, [valor, ms]);
  return actiu;
}

/** Copia al porta-retalls amb estat "Copiat" durant 2 s. */
export function useCopia(): [string | null, (clau: string, text: string) => Promise<void>] {
  const [copiat, setCopiat] = useState<string | null>(null);
  const copia = useCallback(async (clau: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const t = document.createElement("textarea");
      t.value = text;
      document.body.appendChild(t);
      t.select();
      document.execCommand("copy");
      t.remove();
    }
    setCopiat(clau);
    window.setTimeout(() => setCopiat((c) => (c === clau ? null : c)), 2000);
  }, []);
  return [copiat, copia];
}
