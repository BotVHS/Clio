"use client";

/**
 * Panell d'estat de les sincronitzacions (aspecte de «status page»): estat
 * global, i per a cada font la salut de les darreres execucions, la darrera
 * execució (quan, durada, creats/actualitzats, errors), el progrés en temps
 * real si n'hi ha una en curs i les accions «Sincronitza ara» / «Cancel·la».
 */

import { useState } from "react";
import { CircleAlert, CircleCheck, CircleX, LoaderCircle, Play, RefreshCw, Square, TriangleAlert } from "lucide-react";
import { StatusBadge, type Tone } from "../badges";
import { CADENCIA_LABELS, ESTAT_SYNC_LABELS, type CadenciaSync, type EstatSync } from "@/lib/parlament-sync-tipus";
import { VizEmptyState } from "./illustrations";
import { TempsRelatiu } from "./primitives";
import { formatDuradaMs, formatNum, formatPct } from "./format";

export interface SyncExecucio {
  id?: string;
  inici: string;
  fi?: string | null;
  estat: EstatSync;
  duradaMs?: number | null;
  creats?: number;
  actualitzats?: number;
  errors?: string[];
  /** Error fatal (l'execució s'ha aturat) */
  error?: string | null;
}

export interface SyncFontStatus {
  clau: string;
  titol: string;
  descripcio?: string | null;
  cadencia: CadenciaSync;
  /** Execucions, de la més antiga a la més recent (o qualsevol ordre: s'ordenen per `inici`) */
  historial: SyncExecucio[];
  /** Progrés de l'execució en curs */
  progres?: { fet: number; total?: number | null; fase?: string | null } | null;
  properaExecucio?: string | null;
  /** Font desactivada a l'espai */
  desactivada?: boolean;
  /** Fi de la darrera execució correcta (si la darrera no ho ha estat) */
  darreraCorrecta?: string | null;
}

const ESTAT_TONE: Record<EstatSync, Tone> = { EN_CURS: "progress", OK: "success", AMB_ERRORS: "warning", PARCIAL: "warning", ERROR: "danger", CANCELLADA: "neutral" };
const BAR_CLS: Record<EstatSync, string> = {
  OK: "bg-emerald-500",
  AMB_ERRORS: "bg-amber-400",
  PARCIAL: "bg-amber-400",
  ERROR: "bg-red-500",
  CANCELLADA: "bg-slate-300",
  EN_CURS: "bg-indigo-500 animate-pulse motion-reduce:animate-none",
};

function ordena(h: SyncExecucio[]): SyncExecucio[] {
  return [...h].sort((a, b) => (a.inici < b.inici ? -1 : 1));
}

/** Estat global de totes les fonts. */
function estatGlobal(fonts: SyncFontStatus[]): { tone: Tone; titol: string; icon: React.ReactNode } {
  const darrers = fonts.filter((f) => !f.desactivada).map((f) => ordena(f.historial).at(-1)?.estat);
  const enCurs = darrers.filter((e) => e === "EN_CURS").length;
  const errors = darrers.filter((e) => e === "ERROR").length;
  const avisos = darrers.filter((e) => e === "AMB_ERRORS" || e === "PARCIAL").length;
  if (errors) return { tone: "danger", titol: `${errors === 1 ? "1 font ha fallat" : `${errors} fonts han fallat`}`, icon: <CircleX size={20} aria-hidden /> };
  if (enCurs) return { tone: "progress", titol: `Sincronitzant ${enCurs === 1 ? "1 font" : `${enCurs} fonts`}…`, icon: <LoaderCircle size={20} className="animate-spin motion-reduce:animate-none" aria-hidden /> };
  if (avisos) return { tone: "warning", titol: `${avisos === 1 ? "1 font amb incidències" : `${avisos} fonts amb incidències`}`, icon: <TriangleAlert size={20} aria-hidden /> };
  return { tone: "success", titol: "Totes les fonts funcionen correctament", icon: <CircleCheck size={20} aria-hidden /> };
}

const BANNER: Record<Tone, string> = {
  success: "bg-emerald-50 border-emerald-200 text-emerald-800",
  warning: "bg-amber-50 border-amber-200 text-amber-800",
  danger: "bg-red-50 border-red-200 text-red-800",
  progress: "bg-indigo-50 border-indigo-200 text-indigo-800",
  info: "bg-sky-50 border-sky-200 text-sky-800",
  neutral: "bg-slate-50 border-slate-200 text-slate-700",
  brand: "bg-brand-light border-brand/20 text-brand",
};

