"use client";

/**
 * Peces petites de les visualitzacions parlamentàries: icona i badge de
 * tipologia, número d'expedient, píndoles de publicació (BOPC/DSPC), xip de
 * termini amb compte enrere en dies hàbils, temps relatiu, «En directe»,
 * marcador «Hi som» i etiqueta d'òrgan.
 */

import { CalendarClock, ExternalLink, Hourglass, Radio, Star } from "lucide-react";
import { StatusBadge, TONE_CLASSES, type Tone } from "../badges";
import {
  PUBLICACIO_CLS, estatIniciativa, organ, parsePublicacio, tipologia, type GrupRef, type PublicacioRef,
} from "./tokens";
import { diesHabilsFins, diesNaturalsFins, formatData, formatRelatiu, textTermini, toDate } from "./format";

// ─── Tipologia ────────────────────────────────────────────────────────────────

/** Icona quadrada de tipologia (color + glif). `size` en px del quadrat. */
export function TipologiaIcon({ valor, size = 28, className = "" }: { valor: string | null | undefined; size?: number; className?: string }) {
  const t = tipologia(valor);
  const Icon = t.icon;
  return (
    <span
      title={t.label}
      className={`inline-flex items-center justify-center rounded-[7px] shrink-0 ${t.iconCls} ${className}`}
      style={{ width: size, height: size }}
    >
      <Icon size={Math.round(size * 0.5)} aria-hidden />
      <span className="sr-only">{t.label}</span>
    </span>
  );
}

/** Badge de tipologia: sigla en negreta + nom (o només la sigla amb `compact`). */
export function TipologiaBadge({ valor, compact, className = "" }: { valor: string | null | undefined; compact?: boolean; className?: string }) {
  const t = tipologia(valor);
  const Icon = t.icon;
  return (
    <span title={t.label} className={`inline-flex items-center gap-4 h-[20px] px-6 rounded-[6px] border text-[11px] font-semibold whitespace-nowrap ${t.cls} ${className}`}>
      <Icon size={11} aria-hidden />
      {compact ? <><span aria-hidden>{t.sigla}</span><span className="sr-only">{t.label}</span></> : t.label}
    </span>
  );
}

/** Estat d'una iniciativa (clau o text lliure). */
export function EstatIniciativaBadge({ estat, size = "sm" }: { estat: string | null | undefined; size?: "xs" | "sm" }) {
  const e = estatIniciativa(estat);
  return (
    <StatusBadge tone={e.tone} dot size={size}>
      {e.label}
    </StatusBadge>
  );
}

// ─── Expedient i publicacions ─────────────────────────────────────────────────

/** Número d'expedient en monoespai («250-00700/15»), opcionalment enllaçat. */
export function TramPill({ num, href, className = "" }: { num: string; href?: string | null; className?: string }) {
  const cls = `inline-flex items-center h-[20px] px-6 rounded-[6px] bg-slate-100 text-slate-700 font-mono text-[11px] tracking-[-0.2px] tabular-nums whitespace-nowrap ${className}`;
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={`${cls} hover:bg-slate-200 hover:text-text-primary transition-colors`} title={`Expedient ${num} a parlament.cat`}>
      {num}
    </a>
  ) : (
    <span className={cls}>{num}</span>
  );
}

/** Píndola de publicació oficial (BOPC, DSPC, DOGC, BOE). Accepta el text cru o una referència ja interpretada. */
export function RefPill({ valor, href, className = "" }: { valor: string | PublicacioRef; href?: string | null; className?: string }) {
  const r = typeof valor === "string" ? parsePublicacio(valor, href) : { ...valor, href: href ?? valor.href };
  if (!r) return null;
  const titol = r.context ? `${r.context}: ${r.label}` : undefined;
  const cls = `inline-flex items-center gap-3 h-[20px] px-6 rounded-[6px] border text-[10.5px] font-semibold tabular-nums whitespace-nowrap ${PUBLICACIO_CLS[r.tipus]} ${className}`;
  if (r.href) {
    return (
      <a href={r.href} target="_blank" rel="noreferrer" className={`${cls} hover:brightness-95 transition`} title={`Obre ${titol ?? r.label}`}>
        {r.context && <span className="font-medium opacity-75">{r.context} ·</span>}
        {r.label}
        <ExternalLink size={10} aria-hidden className="opacity-70" />
      </a>
    );
  }
  return (
    <span className={cls} title={titol}>
      {r.context && <span className="font-medium opacity-75">{r.context} ·</span>}
      {r.label}
    </span>
  );
}

