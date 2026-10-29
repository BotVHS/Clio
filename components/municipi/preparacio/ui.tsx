"use client";

/**
 * Peces compartides de «Preparar el ple»: dates, xips de color, pestanyes
 * segmentades, desplegables, confirmacions i la resolució de referències
 * (fonts de l'informe i [REF:id] del xat) contra les entitats del dossier.
 */

import { createContext, useContext, useId, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ExternalLink, Quote, type LucideIcon } from "lucide-react";
import { ActionButton, Modal } from "@/components/municipi/tauler/ui";
import {
  CLASSES_COLOR,
  TIPUS_FONT_LABEL,
  type ColorUI,
  type RefFont,
} from "@/lib/municipi-preparacio";
import {
  ESTAT_PREPARACIO_LABEL,
  type AcordSeleccionat,
  type CompromisDossier,
  type DecretSeleccionat,
  type DocumentPreparacio,
  type EstatInforme,
  type EstatPreparacio,
  type GrupBasic,
  type PreparacioDetall,
  type RegidorBasic,
} from "@/lib/municipi-preparacio-api";
import { urlDocument } from "./usePreparacio";

// ─── Dates ───────────────────────────────────────────────────────────────────

/** Data «3 d'oct. 2026» (les dates YYYY-MM-DD es llegeixen com a locals) */
export function dataCurta(iso: string | null | undefined, ambAny = true): string {
  if (!iso) return "—";
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00`) : new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("ca-ES", { day: "numeric", month: "short", ...(ambAny ? { year: "numeric" } : {}) });
}

export function dataLlarga(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("ca-ES", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

export function dataHora(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString("ca-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** «fa 5 min», «fa 2 h», «fa 3 dies» */
export function tempsRelatiu(iso: string | null | undefined, ara = Date.now()): string {
  if (!iso) return "—";
  const s = Math.round((ara - new Date(iso).getTime()) / 1000);
  if (s < 45) return "ara mateix";
  if (s < 3600) return `fa ${Math.max(1, Math.round(s / 60))} min`;
  if (s < 86_400) return `fa ${Math.round(s / 3600)} h`;
  const d = Math.round(s / 86_400);
  if (d < 30) return d === 1 ? "ahir" : `fa ${d} dies`;
  return dataCurta(iso);
}

/** Valor per a un <input type="date"> */
export function valorDataInput(iso: string | null | undefined): string {
  return iso ? iso.slice(0, 10) : "";
}

/** Dies fins a la data del ple (negatiu: ja ha passat) */
export function diesFinsPle(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  const ara = new Date();
  const avui = new Date(ara.getFullYear(), ara.getMonth(), ara.getDate());
  return Math.round((d.getTime() - avui.getTime()) / 86_400_000);
}

export function textDiesPle(n: number | null): string | null {
  if (n == null) return null;
  if (n === 0) return "avui";
  if (n === 1) return "demà";
  if (n === -1) return "ahir";
  return n > 0 ? `d'aquí a ${n} dies` : `fa ${-n} dies`;
}