/** Barres de salut de les darreres `n` execucions (estil «uptime»). */
export function HealthBars({ historial, n = 30, ara }: { historial: SyncExecucio[]; n?: number; ara?: Date }) {
  const h = ordena(historial).slice(-n);
  const buits = Math.max(0, n - h.length);
  const ok = h.filter((x) => x.estat === "OK").length;
  const finals = h.filter((x) => x.estat !== "EN_CURS").length;
  return (
    <div className="min-w-0">
      <div className="flex items-end gap-[2px] h-[24px]" role="img" aria-label={`Darreres ${h.length} execucions: ${ok} correctes${finals ? ` (${formatPct(ok / finals)})` : ""}`}>
        {Array.from({ length: buits }, (_, i) => (
          <span key={`b${i}`} className="flex-1 min-w-[3px] h-full rounded-[2px] bg-slate-100" />
        ))}
        {h.map((x, i) => (
          <span
            key={x.id ?? `${x.inici}-${i}`}
            title={`${new Date(x.inici).toLocaleString("ca-ES")} · ${ESTAT_SYNC_LABELS[x.estat]}${x.duradaMs ? ` · ${formatDuradaMs(x.duradaMs)}` : ""}${x.errors?.length ? ` · ${x.errors.length} errors` : ""}`}
            className={`flex-1 min-w-[3px] h-full rounded-[2px] hover:opacity-80 ${BAR_CLS[x.estat]}`}
          />
        ))}
      </div>
      <div className="flex justify-between mt-4 text-[10.5px] text-text-tertiary tabular-nums">
        <span>{h[0] ? <TempsRelatiu data={h[0].inici} ara={ara} /> : `${n} execucions`}</span>
        <span>{finals ? `${formatPct(ok / finals)} correctes` : "—"}</span>
        <span>Ara</span>
      </div>
    </div>
  );
}

/**
 * Panell d'estat de les fonts. `onRun(clau)` i `onCancel(clau)` habiliten les
 * accions; `running` marca les fonts amb una petició en vol (botó ocupat).
 */
export function SyncStatusPanel({
  fonts,
  ara,
  onRun,
  onCancel,
  onRunAll,
  onDetail,
  runDisabled,
  running = [],
  loading,
  error,
  onRetry,
  className = "",
}: {
  fonts: SyncFontStatus[];
  ara?: Date;
  onRun?: (clau: string) => void;
  onCancel?: (clau: string) => void;
  onRunAll?: () => void;
  /** Obre el detall de la darrera execució d'una font */
  onDetail?: (clau: string) => void;
  /** Desactiva «Sincronitza ara» (p. ex. l'espai no té legislatura) */
  runDisabled?: boolean;
  running?: string[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  className?: string;
}) {
  if (error) {
    return (
      <div role="alert" className={`flex items-start gap-10 rounded-card border border-red-200 bg-red-50 px-16 py-14 ${className}`}>
        <CircleAlert size={16} className="text-red-600 shrink-0 mt-[1px]" aria-hidden />
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-semibold text-red-800">No s&apos;ha pogut carregar l&apos;estat de les sincronitzacions</p>
          <p className="text-[12px] text-red-700 mt-2">{error}</p>
        </div>
        {onRetry && (
          <button type="button" onClick={onRetry} className="inline-flex items-center gap-6 h-[30px] px-10 rounded-small border border-red-200 bg-surface text-[12px] font-semibold text-red-700 hover:bg-red-100">
            <RefreshCw size={12} aria-hidden /> Torna-ho a provar
          </button>
        )}
      </div>
    );
  }
  if (loading) {
    return (
      <div className={`rounded-card border border-border bg-surface shadow-card divide-y divide-border ${className}`} aria-busy="true" aria-label="Carregant">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="px-16 py-14 grid md:grid-cols-[1fr_260px] gap-12">
            <span className="space-y-6">
              <span className="block h-[12px] w-[40%] rounded bg-slate-100 animate-pulse motion-reduce:animate-none" />
              <span className="block h-[9px] w-[70%] rounded bg-slate-100 animate-pulse motion-reduce:animate-none" />
            </span>
            <span className="block h-[24px] rounded bg-slate-100 animate-pulse motion-reduce:animate-none" />
          </div>
        ))}
      </div>
    );
  }
  if (fonts.length === 0) return <VizEmptyState cas="sync" title="Cap font configurada" text="Les fonts de dades de parlament.cat apareixeran aquí quan s'activin." className={className} />;

  const g = estatGlobal(fonts);
  const darrera = fonts
    .flatMap((f) => f.historial)
    .map((x) => x.fi ?? x.inici)
    .sort()
    .at(-1);

  return (
    <div className={`rounded-card border border-border bg-surface shadow-card overflow-hidden ${className}`}>
      <div className={`flex flex-wrap items-center gap-12 px-16 sm:px-20 py-14 border-b ${BANNER[g.tone]}`} aria-live="polite">
        <span className="shrink-0">{g.icon}</span>
        <div className="flex-1 min-w-[180px]">
          <p className="text-[14px] font-semibold">{g.titol}</p>
          {darrera && (
            <p className="text-[12px] opacity-80 mt-1">
              Darrera activitat <TempsRelatiu data={darrera} ara={ara} />
            </p>
          )}
        </div>
        {onRunAll && (
          <button
            type="button"
            onClick={onRunAll}
            className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small bg-surface border border-current/20 text-[12px] font-semibold text-text-primary hover:shadow-card transition-shadow"
          >
            <RefreshCw size={13} aria-hidden /> Sincronitza-ho tot
          </button>
        )}
      </div>
      <ul className="divide-y divide-border">
        {fonts.map((f) => (
          <SyncFontRow key={f.clau} f={f} ara={ara} onRun={onRun} onCancel={onCancel} onDetail={onDetail} runDisabled={runDisabled} busy={running.includes(f.clau)} />
        ))}
      </ul>
    </div>
  );
}

