"use client";

/**
 * Atles (fitxes i gestió) — peces d'interfície compartides: panells, etiquetes, badges
 * d'estat (colors del catàleg), barres de progrés accessibles, estats de càrrega, buit i
 * error, diàlegs amb focus atrapat, camps de formulari i pestanyes.
 * Sistema visual de Clio (tailwind.config.ts: 1 unitat = 1 px).
 */

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertOctagon, AlertTriangle, Info, Lock, RefreshCw, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import type { AtlesSeveritat } from "@/lib/atles-contracte";
import { missatgeError, esSensePermis } from "./api";
import { SEVERITAT } from "./format";
import { PuntColor } from "@/components/atles/comu/insignies";

// ─── Text i estructura ─────────────────────────────────────────────────────────

// Etiqueta de secció: la comuna de l'Atles
export { Etiqueta } from "@/components/atles/comu/ui";

export function Panell({
  titol,
  icona: Icona,
  accions,
  sub,
  children,
  className = "",
  padding = "p-16",
  id,
}: {
  titol?: React.ReactNode;
  icona?: LucideIcon;
  accions?: React.ReactNode;
  sub?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  padding?: string;
  id?: string;
}) {
  const hid = useId();
  return (
    <section id={id} aria-labelledby={titol ? hid : undefined} className={`bg-surface border border-border rounded-card shadow-card min-w-0 ${className}`}>
      {titol && (
        <header className="flex flex-wrap items-start justify-between gap-8 px-16 pt-14 pb-10 border-b border-border">
          <div className="min-w-0">
            <h3 id={hid} className="flex items-center gap-6 text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary">
              {Icona && <Icona size={13} className="text-text-tertiary shrink-0" aria-hidden="true" />}
              {titol}
            </h3>
            {sub && <div className="mt-2 text-[12px] text-text-secondary">{sub}</div>}
          </div>
          {accions && <div className="flex flex-wrap items-center gap-6 shrink-0">{accions}</div>}
        </header>
      )}
      <div className={padding}>{children}</div>
    </section>
  );
}

export function CapcaleraPagina({ titol, descripcio, accions, icona: Icona, sobre }: { titol: React.ReactNode; descripcio?: React.ReactNode; accions?: React.ReactNode; icona?: LucideIcon; sobre?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-12 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        {sobre}
        <h1 className="flex items-center gap-8 text-[20px] sm:text-[22px] font-bold tracking-tight text-text-primary">
          {Icona && <Icona size={20} className="text-brand shrink-0" aria-hidden="true" />}
          {titol}
        </h1>
        {descripcio && <div className="mt-4 text-[13px] text-text-secondary leading-relaxed max-w-[760px]">{descripcio}</div>}
      </div>
      {accions && <div className="flex flex-wrap items-center gap-8 shrink-0">{accions}</div>}
    </div>
  );
}

/** Xifra destacada (KPI) amb etiqueta i nota. */
export function Xifra({ etiqueta, valor, nota, to = "neutre", icona: Icona }: { etiqueta: string; valor: React.ReactNode; nota?: React.ReactNode; to?: "neutre" | "ok" | "avis" | "error" | "marca"; icona?: LucideIcon }) {
  const color = { neutre: "text-text-primary", ok: "text-emerald-700", avis: "text-amber-800", error: "text-red-700", marca: "text-brand" }[to];
  return (
    <div className="bg-surface border border-border rounded-card shadow-card px-14 py-12 min-w-0">
      <p className="flex items-center gap-6 text-[11px] font-semibold text-text-secondary">
        {Icona && <Icona size={12} className="text-text-tertiary shrink-0" aria-hidden="true" />}
        <span className="truncate">{etiqueta}</span>
      </p>
      <p className={`mt-4 text-[22px] font-bold tabular-nums leading-tight ${color}`}>{valor}</p>
      {nota && <p className="mt-2 text-[11px] text-text-tertiary leading-snug">{nota}</p>}
    </div>
  );
}

// ─── Badges ────────────────────────────────────────────────────────────────────

/**
 * Badge d'un estat del catàleg (implantació, candidatura…): punt de color + text, igual
 * que les insígnies comunes del mapa i la taula (components/atles/comu/insignies).
 */
