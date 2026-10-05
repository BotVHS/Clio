"use client";

/**
 * Peces compartides de l'informe de conclusions: context (ple vinculat, id de
 * la versió), minut del vídeo enllaçat, «qui» (grup/regidor), xips de vot real
 * i d'encert, notes 0-10, barres de dimensions, cites i marques de «fet».
 */

import { createContext, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { Check, Minus, PlayCircle, Quote, X } from "lucide-react";
import { CLASSES_COLOR, type ColorUI } from "@/lib/municipi-preparacio";
import {
  COLOR_ENCERT_PREVISIO,
  COLOR_VOT_REAL,
  ENCERT_PREVISIO_LABEL,
  VOT_REAL_LABEL,
  colorNota,
  fmtMinut,
  type CitaPle,
  type EncertPrevisio,
  type Qui,
  type VotReal,
} from "@/lib/municipi-conclusions";
import { Fonts, GrupMarca, Xip, nomRegidor, useRefs } from "@/components/municipi/preparacio/ui";

// ─── Context ─────────────────────────────────────────────────────────────────

export interface CtxConclusions {
  /** Ple de Clio vinculat (per enllaçar els minuts) */
  pleId: string | null;
  /** Versió de les conclusions (clau de les marques locals) */
  versioId: string;
}

const Ctx = createContext<CtxConclusions>({ pleId: null, versioId: "" });
export const ConclusionsCtxProvider = Ctx.Provider;
export const useCtxConclusions = () => useContext(Ctx);

export const idSeccio = (clau: string) => `concl-${clau}`;

// ─── Minut del vídeo ─────────────────────────────────────────────────────────

/** Minut del vídeo: enllaç al ple de Clio (si n'hi ha de vinculat) o text */
export function Minut({ inici, className = "" }: { inici: number | null | undefined; className?: string }) {
  const { basePath } = useRefs();
  const { pleId } = useCtxConclusions();
  if (inici == null || !Number.isFinite(inici)) return null;
  const t = fmtMinut(inici);
  const cls = `inline-flex items-center gap-3 min-h-[22px] px-6 rounded-pill border text-[11px] font-semibold tabular-nums whitespace-nowrap ${className}`;
  if (!pleId) {
    return (
      <span className={`${cls} border-border bg-background text-text-secondary`} title="Minut del vídeo del ple">
        <PlayCircle size={11} aria-hidden /> {t}
      </span>
    );
  }
  return (
    <Link
      href={`${basePath}/plens/${encodeURIComponent(pleId)}?t=${Math.floor(inici)}`}
      aria-label={`Obre el vídeo del ple al minut ${t}`}
      className={`${cls} border-brand/25 bg-brand-light/60 text-brand hover:border-brand/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40`}
    >
      <PlayCircle size={11} aria-hidden /> {t}
    </Link>
  );
}

// ─── Qui ─────────────────────────────────────────────────────────────────────

/** Grup i/o regidor resolts contra el dossier */
export function QuiMarca({ qui, className = "" }: { qui: Qui | null | undefined; className?: string }) {
  const refs = useRefs();
  if (!qui) return null;
  const reg = qui.regidorId ? refs.regidors.get(qui.regidorId) ?? null : null;
  const grupId = qui.grupId ?? reg?.grupId ?? null;
  const grup = grupId ? refs.grups.get(grupId) ?? null : null;
  const nomReg = nomRegidor(refs, qui.regidorId, reg ? null : qui.regidorId ? qui.nom : null);
  if (!grup && !nomReg && !qui.nom) return null;
  if (!nomReg) return <GrupMarca grup={grup} nom={qui.nom} className={className} />;
  return (
    <span className={`inline-flex items-center gap-5 min-w-0 text-[12px] font-semibold text-text-primary ${className}`} title={grup?.nom}>
      <span className="w-[9px] h-[9px] rounded-full shrink-0 border border-black/5" style={{ backgroundColor: grup?.color || "#94a3b8" }} aria-hidden />
      <span className="truncate">{nomReg}</span>
      {grup && <span className="text-[11px] font-medium text-text-tertiary truncate">{grup.sigles || grup.nom}</span>}
    </span>
  );
}

// ─── Vots i encert ───────────────────────────────────────────────────────────

export function VotRealXip({ vot, size = "xs" }: { vot: VotReal | undefined; size?: "xs" | "sm" }) {
  if (!vot) return null;
  return (
    <Xip color={COLOR_VOT_REAL[vot]} size={size}>
      {VOT_REAL_LABEL[vot]}
    </Xip>
  );
}

/** Marca compacta d'encert (✓ / ≈ / ✗ / —) amb text accessible */
export function EncertMarca({ encert, mida = 18 }: { encert: EncertPrevisio | undefined; mida?: number }) {
  const e = encert ?? "DESCONEGUT";
  const c = CLASSES_COLOR[COLOR_ENCERT_PREVISIO[e]];
  const Icon = e === "ENCERT" ? Check : e === "ERROR" ? X : Minus;
  return (
    <span
      role="img"
      aria-label={ENCERT_PREVISIO_LABEL[e]}
      title={ENCERT_PREVISIO_LABEL[e]}
      className={`inline-flex items-center justify-center rounded-full border shrink-0 ${c.bg} ${c.text} ${c.border}`}
      style={{ width: mida, height: mida }}
    >
      {e === "ENCERT_PARCIAL" ? <span className="text-[11px] font-bold leading-none">≈</span> : <Icon size={Math.round(mida * 0.62)} strokeWidth={2.6} aria-hidden />}
    </span>
  );
}

// ─── Notes ───────────────────────────────────────────────────────────────────

const ANELL: Record<ColorUI, string> = {
  emerald: "#10b981",
  amber: "#f59e0b",
  rose: "#f43f5e",
  slate: "#94a3b8",
  sky: "#0ea5e9",
  violet: "#8b5cf6",
  orange: "#f97316",
  indigo: "#6366f1",
};

export function fmtNota(n: number | null | undefined): string {
  return n == null ? "—" : n.toLocaleString("ca-ES", { maximumFractionDigits: 1 });
}

/** Nota 0-10 en un anell SVG */
export function NotaAnell({ nota, mida = 56, label = "Nota" }: { nota: number | null | undefined; mida?: number; label?: string }) {
  const color = ANELL[colorNota(nota)];
  const r = (mida - 8) / 2;
  const circ = 2 * Math.PI * r;
  const v = nota == null ? 0 : Math.max(0, Math.min(10, nota)) / 10;
  return (
    <span
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={10}
      aria-valuenow={nota ?? undefined}
      aria-valuetext={nota == null ? "Sense nota" : `${fmtNota(nota)} sobre 10`}
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: mida, height: mida }}
    >
      <svg width={mida} height={mida} viewBox={`0 0 ${mida} ${mida}`} className="-rotate-90" aria-hidden>
        <circle cx={mida / 2} cy={mida / 2} r={r} fill="none" stroke="#e2e8f0" strokeWidth={5} />
        <circle
          cx={mida / 2}
          cy={mida / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={5}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={circ * (1 - v)}
          className="transition-[stroke-dashoffset] duration-500 motion-reduce:transition-none"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-bold tabular-nums text-text-primary" style={{ fontSize: Math.round(mida * 0.3) }}>
        {fmtNota(nota)}
      </span>
    </span>
  );
}