export function midaFitxer(b: number | null | undefined): string {
  if (!b) return "";
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} kB`;
  return `${(b / 1024 / 1024).toLocaleString("ca-ES", { maximumFractionDigits: 1 })} MB`;
}

export function percent(v: number | null | undefined): string {
  return v == null ? "—" : `${Math.round(v * 100)} %`;
}

// ─── Etiquetes i xips ────────────────────────────────────────────────────────

export const ETIQUETA = "text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary";

/** Xip de color (estats, recomanacions, tipus) */
export function Xip({
  color,
  children,
  size = "sm",
  icon,
  className = "",
  title,
}: {
  color: ColorUI;
  children: React.ReactNode;
  size?: "xs" | "sm" | "md";
  icon?: React.ReactNode;
  className?: string;
  title?: string;
}) {
  const c = CLASSES_COLOR[color];
  const mida = size === "xs" ? "text-[10px] px-6 py-[1px] gap-3" : size === "md" ? "text-[13px] px-12 py-[5px] gap-6" : "text-[11px] px-8 py-[2px] gap-4";
  return (
    <span title={title} className={`inline-flex items-center rounded-pill border font-semibold whitespace-nowrap max-w-full ${c.chip} ${mida} ${className}`}>
      {icon}
      <span className="truncate">{children}</span>
    </span>
  );
}

const COLOR_ESTAT_PREP: Record<EstatPreparacio, ColorUI> = { ESBORRANY: "sky", PREPARAT: "emerald", TANCAT: "slate" };

export function EstatPreparacioXip({ estat }: { estat: EstatPreparacio }) {
  return <Xip color={COLOR_ESTAT_PREP[estat]}>{ESTAT_PREPARACIO_LABEL[estat]}</Xip>;
}

export const ESTAT_INFORME_LABEL: Record<EstatInforme, string> = {
  PENDENT: "Informe a la cua",
  PROCESSANT: "Generant l'informe",
  COMPLETAT: "Informe llest",
  ERROR: "Error a l'informe",
};
const COLOR_ESTAT_INFORME: Record<EstatInforme, ColorUI> = { PENDENT: "amber", PROCESSANT: "indigo", COMPLETAT: "emerald", ERROR: "rose" };

export function EstatInformeXip({ estat, teInforme }: { estat: EstatInforme | null; teInforme: boolean }) {
  if (!estat) return teInforme ? <Xip color="emerald">Informe llest</Xip> : <Xip color="slate">Sense informe</Xip>;
  const enCurs = estat === "PROCESSANT" || estat === "PENDENT";
  return (
    <Xip
      color={COLOR_ESTAT_INFORME[estat]}
      icon={enCurs ? <span className={`w-[6px] h-[6px] rounded-full ${CLASSES_COLOR.indigo.dot} animate-pulse motion-reduce:animate-none`} aria-hidden /> : undefined}
    >
      {estat === "COMPLETAT" && !teInforme ? "Sense informe" : ESTAT_INFORME_LABEL[estat]}
    </Xip>
  );
}

/** Marca d'un grup municipal (quadradet de color + sigles) */
export function GrupMarca({ grup, nom, className = "" }: { grup: GrupBasic | null | undefined; nom?: string | null; className?: string }) {
  const text = grup ? grup.sigles || grup.nom : nom || "Sense grup";
  return (
    <span className={`inline-flex items-center gap-5 min-w-0 text-[12px] font-semibold text-text-primary ${className}`} title={grup?.nom ?? nom ?? undefined}>
      <span className="w-[9px] h-[9px] rounded-[2px] shrink-0 border border-black/5" style={{ backgroundColor: grup?.color || "#94a3b8" }} aria-hidden />
      <span className="truncate">{text}</span>
      {grup?.propi && <span className="text-[9px] font-bold uppercase tracking-wide text-brand">nostre</span>}
      {grup?.govern && !grup.propi && <span className="text-[9px] font-bold uppercase tracking-wide text-text-tertiary">govern</span>}
    </span>
  );
}

/** Barra de confiança 0-1 (meter accessible) */
export function BarraConfianca({ valor, label = "Confiança", compacte = false }: { valor: number | null | undefined; label?: string; compacte?: boolean }) {
  if (valor == null) return null;
  const v = Math.max(0, Math.min(1, valor));
  const pct = Math.round(v * 100);
  const to = v >= 0.7 ? "bg-emerald-500" : v >= 0.4 ? "bg-amber-500" : "bg-rose-500";
  const paraula = v >= 0.7 ? "alta" : v >= 0.4 ? "mitjana" : "baixa";
  return (
    <span className="inline-flex items-center gap-6 min-w-0" title={`${label}: ${pct} %`}>
      {!compacte && <span className="text-[11px] text-text-secondary whitespace-nowrap">{label}</span>}
      <span
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={`${pct} %, ${paraula}`}
        className={`${compacte ? "w-[40px]" : "w-[64px]"} h-[6px] rounded-full bg-slate-100 overflow-hidden shrink-0`}
      >
        <span className={`block h-full rounded-full ${to}`} style={{ width: `${pct}%` }} />
      </span>
      <span className="text-[11px] font-semibold tabular-nums text-text-secondary">{pct} %</span>
    </span>
  );
}

/** Nivell 1-3 en punts (gravetat, intensitat, oportunitat...) */
export function Nivell({ valor, label, to = "rose" }: { valor: number | null | undefined; label: string; to?: "rose" | "emerald" | "amber" }) {
  if (!valor) return null;
  const cls = to === "emerald" ? "bg-emerald-500" : to === "amber" ? "bg-amber-500" : "bg-rose-500";
  const paraula = valor >= 3 ? "alt" : valor === 2 ? "mitjà" : "baix";
  return (
    <span className="inline-flex items-center gap-5" title={`${label}: ${paraula}`}>
      <span className="text-[11px] text-text-secondary">{label}</span>
      <span role="img" aria-label={`${label}: ${paraula} (${valor} de 3)`} className="inline-flex gap-2">
        {[1, 2, 3].map((i) => (
          <span key={i} className={`w-[10px] h-[6px] rounded-[2px] ${i <= valor ? cls : "bg-slate-200"}`} aria-hidden />
        ))}
      </span>
    </span>
  );
}

// ─── Pestanyes segmentades ───────────────────────────────────────────────────

export function Segmentat<T extends string>({
  opcions,
  valor,
  onChange,
  label,
  idPrefix,
}: {
  opcions: { id: T; label: string; icon?: LucideIcon; n?: number | string; punt?: boolean }[];
  valor: T;
  onChange: (v: T) => void;
  label: string;
  /** Amb prefix, cada pestanya té id `${idPrefix}-tab-${id}` i aria-controls `${idPrefix}-panell-${id}` */
  idPrefix?: string;
}) {
  return (
    <nav aria-label={label} className="-mx-16 px-16 sm:mx-0 sm:px-0 overflow-x-auto hide-scrollbar">
      <div role="tablist" className="inline-flex items-center gap-2 p-3 rounded-[10px] bg-slate-200/60 border border-border">
        {opcions.map(({ id, label: l, icon: Icon, n, punt }) => {
          const on = valor === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={on}
              id={idPrefix ? `${idPrefix}-tab-${id}` : undefined}
              aria-controls={idPrefix && on ? `${idPrefix}-panell-${id}` : undefined}
              onClick={() => onChange(id)}
              className={`relative inline-flex items-center gap-6 h-[34px] px-12 rounded-[7px] text-[12px] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                on ? "bg-surface text-text-primary font-semibold shadow-card" : "font-medium text-text-secondary hover:text-text-primary hover:bg-white/60"
              }`}
            >
              {Icon && <Icon size={13} className={on ? "text-brand" : "text-text-tertiary"} aria-hidden />}
              {l}
              {n != null && n !== 0 && (
                <span className={`text-[10px] font-bold tabular-nums px-6 rounded-pill ${on ? "bg-brand text-white" : "bg-slate-300/70 text-text-secondary"}`}>{n}</span>
              )}
              {punt && <span className="w-[7px] h-[7px] rounded-full bg-indigo-500 animate-pulse motion-reduce:animate-none" aria-label="en curs" />}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

// ─── Desplegable ─────────────────────────────────────────────────────────────

export function Desplegable({
  titol,
  children,
  obert: inicial = false,
  className = "",
  to = "default",
  icon,
}: {
  titol: React.ReactNode;
  children: React.ReactNode;
  obert?: boolean;
  className?: string;
  to?: "default" | "amber";
  icon?: React.ReactNode;
}) {
  const [obert, setObert] = useState(inicial);
  const id = useId();
  const cls = to === "amber" ? "border-amber-200 bg-amber-50/60" : "border-border bg-background/60";
  return (
    <div className={`rounded-small border ${cls} ${className}`}>
      <button
        type="button"
        aria-expanded={obert}
        aria-controls={id}
        onClick={() => setObert((o) => !o)}
        className="w-full min-h-[36px] flex items-center gap-8 px-10 py-6 text-left text-[12px] font-semibold text-text-primary rounded-small focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
      >
        {icon}
        <span className="flex-1 min-w-0">{titol}</span>
        <ChevronDown size={14} className={`text-text-tertiary shrink-0 transition-transform motion-reduce:transition-none ${obert ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {obert && (
        <div id={id} className="px-10 pb-10">
          {children}
        </div>
      )}
    </div>
  );
}

