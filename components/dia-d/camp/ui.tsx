"use client";

/**
 * App de camp — components bàsics (mode camp: objectius ≥ 48 px, botons principals de 56 px,
 * text de 15-16 px, alt contrast, cap informació només per color).
 */

import { createContext, forwardRef, useCallback, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { AlertOctagon, AlertTriangle, ArrowLeft, CheckCircle2, CloudOff, Loader2, RotateCcw, X, type LucideIcon } from "lucide-react";
import { useEnrere } from "./navegacio";

// ── Botons ──────────────────────────────────────────────────────────────────

type VariantBoto = "primari" | "secundari" | "perill" | "perillSuau" | "fantasma" | "exit";
type MidaBoto = "xl" | "lg" | "md";

const VARIANTS: Record<VariantBoto, string> = {
  primari: "bg-brand text-white hover:bg-brand-hover disabled:bg-text-tertiary",
  secundari: "bg-surface text-text-primary border-2 border-text-secondary/40 hover:bg-background",
  perill: "bg-red-600 text-white hover:bg-red-700 disabled:bg-red-300",
  perillSuau: "bg-red-50 text-red-700 border-2 border-red-300 hover:bg-red-100",
  fantasma: "bg-transparent text-brand hover:bg-brand-light",
  exit: "bg-emerald-600 text-white hover:bg-emerald-700",
};

const MIDES: Record<MidaBoto, string> = {
  xl: "min-h-[56px] px-20 text-[16px] gap-10",
  lg: "min-h-[48px] px-16 text-[15px] gap-8",
  md: "min-h-[44px] px-14 text-[14px] gap-8",
};

export interface PropsBoto extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: VariantBoto;
  mida?: MidaBoto;
  carregant?: boolean;
  icona?: LucideIcon;
  ample?: boolean;
}

export const BotoCamp = forwardRef<HTMLButtonElement, PropsBoto>(function BotoCamp(
  { variant = "primari", mida = "xl", carregant, icona: Icona, ample, className = "", children, disabled, type = "button", ...props },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || carregant}
      aria-busy={carregant || undefined}
      className={`inline-flex items-center justify-center rounded-small font-semibold transition-colors motion-reduce:transition-none active:scale-[0.98] motion-reduce:active:scale-100 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${VARIANTS[variant]} ${MIDES[mida]} ${ample ? "w-full" : ""} ${className}`}
      {...props}
    >
      {carregant ? <Loader2 size={18} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : Icona ? <Icona size={mida === "xl" ? 20 : 18} aria-hidden="true" /> : null}
      {children}
    </button>
  );
});

/** Classes d'un enllaç amb aspecte de botó (tel:, wa.me, enllaços interns). */
export function classeBoto(variant: VariantBoto = "secundari", mida: MidaBoto = "lg", ample = false) {
  return `inline-flex items-center justify-center rounded-small font-semibold transition-colors motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${VARIANTS[variant]} ${MIDES[mida]} ${ample ? "w-full" : ""}`;
}

// ── Pastilles d'estat ───────────────────────────────────────────────────────

export type ToPill = "ok" | "avis" | "error" | "curs" | "neutre" | "local" | "critic" | "marca";

const TONS: Record<ToPill, string> = {
  ok: "bg-emerald-50 text-emerald-800 border-emerald-200",
  avis: "bg-amber-50 text-amber-800 border-amber-200",
  error: "bg-red-50 text-red-700 border-red-200",
  curs: "bg-sky-50 text-sky-800 border-sky-200",
  neutre: "bg-background text-text-secondary border-border",
  local: "bg-indigo-50 text-indigo-800 border-indigo-200",
  critic: "bg-red-600 text-white border-red-600",
  marca: "bg-brand-light text-brand border-brand/20",
};

