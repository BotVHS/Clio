/**
 * Identitat de les institucions: logotip (o monograma amb el color
 * corporatiu), capçalera de la institució amb franja de KPI, targeta del
 * selector i rajola KPI amb variació i sparkline. Sense estat: es poden fer
 * servir des de components de servidor.
 */

import Link from "next/link";
import {
  ArrowRight, ArrowUpRight, Briefcase, Building, Building2, Handshake, Landmark, Map as MapIcon, Minus, Network, TrendingDown, TrendingUp, type LucideIcon,
} from "lucide-react";
import { Breadcrumbs, type Breadcrumb } from "@/components/parlament/ui/layout";
import { textSobreColor } from "@/components/parlament/ui/badges";
import { formatDelta } from "./format";

// ─── Tipus d'institució ───────────────────────────────────────────────────────

export type TipusInstitucio =
  | "DIPUTACIO" | "CONSELL_COMARCAL" | "COMARCA" | "AREA_METROPOLITANA" | "AJUNTAMENT" | "GENERALITAT" | "CONSORCI" | "ENS" | "EMPRESA" | "ALTRE";

export const TIPUS_INSTITUCIO: Record<TipusInstitucio, { label: string; plural: string; icon: LucideIcon }> = {
  DIPUTACIO: { label: "Diputació", plural: "Diputacions", icon: Landmark },
  CONSELL_COMARCAL: { label: "Consell comarcal", plural: "Consells comarcals", icon: MapIcon },
  COMARCA: { label: "Comarca", plural: "Comarques", icon: MapIcon },
  AREA_METROPOLITANA: { label: "Àrea metropolitana", plural: "Àrees metropolitanes", icon: Network },
  AJUNTAMENT: { label: "Ajuntament", plural: "Ajuntaments", icon: Building2 },
  GENERALITAT: { label: "Generalitat", plural: "Generalitat", icon: Landmark },
  CONSORCI: { label: "Consorci", plural: "Consorcis", icon: Handshake },
  ENS: { label: "Ens públic", plural: "Ens públics", icon: Building },
  EMPRESA: { label: "Empresa pública", plural: "Empreses públiques", icon: Briefcase },
  ALTRE: { label: "Institució", plural: "Institucions", icon: Building2 },
};

export function tipusInstitucio(v: string | null | undefined) {
  const k = (v ?? "").toUpperCase() as TipusInstitucio;
  return TIPUS_INSTITUCIO[k] ?? TIPUS_INSTITUCIO.ALTRE;
}

/** Color corporatiu de reserva (Clio brand). */
export const COLOR_INSTITUCIO = "#0f4c81";