// ─── Confirmació ─────────────────────────────────────────────────────────────

export function Confirmacio({
  open,
  onClose,
  onConfirm,
  titol,
  text,
  accio,
  loading,
  variant = "danger",
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  titol: string;
  text: React.ReactNode;
  accio: string;
  loading?: boolean;
  /** "primary" per a confirmacions no destructives */
  variant?: "danger" | "primary";
}) {
  return (
    <Modal open={open} onClose={onClose} title={titol} width={440}>
      <div className="text-[13px] text-text-secondary leading-relaxed">{text}</div>
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8 mt-18">
        <ActionButton variant="secondary" onClick={onClose}>
          Cancel·la
        </ActionButton>
        <ActionButton variant={variant} onClick={onConfirm} loading={loading}>
          {accio}
        </ActionButton>
      </div>
    </Modal>
  );
}

// ─── Llistes de text ─────────────────────────────────────────────────────────

export function Vinyetes({ items, className = "", marcador = "•" }: { items: string[]; className?: string; marcador?: string }) {
  if (!items.length) return null;
  return (
    <ul className={`space-y-4 text-[13px] leading-relaxed text-text-primary ${className}`}>
      {items.map((t, i) => (
        <li key={i} className="relative pl-14">
          <span className="absolute left-1 text-text-tertiary" aria-hidden>
            {marcador}
          </span>
          {t}
        </li>
      ))}
    </ul>
  );
}

