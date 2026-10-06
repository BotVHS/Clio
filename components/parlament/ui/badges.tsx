/**
 * Badges del mòdul Parlament: estat genèric (to semàntic), grup parlamentari
 * (amb el color del grup), càrrec, «Properament» i punt d'estat.
 */

import { Clock } from "lucide-react";

export type Tone = "neutral" | "brand" | "success" | "warning" | "danger" | "info" | "progress";

/** Classes de to (fons -50, text -700/-800, vora -200), comunes a tot el mòdul. */
export const TONE_CLASSES: Record<Tone, string> = {
  neutral: "bg-slate-50 text-slate-700 border-slate-200",
  brand: "bg-brand-light text-brand border-brand/20",
  success: "bg-emerald-50 text-emerald-800 border-emerald-200",
  warning: "bg-amber-50 text-amber-800 border-amber-200",
  danger: "bg-red-50 text-red-700 border-red-200",
  info: "bg-sky-50 text-sky-800 border-sky-200",
  progress: "bg-indigo-50 text-indigo-700 border-indigo-200",
};

const DOT_CLASSES: Record<Tone, string> = {
  neutral: "bg-slate-400",
  brand: "bg-brand",
  success: "bg-emerald-500",
  warning: "bg-amber-500",
  danger: "bg-red-500",
  info: "bg-sky-500",
  progress: "bg-indigo-500",
};

/** Badge d'estat (Actiu, Baixa, Govern, Sistema...). */
export function StatusBadge({
  tone = "neutral",
  children,
  icon,
  dot,
  size = "sm",
  title,
  className = "",
}: {
  tone?: Tone;
  children: React.ReactNode;
  icon?: React.ReactNode;
  /** Punt de color davant del text (pulsa si el to és "progress") */
  dot?: boolean;
  size?: "xs" | "sm";
  title?: string;
  className?: string;
}) {
  const sizes = { xs: "h-[18px] px-6 text-[10px] gap-3", sm: "h-[22px] px-8 text-[11px] gap-4" } as const;
  return (
    <span title={title} className={`inline-flex items-center rounded-pill border font-semibold whitespace-nowrap ${sizes[size]} ${TONE_CLASSES[tone]} ${className}`}>
      {dot && <StatusDot tone={tone} />}
      {icon}
      {children}
    </span>
  );
}

/** Punt d'estat. Amb to "progress" pulsa (respectant prefers-reduced-motion). */
export function StatusDot({ tone = "neutral", className = "" }: { tone?: Tone; className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block w-[6px] h-[6px] rounded-full shrink-0 ${DOT_CLASSES[tone]} ${tone === "progress" ? "animate-pulse motion-reduce:animate-none" : ""} ${className}`}
    />
  );
}

/** «Properament»: funcionalitat encara no disponible. */
export function ProperamentBadge({ compact, className = "" }: { compact?: boolean; className?: string }) {
  if (compact) {
    return (
      <span title="Properament" className={`inline-flex items-center text-text-tertiary ${className}`}>
        <Clock size={11} aria-hidden />
        <span className="sr-only">(properament)</span>
      </span>
    );
  }
  return (
    <span className={`inline-flex items-center gap-3 h-[18px] px-6 rounded-pill border border-dashed border-slate-300 text-[10px] font-semibold text-text-secondary whitespace-nowrap ${className}`}>
      <Clock size={10} aria-hidden /> Properament
    </span>
  );
}

/** Text clar o fosc sobre un color de fons (contrast AA aproximat). */
export function textSobreColor(hex: string): string {
  const m = hex.replace("#", "");
  if (m.length !== 6) return "#ffffff";
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 160 ? "#0f172a" : "#ffffff";
}

/**
 * Xip d'un grup parlamentari. `soft` (per defecte): punt de color + text
 * fosc sobre fons neutre, llegible amb qualsevol color de grup. `solid`: fons
 * del color del grup (per a capçaleres i èmfasi).
 */
export function GrupChip({
  label,
  color,
  title,
  variant = "soft",
  size = "sm",
  propi,
  className = "",
}: {
  label: string;
  color: string;
  title?: string;
  variant?: "soft" | "solid";
  size?: "xs" | "sm" | "md";
  /** Marca el grup propi amb un anell */
  propi?: boolean;
  className?: string;
}) {
  const sizes = { xs: "h-[18px] px-6 text-[10px] gap-4", sm: "h-[22px] px-8 text-[11px] gap-5", md: "h-[26px] px-10 text-[12px] gap-6" } as const;
  if (variant === "solid") {
    return (
      <span
        title={title}
        className={`inline-flex items-center rounded-pill font-semibold whitespace-nowrap ${sizes[size]} ${className}`}
        style={{ background: color, color: textSobreColor(color) }}
      >
        {label}
      </span>
    );
  }
  return (
    <span
      title={title}
      className={`inline-flex items-center rounded-pill border font-semibold whitespace-nowrap bg-surface text-text-primary ${propi ? "border-amber-300" : "border-border"} ${sizes[size]} ${className}`}
    >
      <span className="w-[8px] h-[8px] rounded-full shrink-0" style={{ background: color }} aria-hidden />
      {label}
    </span>
  );
}

/** Càrrec d'un membre o diputat (Portaveu, Assessor/a...). */
export function CarrecBadge({ children, emphasis, className = "" }: { children: React.ReactNode; emphasis?: boolean; className?: string }) {
  return (
    <span
      className={`inline-flex items-center h-[20px] px-7 rounded-[6px] text-[11px] font-medium whitespace-nowrap ${
        emphasis ? "bg-brand-light text-brand" : "bg-slate-100 text-slate-700"
      } ${className}`}
    >
      {children}
    </span>
  );
}
