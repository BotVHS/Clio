"use client";

/**
 * Peces petites compartides per les pestanyes del punt.
 */

import { useState, type ReactNode } from "react";
import * as Icons from "lucide-react";
import { AlertCircle, Check, Copy, Lock, MoreHorizontal, Pencil, RefreshCw, Sparkles, Trash2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { ElementModal } from "../ElementForm";
import { TIPUS_CATALEG, type TipusElementT } from "@/lib/programa/tipus";
import { OPERACIONS_PUNT, type OperacioPunt } from "@/lib/programa/ia-contracte";
import type { ElementDTO } from "@/lib/programa/types";
import type { CrearElementBody } from "@/lib/hooks-programa";
import { missatgeError, usePuntCtx } from "./PuntContext";

export function iconaPerNom(nom: string): LucideIcon {
  return ((Icons as unknown as Record<string, LucideIcon>)[nom] ?? Icons.Sparkles) as LucideIcon;
}

// ─── Estats de càrrega / error ───────────────────────────────────────────────

export function ListSkeleton({ rows = 3, className = "" }: { rows?: number; className?: string }) {
  return (
    <div className={`space-y-8 ${className}`} aria-busy="true" aria-label="Carregant">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="bg-surface border border-border rounded-card p-14 space-y-8">
          <Skeleton className="w-2/3 h-[14px]" />
          <Skeleton className="w-1/3 h-[11px]" />
        </div>
      ))}
    </div>
  );
}

export function ErrorBox({ message = "No s'han pogut carregar les dades.", onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div className="flex items-center gap-10 bg-red-50 border border-red-200 rounded-card px-14 py-10 text-[12px] text-red-700" role="alert">
      <AlertCircle size={14} className="flex-shrink-0" aria-hidden />
      <span className="flex-1">{message}</span>
      {onRetry && (
        <button onClick={onRetry} className="inline-flex items-center gap-4 font-semibold hover:underline">
          <RefreshCw size={11} aria-hidden /> Tornar-ho a provar
        </button>
      )}
    </div>
  );
}

