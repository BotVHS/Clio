"use client";

/**
 * Peces compartides de la fitxa d'un decret: secció amb ancoratge, botó de
 * copiar, mesurador de rellevància i utilitats de dates relatives.
 */

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { copiaText } from "@/components/municipi/plens/ui";

export const ETIQUETA_CLS = "text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary";

/** Ids de les seccions (índex lateral i enllaços interns) */
export const SECCIONS = {
  veredicte: "veredicte",
  alertes: "alertes",
  plens: "creuament-plens",
  diners: "diners",
  preguntes: "preguntes",
  accions: "accions",
  terminis: "terminis",
  impacte: "impacte",
  legal: "base-legal",
  tauler: "seguiment",
  analista: "analista",
  text: "text-integre",
} as const;

type To = "default" | "red" | "emerald";
const TO_CLS: Record<To, string> = {
  default: "border-border",
  red: "border-red-200",
  emerald: "border-emerald-200",
};

/** Targeta de secció amb títol (h3), icona, comptador i accions a la dreta. */
export function Seccio({
  id,
  titol,
  icon,
  n,
  dreta,
  subtitol,
  to = "default",
  children,
  className = "",
  flush = false,
}: {
  id: string;
  titol: string;
  icon: React.ReactNode;
  n?: number;
  dreta?: React.ReactNode;
  subtitol?: React.ReactNode;
  to?: To;
  children: React.ReactNode;
  className?: string;
  /** Sense padding al cos (llistes amb divisòries de vora a vora) */
  flush?: boolean;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-titol`} className={`scroll-mt-[120px] rounded-card border bg-surface shadow-card min-w-0 break-inside-avoid ${TO_CLS[to]} ${className}`}>
      <div className="flex flex-wrap items-center gap-x-10 gap-y-6 px-14 sm:px-16 pt-12 pb-10">
        <span className="w-[28px] h-[28px] rounded-small bg-background border border-border text-text-secondary flex items-center justify-center shrink-0" aria-hidden>
          {icon}
        </span>
        <div className="flex-1 min-w-[140px]">
          <h3 id={`${id}-titol`} className="text-[15px] font-semibold text-text-primary leading-snug flex items-center gap-6">
            {titol}
            {n != null && n > 0 && (
              <span className="min-w-[20px] h-[18px] px-6 inline-flex items-center justify-center rounded-pill bg-slate-100 text-[11px] font-bold text-text-secondary tabular-nums">{n}</span>
            )}
          </h3>
          {subtitol && <p className="text-[12px] text-text-secondary leading-snug mt-1">{subtitol}</p>}
        </div>
        {dreta && <div className="flex items-center gap-6 print:hidden">{dreta}</div>}
      </div>
      <div className={flush ? "" : "px-14 sm:px-16 pb-14"}>{children}</div>
    </section>
  );
}

/** Botó d'icona que copia un text i confirma visualment. */
export function BotoCopia({ text, label, size = 32, className = "" }: { text: string; label: string; size?: number; className?: string }) {
  const [fet, setFet] = useState(false);
  return (
    <button
      type="button"
      aria-label={fet ? "Copiat" : label}
      title={fet ? "Copiat" : label}
      onClick={async () => {
        if (await copiaText(text)) {
          setFet(true);
          setTimeout(() => setFet(false), 1600);
        }
      }}
      style={{ width: size, height: size }}
      className={`inline-flex items-center justify-center shrink-0 rounded-small transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 print:hidden ${
        fet ? "text-emerald-700 bg-emerald-50" : "text-text-tertiary hover:text-text-primary hover:bg-background"
      } ${className}`}
    >
      {fet ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
    </button>
  );
}

export const RELLEVANCIA_LABEL: Record<number, string> = {
  1: "Rutinari",
  2: "Gestió habitual",
  3: "Interès local",
  4: "Rellevància alta",
  5: "Rellevància màxima",
};

function tonRellevancia(v: number): string {
  return v >= 4 ? "bg-red-500" : v === 3 ? "bg-amber-500" : "bg-slate-500";
}

/** Mesurador de rellevància 1-5 (segments) amb text. */
export function RellevanciaMeter({ valor, compacte = false }: { valor: number | null | undefined; compacte?: boolean }) {
  if (!valor) return null;
  const label = RELLEVANCIA_LABEL[valor] ?? `Rellevància ${valor}`;
  return (
    <span className="inline-flex items-center gap-6" title={`${label} (${valor}/5)`}>
      <span role="meter" aria-label="Rellevància política" aria-valuemin={1} aria-valuemax={5} aria-valuenow={valor} aria-valuetext={`${valor} de 5: ${label}`} className="inline-flex items-center gap-2">
        {[1, 2, 3, 4, 5].map((i) => (
          <span key={i} aria-hidden className={`${compacte ? "w-[8px] h-[6px]" : "w-[12px] h-[8px]"} rounded-[2px] ${i <= valor ? tonRellevancia(valor) : "bg-slate-200"}`} />
        ))}
      </span>
      {!compacte && <span className="text-[12px] font-semibold text-text-secondary whitespace-nowrap">{label}</span>}
    </span>
  );
}

/** Dies entre avui i una data YYYY-MM-DD (negatiu = passat). */
export function diesFins(iso: string, ara = new Date()): number {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  const avui = new Date(ara.getFullYear(), ara.getMonth(), ara.getDate());
  return Math.round((d.getTime() - avui.getTime()) / 86_400_000);
}

export function textDies(n: number): string {
  if (n === 0) return "avui";
  if (n === 1) return "demà";
  if (n === -1) return "ahir";
  return n > 0 ? `d'aquí a ${n} dies` : `fa ${-n} dies`;
}
