"use client";

/**
 * Peces visuals compartides per la llista de plens i el visor de la
 * transcripció (badges d'estat, barres de progrés, miniatures, colors dels
 * parlants i petites utilitats de client).
 */

import { useId, useState } from "react";
import { AlertTriangle, Ban, CheckCircle2, Clock, Cpu, Download, Loader2, Mic, Video } from "lucide-react";
import { MESOS, PLE_ESTAT_LABEL, type Periode, type PleEstat, type PlensConfigEstat } from "@/lib/municipi-plens";
import { controlCls } from "@/components/municipi/tauler/ui";

// ─── Estat ───────────────────────────────────────────────────────────────────

const ESTAT_META: Record<PleEstat, { cls: string; bar: string; icon: typeof Clock; spin?: boolean }> = {
  PENDENT: { cls: "bg-amber-50 text-amber-800 border-amber-200", bar: "bg-amber-400", icon: Clock },
  DESCARREGANT: { cls: "bg-sky-50 text-sky-800 border-sky-200", bar: "bg-sky-500", icon: Download },
  ENVIAT: { cls: "bg-indigo-50 text-indigo-700 border-indigo-200", bar: "bg-indigo-400", icon: Cpu },
  TRANSCRIVINT: { cls: "bg-indigo-50 text-indigo-700 border-indigo-200", bar: "bg-indigo-500", icon: Loader2, spin: true },
  COMPLETAT: { cls: "bg-emerald-50 text-emerald-700 border-emerald-200", bar: "bg-emerald-500", icon: CheckCircle2 },
  ERROR: { cls: "bg-red-50 text-red-700 border-red-200", bar: "bg-red-500", icon: AlertTriangle },
  CANCELLAT: { cls: "bg-slate-100 text-slate-600 border-slate-200", bar: "bg-slate-400", icon: Ban },
};

export function estatBarCls(estat: PleEstat): string {
  return ESTAT_META[estat]?.bar ?? "bg-slate-400";
}

export function EstatBadge({ estat, className = "" }: { estat: PleEstat; className?: string }) {
  const meta = ESTAT_META[estat] ?? ESTAT_META.PENDENT;
  const Icon = meta.icon;
  return (
    <span className={`inline-flex items-center gap-4 text-[11px] font-semibold px-8 py-[2px] rounded-pill border whitespace-nowrap ${meta.cls} ${className}`}>
      <Icon size={11} className={meta.spin ? "animate-spin motion-reduce:animate-none" : ""} aria-hidden />
      {PLE_ESTAT_LABEL[estat] ?? estat}
    </span>
  );
}

// ─── Progrés ─────────────────────────────────────────────────────────────────

export function BarraProgres({
  value,
  label,
  barCls = "bg-brand",
  height = 6,
  indeterminate = false,
  className = "",
}: {
  /** 0-100 */
  value: number;
  label: string;
  barCls?: string;
  height?: number;
  /** A la cua: sense progrés real, mostra una franja tènue que respira */
  indeterminate?: boolean;
  className?: string;
}) {
  const v = Math.max(0, Math.min(100, Math.round(value || 0)));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={indeterminate ? undefined : v}
      aria-valuetext={indeterminate ? "En espera" : `${v}%`}
      className={`w-full rounded-full bg-slate-200/80 overflow-hidden ${className}`}
      style={{ height }}
    >
      {indeterminate ? (
        <div className={`h-full w-1/3 rounded-full ${barCls} opacity-50 animate-pulse motion-reduce:animate-none`} />
      ) : (
        <div className={`h-full rounded-full transition-all duration-700 ease-out motion-reduce:transition-none ${barCls}`} style={{ width: `${v}%` }} />
      )}
    </div>
  );
}

// ─── Miniatures ──────────────────────────────────────────────────────────────

export function miniaturaUrl(youtubeId: string): string {
  return `https://i.ytimg.com/vi/${youtubeId}/mqdefault.jpg`;
}

export function Miniatura({
  youtubeId,
  src,
  className = "",
  children,
}: {
  youtubeId: string;
  src?: string | null;
  className?: string;
  children?: React.ReactNode;
}) {
  const [error, setError] = useState(false);
  // Enllaços directes («url-…»): sense miniatura de YouTube
  const url = src && /^https:\/\//.test(src) ? src : youtubeId.startsWith("url-") ? null : miniaturaUrl(youtubeId);
  return (
    <span className={`relative block overflow-hidden bg-slate-200 aspect-video shrink-0 ${className}`}>
      {!error && url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" decoding="async" onError={() => setError(true)} className="absolute inset-0 w-full h-full object-cover" />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center text-slate-400">
          <Video size={18} aria-hidden />
        </span>
      )}
      {children}
    </span>
  );
}

// ─── Parlants ────────────────────────────────────────────────────────────────

export interface ColorParlant {
  dot: string;
  chip: string;
  ring: string;
}