export function Pill({ to = "neutre", icona: Icona, children, className = "" }: { to?: ToPill; icona?: LucideIcon; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-4 rounded-pill border px-8 py-3 text-[12px] font-semibold leading-tight ${TONS[to]} ${className}`}>
      {Icona && <Icona size={12} aria-hidden="true" />}
      {children}
    </span>
  );
}

// ── Progrés ─────────────────────────────────────────────────────────────────

export function BarraProgres({ valor, etiqueta, to = "marca", gruix = 10, className = "" }: { valor: number; etiqueta: string; to?: "marca" | "ok" | "avis" | "error" | "curs"; gruix?: number; className?: string }) {
  const v = Math.max(0, Math.min(100, Math.round(valor)));
  const color = { marca: "bg-brand", ok: "bg-emerald-600", avis: "bg-amber-500", error: "bg-red-600", curs: "bg-sky-600" }[to];
  return (
    <div role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100} aria-label={etiqueta} className={`w-full overflow-hidden rounded-pill bg-border ${className}`} style={{ height: gruix }}>
      <div className={`h-full rounded-pill ${color} transition-all duration-300 motion-reduce:transition-none`} style={{ width: `${v}%` }} />
    </div>
  );
}

/** Barra indeterminada (feina en curs sense percentatge). */
export function BarraIndeterminada({ etiqueta }: { etiqueta: string }) {
  return (
    <div role="progressbar" aria-label={etiqueta} aria-busy="true" className="h-[6px] w-full overflow-hidden rounded-pill bg-sky-100">
      <div className="h-full w-1/3 rounded-pill bg-sky-600 animate-pulse motion-reduce:animate-none" />
    </div>
  );
}

// ── Estructura ──────────────────────────────────────────────────────────────

export function Etiqueta({ children, className = "", as: Tag = "p" }: { children: ReactNode; className?: string; as?: "p" | "h2" | "h3" }) {
  return <Tag className={`text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary ${className}`}>{children}</Tag>;
}

export function Targeta({ children, className = "", ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`rounded-card border border-border bg-surface p-16 shadow-card ${className}`} {...props}>
      {children}
    </div>
  );
}

/** Capçalera de pantalla amb «enrere» (44 px) i títol. */
export function CapcaleraPantalla({ titol, subtitol, enrere = "/", accions }: { titol: string; subtitol?: ReactNode; enrere?: string | false; accions?: ReactNode }) {
  const torna = useEnrere(enrere || "/");
  return (
    <header className="mb-16 flex items-start gap-8">
      {enrere !== false && (
        <button
          type="button"
          onClick={torna}
          aria-label="Torna enrere"
          className="-ml-8 flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-small text-text-primary hover:bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
        >
          <ArrowLeft size={22} aria-hidden="true" />
        </button>
      )}
      <div className="min-w-0 flex-1 pt-6">
        <h1 className="text-[20px] font-bold leading-tight text-text-primary">{titol}</h1>
        {subtitol && <div className="mt-2 text-[13px] text-text-secondary">{subtitol}</div>}
      </div>
      {accions && <div className="flex shrink-0 items-center gap-8 pt-2">{accions}</div>}
    </header>
  );
}

export function Esquelet({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`rounded-small bg-border animate-pulse motion-reduce:animate-none ${className}`} />;
}

export function EstatBuit({ icona: Icona, titol, text, children }: { icona: LucideIcon; titol: string; text?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-8 rounded-card border border-dashed border-border bg-surface px-20 py-28 text-center">
      <Icona size={32} className="text-text-secondary" aria-hidden="true" />
      <p className="text-[16px] font-semibold text-text-primary">{titol}</p>
      {text && <p className="max-w-[320px] text-[14px] text-text-secondary">{text}</p>}
      {children && <div className="mt-8 flex w-full flex-col gap-12">{children}</div>}
    </div>
  );
}

export function EstatError({ titol = "No s'ha pogut carregar", text, onReintenta, carregant }: { titol?: string; text?: ReactNode; onReintenta?: () => void; carregant?: boolean }) {
  return (
    <div role="alert" className="flex flex-col gap-12 rounded-card border border-red-200 bg-red-50 p-16">
      <div className="flex items-start gap-10">
        <AlertOctagon size={20} className="mt-1 shrink-0 text-red-700" aria-hidden="true" />
        <div>
          <p className="text-[15px] font-semibold text-red-800">{titol}</p>
          {text && <p className="mt-2 text-[14px] text-red-700">{text}</p>}
        </div>
      </div>
      {onReintenta && (
        <BotoCamp variant="secundari" mida="lg" icona={RotateCcw} onClick={onReintenta} carregant={carregant}>
          Torna-ho a provar
        </BotoCamp>
      )}
    </div>
  );
}

/** Franja d'avís dins una pantalla. */
export function Avis({ to = "avis", icona, titol, children, accio }: { to?: "avis" | "error" | "curs" | "ok" | "local"; icona?: LucideIcon; titol?: ReactNode; children?: ReactNode; accio?: ReactNode }) {
  const Icona = icona ?? (to === "error" ? AlertOctagon : to === "ok" ? CheckCircle2 : to === "local" ? CloudOff : AlertTriangle);
  const tons = {
    avis: "border-amber-200 bg-amber-50 text-amber-900",
    error: "border-red-200 bg-red-50 text-red-800",
    curs: "border-sky-200 bg-sky-50 text-sky-900",
    ok: "border-emerald-200 bg-emerald-50 text-emerald-900",
    local: "border-indigo-200 bg-indigo-50 text-indigo-900",
  }[to];
  return (
    <div className={`flex items-start gap-10 rounded-small border p-12 text-[14px] ${tons}`}>
      <Icona size={18} className="mt-1 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {titol && <p className="font-semibold">{titol}</p>}
        {children && <div className={titol ? "mt-2" : ""}>{children}</div>}
        {accio && <div className="mt-10">{accio}</div>}
      </div>
    </div>
  );
}

// ── Full inferior (bottom sheet) i diàleg ─────────────────────────────────

const FOCUSABLES = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function FullInferior({ obert, onTanca, titol, children, peu, etiquetaTanca = "Tanca" }: { obert: boolean; onTanca: () => void; titol: string; children: ReactNode; peu?: ReactNode; etiquetaTanca?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const titolId = useId();
  const anterior = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!obert) return;
    anterior.current = document.activeElement as HTMLElement | null;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = setTimeout(() => {
      const primer = ref.current?.querySelector<HTMLElement>("[data-autofocus]") ?? ref.current?.querySelector<HTMLElement>(FOCUSABLES);
      primer?.focus();
    }, 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onTanca();
      } else if (e.key === "Tab" && ref.current) {
        const els = Array.from(ref.current.querySelectorAll<HTMLElement>(FOCUSABLES)).filter((x) => x.offsetParent !== null);
        if (!els.length) return;
        const primer = els[0];
        const darrer = els[els.length - 1];
        if (e.shiftKey && document.activeElement === primer) {
          e.preventDefault();
          darrer.focus();
        } else if (!e.shiftKey && document.activeElement === darrer) {
          e.preventDefault();
          primer.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      anterior.current?.focus?.();
    };
  }, [obert, onTanca]);

  if (!obert) return null;
  return (
    <div className="fixed inset-0 z-[400] flex items-end justify-center sm:items-center">
      <div className="absolute inset-0 bg-text-primary/50" onClick={onTanca} aria-hidden="true" />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titolId}
        className="relative flex max-h-[92dvh] w-full max-w-[560px] flex-col rounded-t-[16px] bg-surface shadow-card-md sm:rounded-card"
      >
        <div className="mx-auto mt-8 h-[4px] w-[40px] rounded-pill bg-border sm:hidden" aria-hidden="true" />
        <div className="flex items-center gap-8 border-b border-border px-16 py-8">
          <h2 id={titolId} className="flex-1 text-[18px] font-bold text-text-primary">
            {titol}
          </h2>
          <button type="button" onClick={onTanca} aria-label={etiquetaTanca} className="flex h-[44px] w-[44px] items-center justify-center rounded-small text-text-secondary hover:bg-background">
            <X size={22} aria-hidden="true" />
          </button>
        </div>
        <div className="overflow-y-auto px-16 py-16">{children}</div>
        {peu && <div className="border-t border-border px-16 py-12 pb-[calc(12px+env(safe-area-inset-bottom))]">{peu}</div>}
      </div>
    </div>
  );
}

export function DialegConfirmacio({
  obert,
  titol,
  children,
  confirma,
  cancella = "Cancel·la",
  perill,
  carregant,
  onConfirma,
  onCancella,
}: {
  obert: boolean;
  titol: string;
  children?: ReactNode;
  confirma: string;
  cancella?: string;
  perill?: boolean;
  carregant?: boolean;
  onConfirma: () => void;
  onCancella: () => void;
}) {
  return (
    <FullInferior
      obert={obert}
      onTanca={onCancella}
      titol={titol}
      peu={
        <div className="flex flex-col gap-12">
          <BotoCamp variant={perill ? "perill" : "primari"} ample onClick={onConfirma} carregant={carregant}>
            {confirma}
          </BotoCamp>
          <BotoCamp variant="secundari" mida="lg" ample onClick={onCancella} data-autofocus>
            {cancella}
          </BotoCamp>
        </div>
      }
    >
      <div className="text-[15px] leading-relaxed text-text-primary">{children}</div>
    </FullInferior>
  );
}

// ── Avisos emergents (toasts) per sobre de la barra inferior ─────────────

type ToAvis = "ok" | "error" | "info" | "local";
interface AvisEmergent {
  id: number;
  text: string;
  to: ToAvis;
  accio?: { etiqueta: string; onClick: () => void };
}

const CtxAvisos = createContext<{ avisa: (text: string, o?: { to?: ToAvis; accio?: AvisEmergent["accio"]; durada?: number }) => void } | null>(null);

export function ProveidorAvisos({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<AvisEmergent[]>([]);
  const n = useRef(0);
  const treu = useCallback((id: number) => setAvisos((a) => a.filter((x) => x.id !== id)), []);
  const avisa = useCallback(
    (text: string, o: { to?: ToAvis; accio?: AvisEmergent["accio"]; durada?: number } = {}) => {
      const id = ++n.current;
      setAvisos((a) => [...a.slice(-2), { id, text, to: o.to ?? "info", accio: o.accio }]);
      setTimeout(() => treu(id), o.durada ?? (o.accio ? 8000 : 5000));
    },
    [treu]
  );
  return (
    <CtxAvisos.Provider value={{ avisa }}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(76px+env(safe-area-inset-bottom))] z-[350] flex flex-col items-center gap-8 px-12">
        {avisos.map((a) => {
          const Icona = a.to === "ok" ? CheckCircle2 : a.to === "error" ? AlertOctagon : a.to === "local" ? CloudOff : CheckCircle2;
          const to = { ok: "bg-text-primary text-white", error: "bg-red-700 text-white", info: "bg-text-primary text-white", local: "bg-indigo-800 text-white" }[a.to];
          return (
            <div key={a.id} className={`pointer-events-auto flex w-full max-w-[480px] items-center gap-10 rounded-card px-14 py-10 shadow-card-md animate-slide-up motion-reduce:animate-none ${to}`}>
              <Icona size={18} className="shrink-0" aria-hidden="true" />
              <p className="flex-1 text-[14px] font-medium">{a.text}</p>
              {a.accio && (
                <button
                  type="button"
                  onClick={() => {
                    a.accio?.onClick();
                    treu(a.id);
                  }}
                  className="min-h-[40px] shrink-0 rounded-small px-10 text-[14px] font-bold underline underline-offset-2"
                >
                  {a.accio.etiqueta}
                </button>
              )}
              <button type="button" onClick={() => treu(a.id)} aria-label="Tanca l'avís" className="flex h-[36px] w-[36px] shrink-0 items-center justify-center rounded-small opacity-80 hover:opacity-100">
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </CtxAvisos.Provider>
  );
}

export function useAvisos() {
  const c = useContext(CtxAvisos);
  return c ?? { avisa: () => undefined };
}

// ── Botó-targeta gran (accions ràpides i catàlegs) ───────────────────────

export const BotoTargeta = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { icona?: LucideIcon; to?: "normal" | "perill" | "marca"; detall?: ReactNode }>(function BotoTargeta(
  { icona: Icona, to = "normal", detall, className = "", children, type = "button", ...props },
  ref
) {
  const tons = {
    normal: "border-border bg-surface text-text-primary hover:border-text-secondary",
    perill: "border-red-300 bg-red-50 text-red-800 hover:border-red-500",
    marca: "border-brand/30 bg-brand-light text-brand hover:border-brand",
  }[to];
  return (
    <button
      ref={ref}
      type={type}
      className={`flex min-h-[88px] w-full flex-col items-start justify-between gap-8 rounded-card border-2 p-12 text-left transition-colors motion-reduce:transition-none active:bg-background disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${tons} ${className}`}
      {...props}
    >
      {Icona && <Icona size={22} aria-hidden="true" />}
      <span className="text-[15px] font-semibold leading-snug">{children}</span>
      {detall && <span className="text-[12px] font-medium opacity-80">{detall}</span>}
    </button>
  );
});
