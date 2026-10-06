"use client";

/**
 * Feines de fons (IA, embeddings, sincronitzacions, transcripcions): panell
 * d'una feina amb progrés llegible (barra + % + fase en paraules + temps
 * relatiu), cost i límits (caps), fases, accions, i un resum agregat per a
 * cues amb moltes feines. Capa compartida entre Parlament i Institucions.
 *
 * Tot és «view model»: les pàgines mapegen l'estat de l'API a `JobView`.
 */

import { Ban, CircleCheck, CircleDashed, CircleX, Clock, Coins, LoaderCircle, Pause, Play, RotateCcw, Square, TriangleAlert } from "lucide-react";
import { StatusBadge, type Tone } from "./badges";
import { ActionButton } from "../tauler/ui";
import { formatDurada, formatNum, formatPct, formatRelatiu } from "./viz/format";

// ─── Estats ───────────────────────────────────────────────────────────────────

export type JobEstat = "idle" | "queued" | "running" | "paused" | "done" | "partial" | "error" | "cancelled";

export const JOB_ESTATS: Record<JobEstat, { label: string; tone: Tone; actiu: boolean }> = {
  idle: { label: "Sense executar", tone: "neutral", actiu: false },
  queued: { label: "A la cua", tone: "info", actiu: true },
  running: { label: "En curs", tone: "progress", actiu: true },
  paused: { label: "En pausa", tone: "warning", actiu: false },
  done: { label: "Completada", tone: "success", actiu: false },
  partial: { label: "Amb incidències", tone: "warning", actiu: false },
  error: { label: "Error", tone: "danger", actiu: false },
  cancelled: { label: "Cancel·lada", tone: "neutral", actiu: false },
};

const ESTAT_ICON: Record<JobEstat, React.ReactNode> = {
  idle: <CircleDashed size={14} aria-hidden />,
  queued: <Clock size={14} aria-hidden />,
  running: <LoaderCircle size={14} className="animate-spin motion-reduce:animate-none" aria-hidden />,
  paused: <Pause size={14} aria-hidden />,
  done: <CircleCheck size={14} aria-hidden />,
  partial: <TriangleAlert size={14} aria-hidden />,
  error: <CircleX size={14} aria-hidden />,
  cancelled: <Ban size={14} aria-hidden />,
};

const BAR_COLOR: Record<JobEstat, string> = {
  idle: "#cbd5e1",
  queued: "#0ea5e9",
  running: "#4f46e5",
  paused: "#f59e0b",
  done: "#059669",
  partial: "#f59e0b",
  error: "#dc2626",
  cancelled: "#94a3b8",
};

export function JobStatusBadge({ estat, label, size = "sm" }: { estat: JobEstat; label?: string; size?: "xs" | "sm" }) {
  const e = JOB_ESTATS[estat];
  return (
    <StatusBadge tone={e.tone} dot={estat === "running" || estat === "queued"} size={size}>
      {label ?? e.label}
    </StatusBadge>
  );
}

// ─── Fases ────────────────────────────────────────────────────────────────────

export type FaseJobEstat = "fet" | "actual" | "pendent" | "error" | "omesa";

export interface FaseJob {
  key: string;
  label: string;
  estat: FaseJobEstat;
  /** Detall curt sota l'etiqueta («12 de 40», «3 min») */
  detail?: string | null;
}

/**
 * Fases d'una feina (Cua → Àudio → GPU → Transcripció → Parlants → Correcció).
 * Horitzontal a partir de `sm`; vertical i compacta a mòbil.
 */