/** Bloc amb etiqueta (subapartat dins d'una targeta) */
export function Bloc({ titol, children, className = "", dreta }: { titol: string; children: React.ReactNode; className?: string; dreta?: React.ReactNode }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <div className="flex items-center gap-8 mb-5">
        <p className={`${ETIQUETA} flex-1`}>{titol}</p>
        {dreta}
      </div>
      {children}
    </div>
  );
}

// ─── Referències (fonts i [REF:id]) ──────────────────────────────────────────

export interface Refs {
  basePath: string;
  apiBase: string;
  prepId: string;
  grups: Map<string, GrupBasic>;
  regidors: Map<string, RegidorBasic>;
  decrets: Map<string, DecretSeleccionat>;
  acords: Map<string, AcordSeleccionat>;
  documents: Map<string, DocumentPreparacio>;
  compromisos: Map<string, CompromisDossier>;
}

const RefsContext = createContext<Refs | null>(null);

export function useConstrueixRefs(p: PreparacioDetall | undefined, basePath: string, apiBase: string): Refs | null {
  return useMemo(
    () =>
      p
        ? {
            basePath,
            apiBase,
            prepId: p.id,
            grups: new Map(p.grups.map((g) => [g.id, g])),
            regidors: new Map(p.regidors.map((r) => [r.id, r])),
            decrets: new Map(p.decrets.map((d) => [d.id, d])),
            acords: new Map(p.acords.map((a) => [a.id, a])),
            documents: new Map(p.documents.map((d) => [d.id, d])),
            compromisos: new Map(p.compromisos.map((c) => [c.id, c])),
          }
        : null,
    [p, basePath, apiBase]
  );
}

export function RefsProvider({ value, children }: { value: Refs; children: React.ReactNode }) {
  return <RefsContext.Provider value={value}>{children}</RefsContext.Provider>;
}

export function useRefs(): Refs {
  const r = useContext(RefsContext);
  if (!r) throw new Error("useRefs fora de RefsProvider");
  return r;
}

export function useGrup(id: string | null | undefined): GrupBasic | null {
  const r = useRefs();
  return id ? r.grups.get(id) ?? null : null;
}

export function nomRegidor(refs: Refs, id: string | null | undefined, fallback?: string | null): string | null {
  if (id) {
    const r = refs.regidors.get(id);
    if (r) return r.nom;
  }
  return fallback ?? null;
}

function urlSegura(u: string | undefined): string | null {
  return u && /^https?:\/\//i.test(u) ? u : null;
}

/** Resol una font a { text, href, extern } */
export function resolFont(refs: Refs, f: RefFont): { text: string; href: string | null; extern: boolean; descarrega: boolean } {
  const tipus = TIPUS_FONT_LABEL[f.tipus];
  const id = f.id;
  let text = f.titol || tipus;
  let href: string | null = null;
  let extern = false;
  let descarrega = false;
  switch (f.tipus) {
    case "DECRET": {
      const d = id ? refs.decrets.get(id) : undefined;
      if (!f.titol && d) text = d.numero ? `Decret ${d.numero}` : d.titol;
      if (id) href = `${refs.basePath}/decrets/${encodeURIComponent(id)}`;
      break;
    }
    case "JUNTA_ACORD": {
      const a = id ? refs.acords.get(id) : undefined;
      if (!f.titol && a) text = `JGL ${a.juntaNumero ?? dataCurta(a.data)} · ${a.titol}`;
      if (a) href = `${refs.basePath}/juntes/${encodeURIComponent(a.juntaId)}`;
      else if (f.titol) href = `${refs.basePath}/cerca?q=${encodeURIComponent(f.titol)}`;
      break;
    }
    case "PLE":
      if (id) href = `${refs.basePath}/plens/${encodeURIComponent(id)}${f.inici != null ? `?t=${Math.floor(f.inici)}` : ""}`;
      break;
    case "COMPROMIS": {
      const c = id ? refs.compromisos.get(id) : undefined;
      if (c) {
        if (!f.titol) text = `Compromís #${c.numero}`;
        href = `${refs.basePath}/plens/${encodeURIComponent(c.pleId)}${c.inici != null ? `?t=${Math.floor(c.inici)}` : ""}`;
      }
      break;
    }
    case "MOCIO":
    case "DOCUMENT":
    case "ORDRE_DIA": {
      const d = id ? refs.documents.get(id) : undefined;
      if (d) {
        if (!f.titol) text = d.nom;
        if (d.teFitxer) {
          href = urlDocument(refs.apiBase, refs.prepId, d.id, d.mimeType === "application/pdf");
          descarrega = true;
        }
      }
      break;
    }
    case "WEB":
    case "POST_SOCIAL":
      href = urlSegura(f.url);
      extern = !!href;
      break;
  }
  return { text, href, extern, descarrega };
}