/** Barra horitzontal d'una nota 0-10 (dimensions de l'actuació) */
export function BarraNota({ label, nota }: { label: string; nota: number | null | undefined }) {
  const c = CLASSES_COLOR[colorNota(nota)];
  const pct = nota == null ? 0 : Math.max(0, Math.min(10, nota)) * 10;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[150px_minmax(0,1fr)_32px] items-center gap-x-10 gap-y-3">
      <span className="text-[12px] text-text-secondary truncate">{label}</span>
      <span className="sm:hidden text-[12px] font-bold tabular-nums text-text-primary text-right">{fmtNota(nota)}</span>
      <span
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={10}
        aria-valuenow={nota ?? undefined}
        aria-valuetext={nota == null ? "Sense nota" : `${fmtNota(nota)} sobre 10`}
        className="col-span-2 sm:col-span-1 h-[8px] rounded-full bg-slate-100 overflow-hidden"
      >
        <span className={`block h-full rounded-full ${c.dot} transition-all motion-reduce:transition-none`} style={{ width: `${pct}%` }} />
      </span>
      <span className="hidden sm:block text-[12px] font-bold tabular-nums text-text-primary text-right">{fmtNota(nota)}</span>
    </div>
  );
}

/** Barra de percentatge 0-100 amb color per llindar */
export function BarraPercent({ valor, label, compacte = false }: { valor: number | null | undefined; label: string; compacte?: boolean }) {
  if (valor == null) return null;
  const v = Math.max(0, Math.min(100, valor));
  const to = v >= 70 ? "bg-emerald-500" : v >= 45 ? "bg-amber-500" : "bg-rose-500";
  return (
    <span className="inline-flex items-center gap-6 min-w-0 w-full">
      <span
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(v)}
        className={`${compacte ? "w-[56px]" : "flex-1"} h-[6px] rounded-full bg-slate-100 overflow-hidden`}
      >
        <span className={`block h-full rounded-full ${to}`} style={{ width: `${v}%` }} />
      </span>
      <span className="text-[11px] font-semibold tabular-nums text-text-secondary">{Math.round(v)} %</span>
    </span>
  );
}