// ─── Terminis ─────────────────────────────────────────────────────────────────

/** To d'un termini segons els dies que queden. */
export function toTermini(dies: number, complert?: boolean): Tone {
  if (complert) return "success";
  if (dies < 0) return "danger";
  if (dies <= 1) return "danger";
  if (dies <= 5) return "warning";
  return "info";
}

/**
 * Xip de termini amb compte enrere: «queden 3 dies hàbils», «venç avui»,
 * «vençut fa 2 dies hàbils». `complert` el mostra com a atès.
 */
export function DeadlineChip({
  fi,
  ara,
  habils = true,
  festius,
  complert,
  label,
  size = "sm",
  className = "",
}: {
  /** Data de venciment (ISO) */
  fi: string | Date;
  ara?: Date;
  /** Compta en dies hàbils (per defecte) o naturals */
  habils?: boolean;
  festius?: string[];
  complert?: boolean;
  /** Prefix opcional («Esmenes», «Resposta») */
  label?: string;
  size?: "xs" | "sm";
  className?: string;
}) {
  const dies = habils ? diesHabilsFins(fi, ara, festius) : diesNaturalsFins(fi, ara);
  const tone = toTermini(dies, complert);
  const urgent = !complert && dies >= 0 && dies <= 1;
  const text = complert ? "atès" : textTermini(dies, habils);
  const sizes = { xs: "h-[18px] px-6 text-[10px] gap-3", sm: "h-[22px] px-8 text-[11px] gap-4" } as const;
  return (
    <span
      title={`Venç el ${formatData(fi, { any: true, llarg: true })}`}
      className={`inline-flex items-center rounded-pill border font-semibold whitespace-nowrap tabular-nums ${sizes[size]} ${TONE_CLASSES[tone]} ${className}`}
    >
      <Hourglass size={size === "xs" ? 10 : 11} aria-hidden className={urgent ? "animate-pulse motion-reduce:animate-none" : ""} />
      {label && <span className="font-medium opacity-80">{label} ·</span>}
      {text}
    </span>
  );
}

// ─── Temps ────────────────────────────────────────────────────────────────────

/** Temps relatiu amb la data exacta al títol («fa 3 hores»). */
export function TempsRelatiu({ data, ara, className = "" }: { data: string | Date; ara?: Date; className?: string }) {
  const d = toDate(data);
  return (
    <time dateTime={d.toISOString()} title={d.toLocaleString("ca-ES")} className={`tabular-nums ${className}`} suppressHydrationWarning>
      {formatRelatiu(d, ara)}
    </time>
  );
}

// ─── Directe, «hi som», òrgan ─────────────────────────────────────────────────

/** «En directe» (punt vermell que pulsa, respectant prefers-reduced-motion). */
export function LiveBadge({ href, className = "" }: { href?: string | null; className?: string }) {
  const body = (
    <>
      <span className="relative flex w-[7px] h-[7px]" aria-hidden>
        <span className="absolute inset-0 rounded-full bg-red-500 opacity-60 animate-ping motion-reduce:animate-none" />
        <span className="relative w-[7px] h-[7px] rounded-full bg-red-600" />
      </span>
      En directe
    </>
  );
  const cls = `inline-flex items-center gap-5 h-[20px] px-7 rounded-pill bg-red-50 border border-red-200 text-[10.5px] font-bold uppercase tracking-[0.6px] text-red-700 whitespace-nowrap ${className}`;
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={`${cls} hover:bg-red-100`}>
      {body}
    </a>
  ) : (
    <span className={cls}>{body}</span>
  );
}

/** Emissió disponible (vídeo) — versió apagada del directe. */
export function VideoBadge({ href, className = "" }: { href?: string | null; className?: string }) {
  const cls = `inline-flex items-center gap-4 h-[20px] px-7 rounded-pill border border-border bg-surface text-[10.5px] font-semibold text-text-secondary whitespace-nowrap ${className}`;
  const body = (
    <>
      <Radio size={11} aria-hidden /> Emissió
    </>
  );
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={`${cls} hover:text-text-primary hover:border-slate-300`}>
      {body}
    </a>
  ) : (
    <span className={cls}>{body}</span>
  );
}

