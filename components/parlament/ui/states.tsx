/**
 * Estats de les pàgines del mòdul Parlament: skeletons (carregant), estat buit
 * (amb una acció clara), error (amb «Torna-ho a provar») i sense permís.
 */

import { AlertTriangle, Lock, RefreshCw } from "lucide-react";

const PULSE = "bg-slate-100 animate-pulse motion-reduce:animate-none";

/** Bloc genèric de skeleton. */
export function Skeleton({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`block rounded-small ${PULSE} ${className}`} />;
}

/** Línies de text de skeleton. */
export function SkeletonText({ lines = 2, className = "" }: { lines?: number; className?: string }) {
  return (
    <span aria-hidden className={`block space-y-6 ${className}`}>
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} className={`block h-[10px] rounded ${PULSE}`} style={{ width: `${i === lines - 1 ? 60 : 100 - i * 8}%` }} />
      ))}
    </span>
  );
}

/** Files de skeleton amb avatar (llistes de persones, taules). */
export function SkeletonRows({ rows = 4, avatar = true, className = "" }: { rows?: number; avatar?: boolean; className?: string }) {
  return (
    <div className={`rounded-card border border-border bg-surface divide-y divide-border ${className}`} aria-busy="true" aria-label="Carregant">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-12 px-16 py-12">
          {avatar && <span className={`w-[32px] h-[32px] rounded-full shrink-0 ${PULSE}`} />}
          <span className="flex-1 space-y-6">
            <span className={`block h-[10px] rounded ${PULSE}`} style={{ width: `${40 + ((i * 17) % 30)}%` }} />
            <span className={`block h-[8px] rounded ${PULSE}`} style={{ width: `${25 + ((i * 11) % 20)}%` }} />
          </span>
          <span className={`hidden sm:block h-[22px] w-[90px] rounded-pill ${PULSE}`} />
        </div>
      ))}
    </div>
  );
}

/** Rajoles d'indicador de skeleton. */
export function SkeletonTiles({ count = 4, className = "" }: { count?: number; className?: string }) {
  return (
    <div className={`grid grid-cols-2 lg:grid-cols-4 gap-10 ${className}`} aria-busy="true" aria-label="Carregant">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="px-16 py-14 rounded-card border border-border bg-surface space-y-10">
          <span className={`block h-[10px] w-[60%] rounded ${PULSE}`} />
          <span className={`block h-[24px] w-[40%] rounded ${PULSE}`} />
        </div>
      ))}
    </div>
  );
}

/** Estat buit: icona, títol, text i acció. `bordered` el dibuixa dins d'una vora discontínua. */
export function EmptyState({
  icon,
  illustration,
  title,
  text,
  action,
  compact,
  bordered = true,
  className = "",
}: {
  icon?: React.ReactNode;
  /** Il·lustració (SVG) en lloc de la icona; vegeu viz/illustrations */
  illustration?: React.ReactNode;
  title: string;
  text?: React.ReactNode;
  action?: React.ReactNode;
  compact?: boolean;
  bordered?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center ${compact ? "gap-8 py-24 px-16" : "gap-12 py-40 px-20"} ${
        bordered ? "rounded-card border border-dashed border-slate-300 bg-surface" : ""
      } ${className}`}
    >
      {illustration && <span className="block -mb-4" aria-hidden>{illustration}</span>}
      {!illustration && icon && (
        <span className={`${compact ? "w-[36px] h-[36px]" : "w-[44px] h-[44px]"} rounded-card bg-background border border-border flex items-center justify-center text-text-tertiary`} aria-hidden>
          {icon}
        </span>
      )}
      <div className="max-w-[420px]">
        <p className={`${compact ? "text-[13px]" : "text-[15px]"} font-semibold text-text-primary`}>{title}</p>
        {text && <p className="text-[13px] text-text-secondary mt-4 leading-relaxed">{text}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center justify-center gap-8 mt-2">{action}</div>}
    </div>
  );
}

/** Error amb opció de tornar-ho a provar. */
export function ErrorState({
  title = "No s'ha pogut carregar",
  message,
  onRetry,
  compact,
  className = "",
}: {
  title?: string;
  message?: React.ReactNode;
  onRetry?: () => void;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div role="alert" className={`flex items-start gap-10 rounded-card border border-red-200 bg-red-50 ${compact ? "px-12 py-10" : "px-16 py-14"} ${className}`}>
      <AlertTriangle size={16} className="text-red-600 shrink-0 mt-[1px]" aria-hidden />
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-semibold text-red-800">{title}</p>
        {message && <p className="text-[12px] text-red-700 mt-2 break-words">{message}</p>}
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-6 h-[30px] px-10 rounded-small border border-red-200 bg-surface text-[12px] font-semibold text-red-700 hover:bg-red-100 transition-colors shrink-0"
        >
          <RefreshCw size={12} aria-hidden /> Torna-ho a provar
        </button>
      )}
    </div>
  );
}

/** El rol de l'usuari no permet veure la pàgina. */
export function NoPermission({ children }: { children: React.ReactNode }) {
  return (
    <EmptyState
      icon={<Lock size={18} />}
      title="Sense permís"
      text={children}
      className="max-w-[560px]"
    />
  );
}