const PALETA_PARLANTS: readonly ColorParlant[] = [
  { dot: "bg-sky-600", chip: "bg-sky-50 text-sky-800 border-sky-200", ring: "ring-sky-300" },
  { dot: "bg-violet-600", chip: "bg-violet-50 text-violet-800 border-violet-200", ring: "ring-violet-300" },
  { dot: "bg-emerald-600", chip: "bg-emerald-50 text-emerald-800 border-emerald-200", ring: "ring-emerald-300" },
  { dot: "bg-amber-600", chip: "bg-amber-50 text-amber-900 border-amber-200", ring: "ring-amber-300" },
  { dot: "bg-rose-600", chip: "bg-rose-50 text-rose-800 border-rose-200", ring: "ring-rose-300" },
  { dot: "bg-teal-600", chip: "bg-teal-50 text-teal-800 border-teal-200", ring: "ring-teal-300" },
  { dot: "bg-indigo-600", chip: "bg-indigo-50 text-indigo-800 border-indigo-200", ring: "ring-indigo-300" },
  { dot: "bg-orange-600", chip: "bg-orange-50 text-orange-900 border-orange-200", ring: "ring-orange-300" },
  { dot: "bg-fuchsia-600", chip: "bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200", ring: "ring-fuchsia-300" },
  { dot: "bg-lime-700", chip: "bg-lime-50 text-lime-900 border-lime-200", ring: "ring-lime-300" },
  { dot: "bg-cyan-700", chip: "bg-cyan-50 text-cyan-900 border-cyan-200", ring: "ring-cyan-300" },
  { dot: "bg-pink-600", chip: "bg-pink-50 text-pink-800 border-pink-200", ring: "ring-pink-300" },
];

const COLOR_DESCONEGUT: ColorParlant = { dot: "bg-slate-500", chip: "bg-slate-100 text-slate-700 border-slate-200", ring: "ring-slate-300" };

/**
 * Color estable per parlant: "SPEAKER_03" → índex 3 de la paleta, de manera
 * que el mateix parlant té sempre el mateix color (també després de reanomenar-lo).
 */
export function colorParlant(speaker: string | null): ColorParlant {
  if (!speaker) return COLOR_DESCONEGUT;
  const m = speaker.match(/(\d+)$/);
  let idx: number;
  if (m) idx = parseInt(m[1], 10);
  else {
    idx = 0;
    for (let i = 0; i < speaker.length; i++) idx = (idx * 31 + speaker.charCodeAt(i)) >>> 0;
  }
  return PALETA_PARLANTS[idx % PALETA_PARLANTS.length];
}

export function inicialsParlant(nom: string): string {
  const m = nom.match(/^Parlant (\d+)$/);
  if (m) return m[1];
  const parts = nom.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export function AvatarParlant({ speaker, nom, size = 28 }: { speaker: string | null; nom: string; size?: number }) {
  const c = colorParlant(speaker);
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.38)) }}
      className={`inline-flex items-center justify-center rounded-full text-white font-semibold shrink-0 select-none ${c.dot}`}
    >
      {speaker ? inicialsParlant(nom) : <Mic size={Math.round(size * 0.45)} />}
    </span>
  );
}

// ─── Avís de configuració ────────────────────────────────────────────────────

export function ConfigAvis({ config }: { config: PlensConfigEstat }) {
  // Respostes antigues (sense `transcriptor`): només RunPod
  const teTranscriptor = config.transcriptor !== undefined ? !!config.transcriptor : config.runpodConfigurat;
  const teUrl = config.urlAudioConfigurada ?? config.urlPublicaConfigurada;
  if (teTranscriptor && teUrl) return null;
  return (
    <div role="note" className="flex items-start gap-10 rounded-card border border-amber-200 bg-amber-50 px-14 py-12">
      <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-[1px]" aria-hidden />
      <div className="min-w-0 text-[12px] leading-relaxed text-amber-900">
        <p className="font-semibold text-[13px]">Configuració pendent</p>
        {!teTranscriptor && (
          <p className="mt-2">
            {config.transcriptorMotiu ?? "La transcripció amb GPU no està configurada."} Els vídeos s&apos;afegiran a la cua, però no
            es transcriuran fins que hi hagi un transcriptor disponible (Configuració → Transcripció).
          </p>
        )}
        {teTranscriptor && !teUrl && (
          <p className="mt-2">
            Falta l&apos;adreça des d&apos;on el transcriptor baixa l&apos;àudio (
            <code className="font-mono text-[11px] bg-amber-100 px-4 rounded-[4px]">PLENS_PUBLIC_BASE_URL</code>
            {config.transcriptor === "LOCAL" && (
              <>
                {" "}o <code className="font-mono text-[11px] bg-amber-100 px-4 rounded-[4px]">PLENS_LOCAL_AUDIO_BASE_URL</code>
              </>
            )}
            ).
          </p>
        )}
      </div>
    </div>
  );
}

// ─── Període i data del ple ──────────────────────────────────────────────────

/** "agost" → "d'agost"; "juliol" → "de juliol" */
export function deMes(mes: number): string {
  const nom = MESOS[mes - 1] ?? "?";
  return /^[aeiouàèéíòóú]/i.test(nom) ? `d'${nom}` : `de ${nom}`;
}