export function EstatBadge({ nom, color, petit, title, multilinia }: { nom: string; color?: string | null; petit?: boolean; title?: string; multilinia?: boolean }) {
  const punt = color && /^#[0-9a-f]{6}$/i.test(color) ? color : "#C5CED9";
  return (
    <span
      title={title ?? nom}
      className={`inline-flex min-w-0 max-w-full items-center gap-6 rounded-pill border border-border bg-surface font-semibold text-text-primary ${multilinia ? "rounded-small" : "whitespace-nowrap"} ${petit ? "px-6 py-[1px] text-[11px]" : "px-8 py-[3px] text-[12px]"}`}
    >
      <PuntColor color={punt} />
      <span className={multilinia ? "min-w-0 break-words" : "truncate"}>{nom}</span>
    </span>
  );
}

export type To = "ok" | "avis" | "error" | "curs" | "neutre" | "marca";

export const CLASSES_TO: Record<To, string> = {
  ok: "bg-emerald-50 text-emerald-800 border-emerald-200",
  avis: "bg-amber-50 text-amber-800 border-amber-200",
  error: "bg-red-50 text-red-800 border-red-200",
  curs: "bg-sky-50 text-sky-800 border-sky-200",
  neutre: "bg-background text-text-secondary border-border",
  marca: "bg-brand-light text-brand border-brand/20",
};

const BARRA_TO: Record<To, string> = {
  ok: "bg-emerald-600",
  avis: "bg-amber-500",
  error: "bg-red-600",
  curs: "bg-sky-600",
  neutre: "bg-text-tertiary",
  marca: "bg-brand",
};