/**
 * Marcador «Hi som»: el grup propi hi intervé, hi té iniciatives o hi té
 * membres. Usa el color del grup propi si es dona.
 */
export function HiSomMarker({ grup, label = "Hi som", title, size = "sm", className = "" }: { grup?: GrupRef | null; label?: string; title?: string; size?: "xs" | "sm"; className?: string }) {
  const sizes = { xs: "h-[18px] px-6 text-[10px] gap-3", sm: "h-[20px] px-7 text-[10.5px] gap-4" } as const;
  return (
    <span title={title} className={`inline-flex items-center rounded-pill border border-amber-300 bg-amber-50 font-bold text-amber-800 whitespace-nowrap ${sizes[size]} ${className}`}>
      {grup ? <span className="w-[7px] h-[7px] rounded-full shrink-0" style={{ background: grup.color }} aria-hidden /> : <Star size={10} aria-hidden className="fill-amber-500 text-amber-500" />}
      {label}
    </span>
  );
}

/** Etiqueta d'òrgan amb el seu color (punt o franja). */
export function OrganLabel({ nom, tipus, sigla, className = "" }: { nom: string; tipus?: string | null; sigla?: string | null; className?: string }) {
  const o = organ(tipus ?? nom);
  return (
    <span className={`inline-flex items-center gap-5 min-w-0 text-[11px] font-semibold ${className}`} title={nom}>
      <span className="w-[8px] h-[8px] rounded-[3px] shrink-0" style={{ background: o.color }} aria-hidden />
      <span className="truncate text-text-secondary">{sigla || nom}</span>
    </span>
  );
}

/** Pila de punts de color de grups (proponents) amb text curt. */
export function GrupsInline({ grups, max = 3, className = "" }: { grups: GrupRef[]; max?: number; className?: string }) {
  if (grups.length === 0) return <span className="text-[12px] text-text-tertiary">—</span>;
  const shown = grups.slice(0, max);
  const rest = grups.length - shown.length;
  return (
    <span className={`inline-flex items-center flex-wrap gap-4 min-w-0 ${className}`}>
      {shown.map((g) => (
        <span
          key={g.label}
          title={g.nom ?? g.label}
          className={`inline-flex items-center gap-4 h-[20px] px-6 rounded-pill border text-[11px] font-semibold whitespace-nowrap bg-surface text-text-primary ${g.propi ? "border-amber-300 bg-amber-50/60" : "border-border"}`}
        >
          <span className="w-[7px] h-[7px] rounded-full shrink-0" style={{ background: g.color }} aria-hidden />
          {g.label}
        </span>
      ))}
      {rest > 0 && (
        <span className="text-[11px] font-semibold text-text-tertiary tabular-nums" title={grups.slice(max).map((g) => g.label).join(", ")}>
          +{rest}
        </span>
      )}
    </span>
  );
}

/** Data compacta en forma de «calendari» (dia gran + mes). */
export function DateBlock({ data, tone = "default", className = "" }: { data: string | Date; tone?: "default" | "brand" | "muted"; className?: string }) {
  const d = toDate(data);
  const tones = {
    default: "bg-surface border-border text-text-primary",
    brand: "bg-brand text-white border-brand",
    muted: "bg-background border-border text-text-secondary",
  } as const;
  return (
    <span className={`inline-flex flex-col items-center justify-center w-[44px] h-[48px] rounded-small border shrink-0 ${tones[tone]} ${className}`} aria-hidden>
      <span className={`text-[9.5px] font-bold uppercase tracking-[0.8px] ${tone === "brand" ? "text-white/80" : "text-text-tertiary"}`}>
        {d.toLocaleDateString("ca-ES", { month: "short" }).replace(".", "")}
      </span>
      <span className="text-[18px] font-bold leading-none tabular-nums tracking-[-0.5px]">{d.getDate()}</span>
    </span>
  );
}

/** Icona de calendari amb text «Properament: …» per a sessions convocades. */
export function CalendarHint({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-4 text-[11px] text-text-secondary">
      <CalendarClock size={12} className="text-text-tertiary" aria-hidden />
      {children}
    </span>
  );
}