/** { any: 2026, mes: 8 } → "Ple d'agost de 2026" */
export function titolPeriode(p: Periode): string {
  return `Ple ${deMes(p.mes)} de ${p.any}`;
}

/**
 * Data de celebració (ISO; l'API la desa a les 12:00 UTC) en català, sense
 * desplaçaments de zona horària: "30 de juliol de 2026" (o amb `opts`).
 */
export function formatDataPle(d: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" }): string {
  if (!d) return "";
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("ca-ES", { ...opts, timeZone: "UTC" });
}

/** ISO → "YYYY-MM-DD" per a <input type="date"> */
export function dataInput(d: string | null | undefined): string {
  if (!d) return "";
  const date = new Date(d);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

/** Període del mes d'una data "YYYY-MM-DD" (o ISO). */
export function periodeDeData(d: string | null | undefined): Periode | null {
  if (!d) return null;
  const date = new Date(d.length === 10 ? `${d}T12:00:00Z` : d);
  if (Number.isNaN(date.getTime())) return null;
  return { any: date.getUTCFullYear(), mes: date.getUTCMonth() + 1 };
}

export function mateixPeriode(a: Periode | null, b: Periode | null): boolean {
  return !!a && !!b && a.any === b.any && a.mes === b.mes;
}

const ANY_MIN = 1980;

/**
 * Selectors de mes i any. `value` null = segueix `base` (el mes de la data de
 * celebració): l'opció «Igual que la data» del mes ho torna a deixar així.
 */
export function SelectorPeriode({
  value,
  onChange,
  base,
  label = "Correspon al mes de",
  hint,
  disabled,
}: {
  value: Periode | null;
  onChange: (p: Periode | null) => void;
  /** Període que s'aplica si `value` és null (el de la data de celebració) */
  base: Periode | null;
  label?: string;
  hint?: React.ReactNode;
  disabled?: boolean;
}) {
  const id = useId();
  const efectiu = value ?? base;
  const anyActual = new Date().getFullYear();
  const anys: number[] = [];
  for (let a = anyActual + 1; a >= ANY_MIN; a--) anys.push(a);
  if (efectiu && !anys.includes(efectiu.any)) anys.unshift(efectiu.any);
  const etiquetaNull = base ? "Igual que la data" : "Sense especificar";

  return (
    <fieldset className="min-w-0" disabled={disabled}>
      <legend className="block text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary mb-5">{label}</legend>
      <div className="flex gap-6">
        <label className="flex-1 min-w-0">
          <span className="sr-only">Mes</span>
          <select
            value={value ? String(value.mes) : ""}
            onChange={(e) => {
              const mes = Number(e.target.value);
              if (!mes) onChange(null);
              else onChange({ mes, any: value?.any ?? base?.any ?? anyActual });
            }}
            aria-describedby={hint ? `${id}-hint` : undefined}
            className={`${controlCls} pr-28`}
          >
            <option value="">
              {etiquetaNull}
              {!value && base ? ` (${MESOS[base.mes - 1]})` : ""}
            </option>
            {MESOS.map((m, i) => (
              <option key={m} value={i + 1}>
                {m.charAt(0).toUpperCase() + m.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <label className="w-[96px] shrink-0">
          <span className="sr-only">Any</span>
          <select
            value={efectiu ? String(efectiu.any) : ""}
            disabled={disabled || !value}
            onChange={(e) => value && onChange({ ...value, any: Number(e.target.value) })}
            className={`${controlCls} pr-24 tabular-nums`}
          >
            {!efectiu && <option value="">—</option>}
            {anys.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>
      </div>
      {hint && (
        <span id={`${id}-hint`} className="block mt-4 text-[11px] text-text-tertiary leading-snug">
          {hint}
        </span>
      )}
    </fieldset>
  );
}

// ─── Utilitats ───────────────────────────────────────────────────────────────

export function formatData(d: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }): string {
  if (!d) return "";
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("ca-ES", opts);
}

/** "fa 3 min", "fa 2 h", "ahir"... */
export function tempsRelatiu(d: string | null | undefined, ara = Date.now()): string {
  if (!d) return "";
  const t = new Date(d).getTime();
  if (Number.isNaN(t)) return "";
  const s = Math.round((ara - t) / 1000);
  if (s < 45) return "ara mateix";
  const min = Math.round(s / 60);
  if (min < 60) return `fa ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `fa ${h} h`;
  const dies = Math.round(h / 24);
  if (dies === 1) return "ahir";
  if (dies < 30) return `fa ${dies} dies`;
  return formatData(d);
}

export function formatMida(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} kB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0).replace(".", ",")} MB`;
}

export function descarregaText(nom: string, contingut: string, tipus = "text/plain") {
  const blob = new Blob([contingut], { type: `${tipus};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copiaText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Nom de fitxer segur a partir del títol del ple. */
export function nomFitxer(base: string, ext: string): string {
  const net = base
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .toLowerCase();
  return `${net || "ple"}.${ext}`;
}