// ─── Cites ───────────────────────────────────────────────────────────────────

export function Cita({ c }: { c: CitaPle }) {
  return (
    <figure className="rounded-small border-l-[3px] border-slate-300 bg-background/60 pl-10 pr-8 py-6 min-w-0">
      <blockquote className="text-[13px] italic text-text-primary leading-relaxed">
        <Quote size={11} className="inline -mt-2 mr-4 text-text-tertiary" aria-hidden />
        {c.text}
      </blockquote>
      <figcaption className="mt-4 flex flex-wrap items-center gap-6 text-[11px] text-text-secondary">
        <QuiMarca qui={c.qui} className="!text-[11px]" />
        <Minut inici={c.inici} />
        {c.puntNumero && <span>Punt {c.puntNumero}</span>}
        {c.usComunicacio && (
          <Xip color="violet" size="xs">
            Per a comunicació
          </Xip>
        )}
      </figcaption>
      {c.context && <p className="mt-3 text-[11px] text-text-secondary leading-snug">{c.context}</p>}
      <Fonts fonts={c.fonts} className="mt-4" />
    </figure>
  );
}

export function Cites({ items, titol = "Cites" }: { items: CitaPle[] | undefined; titol?: string }) {
  if (!items?.length) return null;
  return (
    <div className="space-y-6 min-w-0">
      <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary">{titol}</p>
      {items.map((c, i) => (
        <Cita key={i} c={c} />
      ))}
    </div>
  );
}

// ─── Marques locals («fet») ──────────────────────────────────────────────────

/** Les marques es desen en aquest navegador (l'informe no es modifica) */
export function useMarques(clau: string, inicials: boolean[]) {
  const [marques, setMarques] = useState<boolean[]>(inicials);
  useEffect(() => {
    try {
      const v = window.localStorage.getItem(clau);
      setMarques(v ? (JSON.parse(v) as boolean[]) : inicials);
    } catch {
      /* sense localStorage */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clau]);
  const commuta = (i: number) =>
    setMarques((prev) => {
      const n = [...prev];
      n[i] = !n[i];
      try {
        window.localStorage.setItem(clau, JSON.stringify(n));
      } catch {
        /* sense localStorage */
      }
      return n;
    });
  return [marques, commuta] as const;
}

/** Text petit amb etiqueta en negreta («Resposta: …») */
export function Linia({ etiqueta, children, className = "" }: { etiqueta: string; children: React.ReactNode; className?: string }) {
  if (children == null || children === "" || children === false) return null;
  return (
    <p className={`text-[12px] text-text-secondary leading-relaxed ${className}`}>
      <span className="font-semibold text-text-primary">{etiqueta}:</span> {children}
    </p>
  );
}