/** «Diputació de Barcelona» → «DB»; respecta la sigla si n'hi ha. */
export function siglaInstitucio(nom: string, sigla?: string | null): string {
  if (sigla) return sigla.slice(0, 4).toUpperCase();
  const parts = nom.split(/\s+/).filter((p) => p && !/^(de|del|d'|la|el|les|els|i|l')$/i.test(p));
  return parts.slice(0, 2).map((p) => p.replace(/^[dl]'/i, "")[0]).join("").toUpperCase() || "?";
}

// ─── Logotip ──────────────────────────────────────────────────────────────────

/**
 * Logotip de la institució: imatge sobre fons blanc (si n'hi ha) o monograma
 * amb el color corporatiu. Quadrat amb radi de targeta.
 */
export function InstitucioLogo({
  nom,
  logo,
  color,
  sigla,
  size = 40,
  className = "",
}: {
  nom: string;
  logo?: string | null;
  color?: string | null;
  sigla?: string | null;
  size?: number;
  className?: string;
}) {
  const c = color || COLOR_INSTITUCIO;
  const radius = size >= 40 ? 10 : 8;
  if (logo) {
    return (
      <span
        className={`inline-flex items-center justify-center bg-white border border-border shrink-0 overflow-hidden ${className}`}
        style={{ width: size, height: size, borderRadius: radius }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} alt="" className="max-w-[80%] max-h-[80%] object-contain" loading="lazy" referrerPolicy="no-referrer" />
      </span>
    );
  }
  const s = siglaInstitucio(nom, sigla);
  // Mides petites (al costat del nom): només el color, la sigla no seria llegible
  if (size < 22) {
    return <span aria-hidden className={`inline-block shrink-0 ${className}`} style={{ width: size, height: size, borderRadius: 5, background: c }} />;
  }
  return (
    <span
      aria-hidden
      className={`inline-flex items-center justify-center font-bold tracking-[-0.3px] shrink-0 select-none shadow-card ${className}`}
      style={{ width: size, height: size, borderRadius: radius, background: c, color: textSobreColor(c), fontSize: Math.round(size * (s.length > 2 ? 0.28 : 0.36)) }}
    >
      {s}
    </span>
  );
}

// ─── KPI ──────────────────────────────────────────────────────────────────────

export interface KpiView {
  key: string;
  label: string;
  /** Valor ja formatat («214,6 M€») o null mentre carrega */
  value: React.ReactNode | null;
  unit?: string;
  /** Variació relativa respecte del període anterior (0.12 = +12 %) */
  delta?: number | null;
  /** Text del període de comparació («vs. 2024») */
  deltaLabel?: string;
  /** true si pujar és dolent (despesa en personal, retards...) */
  invertit?: boolean;
  detail?: React.ReactNode;
  href?: string;
  icon?: React.ReactNode;
  /** Sèrie per a la mini línia */
  serie?: number[];
}

export function DeltaChip({ delta, invertit, label, className = "" }: { delta: number; invertit?: boolean; label?: string; className?: string }) {
  const pla = Math.abs(delta) < 0.005;
  const bo = pla ? null : invertit ? delta < 0 : delta > 0;
  const cls = pla ? "bg-slate-100 text-slate-700" : bo ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700";
  const Icon = pla ? Minus : delta > 0 ? TrendingUp : TrendingDown;
  return (
    <span className={`inline-flex items-center gap-3 h-[18px] px-5 rounded-[5px] text-[10.5px] font-semibold tabular-nums whitespace-nowrap ${cls} ${className}`}>
      <Icon size={11} aria-hidden />
      {formatDelta(delta)}
      {label && <span className="font-normal opacity-80">{label}</span>}
    </span>
  );
}

function MiniLinia({ values, color }: { values: number[]; color: string }) {
  const w = 64;
  const h = 22;
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const r = max - min || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * (w - 4) + 2).toFixed(1)},${(h - 2 - ((v - min) / r) * (h - 4)).toFixed(1)}`);
  const last = pts[pts.length - 1].split(",");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className="shrink-0 overflow-visible">
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" opacity={0.85} />
      <circle cx={last[0]} cy={last[1]} r={2.25} fill={color} stroke="#fff" strokeWidth={1} />
    </svg>
  );
}

/** Rajola KPI amb variació i mini línia (per a les pantalles d'institucions). */
export function KpiTile({ kpi, accent, className = "" }: { kpi: KpiView; accent?: string; className?: string }) {
  const body = (
    <>
      <div className="flex items-center gap-6 text-text-secondary min-w-0">
        {kpi.icon && <span className="text-text-tertiary shrink-0" aria-hidden>{kpi.icon}</span>}
        <span className="text-[12px] font-medium truncate">{kpi.label}</span>
        {kpi.href && <ArrowUpRight size={13} className="ml-auto text-text-tertiary opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity shrink-0" aria-hidden />}
      </div>
      {kpi.value === null ? (
        <span className="block h-[28px] w-[72px] rounded-small bg-slate-100 animate-pulse motion-reduce:animate-none mt-8" aria-hidden />
      ) : (
        <div className="flex items-end justify-between gap-8 mt-6">
          <p className="flex items-baseline gap-5 min-w-0">
            <span className="text-[24px] font-semibold tracking-[-0.5px] tabular-nums leading-none text-text-primary truncate">{kpi.value}</span>
            {kpi.unit && <span className="text-[12px] text-text-secondary whitespace-nowrap">{kpi.unit}</span>}
          </p>
          {kpi.serie && kpi.serie.length > 1 && <MiniLinia values={kpi.serie} color={accent ?? COLOR_INSTITUCIO} />}
        </div>
      )}
      {(kpi.delta != null || kpi.detail) && (
        <div className="flex flex-wrap items-center gap-6 mt-8 min-w-0">
          {kpi.delta != null && <DeltaChip delta={kpi.delta} invertit={kpi.invertit} label={kpi.deltaLabel} />}
          {kpi.detail && <span className="text-[11px] text-text-secondary truncate">{kpi.detail}</span>}
        </div>
      )}
    </>
  );
  const cls = `group relative block min-w-0 px-16 py-14 rounded-card border border-border bg-surface shadow-card ${className}`;
  return kpi.href ? (
    <Link href={kpi.href} className={`${cls} hover:border-slate-300 hover:shadow-card-hover transition-[border-color,box-shadow] motion-reduce:transition-none`}>
      {body}
    </Link>
  ) : (
    <div className={cls} aria-busy={kpi.value === null || undefined}>
      {body}
    </div>
  );
}

export function KpiGrid({ kpis, accent, cols = 4, className = "" }: { kpis: KpiView[]; accent?: string; cols?: 2 | 3 | 4; className?: string }) {
  const c = { 2: "sm:grid-cols-2", 3: "sm:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4" } as const;
  return (
    <div className={`grid grid-cols-2 ${c[cols]} gap-10 ${className}`}>
      {kpis.map((k) => (
        <KpiTile key={k.key} kpi={k} accent={accent} />
      ))}
    </div>
  );
}

// ─── Capçalera ────────────────────────────────────────────────────────────────

export interface InstitucioView {
  nom: string;
  tipus?: TipusInstitucio | string | null;
  logo?: string | null;
  color?: string | null;
  sigla?: string | null;
  /** «Barcelona · 311 municipis» */
  ambit?: string | null;
  /** Enllaços externs (portal de transparència, dades obertes) */
  enllacos?: Array<{ label: string; href: string }>;
}

/**
 * Capçalera d'una institució: franja del color corporatiu, logotip, tipus,
 * nom, àmbit, metadades i accions; opcionalment una franja de xifres clau i
 * les pestanyes (slot `tabs`) enganxades a la part inferior.
 */
export function InstitucioHeader({
  institucio,
  breadcrumb,
  meta,
  actions,
  xifres,
  tabs,
  className = "",
}: {
  institucio: InstitucioView;
  breadcrumb?: Breadcrumb[];
  /** Badges (estat de sincronització, alertes obertes...) */
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  /** Xifres clau en línia (població, pressupost, municipis...) */
  xifres?: Array<{ label: string; value: React.ReactNode }>;
  /** Navegació per pestanyes (TabNav) */
  tabs?: React.ReactNode;
  className?: string;
}) {
  const c = institucio.color || COLOR_INSTITUCIO;
  const t = tipusInstitucio(institucio.tipus);
  const TIcon = t.icon;
  return (
    <header className={`relative rounded-card border border-border bg-surface shadow-card overflow-hidden ${className}`}>
      <span aria-hidden className="absolute inset-x-0 top-0 h-[3px]" style={{ background: c }} />
      <div className="px-16 sm:px-24 pt-18 pb-16 space-y-12">
        {breadcrumb && <Breadcrumbs items={breadcrumb} />}
        <div className="flex flex-wrap items-start gap-x-16 gap-y-12">
          <InstitucioLogo nom={institucio.nom} logo={institucio.logo} color={c} sigla={institucio.sigla} size={52} />
          <div className="flex-1 min-w-[200px]">
            <p className="flex items-center gap-5 text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary">
              <TIcon size={11} aria-hidden /> {t.label}
              {institucio.ambit && <span className="font-medium normal-case tracking-normal text-[11px] text-text-tertiary">· {institucio.ambit}</span>}
            </p>
            <h1 className="text-[20px] sm:text-[24px] font-bold tracking-[-0.4px] text-text-primary leading-tight mt-4">{institucio.nom}</h1>
            {(meta || (institucio.enllacos && institucio.enllacos.length > 0)) && (
              <div className="flex flex-wrap items-center gap-6 mt-8">
                {meta}
                {institucio.enllacos?.map((e) => (
                  <a
                    key={`${e.label}-${e.href}`}
                    href={e.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-3 h-[22px] px-8 rounded-pill border border-border text-[11px] font-medium text-text-secondary hover:text-text-primary hover:border-slate-300 transition-colors"
                  >
                    {e.label} <ArrowUpRight size={11} aria-hidden />
                    <span className="sr-only">(s&apos;obre en una pestanya nova)</span>
                  </a>
                ))}
              </div>
            )}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-8 w-full sm:w-auto">{actions}</div>}
        </div>
      </div>
      {xifres && xifres.length > 0 && (
        <dl className="grid grid-cols-2 sm:flex sm:flex-wrap border-t border-border bg-background/50">
          {xifres.map((x, i) => (
            <div
              key={x.label}
              className={`px-16 sm:px-24 py-10 min-w-0 sm:border-r border-border ${i % 2 === 0 && i !== xifres.length - 1 ? "border-r" : ""} ${i % 2 === 0 && i === xifres.length - 1 ? "col-span-2 sm:col-span-1" : ""} ${i >= 2 ? "border-t sm:border-t-0" : ""}`}
            >
              <dt className="text-[10.5px] font-medium text-text-secondary truncate">{x.label}</dt>
              <dd className="text-[15px] font-semibold text-text-primary tabular-nums mt-1 truncate">{x.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {tabs && <div className="border-t border-border px-16 sm:px-20 [&_nav]:border-b-0">{tabs}</div>}
    </header>
  );
}

// ─── Targeta del selector ─────────────────────────────────────────────────────

/** Targeta d'una institució a la llista/selector (enllaç a la fitxa). */
export function InstitucioCard({
  institucio,
  href,
  xifres,
  alertes,
  detail,
  className = "",
}: {
  institucio: InstitucioView;
  href: string;
  xifres?: Array<{ label: string; value: React.ReactNode }>;
  /** Nombre d'alertes obertes (es destaca si > 0) */
  alertes?: number;
  detail?: React.ReactNode;
  className?: string;
}) {
  const c = institucio.color || COLOR_INSTITUCIO;
  const t = tipusInstitucio(institucio.tipus);
  return (
    <Link
      href={href}
      className={`group relative flex flex-col min-w-0 rounded-card border border-border bg-surface shadow-card px-16 py-14 hover:border-slate-300 hover:shadow-card-hover transition-[border-color,box-shadow] motion-reduce:transition-none ${className}`}
    >
      <span aria-hidden className="absolute left-0 inset-y-[12px] w-[3px] rounded-r-full" style={{ background: c }} />
      <div className="flex items-start gap-12">
        <InstitucioLogo nom={institucio.nom} logo={institucio.logo} color={c} sigla={institucio.sigla} size={40} />
        <div className="flex-1 min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[1.2px] text-text-tertiary">{t.label}</p>
          <p className="text-[15px] font-semibold text-text-primary leading-snug line-clamp-2">{institucio.nom}</p>
          {institucio.ambit && <p className="text-[12px] text-text-secondary mt-1 truncate">{institucio.ambit}</p>}
        </div>
        <ArrowRight size={15} className="text-text-tertiary group-hover:text-text-primary group-hover:translate-x-[2px] transition-transform motion-reduce:transition-none shrink-0 mt-4" aria-hidden />
      </div>
      {xifres && xifres.length > 0 && (
        <dl className="grid grid-cols-3 gap-8 mt-14 pt-12 border-t border-border">
          {xifres.slice(0, 3).map((x) => (
            <div key={x.label} className="min-w-0">
              <dt className="text-[10.5px] text-text-secondary truncate">{x.label}</dt>
              <dd className="text-[14px] font-semibold text-text-primary tabular-nums truncate mt-1">{x.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {(alertes !== undefined || detail) && (
        <div className="flex flex-wrap items-center gap-8 mt-10 text-[11px]">
          {alertes !== undefined &&
            (alertes > 0 ? (
              <span className="inline-flex items-center gap-4 h-[20px] px-7 rounded-pill bg-red-50 border border-red-200 text-red-700 font-semibold">
                <span className="w-[6px] h-[6px] rounded-full bg-red-500" aria-hidden />
                {alertes === 1 ? "1 alerta oberta" : `${alertes} alertes obertes`}
              </span>
            ) : (
              <span className="text-text-tertiary">Cap alerta oberta</span>
            ))}
          {detail && <span className="text-text-tertiary ml-auto truncate">{detail}</span>}
        </div>
      )}
    </Link>
  );
}

// ─── Tasques de fons ──────────────────────────────────────────────────────────

/** Estat d'una tasca d'Institucions (EN_CURS, OK, ERROR, CANCELLADA...) → estat genèric de <JobPanel>. */
export function jobEstatTasca(estat: string | null | undefined): "idle" | "queued" | "running" | "done" | "partial" | "error" | "cancelled" {
  switch ((estat ?? "").toUpperCase()) {
    case "PENDENT":
      return "queued";
    case "EN_CURS":
      return "running";
    case "OK":
      return "done";
    case "AMB_ERRORS":
    case "PARCIAL":
      return "partial";
    case "ERROR":
      return "error";
    case "CANCELLADA":
      return "cancelled";
    default:
      return "idle";
  }
}
