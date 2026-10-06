"use client";

/**
 * Peces genèriques de la UI de permisos del Parlament (independents del
 * contracte de l'API): control de nivell, cel·la de mapa de calor, xips de
 * rol i d'àmbit, vigència, estat del membre, resum de canvis, barra de desar,
 * cadena de raons de l'explicador i bàner de previsualització.
 *
 * Els nivells es reben com a opcions ordenades (`LevelOption[]`) amb un rang
 * 0..n: la paleta és una rampa monocroma de la marca (més fosc = més accés),
 * llegible com a mapa de calor i amb contrast AA en tots els esglaons.
 */

import { useEffect, useId, useRef } from "react";
import { AlertTriangle, ArrowRight, Ban, Check, CircleSlash, Clock, Eye, Lock, Minus, PauseCircle, Plus, ShieldAlert, ShieldCheck, X } from "lucide-react";
import { ActionButton, StatusBadge, TONE_CLASSES, type Tone } from "../ui";
import { dataCurta, diesFins, plural, relatiuDies } from "./format";

// ─── Nivells ─────────────────────────────────────────────────────────────────

export interface LevelOption<K extends string = string> {
  key: K;
  label: string;
  /** 0 = cap accés; com més alt, més accés */
  rank: number;
  hint?: string;
}

/** Rampa de la marca per rang (0..3+). Fons + text amb contrast AA. */
const RAMP = [
  { cell: "bg-slate-50 text-slate-500", seg: "bg-surface text-slate-700 shadow-card", dot: "bg-slate-300", border: "border-slate-200" },
  { cell: "bg-brand-light text-brand", seg: "bg-brand-light text-brand shadow-card", dot: "bg-[#7fa6d1]", border: "border-brand/20" },
  { cell: "bg-[#b9d0ea] text-[#0a3a63]", seg: "bg-[#b9d0ea] text-[#0a3a63] shadow-card", dot: "bg-[#3f78b4]", border: "border-[#9dbbe0]" },
  { cell: "bg-brand text-white", seg: "bg-brand text-white shadow-card", dot: "bg-brand", border: "border-brand" },
] as const;

export function rampa(rank: number) {
  return RAMP[Math.max(0, Math.min(RAMP.length - 1, rank))];
}

/** Escala proporcional al nombre de nivells (si n'hi ha 3, el darrer és el més fosc). */
function rangVisual(rank: number, total: number) {
  if (total <= 1) return 0;
  return Math.round((rank / (total - 1)) * (RAMP.length - 1));
}

/**
 * Control segmentat de nivell (Cap · Veure · Editar · Gestionar).
 * role="radiogroup" amb fletxes, Inici/Fi; els nivells per sobre de `max`
 * (guarda d'escalada) queden bloquejats amb el motiu al title.
 */