/** Indica que els compromisos estan bloquejats (punt aprovat). */
export function LockHint({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-4 text-[10px] font-semibold text-green-700 bg-green-50 border border-green-200 rounded-pill px-7 py-[2px] ${className}`}
      title="Punt aprovat: els compromisos estan bloquejats. Reobre'l per fer canvis."
    >
      <Lock size={10} aria-hidden /> Bloquejat
    </span>
  );
}

// ─── Botons ──────────────────────────────────────────────────────────────────

export function IconBtn({
  label, onClick, children, danger = false, className = "", disabled = false,
}: { label: string; onClick: (e: React.MouseEvent) => void; children: ReactNode; danger?: boolean; className?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={(e) => { e.stopPropagation(); onClick(e); }}
      className={`p-5 rounded-small transition-colors disabled:opacity-40 ${danger ? "text-text-tertiary hover:text-red-600 hover:bg-red-50" : "text-text-tertiary hover:text-text-primary hover:bg-background"} ${className}`}
    >
      {children}
    </button>
  );
}

/** Botó d'operació IA (amagat si l'usuari no té capacitat IA). */
export function IABoto({
  operacio, label, params, titol, onResultat, variant = "secondary", size = "sm", className = "",
}: {
  operacio: OperacioPunt;
  label?: string;
  params?: Record<string, unknown>;
  titol?: string;
  onResultat?: (r: Record<string, unknown>) => void;
  variant?: "secondary" | "ghost" | "primary" | "dashed";
  size?: "sm" | "md";
  className?: string;
}) {
  const { potIA, obrirIA } = usePuntCtx();
  if (!potIA) return null;
  const op = OPERACIONS_PUNT[operacio];
  return (
    <Button
      variant={variant}
      size={size}
      className={className}
      onClick={() => obrirIA({ operacio, params, titol: titol ?? op.label, descripcio: op.descripcio, onResultat })}
      title={op.descripcio}
    >
      <Sparkles size={12} className={variant === "primary" ? "" : "text-violet-600"} aria-hidden />
      {label ?? op.label}
    </Button>
  );
}

export function CopyButton({ text, label = "Copiar", compact = false }: { text: string; label?: string; compact?: boolean }) {
  const { success, error } = useToast();
  const [ok, setOk] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setOk(true);
      success("Copiat al porta-retalls");
      setTimeout(() => setOk(false), 1500);
    } catch {
      error("No s'ha pogut copiar");
    }
  };
  if (compact) {
    return (
      <IconBtn label={label} onClick={copy}>
        {ok ? <Check size={13} className="text-green-600" /> : <Copy size={13} />}
      </IconBtn>
    );
  }
  return (
    <button type="button" onClick={copy} className="inline-flex items-center gap-4 text-[11px] font-medium text-text-secondary hover:text-text-primary px-6 py-3 rounded-small hover:bg-background">
      {ok ? <Check size={11} className="text-green-600" aria-hidden /> : <Copy size={11} aria-hidden />} {ok ? "Copiat" : label}
    </button>
  );
}

export function CharCounter({ n, max }: { n: number; max: number }) {
  const over = n > max;
  const near = n > max * 0.9;
  return (
    <span className={`text-[10px] tabular-nums ${over ? "text-red-600 font-semibold" : near ? "text-amber-600" : "text-text-tertiary"}`} aria-live="polite">
      {n}/{max}
    </span>
  );
}

/** Eliminació en dos passos (patró Decrets). */
export function DeleteInline({ onConfirm, loading, label = "Eliminar" }: { onConfirm: () => void; loading?: boolean; label?: string }) {
  const [confirm, setConfirm] = useState(false);
  if (!confirm) {
    return (
      <IconBtn label={label} danger onClick={() => setConfirm(true)}>
        <Trash2 size={13} />
      </IconBtn>
    );
  }
  return (
    <span className="inline-flex items-center gap-4" onClick={(e) => e.stopPropagation()}>
      <span className="text-[11px] text-text-secondary">Segur?</span>
      <button type="button" disabled={loading} onClick={onConfirm} className="px-7 py-3 rounded-small bg-red-500 text-white text-[11px] font-medium hover:bg-red-600 disabled:opacity-50">Sí</button>
      <button type="button" onClick={() => setConfirm(false)} className="px-6 py-3 text-[11px] text-text-secondary hover:text-text-primary">No</button>
    </span>
  );
}

/** Accions estàndard d'un element (editar / eliminar) si té permís. */
export function ElementAccions({ el, onEdit, extra }: { el: ElementDTO; onEdit?: () => void; extra?: ReactNode }) {
  const { potModificar, mut, esBloquejat } = usePuntCtx();
  const { success, error } = useToast();
  if (esBloquejat(el.tipus)) return <LockHint />;
  if (!potModificar(el)) return extra ? <>{extra}</> : null;
  return (
    <span className="inline-flex items-center gap-2">
      {extra}
      {onEdit && (
        <IconBtn label="Editar" onClick={onEdit}><Pencil size={13} /></IconBtn>
      )}
      <DeleteInline
        loading={mut.eliminar.isPending}
        onConfirm={() =>
          mut.eliminar.mutate(el.id, {
            onSuccess: () => success(`${TIPUS_CATALEG[el.tipus].label} eliminat`),
            onError: (e) => error(missatgeError(e, "No s'ha pogut eliminar")),
          })
        }
      />
    </span>
  );
}

export function MesMenu({ children, label = "Més accions" }: { children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex">
      <IconBtn label={label} onClick={() => setOpen((v) => !v)}><MoreHorizontal size={14} /></IconBtn>
      {open && (
        <>
          <span className="fixed inset-0 z-[40]" onClick={(e) => { e.stopPropagation(); setOpen(false); }} aria-hidden />
          <span role="menu" className="absolute right-0 top-full mt-4 z-[41] min-w-[190px] bg-surface border border-border rounded-card shadow-card-md py-4 flex flex-col" onClick={() => setOpen(false)}>
            {children}
          </span>
        </>
      )}
    </span>
  );
}

export function MenuItem({ icon: I, children, onClick, danger = false }: { icon?: LucideIcon; children: ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" role="menuitem" onClick={(e) => { e.stopPropagation(); onClick(); }}
      className={`flex items-center gap-8 px-12 py-7 text-[12px] text-left hover:bg-background ${danger ? "text-red-600" : "text-text-primary"}`}>
      {I && <I size={13} aria-hidden />}{children}
    </button>
  );
}

// ─── Editor d'elements (modal de creació/edició) ─────────────────────────────

interface EditorEstat {
  tipus: TipusElementT;
  element?: Partial<ElementDTO> | null;
  extra?: Partial<CrearElementBody>;
  titol?: string;
}

/** Hook que gestiona el modal genèric de crear/editar un element del catàleg. */
export function useElementEditor() {
  const { mut, puntId, assignables } = usePuntCtx();
  const { success, error } = useToast();
  const [st, setSt] = useState<EditorEstat | null>(null);

  const submit = async (body: Omit<CrearElementBody, "tipus">) => {
    if (!st) return;
    const spec = TIPUS_CATALEG[st.tipus];
    try {
      if (st.element?.id) {
        await mut.actualitzar.mutateAsync({ id: st.element.id, ...body });
        success("Canvis desats");
      } else {
        await mut.crear.mutateAsync({ tipus: st.tipus, puntId, ...st.extra, ...body });
        success(`${spec.label} afegit`);
      }
      setSt(null);
    } catch (e) {
      error(missatgeError(e, "No s'ha pogut desar"));
    }
  };

  const modal = st ? (
    <ElementModal
      open
      onClose={() => setSt(null)}
      tipus={st.tipus}
      element={st.element}
      titol={st.titol}
      onSubmit={submit}
      loading={mut.crear.isPending || mut.actualitzar.isPending}
      assignables={assignables}
    />
  ) : null;

  return {
    obrir: (tipus: TipusElementT, element?: Partial<ElementDTO> | null, extra?: Partial<CrearElementBody>, titol?: string) =>
      setSt({ tipus, element, extra, titol }),
    modal,
  };
}

/** Capçalera de bloc dins una pestanya: títol, recompte i accions. */
export function BlocHeader({ icon: I, title, count, children, hint }: { icon?: LucideIcon; title: string; count?: number; children?: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex items-center gap-10 flex-wrap mb-12">
      <div className="flex items-center gap-8 min-w-0">
        {I && <div className="w-[26px] h-[26px] rounded-card bg-slate-100 text-slate-700 flex items-center justify-center flex-shrink-0"><I size={13} aria-hidden /></div>}
        <h3 className="text-[14px] font-bold text-text-primary">{title}</h3>
        {count != null && <span className="text-[10px] font-semibold tabular-nums text-text-tertiary bg-background border border-border px-7 py-[2px] rounded-pill">{count}</span>}
        {hint}
      </div>
      <div className="flex-1" />
      <div className="flex items-center gap-6 flex-wrap">{children}</div>
    </div>
  );
}

export function nomUsuari(assignables: { id: string; name: string }[], id: string | null | undefined): string | null {
  if (!id) return null;
  return assignables.find((a) => a.id === id)?.name ?? null;
}

/** Valor de `dades` com a string (o null). */
export function ds(el: { dades: Record<string, unknown> }, key: string): string | null {
  const v = key.split(".").reduce<unknown>((acc, k) => (acc && typeof acc === "object" ? (acc as Record<string, unknown>)[k] : undefined), el.dades);
  if (v == null || v === "") return null;
  return String(v);
}

export function labelOpcio(opts: { value: string; label: string }[], v: string | null | undefined): string | null {
  if (!v) return null;
  return opts.find((o) => o.value === v)?.label ?? v;
}