export function Pill({ to = "neutre", children, icona: Icona, title }: { to?: To; children: React.ReactNode; icona?: LucideIcon; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center gap-4 rounded-pill border px-8 py-[2px] text-[11px] font-semibold whitespace-nowrap ${CLASSES_TO[to]}`}>
      {Icona && <Icona size={11} aria-hidden="true" className="shrink-0" />}
      {children}
    </span>
  );
}

export const TO_SEVERITAT: Record<AtlesSeveritat, To> = { CRITICA: "error", AVIS: "avis", INFO: "curs" };
export const ICONA_SEVERITAT: Record<AtlesSeveritat, LucideIcon> = { CRITICA: AlertOctagon, AVIS: AlertTriangle, INFO: Info };

export function SeveritatPill({ severitat }: { severitat: AtlesSeveritat }) {
  return (
    <Pill to={TO_SEVERITAT[severitat]} icona={ICONA_SEVERITAT[severitat]}>
      {SEVERITAT[severitat]}
    </Pill>
  );
}

// ─── Progrés ───────────────────────────────────────────────────────────────────

export function BarraProgres({
  valor,
  max = 100,
  to = "marca",
  etiqueta,
  textValor,
  alcada = "h-[8px]",
  className = "",
}: {
  valor: number;
  max?: number;
  to?: To;
  /** Nom accessible: què mesura */
  etiqueta: string;
  textValor?: string;
  alcada?: string;
  className?: string;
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

/** Barra amb etiqueta, xifra i percentatge (patró "141 / 300 · 47 %"). */
export function ProgresEtiquetat({ etiqueta, valor, max, to = "marca", nota, senseReferencia = "Encara no hi ha referència" }: { etiqueta: string; valor: number; max: number; to?: To; nota?: React.ReactNode; senseReferencia?: string }) {
  const p = max > 0 ? Math.round((valor / max) * 100) : 0;
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-8">
        <p className="text-[12px] font-medium text-text-primary truncate">{etiqueta}</p>
        {max > 0 ? (
          <p className="text-[12px] tabular-nums text-text-secondary shrink-0">
            <span className="font-semibold text-text-primary">{valor.toLocaleString("ca-ES")}</span> / {max.toLocaleString("ca-ES")} · {p} %
          </p>
        ) : (
          <p className="text-[12px] text-text-tertiary shrink-0">
            <span className="font-semibold text-text-primary tabular-nums">{valor.toLocaleString("ca-ES")}</span> · {senseReferencia}
          </p>
        )}
      </div>
      <BarraProgres valor={valor} max={max} to={to} etiqueta={etiqueta} textValor={`${valor} de ${max} (${p} %)`} className="mt-6" />
      {nota && <p className="mt-4 text-[11px] text-text-tertiary">{nota}</p>}
    </div>
  );
}

// ─── Estats de càrrega, buit, error ───────────────────────────────────────────

export function EsqueletPanell({ files = 3, className = "" }: { files?: number; className?: string }) {
  return (
    <div className={`bg-surface border border-border rounded-card shadow-card p-16 space-y-12 ${className}`} aria-hidden="true">
      <Skeleton className="w-[140px] h-[12px]" />
      {Array.from({ length: files }, (_, i) => (
        <Skeleton key={i} className={`h-[16px] ${i % 2 ? "w-3/4" : "w-full"}`} />
      ))}
    </div>
  );
}

export function Carregant({ text = "Carregant…", files = 3 }: { text?: string; files?: number }) {
  return (
    <div role="status" aria-live="polite" className="space-y-12">
      <span className="sr-only">{text}</span>
      <EsqueletPanell files={files} />
    </div>
  );
}

export function EstatBuit({ icona: Icona, titol, text, accio, compacte }: { icona?: LucideIcon; titol: string; text?: React.ReactNode; accio?: React.ReactNode; compacte?: boolean }) {
  return (
    <div className={`flex flex-col items-center text-center rounded-card border border-dashed border-border bg-background/60 ${compacte ? "px-16 py-16" : "px-20 py-28"}`}>
      {Icona && (
        <span className="mb-8 inline-flex h-[36px] w-[36px] items-center justify-center rounded-full bg-surface border border-border text-text-tertiary">
          <Icona size={16} aria-hidden="true" />
        </span>
      )}
      <p className="text-[13px] font-semibold text-text-primary">{titol}</p>
      {text && <div className="mt-4 text-[12px] text-text-secondary max-w-[460px] leading-relaxed">{text}</div>}
      {accio && <div className="mt-12 flex flex-wrap justify-center gap-8">{accio}</div>}
    </div>
  );
}

export function EstatError({ error, onReintenta, titol, compacte }: { error: unknown; onReintenta?: () => void; titol?: string; compacte?: boolean }) {
  if (esSensePermis(error)) return <SensePermis text={missatgeError(error)} />;
  return (
    <div role="alert" className={`rounded-card border border-red-200 bg-red-50 text-red-800 ${compacte ? "px-12 py-10" : "px-16 py-14"}`}>
      <div className="flex items-start gap-8">
        <AlertOctagon size={16} className="shrink-0 mt-1" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold">{titol ?? "No s'ha pogut carregar"}</p>
          <p className="text-[12px] mt-2">{missatgeError(error)}</p>
        </div>
        {onReintenta && (
          <Button variant="secondary" size="sm" onClick={onReintenta} className="shrink-0 min-h-[32px]">
            <RefreshCw size={12} aria-hidden="true" />
            Torna-ho a provar
          </Button>
        )}
      </div>
    </div>
  );
}

export function SensePermis({ text = "Cal permís per veure això." }: { text?: string }) {
  return (
    <div className="flex items-start gap-8 rounded-card border border-border bg-background px-14 py-12 text-[12px] text-text-secondary">
      <Lock size={14} className="shrink-0 mt-1 text-text-tertiary" aria-hidden="true" />
      <p>{text}</p>
    </div>
  );
}

export function Avis({ to = "avis", titol, children, accio, icona }: { to?: To; titol?: React.ReactNode; children?: React.ReactNode; accio?: React.ReactNode; icona?: LucideIcon }) {
  const Icona = icona ?? (to === "error" ? AlertOctagon : to === "avis" ? AlertTriangle : Info);
  return (
    <div className={`flex items-start gap-8 rounded-card border px-12 py-10 ${CLASSES_TO[to]}`}>
      <Icona size={14} className="shrink-0 mt-[2px]" aria-hidden="true" />
      <div className="min-w-0 flex-1 text-[12px] leading-relaxed">
        {titol && <p className="font-semibold">{titol}</p>}
        {children && <div className={titol ? "mt-2" : ""}>{children}</div>}
      </div>
      {accio && <div className="shrink-0">{accio}</div>}
    </div>
  );
}

// ─── Formularis ───────────────────────────────────────────────────────────────

const CLASSE_CAMP =
  "w-full min-h-[36px] px-10 py-7 bg-surface border border-border rounded-small text-[13px] text-text-primary placeholder:text-text-tertiary outline-none transition-colors focus:border-brand focus-visible:ring-2 focus-visible:ring-brand/20 disabled:opacity-60";

export function Camp({ etiqueta, ajuda, error, children, obligatori, className = "" }: { etiqueta: string; ajuda?: React.ReactNode; error?: string | null; children: (props: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean; className: string }) => React.ReactNode; obligatori?: boolean; className?: string }) {
  const id = useId();
  const aid = `${id}-ajuda`;
  const eid = `${id}-error`;
  const desc = [ajuda ? aid : null, error ? eid : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={`flex flex-col gap-4 min-w-0 ${className}`}>
      <label htmlFor={id} className="text-[12px] font-semibold text-text-primary">
        {etiqueta}
        {obligatori && <span className="text-red-700" aria-hidden="true"> *</span>}
      </label>
      {children({ id, "aria-describedby": desc, "aria-invalid": error ? true : undefined, className: `${CLASSE_CAMP} ${error ? "border-red-400" : ""}` })}
      {ajuda && !error && <p id={aid} className="text-[11px] text-text-tertiary leading-snug">{ajuda}</p>}
      {error && <p id={eid} className="text-[11px] text-red-700">{error}</p>}
    </div>
  );
}

export function Interruptor({ actiu, onChange, etiqueta, descripcio, disabled }: { actiu: boolean; onChange: (v: boolean) => void; etiqueta: string; descripcio?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={actiu}
      aria-label={descripcio ? undefined : etiqueta}
      disabled={disabled}
      onClick={() => onChange(!actiu)}
      className="inline-flex items-center gap-8 min-h-[32px] text-left disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-small"
    >
      <span className={`relative inline-flex h-[20px] w-[34px] shrink-0 rounded-pill transition-colors motion-reduce:transition-none ${actiu ? "bg-brand" : "bg-slate-300"}`} aria-hidden="true">
        <span className={`absolute top-[2px] h-[16px] w-[16px] rounded-full bg-white shadow transition-all motion-reduce:transition-none ${actiu ? "left-[16px]" : "left-[2px]"}`} />
      </span>
      {descripcio !== undefined ? (
        <span className="min-w-0">
          <span className="block text-[13px] text-text-primary">{etiqueta}</span>
          {descripcio && <span className="block text-[11px] text-text-tertiary">{descripcio}</span>}
        </span>
      ) : null}
    </button>
  );
}

/** Control segmentat (pestanyes internes). */
export function Segmentat<T extends string>({ opcions, valor, onChange, etiqueta }: { opcions: Array<{ id: T; label: string; compte?: number; icona?: LucideIcon }>; valor: T; onChange: (v: T) => void; etiqueta: string }) {
  return (
    <div role="tablist" aria-label={etiqueta} className="inline-flex max-w-full overflow-x-auto items-center gap-2 p-3 rounded-[10px] bg-slate-200/60 border border-border">
      {opcions.map(({ id, label, compte, icona: Icona }) => {
        const on = id === valor;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(id)}
            className={`inline-flex items-center gap-6 h-[32px] px-12 rounded-[7px] text-[12px] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
              on ? "bg-surface text-text-primary font-semibold shadow-card" : "font-medium text-text-secondary hover:text-text-primary hover:bg-white/60"
            }`}
          >
            {Icona && <Icona size={13} className={on ? "text-brand" : "text-text-tertiary"} aria-hidden="true" />}
            {label}
            {compte !== undefined && compte > 0 && <span className="ml-2 rounded-pill bg-background border border-border px-6 text-[10px] font-bold tabular-nums">{compte}</span>}
          </button>
        );
      })}
    </div>
  );
}

// ─── Diàlegs ──────────────────────────────────────────────────────────────────

/** Diàleg modal accessible (focus atrapat, Esc, retorn del focus). A mòbil, full inferior. */
export function Dialeg({
  obert,
  onTanca,
  titol,
  descripcio,
  children,
  peu,
  ample = "max-w-[520px]",
}: {
  obert: boolean;
  onTanca: () => void;
  titol: string;
  descripcio?: React.ReactNode;
  children?: React.ReactNode;
  peu?: React.ReactNode;
  ample?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const tid = useId();
  const did = useId();
  const [muntat, setMuntat] = useState(false);
  const anterior = useRef<HTMLElement | null>(null);
  useEffect(() => setMuntat(true), []);

  useEffect(() => {
    if (!obert) return;
    anterior.current = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => {
      const primer = ref.current?.querySelector<HTMLElement>("[data-autofocus], input:not([type=hidden]):not([disabled]), select, textarea, button:not([data-tanca])");
      (primer ?? ref.current)?.focus();
    }, 20);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      clearTimeout(t);
      document.body.style.overflow = prevOverflow;
      anterior.current?.focus?.();
    };
  }, [obert]);

  const onKey = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onTanca();
        return;
      }
      if (e.key !== "Tab" || !ref.current) return;
      const els = Array.from(ref.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter((x) => x.offsetParent !== null);
      if (!els.length) return;
      const i = els.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && (i <= 0)) {
        e.preventDefault();
        els[els.length - 1].focus();
      } else if (!e.shiftKey && i === els.length - 1) {
        e.preventDefault();
        els[0].focus();
      }
    },
    [onTanca]
  );

  if (!obert || !muntat) return null;
  return createPortal(
    <div className="fixed inset-0 z-[300] flex items-end sm:items-center justify-center sm:p-16" onKeyDown={onKey}>
      <div className="absolute inset-0 bg-slate-900/40" aria-hidden="true" onClick={onTanca} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={tid}
        aria-describedby={descripcio ? did : undefined}
        tabIndex={-1}
        className={`relative w-full ${ample} max-h-[92dvh] flex flex-col bg-surface border border-border shadow-card-hover rounded-t-[16px] sm:rounded-card outline-none`}
      >
        <header className="flex items-start justify-between gap-12 px-16 pt-14 pb-10 border-b border-border">
          <div className="min-w-0">
            <h2 id={tid} className="text-[15px] font-semibold text-text-primary">{titol}</h2>
            {descripcio && <div id={did} className="mt-2 text-[12px] text-text-secondary leading-relaxed">{descripcio}</div>}
          </div>
          <button type="button" data-tanca onClick={onTanca} aria-label="Tanca" className="shrink-0 inline-flex h-[32px] w-[32px] items-center justify-center rounded-small text-text-tertiary hover:text-text-primary hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
            <X size={16} aria-hidden="true" />
          </button>
        </header>
        {children != null && children !== false && <div className="px-16 py-14 overflow-y-auto overscroll-contain flex-1">{children}</div>}
        {peu && <footer className="flex flex-wrap items-center justify-end gap-8 px-16 py-12 border-t border-border pb-[max(12px,env(safe-area-inset-bottom))]">{peu}</footer>}
      </div>
    </div>,
    document.body
  );
}

/** Confirmació d'una acció (destructiva o amb motiu obligatori). */
export function Confirmacio({
  obert,
  onTanca,
  titol,
  text,
  textBoto,
  perillos,
  demanaMotiu,
  etiquetaMotiu = "Motiu",
  motiuObligatori,
  onConfirma,
  children,
}: {
  obert: boolean;
  onTanca: () => void;
  titol: string;
  text?: React.ReactNode;
  textBoto: string;
  perillos?: boolean;
  demanaMotiu?: boolean;
  etiquetaMotiu?: string;
  motiuObligatori?: boolean;
  onConfirma: (motiu: string) => Promise<void> | void;
  children?: React.ReactNode;
}) {
  const [motiu, setMotiu] = useState("");
  const [enviant, setEnviant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (obert) {
      setMotiu("");
      setError(null);
      setEnviant(false);
    }
  }, [obert]);
  const confirma = async () => {
    if (demanaMotiu && motiuObligatori && !motiu.trim()) {
      setError("Cal indicar el motiu.");
      return;
    }
    setEnviant(true);
    setError(null);
    try {
      await onConfirma(motiu.trim());
      onTanca();
    } catch (e) {
      setError(missatgeError(e, "No s'ha pogut completar l'acció."));
    } finally {
      setEnviant(false);
    }
  };
  return (
    <Dialeg
      obert={obert}
      onTanca={onTanca}
      titol={titol}
      descripcio={text}
      peu={
        <>
          <Button variant="secondary" onClick={onTanca} disabled={enviant}>
            Cancel·la
          </Button>
          <Button variant={perillos ? "danger" : "primary"} onClick={confirma} loading={enviant}>
            {textBoto}
          </Button>
        </>
      }
    >
      {(children || demanaMotiu || error) && (
        <div className="space-y-12">
          {children}
          {demanaMotiu && (
          <Camp etiqueta={etiquetaMotiu} obligatori={motiuObligatori} error={error && !motiu.trim() ? error : null}>
            {(p) => <textarea {...p} rows={3} value={motiu} onChange={(e) => setMotiu(e.target.value)} maxLength={500} />}
          </Camp>
        )}
        {error && (!demanaMotiu || motiu.trim()) && <p role="alert" className="text-[12px] text-red-700">{error}</p>}
        </div>
      )}
    </Dialeg>
  );
}

/** Regió viva visualment amagada per anunciar canvis d'estat. */
export function Anunci({ text }: { text: string }) {
  return (
    <p className="sr-only" role="status" aria-live="polite">
      {text}
    </p>
  );
}

export { CLASSE_CAMP };