function SyncFontRow({
  f, ara, onRun, onCancel, onDetail, runDisabled, busy,
}: { f: SyncFontStatus; ara?: Date; onRun?: (c: string) => void; onCancel?: (c: string) => void; onDetail?: (c: string) => void; runDisabled?: boolean; busy: boolean }) {
  const [obert, setObert] = useState(false);
  const h = ordena(f.historial);
  const darrer = h.at(-1);
  const enCurs = darrer?.estat === "EN_CURS";
  const errors = [...(darrer?.error ? [darrer.error] : []), ...(darrer?.errors ?? [])];
  const pct = f.progres?.total ? Math.min(100, Math.round((f.progres.fet / f.progres.total) * 100)) : null;
  return (
    <li className={`px-16 sm:px-20 py-14 ${f.desactivada ? "opacity-60" : ""}`}>
      <div className="grid md:grid-cols-[minmax(0,1fr)_minmax(200px,260px)_150px] gap-x-20 gap-y-12 items-start">
        {/* Font */}
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-6">
            <span className="text-[14px] font-semibold text-text-primary">{f.titol}</span>
            {darrer ? (
              <StatusBadge tone={ESTAT_TONE[darrer.estat]} dot size="xs">
                {ESTAT_SYNC_LABELS[darrer.estat]}
              </StatusBadge>
            ) : (
              <StatusBadge tone="neutral" size="xs">Mai executada</StatusBadge>
            )}
            <span className="text-[10.5px] font-semibold text-text-tertiary uppercase tracking-[0.8px]">{f.desactivada ? "Desactivada" : CADENCIA_LABELS[f.cadencia]}</span>
          </p>
          {f.descripcio && <p className="text-[12px] text-text-secondary mt-3 leading-relaxed">{f.descripcio}</p>}
          {darrer && (
            <dl className="flex flex-wrap gap-x-16 gap-y-4 mt-8 text-[11.5px]">
              <div className="flex gap-4">
                <dt className="text-text-tertiary">Darrera</dt>
                <dd className="text-text-primary font-medium"><TempsRelatiu data={darrer.inici} ara={ara} /></dd>
              </div>
              {!enCurs && (
                <div className="flex gap-4">
                  <dt className="text-text-tertiary">Durada</dt>
                  <dd className="text-text-primary font-medium tabular-nums">{formatDuradaMs(darrer.duradaMs)}</dd>
                </div>
              )}
              <div className="flex gap-4 tabular-nums">
                <dt className="sr-only">Registres</dt>
                <dd>
                  <span className="text-emerald-700 font-semibold">+{formatNum(darrer.creats ?? 0)}</span>
                  <span className="text-text-tertiary"> nous · </span>
                  <span className="text-text-primary font-semibold">{formatNum(darrer.actualitzats ?? 0)}</span>
                  <span className="text-text-tertiary"> actualitzats</span>
                </dd>
              </div>
              {errors.length > 0 && (
                <div>
                  <dt className="sr-only">Errors</dt>
                  <dd>
                    <button type="button" onClick={() => setObert((o) => !o)} aria-expanded={obert} className="text-red-700 font-semibold hover:underline underline-offset-2">
                      {errors.length === 1 ? "1 error" : `${errors.length} errors`}
                    </button>
                  </dd>
                </div>
              )}
              {f.darreraCorrecta && darrer && darrer.estat !== "OK" && !enCurs && (
                <div className="flex gap-4">
                  <dt className="text-text-tertiary">Darrera correcta</dt>
                  <dd className="text-text-secondary"><TempsRelatiu data={f.darreraCorrecta} ara={ara} /></dd>
                </div>
              )}
              {f.properaExecucio && !enCurs && (
                <div className="flex gap-4">
                  <dt className="text-text-tertiary">Propera</dt>
                  <dd className="text-text-secondary"><TempsRelatiu data={f.properaExecucio} ara={ara} /></dd>
                </div>
              )}
            </dl>
          )}
          {enCurs && (
            <div className="mt-10 max-w-[520px]">
              <div className="flex items-center justify-between text-[11.5px] mb-4">
                <span className="text-indigo-700 font-semibold first-letter:uppercase">{f.progres?.fase ?? "Sincronitzant…"}</span>
                <span className="tabular-nums text-text-secondary">
                  {pct !== null ? `${pct} %` : f.progres ? `${formatNum(f.progres.fet)} processats` : ""}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label={`Progrés de ${f.titol}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct ?? undefined}
                aria-valuetext={f.progres?.fase ?? undefined}
                className="h-[6px] rounded-full bg-indigo-100 overflow-hidden"
              >
                {pct !== null ? (
                  <div className="h-full rounded-full bg-indigo-500 transition-all duration-500 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
                ) : (
                  <div className="h-full w-1/3 rounded-full bg-indigo-500 animate-pulse motion-reduce:animate-none" />
                )}
              </div>
            </div>
          )}
        </div>
        {/* Salut */}
        <HealthBars historial={h} ara={ara} />
        {/* Accions */}
        <div className="flex flex-wrap md:flex-col md:items-end gap-6">
          {enCurs && onCancel ? (
            <button
              type="button"
              onClick={() => onCancel(f.clau)}
              disabled={busy}
              className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small border border-border bg-surface text-[12px] font-semibold text-text-secondary hover:text-red-700 hover:border-red-200 transition-colors"
            >
              <Square size={11} className="fill-current" aria-hidden /> Cancel·la
            </button>
          ) : onRun ? (
            <button
              type="button"
              onClick={() => onRun(f.clau)}
              disabled={busy || enCurs || f.desactivada || runDisabled}
              className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small bg-brand text-white text-[12px] font-semibold hover:bg-brand-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              {busy ? <LoaderCircle size={13} className="animate-spin motion-reduce:animate-none" aria-hidden /> : <Play size={12} className="fill-white" aria-hidden />}
              Sincronitza ara
            </button>
          ) : null}
          {onDetail && darrer && (
            <button type="button" onClick={() => onDetail(f.clau)} className="inline-flex items-center h-[28px] px-8 rounded-small text-[12px] font-semibold text-text-secondary hover:text-brand hover:bg-brand-light transition-colors">
              Detall
            </button>
          )}
        </div>
      </div>
      {obert && errors.length > 0 && (
        <ul className="mt-10 rounded-small border border-red-200 bg-red-50/60 divide-y divide-red-100 max-h-[220px] overflow-auto">
          {errors.map((e, i) => (
            <li key={i} className="px-10 py-6 text-[11.5px] font-mono text-red-800 break-words">
              {e}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/**
 * Versió compacta per a targetes (Inici): punt d'estat, font, darrera
 * execució i mini-barres de salut de les darreres execucions.
 */
export function SyncCompactList({ fonts, ara, n = 12, className = "" }: { fonts: SyncFontStatus[]; ara?: Date; n?: number; className?: string }) {
  if (fonts.length === 0) return <VizEmptyState cas="sync" compact bordered={false} title="Cap font configurada" className={className} />;
  return (
    <ul className={`divide-y divide-border -my-4 ${className}`}>
      {fonts.map((f) => {
        const h = ordena(f.historial);
        const d = h.at(-1);
        const ultimes = h.slice(-n);
        return (
          <li key={f.clau} className="flex items-center gap-10 py-10">
            <span className={`w-[8px] h-[8px] rounded-full shrink-0 ${d ? BAR_CLS[d.estat] : "bg-slate-300"}`} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium text-text-primary truncate">{f.titol}</span>
              <span className="block text-[11px] text-text-tertiary truncate">
                {d ? (
                  <>
                    {ESTAT_SYNC_LABELS[d.estat]} · <TempsRelatiu data={d.inici} ara={ara} />
                    {d.estat !== "EN_CURS" ? ` · +${formatNum(d.creats ?? 0)} nous` : ""}
                  </>
                ) : (
                  "Encara no s'ha executat"
                )}
              </span>
            </span>
            {ultimes.length > 0 && (
              <span className="hidden sm:flex items-end gap-[2px] h-[16px] shrink-0" role="img" aria-label={`Darreres ${ultimes.length} execucions: ${ultimes.filter((x) => x.estat === "OK").length} correctes`}>
                {Array.from({ length: Math.max(0, n - ultimes.length) }, (_, i) => (
                  <span key={`b${i}`} className="w-[4px] h-full rounded-[1px] bg-slate-100" />
                ))}
                {ultimes.map((x, i) => (
                  <span key={x.id ?? i} className={`w-[4px] h-full rounded-[1px] ${BAR_CLS[x.estat]}`} />
                ))}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