const CHIP_FONT =
  "inline-flex items-center gap-4 max-w-full min-h-[24px] px-8 py-[2px] rounded-pill border text-[11px] font-medium transition-colors";

export function FontXip({ font }: { font: RefFont }) {
  const refs = useRefs();
  const r = resolFont(refs, font);
  const tipus = TIPUS_FONT_LABEL[font.tipus];
  const temps = font.inici != null && (font.tipus === "PLE" || font.tipus === "INTERVENCIO") ? ` · ${Math.floor(font.inici / 60)}:${String(Math.floor(font.inici % 60)).padStart(2, "0")}` : "";
  const contingut = (
    <>
      <span className="text-[9px] font-bold uppercase tracking-wide text-text-tertiary shrink-0">{tipus}</span>
      <span className="truncate">{r.text === tipus ? font.id ?? "" : r.text}{temps}</span>
      {r.extern && <ExternalLink size={10} className="shrink-0" aria-hidden />}
    </>
  );
  const title = font.cita ? `«${font.cita}»` : r.text;
  if (!r.href) {
    return (
      <span className={`${CHIP_FONT} border-border bg-background text-text-secondary`} title={title}>
        {contingut}
      </span>
    );
  }
  if (r.extern || r.descarrega) {
    return (
      <a href={r.href} target="_blank" rel="noopener noreferrer" className={`${CHIP_FONT} border-border bg-surface text-brand hover:border-brand/40 hover:bg-brand-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40`} title={title}>
        {contingut}
      </a>
    );
  }
  return (
    <Link href={r.href} className={`${CHIP_FONT} border-border bg-surface text-brand hover:border-brand/40 hover:bg-brand-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40`} title={title}>
      {contingut}
    </Link>
  );
}

/** Llista de fonts (xips) + cites literals desplegables */
export function Fonts({ fonts, className = "" }: { fonts: RefFont[] | undefined; className?: string }) {
  const [cites, setCites] = useState(false);
  const id = useId();
  const refs = useRefs();
  if (!fonts?.length) return null;
  const ambCita = fonts.filter((f) => f.cita);
  return (
    <div className={`min-w-0 ${className}`}>
      <div className="flex flex-wrap items-center gap-4">
        <span className="sr-only">Fonts:</span>
        {fonts.map((f, i) => (
          <FontXip key={`${f.tipus}-${f.id ?? f.titol ?? i}-${i}`} font={f} />
        ))}
        {ambCita.length > 0 && (
          <button
            type="button"
            aria-expanded={cites}
            aria-controls={id}
            onClick={() => setCites((c) => !c)}
            className="inline-flex items-center gap-4 min-h-[24px] px-6 rounded-pill text-[11px] font-medium text-text-secondary hover:text-text-primary hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          >
            <Quote size={11} aria-hidden />
            {cites ? "Amaga les cites" : `Cites (${ambCita.length})`}
          </button>
        )}
      </div>
      {cites && (
        <div id={id} className="mt-6 space-y-6">
          {ambCita.map((f, i) => (
            <blockquote key={i} className="border-l-2 border-slate-300 pl-10 text-[12px] italic text-text-secondary leading-relaxed">
              «{f.cita}» <span className="not-italic text-text-tertiary">— {resolFont(refs, f).text}</span>
            </blockquote>
          ))}
        </div>
      )}
    </div>
  );
}