export function JobPhases({ fases, label = "Fases", className = "" }: { fases: FaseJob[]; label?: string; className?: string }) {
  const dot: Record<FaseJobEstat, string> = {
    fet: "bg-emerald-600 border-emerald-600 text-white",
    actual: "bg-indigo-50 border-indigo-500 text-indigo-700",
    pendent: "bg-surface border-slate-300 text-text-tertiary",
    error: "bg-red-600 border-red-600 text-white",
    omesa: "bg-slate-100 border-slate-200 text-text-tertiary",
  };
  return (
    <ol aria-label={label} className={`flex flex-col sm:flex-row sm:items-start gap-6 sm:gap-0 ${className}`}>
      {fases.map((f, i) => {
        const last = i === fases.length - 1;
        return (
          <li key={f.key} className="relative flex sm:flex-col items-center sm:items-start gap-8 sm:gap-6 sm:flex-1 min-w-0" aria-current={f.estat === "actual" ? "step" : undefined}>
            {!last && (
              <span
                aria-hidden
                className={`hidden sm:block absolute top-[9px] left-[22px] right-[4px] h-[2px] rounded-full ${f.estat === "fet" ? "bg-emerald-500" : "bg-slate-200"}`}
              />
            )}
            <span className={`relative z-[1] w-[20px] h-[20px] rounded-full border-2 flex items-center justify-center shrink-0 text-[10px] font-bold ${dot[f.estat]}`} aria-hidden>
              {f.estat === "fet" ? (
                <CircleCheck size={12} strokeWidth={3} className="text-white" />
              ) : f.estat === "error" ? (
                "!"
              ) : f.estat === "actual" ? (
                <span className="w-[6px] h-[6px] rounded-full bg-indigo-600 animate-pulse motion-reduce:animate-none" />
              ) : (
                i + 1
              )}
            </span>
            <span className="min-w-0 sm:pr-8">
              <span
                className={`block text-[12px] leading-tight truncate ${
                  f.estat === "actual" ? "font-semibold text-indigo-800" : f.estat === "error" ? "font-semibold text-red-700" : f.estat === "fet" ? "font-medium text-text-primary" : "text-text-secondary"
                } ${f.estat === "omesa" ? "line-through decoration-slate-300" : ""}`}
              >
                {f.label}
                <span className="sr-only">
                  {" "}
                  ({f.estat === "fet" ? "feta" : f.estat === "actual" ? "en curs" : f.estat === "error" ? "error" : f.estat === "omesa" ? "omesa" : "pendent"})
                </span>
              </span>
              {f.detail && <span className="block text-[11px] text-text-tertiary tabular-nums truncate mt-1">{f.detail}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// ─── Barra de progrés amb text ───────────────────────────────────────────────

/**
 * Progrés llegible: barra + percentatge + «12 de 40 documents» + fase.
 * `total` null → progrés indeterminat (franja animada).
 */
export function JobProgress({
  estat,
  fet,
  total,
  unitat,
  fase,
  label,
  eta,
  compact,
  percentatge,
  className = "",
}: {
  estat: JobEstat;
  fet: number;
  total: number | null;
  /** Nom de la unitat en plural («documents», «vídeos», «fragments») */
  unitat?: string;
  /** Fase en paraules («Extraient l'àudio», «Generant embeddings») */
  fase?: string | null;
  /** Etiqueta accessible */
  label: string;
  /** Segons restants estimats */
  eta?: number | null;
  compact?: boolean;
  /** `fet` ja és un percentatge (0-100): no es mostra «x de y» */
  percentatge?: boolean;
  className?: string;
}) {
  const indeterminat = total === null || total === 0;
  const pct = indeterminat ? 0 : Math.max(0, Math.min(100, (fet / total) * 100));
  const color = BAR_COLOR[estat];
  return (
    <div className={className}>
      {!compact && (
        <div className="flex items-baseline gap-8 mb-6 min-w-0">
          <span className="text-[20px] font-semibold tracking-[-0.4px] tabular-nums text-text-primary leading-none">
            {indeterminat ? "—" : `${Math.floor(pct)}%`}
          </span>
          <span className="text-[12px] text-text-secondary tabular-nums truncate">
            {percentatge ? "" : indeterminat ? (fet ? `${formatNum(fet)} ${unitat ?? ""}` : "Calculant…") : `${formatNum(fet)} de ${formatNum(total)}${unitat ? ` ${unitat}` : ""}`}
          </span>
          {eta != null && eta > 0 && estat === "running" && (
            <span className="ml-auto text-[11px] text-text-tertiary whitespace-nowrap tabular-nums">≈ {formatDurada(eta)} restants</span>
          )}
        </div>
      )}
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={indeterminat ? undefined : total ?? undefined}
        aria-valuenow={indeterminat ? undefined : fet}
        aria-valuetext={indeterminat ? fase ?? "En curs" : `${Math.floor(pct)}%${fase ? `, ${fase}` : ""}`}
        className={`relative w-full rounded-full bg-slate-100 overflow-hidden ${compact ? "h-[4px]" : "h-[6px]"}`}
      >
        {indeterminat && estat === "running" ? (
          <span className="absolute inset-y-0 left-0 w-1/3 rounded-full animate-pulse motion-reduce:animate-none" style={{ background: color }} />
        ) : (
          <span className="block h-full rounded-full transition-all duration-500 motion-reduce:transition-none" style={{ width: `${pct}%`, background: color }} />
        )}
      </div>
      {!compact && fase && (
        <p className="flex items-center gap-6 mt-6 text-[12px] text-text-secondary min-w-0">
          {estat === "running" && <span aria-hidden className="w-[6px] h-[6px] rounded-full bg-indigo-500 animate-pulse motion-reduce:animate-none shrink-0" />}
          <span className="truncate">{fase}</span>
        </p>
      )}
    </div>
  );
}

// ─── Cost i límits ────────────────────────────────────────────────────────────

export interface CapView {
  key: string;
  label: string;
  usat: number;
  max: number;
  /** Unitat després del número («h», «€», «crides») */
  unitat?: string;
  /** Formatador del valor (p. ex. euros amb decimals) */
  format?: (n: number) => string;
  /** Text del període («avui», «aquest mes») */
  periode?: string;
  /** Arribar al màxim no és dolent (concurrència, posicions...): sempre en blau */
  neutre?: boolean;
}

/** Barra d'un límit (cap): verda < 70 %, ambre < 90 %, vermella a partir del 90 %. */
export function CapMeter({ cap, className = "" }: { cap: CapView; className?: string }) {
  const ratio = cap.max > 0 ? cap.usat / cap.max : 0;
  const tone = cap.neutre ? "ok" : ratio >= 0.9 ? "danger" : ratio >= 0.7 ? "warning" : "ok";
  const color = tone === "danger" ? "#dc2626" : tone === "warning" ? "#d97706" : "#0f4c81";
  const f = cap.format ?? ((n: number) => formatNum(Math.round(n * 10) / 10));
  return (
    <div className={`min-w-0 ${className}`}>
      <div className="flex items-baseline justify-between gap-8 text-[11px]">
        <span className="text-text-secondary truncate">
          {cap.label}
          {cap.periode && <span className="text-text-tertiary"> · {cap.periode}</span>}
        </span>
        <span className="tabular-nums whitespace-nowrap">
          <span className={`font-semibold ${tone === "danger" ? "text-red-700" : tone === "warning" ? "text-amber-800" : "text-text-primary"}`}>{f(cap.usat)}</span>
          <span className="text-text-tertiary">
            {" "}/ {f(cap.max)}
            {cap.unitat ? ` ${cap.unitat}` : ""}
          </span>
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={`${cap.label}: ${f(cap.usat)} de ${f(cap.max)}${cap.unitat ? ` ${cap.unitat}` : ""}`}
        aria-valuemin={0}
        aria-valuemax={cap.max}
        aria-valuenow={cap.usat}
        className="mt-4 h-[4px] rounded-full bg-slate-100 overflow-hidden"
      >
        <span className="block h-full rounded-full transition-all duration-500 motion-reduce:transition-none" style={{ width: `${Math.min(100, ratio * 100)}%`, background: color }} />
      </div>
    </div>
  );
}

export interface CostView {
  /** Despesa de l'execució actual */
  gastat: number;
  /** Estimació total de l'execució (si es coneix) */
  estimat?: number | null;
  /** Límit dur: l'execució s'atura en arribar-hi */
  limit?: number | null;
  moneda?: "€" | "$";
  /** Tokens d'entrada/sortida, minuts de GPU... */
  detall?: string | null;
}

export function formatCost(n: number, moneda: "€" | "$" = "€"): string {
  const v = n.toLocaleString("ca-ES", { minimumFractionDigits: n < 10 ? 2 : 0, maximumFractionDigits: n < 10 ? 2 : 0 });
  return moneda === "$" ? `${v} $` : `${v} €`;
}

/** Cost de l'execució: gastat / estimat, amb el límit dur com a marca. */
export function CostSummary({ cost, className = "" }: { cost: CostView; className?: string }) {
  const m = cost.moneda ?? "€";
  const ref = cost.limit ?? cost.estimat ?? null;
  const ratio = ref ? cost.gastat / ref : 0;
  const prop = cost.limit != null && ratio >= 0.9;
  return (
    <div className={`min-w-0 ${className}`}>
      <p className="flex items-center gap-6 text-[11px] text-text-secondary">
        <Coins size={12} className="text-text-tertiary" aria-hidden /> Cost
      </p>
      <p className="mt-4 flex items-baseline gap-6 tabular-nums">
        <span className={`text-[18px] font-semibold tracking-[-0.3px] leading-none ${prop ? "text-red-700" : "text-text-primary"}`}>{formatCost(cost.gastat, m)}</span>
        {cost.estimat != null && <span className="text-[11px] text-text-tertiary">de ≈ {formatCost(cost.estimat, m)}</span>}
      </p>
      {cost.limit != null && (
        <p className={`text-[11px] mt-4 ${prop ? "text-red-700 font-medium" : "text-text-tertiary"}`}>
          Límit {formatCost(cost.limit, m)} · {formatPct(Math.min(1, ratio))} usat
        </p>
      )}
      {cost.detall && <p className="text-[11px] text-text-tertiary mt-2 leading-snug">{cost.detall}</p>}
    </div>
  );
}

// ─── Panell d'una feina ───────────────────────────────────────────────────────

export interface JobView {
  id: string;
  titol: string;
  estat: JobEstat;
  /** Etiqueta d'estat específica («Esperant GPU», «Transcrivint») */
  estatLabel?: string;
  fet?: number;
  total?: number | null;
  unitat?: string;
  fase?: string | null;
  fases?: FaseJob[];
  iniciat?: string | Date | null;
  actualitzat?: string | Date | null;
  acabat?: string | Date | null;
  /** Segons restants */
  eta?: number | null;
  cost?: CostView | null;
  caps?: CapView[];
  /** Xifres de l'execució («Analitzats 128», «Alertes noves 7») */
  stats?: Array<{ label: string; value: React.ReactNode }>;
  error?: string | null;
  /** Avisos no fatals (p. ex. documents omesos) */
  avisos?: string[];
}

/**
 * Panell d'una feina de fons. Mostra l'estat, el progrés (si és activa) o el
 * resultat de la darrera execució, el cost i els límits, i les accions.
 * Les accions es mostren segons l'estat: inicia / pausa / reprèn / cancel·la /
 * torna-ho a provar.
 */
export function JobPanel({
  job,
  title,
  description,
  icon,
  ara,
  onStart,
  startLabel = "Inicia",
  startIcon,
  onPause,
  onResume,
  onCancel,
  onRetry,
  busy,
  disabled,
  disabledReason,
  extraActions,
  children,
  className = "",
}: {
  job: JobView;
  title?: React.ReactNode;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  ara?: Date;
  onStart?: () => void;
  startLabel?: string;
  startIcon?: React.ReactNode;
  onPause?: () => void;
  onResume?: () => void;
  onCancel?: () => void;
  onRetry?: () => void;
  /** Hi ha una petició en vol (els botons queden ocupats) */
  busy?: boolean;
  /** No es pot iniciar (sense permís, límit esgotat...) */
  disabled?: boolean;
  disabledReason?: string;
  extraActions?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  const e = JOB_ESTATS[job.estat];
  const actiu = job.estat === "running" || job.estat === "queued";
  const ref = job.acabat ?? job.actualitzat ?? job.iniciat;
  const durada = job.iniciat && job.acabat ? (new Date(job.acabat).getTime() - new Date(job.iniciat).getTime()) / 1000 : null;
  const iconTone: Record<Tone, string> = {
    neutral: "bg-slate-100 text-slate-600",
    brand: "bg-brand-light text-brand",
    success: "bg-emerald-50 text-emerald-700",
    warning: "bg-amber-50 text-amber-700",
    danger: "bg-red-50 text-red-700",
    info: "bg-sky-50 text-sky-700",
    progress: "bg-indigo-50 text-indigo-700",
  };

  return (
    <section
      aria-label={typeof title === "string" ? title : job.titol}
      className={`rounded-card border bg-surface shadow-card min-w-0 ${job.estat === "error" ? "border-red-200" : actiu ? "border-indigo-200" : "border-border"} ${className}`}
    >
      <div className="flex flex-wrap items-start gap-x-12 gap-y-10 px-16 sm:px-20 pt-16">
        <span className={`w-[36px] h-[36px] rounded-small flex items-center justify-center shrink-0 ${iconTone[e.tone]}`} aria-hidden>
          {icon ?? ESTAT_ICON[job.estat]}
        </span>
        <div className="flex-1 min-w-[180px]">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
            <h3 className="text-[14px] font-semibold text-text-primary leading-snug">{title ?? job.titol}</h3>
            <JobStatusBadge estat={job.estat} label={job.estatLabel} size="xs" />
          </div>
          {description && <p className="text-[12px] text-text-secondary mt-3 leading-relaxed max-w-[640px]">{description}</p>}
          {ref && (
            <p className="text-[11px] text-text-tertiary mt-4 tabular-nums" suppressHydrationWarning>
              {actiu ? "Iniciada" : job.estat === "idle" ? "Darrera execució" : "Acabada"} {formatRelatiu(actiu ? job.iniciat ?? ref : ref, ara)}
              {durada != null && !actiu && ` · durada ${formatDurada(durada)}`}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-6 w-full sm:w-auto">
          {extraActions}
          {actiu && onPause && (
            <ActionButton size="sm" variant="secondary" onClick={onPause} disabled={busy}>
              <Pause size={12} aria-hidden /> Pausa
            </ActionButton>
          )}
          {job.estat === "paused" && onResume && (
            <ActionButton size="sm" onClick={onResume} loading={busy}>
              <Play size={12} aria-hidden /> Reprèn
            </ActionButton>
          )}
          {(actiu || job.estat === "paused") && onCancel && (
            <ActionButton size="sm" variant="ghost" onClick={onCancel} disabled={busy} className="!text-red-700 hover:!text-red-800 hover:!bg-red-50">
              <Square size={11} aria-hidden /> Cancel·la
            </ActionButton>
          )}
          {job.estat === "error" && onRetry && (
            <ActionButton size="sm" variant="secondary" onClick={onRetry} loading={busy}>
              <RotateCcw size={12} aria-hidden /> Torna-ho a provar
            </ActionButton>
          )}
          {!actiu && job.estat !== "paused" && onStart && !(job.estat === "error" && onRetry) && (
            <ActionButton size="sm" onClick={onStart} loading={busy} disabled={disabled} title={disabled ? disabledReason : undefined}>
              {!busy && (startIcon ?? <Play size={12} aria-hidden />)} {startLabel}
            </ActionButton>
          )}
        </div>
      </div>

      <div className="px-16 sm:px-20 pb-16 pt-14 space-y-14" aria-live="polite">
        {(actiu || job.estat === "paused") && (
          <JobProgress
            estat={job.estat}
            fet={job.fet ?? 0}
            total={job.total ?? null}
            unitat={job.unitat}
            fase={job.fase}
            eta={job.eta}
            label={`Progrés: ${job.titol}`}
          />
        )}
        {job.fases && job.fases.length > 0 && <JobPhases fases={job.fases} label={`Fases: ${job.titol}`} />}

        {job.error && (
          <div role="alert" className="flex items-start gap-8 rounded-small border border-red-200 bg-red-50 px-12 py-10">
            <CircleX size={14} className="text-red-600 shrink-0 mt-[1px]" aria-hidden />
            <p className="text-[12px] text-red-800 break-words">{job.error}</p>
          </div>
        )}
        {job.avisos && job.avisos.length > 0 && (
          <details className="group rounded-small border border-amber-200 bg-amber-50 px-12 py-8">
            <summary className="cursor-pointer text-[12px] font-medium text-amber-800 flex items-center gap-6 list-none [&::-webkit-details-marker]:hidden">
              <TriangleAlert size={13} aria-hidden /> {job.avisos.length === 1 ? "1 avís" : `${job.avisos.length} avisos`}
              <span className="ml-auto text-[11px] text-amber-700 group-open:hidden">Mostra</span>
            </summary>
            <ul className="mt-6 space-y-3 text-[12px] text-amber-900 list-disc pl-16">
              {job.avisos.slice(0, 8).map((a, i) => (
                <li key={i} className="break-words">{a}</li>
              ))}
            </ul>
          </details>
        )}

        {(job.cost || (job.caps && job.caps.length > 0) || (job.stats && job.stats.length > 0)) && (
          <div className={`grid grid-cols-1 ${job.cost ? "sm:grid-cols-[minmax(140px,180px)_1fr]" : ""} gap-x-20 gap-y-14 pt-12 border-t border-border`}>
            {job.cost && <CostSummary cost={job.cost} />}
            <div className="space-y-12 min-w-0">
              {job.stats && job.stats.length > 0 && (
                <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-12 gap-y-8">
                  {job.stats.map((s) => (
                    <div key={s.label} className="min-w-0">
                      <dt className="text-[11px] text-text-secondary truncate">{s.label}</dt>
                      <dd className="text-[14px] font-semibold text-text-primary tabular-nums mt-1">{s.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {job.caps && job.caps.length > 0 && (
                <div className="grid sm:grid-cols-2 gap-x-16 gap-y-10">
                  {job.caps.map((c) => (
                    <CapMeter key={c.key} cap={c} />
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
        {children}
      </div>
    </section>
  );
}

// ─── Fila compacta i resum de cua ─────────────────────────────────────────────

/** Fila compacta d'una feina dins d'una llista (vídeos d'una sessió, documents...). */
export function JobRow({
  job,
  meta,
  actions,
  ara,
  className = "",
}: {
  job: JobView;
  /** Metadades a la dreta del títol («2 h 14 min d'àudio») */
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  ara?: Date;
  className?: string;
}) {
  const actiu = job.estat === "running" || job.estat === "queued";
  const pct = job.total ? Math.floor(((job.fet ?? 0) / job.total) * 100) : null;
  return (
    <div className={`px-14 sm:px-16 py-12 min-w-0 ${className}`}>
      <div className="flex flex-wrap items-center gap-x-10 gap-y-6">
        <span className={`shrink-0 ${JOB_ESTATS[job.estat].tone === "danger" ? "text-red-600" : JOB_ESTATS[job.estat].tone === "success" ? "text-emerald-600" : actiu ? "text-indigo-600" : "text-text-tertiary"}`}>
          {ESTAT_ICON[job.estat]}
        </span>
        <span className="flex-1 min-w-[140px] text-[13px] font-medium text-text-primary truncate" title={job.titol}>
          {job.titol}
        </span>
        {meta && <span className="text-[11px] text-text-tertiary tabular-nums whitespace-nowrap">{meta}</span>}
        <JobStatusBadge estat={job.estat} label={job.estatLabel} size="xs" />
        {actions && <span className="flex items-center gap-4">{actions}</span>}
      </div>
      {actiu && (
        <div className="mt-8 pl-24 flex items-center gap-10">
          <JobProgress compact estat={job.estat} fet={job.fet ?? 0} total={job.total ?? null} label={`Progrés: ${job.titol}`} className="flex-1" />
          <span className="text-[11px] tabular-nums text-text-secondary w-[36px] text-right">{pct !== null ? `${pct}%` : "…"}</span>
        </div>
      )}
      {(job.fase || job.error || (!actiu && (job.acabat || job.actualitzat))) && (
        <p className={`mt-4 pl-24 text-[11px] truncate ${job.error ? "text-red-700" : "text-text-secondary"}`} suppressHydrationWarning>
          {job.error ?? (actiu ? job.fase : `${job.fase ? `${job.fase} · ` : ""}${formatRelatiu((job.acabat ?? job.actualitzat)!, ara)}`)}
        </p>
      )}
    </div>
  );
}

/**
 * Resum agregat d'una cua de feines: barra segmentada per estat, recomptes i
 * progrés global. Per a «Transcriu tots els plens», «Analitza-ho tot»...
 */
export function JobQueueSummary({
  jobs,
  titol = "Cua de feines",
  unitat = "feines",
  cost,
  caps,
  actions,
  className = "",
}: {
  jobs: Array<Pick<JobView, "estat" | "fet" | "total">>;
  titol?: React.ReactNode;
  unitat?: string;
  cost?: CostView | null;
  caps?: CapView[];
  actions?: React.ReactNode;
  className?: string;
}) {
  const ordre: JobEstat[] = ["done", "partial", "running", "queued", "paused", "error", "cancelled", "idle"];
  const comptes = ordre.map((k) => ({ k, n: jobs.filter((j) => j.estat === k).length })).filter((c) => c.n > 0);
  const total = jobs.length || 1;
  const fetes = jobs.filter((j) => j.estat === "done" || j.estat === "partial").length;
  const parcial = jobs.reduce((s, j) => s + (j.estat === "running" && j.total ? Math.min(1, (j.fet ?? 0) / j.total) : 0), 0);
  const global = (fetes + parcial) / total;
  const enCurs = jobs.filter((j) => j.estat === "running").length;
  return (
    <section className={`rounded-card border border-border bg-surface shadow-card px-16 sm:px-20 py-16 min-w-0 ${className}`} aria-label={typeof titol === "string" ? titol : "Resum de la cua"}>
      <div className="flex flex-wrap items-start justify-between gap-x-16 gap-y-10">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary">{titol}</p>
          <p className="mt-6 flex items-baseline gap-8 tabular-nums">
            <span className="text-[26px] font-semibold tracking-[-0.6px] text-text-primary leading-none">{formatPct(global)}</span>
            <span className="text-[12px] text-text-secondary">
              {formatNum(fetes)} de {formatNum(jobs.length)} {unitat}
              {enCurs > 0 && <> · <span className="text-indigo-700 font-medium">{enCurs} en curs</span></>}
            </span>
          </p>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-6">{actions}</div>}
      </div>
      <div
        role="progressbar"
        aria-label={`Progrés global: ${formatPct(global)}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(global * 100)}
        className="mt-12 flex h-[8px] w-full rounded-full overflow-hidden bg-slate-100 gap-[2px]"
      >
        {comptes.map((c) => (
          <span
            key={c.k}
            title={`${JOB_ESTATS[c.k].label}: ${c.n}`}
            className={`h-full transition-all duration-500 motion-reduce:transition-none ${c.k === "running" ? "animate-pulse motion-reduce:animate-none" : ""}`}
            style={{ width: `${(c.n / total) * 100}%`, background: c.k === "idle" ? "#e2e8f0" : BAR_COLOR[c.k] }}
          />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-14 gap-y-4 mt-10" aria-label="Feines per estat">
        {comptes.map((c) => (
          <li key={c.k} className="inline-flex items-center gap-5 text-[11px] text-text-secondary">
            <span className="w-[8px] h-[8px] rounded-[2px]" style={{ background: c.k === "idle" ? "#cbd5e1" : BAR_COLOR[c.k] }} aria-hidden />
            {JOB_ESTATS[c.k].label}
            <span className="font-semibold text-text-primary tabular-nums">{c.n}</span>
          </li>
        ))}
      </ul>
      {(cost || (caps && caps.length > 0)) && (
        <div className="grid grid-cols-1 sm:grid-cols-[minmax(140px,180px)_1fr] gap-x-20 gap-y-12 mt-14 pt-12 border-t border-border">
          {cost ? <CostSummary cost={cost} /> : <span className="hidden sm:block" />}
          {caps && caps.length > 0 && (
            <div className="grid sm:grid-cols-2 gap-x-16 gap-y-10 content-start">
              {caps.map((c) => (
                <CapMeter key={c.key} cap={c} />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