export function LevelControl<K extends string>({
  options,
  value,
  onChange,
  label,
  max,
  maxReason = "No pots concedir més accés del que tens",
  disabled,
  inherited,
  size = "md",
  fullWidth,
  className = "",
}: {
  options: LevelOption<K>[];
  value: K;
  onChange: (v: K) => void;
  /** Nom accessible (p. ex. «Nivell d'accés: Iniciatives») */
  label: string;
  /** Rang màxim que es pot triar */
  max?: number;
  maxReason?: string;
  disabled?: boolean;
  /** El valor ve heretat (es dibuixa amb vora discontínua) */
  inherited?: boolean;
  size?: "sm" | "md";
  fullWidth?: boolean;
  className?: string;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const total = options.length;
  const enabled = (o: LevelOption<K>) => !disabled && (max === undefined || o.rank <= max);
  const idx = Math.max(0, options.findIndex((o) => o.key === value));

  function move(from: number, dir: 1 | -1 | "first" | "last") {
    const order = options.map((_, i) => i);
    const cands = dir === "first" ? order : dir === "last" ? [...order].reverse() : null;
    let next = -1;
    if (cands) next = cands.find((i) => enabled(options[i])) ?? -1;
    else {
      const step = dir as 1 | -1;
      for (let i = from + step; i >= 0 && i < total; i += step) {
        if (enabled(options[i])) {
          next = i;
          break;
        }
      }
    }
    if (next >= 0) {
      onChange(options[next].key);
      refs.current[next]?.focus();
    }
  }

  const h = size === "sm" ? "h-[26px] text-[11px] px-8" : "h-[30px] text-[12px] px-10";
  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      className={`${fullWidth ? "flex w-full" : "inline-flex"} p-[3px] gap-2 rounded-small border bg-slate-100 ${inherited ? "border-dashed border-slate-300" : "border-border"} ${className}`}
    >
      {options.map((o, i) => {
        const on = i === idx;
        const ok = enabled(o);
        const blocked = !disabled && max !== undefined && o.rank > max;
        const r = rampa(rangVisual(o.rank, total));
        return (
          <button
            key={o.key}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            disabled={!ok && !on}
            title={blocked ? `${o.label}: ${maxReason}` : o.hint ?? o.label}
            onClick={() => ok && onChange(o.key)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                e.preventDefault();
                move(i, 1);
              } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                e.preventDefault();
                move(i, -1);
              } else if (e.key === "Home") {
                e.preventDefault();
                move(i, "first");
              } else if (e.key === "End") {
                e.preventDefault();
                move(i, "last");
              }
            }}
            className={`${fullWidth ? "flex-1" : ""} inline-flex items-center justify-center gap-4 ${h} rounded-[6px] font-semibold whitespace-nowrap transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-1 ${
              on ? r.seg : ok ? "text-text-secondary hover:text-text-primary hover:bg-surface/70" : "text-text-tertiary/70 cursor-not-allowed"
            }`}
          >
            {blocked && <Lock size={10} aria-hidden />}
            {o.label}
            {blocked && <span className="sr-only"> (bloquejat: {maxReason})</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Xip de nivell de només lectura (rampa de la marca). */
export function LevelChip({ label, rank, total = 4, size = "sm", className = "" }: { label: string; rank: number; total?: number; size?: "xs" | "sm"; className?: string }) {
  const r = rampa(rangVisual(rank, total));
  return (
    <span className={`inline-flex items-center rounded-pill font-semibold whitespace-nowrap ${size === "xs" ? "h-[18px] px-6 text-[10px]" : "h-[22px] px-8 text-[11px]"} ${r.cell} ${className}`}>
      {label}
    </span>
  );
}

/** Llegenda de la rampa de nivells (per al mapa de calor). */
export function LevelLegend({ options, className = "" }: { options: LevelOption[]; className?: string }) {
  return (
    <ul className={`flex flex-wrap items-center gap-x-12 gap-y-6 text-[11px] text-text-secondary ${className}`} aria-label="Llegenda de nivells">
      {options.map((o) => (
        <li key={o.key} className="flex items-center gap-5">
          <span className={`w-[14px] h-[14px] rounded-[4px] border ${rampa(rangVisual(o.rank, options.length)).cell} ${rampa(rangVisual(o.rank, options.length)).border}`} aria-hidden />
          {o.label}
        </li>
      ))}
      <li className="flex items-center gap-5">
        <OverrideMark kind="grant" /> Concessió individual
      </li>
      <li className="flex items-center gap-5">
        <OverrideMark kind="deny" /> Denegació individual
      </li>
    </ul>
  );
}

/** Cel·la del mapa de calor de permisos efectius. */
export function HeatCell({
  label,
  rank,
  total = 4,
  override,
  title,
  onClick,
  compact,
}: {
  label: string;
  rank: number;
  total?: number;
  override?: "grant" | "deny" | null;
  title?: string;
  onClick?: () => void;
  compact?: boolean;
}) {
  const r = rampa(rangVisual(rank, total));
  const cls = `relative w-full inline-flex items-center justify-center ${compact ? "h-[26px] text-[10px]" : "h-[30px] text-[11px]"} rounded-[6px] font-semibold ${r.cell} ${
    override ? "ring-2 ring-inset " + (override === "grant" ? "ring-emerald-500" : "ring-red-500") : ""
  }`;
  const content = (
    <>
      {label}
      {override && (
        <span className="absolute -top-4 -right-4">
          <OverrideMark kind={override} />
        </span>
      )}
    </>
  );
  if (onClick) {
    return (
      <button type="button" onClick={onClick} title={title} className={`${cls} hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 transition motion-reduce:transition-none`}>
        {content}
      </button>
    );
  }
  return (
    <span className={cls} title={title}>
      {content}
    </span>
  );
}

export function OverrideMark({ kind }: { kind: "grant" | "deny" }) {
  return (
    <span
      className={`inline-flex items-center justify-center w-[14px] h-[14px] rounded-full text-white ${kind === "grant" ? "bg-emerald-600" : "bg-red-600"}`}
      aria-label={kind === "grant" ? "Concessió individual" : "Denegació individual"}
      role="img"
    >
      {kind === "grant" ? <Plus size={9} strokeWidth={3} aria-hidden /> : <Minus size={9} strokeWidth={3} aria-hidden />}
    </span>
  );
}

// ─── Rols i àmbits ───────────────────────────────────────────────────────────

/** Mostra de color del rol. */
export function RoleSwatch({ color, size = 10, className = "" }: { color?: string | null; size?: number; className?: string }) {
  return <span aria-hidden className={`inline-block rounded-[3px] shrink-0 ${className}`} style={{ width: size, height: size, background: color || "#94a3b8" }} />;
}

/** Xip de rol: mostra de color + nom (+ cadenat si és protegit). */
export function RoleChip({ nom, color, protegit, onRemove, title }: { nom: string; color?: string | null; protegit?: boolean; onRemove?: () => void; title?: string }) {
  return (
    <span title={title} className="inline-flex items-center gap-5 h-[22px] pl-6 pr-8 rounded-pill border border-border bg-surface text-[11px] font-semibold text-text-primary whitespace-nowrap max-w-full">
      <RoleSwatch color={color} size={8} />
      <span className="truncate">{nom}</span>
      {protegit && <Lock size={9} className="text-text-tertiary shrink-0" aria-label="Rol protegit" />}
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={`Treure el rol ${nom}`} className="-mr-4 ml-2 w-[16px] h-[16px] rounded-full inline-flex items-center justify-center text-text-tertiary hover:text-red-600 hover:bg-red-50">
          <X size={10} aria-hidden />
        </button>
      )}
    </span>
  );
}

/** Llista de xips amb «+N» quan n'hi ha massa. */
export function ChipList({ children, max = 3, className = "", empty }: { children: React.ReactNode[]; max?: number; className?: string; empty?: React.ReactNode }) {
  if (children.length === 0) return <>{empty ?? null}</>;
  const visibles = children.slice(0, max);
  const resta = children.length - visibles.length;
  return (
    <span className={`flex flex-wrap items-center gap-4 min-w-0 ${className}`}>
      {visibles}
      {resta > 0 && (
        <span className="inline-flex items-center h-[22px] px-6 rounded-pill bg-slate-100 text-[11px] font-semibold text-text-secondary tabular-nums" title={`${resta} més`}>
          +{resta}
        </span>
      )}
    </span>
  );
}

/** Xip d'àmbit (òrgan, comissió, tipologia d'iniciativa). */
export function ScopeChip({ label, kind, title }: { label: string; kind?: string; title?: string }) {
  return (
    <span title={title ?? (kind ? `${kind}: ${label}` : label)} className="inline-flex items-center gap-4 h-[22px] px-7 rounded-[6px] border border-dashed border-slate-300 bg-slate-50 text-[11px] font-medium text-slate-700 whitespace-nowrap max-w-[180px]">
      {kind && <span className="text-[10px] font-bold uppercase tracking-[0.6px] text-text-tertiary">{kind}</span>}
      <span className="truncate">{label}</span>
    </span>
  );
}

// ─── Vigència i estat ────────────────────────────────────────────────────────

export type MemberStatus = "actiu" | "suspes" | "caducat" | "pendent";

const STATUS_META: Record<MemberStatus, { label: string; tone: Tone; icon: React.ReactNode }> = {
  actiu: { label: "Actiu", tone: "success", icon: <Check size={10} aria-hidden /> },
  suspes: { label: "Suspès", tone: "danger", icon: <PauseCircle size={10} aria-hidden /> },
  caducat: { label: "Caducat", tone: "neutral", icon: <Clock size={10} aria-hidden /> },
  pendent: { label: "Pendent", tone: "info", icon: <Clock size={10} aria-hidden /> },
};

export function MemberStatusBadge({ status, size = "sm" }: { status: MemberStatus; size?: "xs" | "sm" }) {
  const m = STATUS_META[status];
  return (
    <StatusBadge tone={m.tone} icon={m.icon} size={size}>
      {m.label}
    </StatusBadge>
  );
}

/** Llindar per avisar que un accés caduca aviat. */
export const AVIS_CADUCITAT_DIES = 7;

/**
 * Vigència d'un accés: «Indefinit», «Des del 3 de nov.», «Fins al 12 d'oct.»
 * amb avís «caduca en 5 dies» (≤7 dies) o «caducat fa 2 dies».
 */
export function ValidityBadge({ desde, fins, compact }: { desde?: string | null; fins?: string | null; compact?: boolean }) {
  const ara = new Date();
  if (desde && diesFins(desde, ara) > 0) {
    return (
      <StatusBadge tone="info" size="xs" icon={<Clock size={10} aria-hidden />} title={`Vigent des del ${dataCurta(desde)}`}>
        Comença {relatiuDies(diesFins(desde, ara))}
      </StatusBadge>
    );
  }
  if (!fins) return compact ? <span className="text-[12px] text-text-tertiary">Indefinit</span> : <span className="text-[12px] text-text-secondary">Sense data de fi</span>;
  const d = diesFins(fins, ara);
  if (d < 0) {
    return (
      <StatusBadge tone="neutral" size="xs" icon={<Clock size={10} aria-hidden />} title={`Va caducar el ${dataCurta(fins)}`}>
        Caducat {relatiuDies(d)}
      </StatusBadge>
    );
  }
  if (d <= AVIS_CADUCITAT_DIES) {
    return (
      <StatusBadge tone="warning" size="xs" icon={<AlertTriangle size={10} aria-hidden />} title={`Caduca el ${dataCurta(fins)}`}>
        Caduca {relatiuDies(d)}
      </StatusBadge>
    );
  }
  return <span className="text-[12px] text-text-secondary tabular-nums" title={`Caduca el ${dataCurta(fins)}`}>Fins al {dataCurta(fins)}</span>;
}

// ─── Canvis pendents ─────────────────────────────────────────────────────────

export interface DiffCounts {
  added: number;
  removed: number;
  changed: number;
}

/** «+3 permisos · −1 · 2 canviats» amb colors d'estat. */
export function DiffSummary({ diff, className = "" }: { diff: DiffCounts; className?: string }) {
  const parts: React.ReactNode[] = [];
  if (diff.added) parts.push(<span key="a" className="text-emerald-700 font-semibold tabular-nums">+{plural(diff.added, "permís", "permisos")}</span>);
  if (diff.removed) parts.push(<span key="r" className="text-red-700 font-semibold tabular-nums">−{plural(diff.removed, "permís", "permisos")}</span>);
  if (diff.changed) parts.push(<span key="c" className="text-text-secondary font-medium tabular-nums">{plural(diff.changed, "canvi de nivell", "canvis de nivell")}</span>);
  if (parts.length === 0) return <span className={`text-text-tertiary ${className}`}>Sense canvis</span>;
  return (
    <span className={`inline-flex flex-wrap items-center gap-x-8 gap-y-2 ${className}`}>
      {parts.map((p, i) => (
        <span key={i} className="inline-flex items-center gap-8">
          {i > 0 && <span className="text-text-tertiary" aria-hidden>·</span>}
          {p}
        </span>
      ))}
    </span>
  );
}

/**
 * Barra de desar enganxosa (a baix de la vista). Apareix quan hi ha canvis;
 * anuncia el resum amb aria-live.
 */
export function SaveBar({
  open,
  summary,
  onDiscard,
  onSave,
  saving,
  saveLabel = "Revisar i desar",
  disabled,
  warning,
}: {
  open: boolean;
  summary: React.ReactNode;
  onDiscard: () => void;
  onSave: () => void;
  saving?: boolean;
  saveLabel?: string;
  disabled?: boolean;
  warning?: React.ReactNode;
}) {
  return (
    <div aria-live="polite" className="sticky bottom-[calc(64px+env(safe-area-inset-bottom))] md:bottom-16 z-[40] pointer-events-none">
      {open && (
        <div className="pointer-events-auto mx-auto max-w-[760px] flex flex-col sm:flex-row sm:items-center gap-10 sm:gap-12 px-14 py-10 rounded-card border border-slate-700 bg-slate-900 text-white shadow-[0_12px_32px_-8px_rgba(13,27,42,0.45)] animate-[savebar-in_160ms_ease-out] motion-reduce:animate-none">
          <style>{`@keyframes savebar-in{from{transform:translateY(8px);opacity:0}to{transform:none;opacity:1}}`}</style>
          <div className="flex-1 min-w-0 text-[13px]">
            <p className="font-semibold">Tens canvis sense desar</p>
            <div className="text-[12px] text-slate-300 [&_.text-emerald-700]:text-emerald-300 [&_.text-red-700]:text-red-300 [&_.text-text-secondary]:text-slate-300 [&_.text-text-tertiary]:text-slate-400">
              {summary}
            </div>
            {warning && <p className="mt-2 text-[12px] text-amber-300 flex items-center gap-4"><AlertTriangle size={12} aria-hidden /> {warning}</p>}
          </div>
          <div className="flex items-center gap-8 shrink-0">
            <ActionButton variant="ghost" onClick={onDiscard} disabled={saving} className="!text-slate-200 hover:!text-white hover:!bg-white/10">
              Descartar
            </ActionButton>
            <ActionButton onClick={onSave} loading={saving} disabled={disabled} className="!bg-white !text-slate-900 hover:!bg-slate-100">
              {saveLabel}
            </ActionButton>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Guarda de canvis sense desar: avisa en tancar/recarregar la pestanya i en
 * clicar enllaços interns de l'app mentre `dirty`.
 */
export function useUnsavedGuard(dirty: boolean, message = "Tens canvis sense desar. Vols sortir igualment?") {
  useEffect(() => {
    if (!dirty) return;
    const onBefore = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || (url.pathname === window.location.pathname && url.search === window.location.search)) return;
      if (!window.confirm(message)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onBefore);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBefore);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty, message]);
}

// ─── Explicador ──────────────────────────────────────────────────────────────

export type ReasonTone = "allow" | "deny" | "neutral" | "skip";

export interface ReasonStep {
  id: string;
  tone: ReasonTone;
  title: React.ReactNode;
  detail?: React.ReactNode;
  /** Etiqueta curta de la font: «Rol», «Excepció», «Àmbit», «Vigència»... */
  source?: string;
  /** El pas és el que decideix el resultat */
  decisive?: boolean;
}

const REASON_STYLE: Record<ReasonTone, { dot: string; icon: React.ReactNode }> = {
  allow: { dot: "bg-emerald-600 text-white", icon: <Check size={11} strokeWidth={3} aria-hidden /> },
  deny: { dot: "bg-red-600 text-white", icon: <X size={11} strokeWidth={3} aria-hidden /> },
  neutral: { dot: "bg-slate-200 text-slate-600", icon: <ArrowRight size={11} aria-hidden /> },
  skip: { dot: "bg-surface border border-dashed border-slate-300 text-slate-400", icon: <CircleSlash size={10} aria-hidden /> },
};

/** Cadena de raons en format de línia de temps (de la regla general a la decisiva). */
export function ReasonChain({ steps, className = "" }: { steps: ReasonStep[]; className?: string }) {
  return (
    <ol className={`relative ${className}`}>
      {steps.map((s, i) => {
        const st = REASON_STYLE[s.tone];
        const last = i === steps.length - 1;
        return (
          <li key={s.id} className="relative flex gap-12 pb-14 last:pb-0">
            {!last && <span className="absolute left-[10px] top-[24px] bottom-0 w-px bg-border" aria-hidden />}
            <span className={`relative z-[1] mt-1 w-[21px] h-[21px] rounded-full flex items-center justify-center shrink-0 ${st.dot}`}>{st.icon}</span>
            <div
              className={`flex-1 min-w-0 ${
                s.decisive ? `rounded-small border px-10 py-8 -mt-4 ${s.tone === "deny" ? "border-red-200 bg-red-50/60" : s.tone === "allow" ? "border-emerald-200 bg-emerald-50/60" : "border-border bg-background"}` : ""
              }`}
            >
              <p className={`text-[13px] leading-snug ${s.tone === "skip" ? "text-text-secondary" : "text-text-primary"} ${s.decisive ? "font-semibold" : "font-medium"}`}>
                {s.source && <span className="mr-6 text-[10px] font-bold uppercase tracking-[1px] text-text-tertiary align-[1px]">{s.source}</span>}
                {s.title}
                {s.decisive && <span className="sr-only"> (decisiu)</span>}
              </p>
              {s.detail && <p className="mt-2 text-[12px] text-text-secondary leading-relaxed">{s.detail}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Veredicte gran de l'explicador: Permès / Denegat. */
export function Verdict({ allowed, title, subtitle }: { allowed: boolean; title: React.ReactNode; subtitle?: React.ReactNode }) {
  return (
    <div role="status" aria-live="polite" className={`flex items-start gap-12 rounded-card border px-16 py-14 ${allowed ? TONE_CLASSES.success : TONE_CLASSES.danger}`}>
      <span className={`w-[36px] h-[36px] rounded-small flex items-center justify-center shrink-0 text-white ${allowed ? "bg-emerald-600" : "bg-red-600"}`} aria-hidden>
        {allowed ? <ShieldCheck size={18} /> : <Ban size={18} />}
      </span>
      <div className="min-w-0">
        <p className="text-[15px] font-bold">{allowed ? "Permès" : "Denegat"}</p>
        <p className="text-[13px] font-medium">{title}</p>
        {subtitle && <p className="mt-2 text-[12px] opacity-90">{subtitle}</p>}
      </div>
    </div>
  );
}

// ─── Previsualització «Veure com» ────────────────────────────────────────────

/**
 * Bàner del mode «Veure com aquest rol/membre». Enganxós a dalt, fosc (com el
 * d'impersonació de Clio) i sempre amb la sortida visible.
 */
export function PreviewBanner({ subject, kind, detail, onExit }: { subject: string; kind: "rol" | "membre"; detail?: React.ReactNode; onExit: () => void }) {
  const id = useId();
  return (
    <div role="region" aria-labelledby={id} className="sticky top-0 z-[45] flex flex-wrap items-center gap-x-12 gap-y-6 px-14 py-10 rounded-card bg-slate-900 text-white shadow-card-md">
      <span className="w-[28px] h-[28px] rounded-small bg-master-accent/20 text-master-accent flex items-center justify-center shrink-0" aria-hidden>
        <Eye size={15} />
      </span>
      <div className="flex-1 min-w-[180px]">
        <p id={id} className="text-[13px] font-semibold">
          Estàs veient l&apos;espai com {kind === "rol" ? "el rol" : ""} <span className="text-master-accent">{subject}</span>
        </p>
        <p className="text-[12px] text-slate-300">{detail ?? "Previsualització de només lectura: no pots desar res en aquest mode."}</p>
      </div>
      <ActionButton size="sm" onClick={onExit} className="!bg-white !text-slate-900 hover:!bg-slate-100">
        <X size={12} aria-hidden /> Sortir de la previsualització
      </ActionButton>
    </div>
  );
}

// ─── Avisos ──────────────────────────────────────────────────────────────────

/** Nota en línia (guarda d'escalada, rol protegit...). */
export function InlineNote({ tone = "warning", icon, children, className = "" }: { tone?: Tone; icon?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <p className={`flex items-start gap-8 px-12 py-9 rounded-small border text-[12px] leading-relaxed ${TONE_CLASSES[tone]} ${className}`}>
      <span className="mt-1 shrink-0" aria-hidden>{icon ?? (tone === "danger" ? <ShieldAlert size={13} /> : <AlertTriangle size={13} />)}</span>
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** Inicials amb fons de color per a la llista de rols. */
export function RoleIcon({ color, protegit, size = 32 }: { color?: string | null; protegit?: boolean; size?: number }) {
  return (
    <span aria-hidden className="relative rounded-small flex items-center justify-center shrink-0 border" style={{ width: size, height: size, background: `${color || "#94a3b8"}1f`, borderColor: `${color || "#94a3b8"}55`, color: color || "#475569" }}>
      <ShieldCheck size={Math.round(size * 0.47)} />
      {protegit && (
        <span className="absolute -bottom-3 -right-3 w-[14px] h-[14px] rounded-full bg-slate-800 text-white flex items-center justify-center ring-2 ring-surface">
          <Lock size={8} />
        </span>
      )}
    </span>
  );
}
