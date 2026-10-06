"use client";

/**
 * Contingut llegible de les iniciatives i les intervencions: text amb
 * entitats destacades, retall de 3-4 línies amb desplegament suau, blocs
 * etiquetats («Què es pregunta», «Què es proposa», «Resposta del Govern»),
 * botó de copiar i panell lateral amb el text complet i l'enllaç a la font.
 */

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronDown, Copy, ExternalLink, FileText, Maximize2, MessageSquareQuote, ListChecks, Reply, Search, Target } from "lucide-react";
import { Drawer } from "../overlays";
import { textBloc, trossosDestacats, type BlocCos, type TipusBloc } from "./cos";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

// ─── Text amb entitats destacades ─────────────────────────────────────────────

const CLS_ENTITAT = {
  carrec: "font-medium text-text-primary underline decoration-slate-300 decoration-1 underline-offset-[3px]",
  departament: "font-medium text-text-primary bg-slate-100 rounded-[4px] px-[3px] box-decoration-clone",
  govern: "font-medium text-text-primary",
  tram: "font-mono text-[0.92em] text-brand whitespace-nowrap",
} as const;

/** Text pla amb càrrecs, departaments, el Govern i els trams en relleu. */
export function TextDestacat({ text }: { text: string }) {
  return (
    <>
      {trossosDestacats(text).map((t, i) =>
        t.entitat ? (
          <span key={i} className={CLS_ENTITAT[t.entitat]}>
            {t.text}
          </span>
        ) : (
          <span key={i}>{t.text}</span>
        ),
      )}
    </>
  );
}

// ─── Retall amb «Llegir més» ─────────────────────────────────────────────────

/**
 * Mostra les primeres `linies` línies i, si el text en té més, un botó
 * «Llegir més» que el desplega amb una transició d'alçada (sense moviment si
 * l'usuari ho prefereix). El retall s'esvaeix amb una màscara, que funciona
 * sobre qualsevol fons.
 */
export function CosRetallat({
  children,
  linies = 4,
  className = "",
  mesLabel = "Llegir més",
  menysLabel = "Llegir menys",
  accions,
}: {
  children: React.ReactNode;
  linies?: number;
  className?: string;
  mesLabel?: string;
  menysLabel?: string;
  /** Botons addicionals al costat de «Llegir més» (copiar, obrir…) */
  accions?: React.ReactNode;
}) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const [obert, setObert] = useState(false);
  const [mides, setMides] = useState<{ tancat: number; total: number } | null>(null);

  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const mesura = () => {
      const lh = parseFloat(getComputedStyle(el).lineHeight) || 20;
      setMides({ tancat: Math.round(lh * linies), total: el.scrollHeight });
    };
    mesura();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(mesura) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [linies]);

  const desborda = mides ? mides.total > mides.tancat + 4 : true;
  const tancat = !obert && desborda;
  const maxHeight = !mides ? `${linies * 1.6}em` : tancat ? mides.tancat : obert ? mides.total : undefined;
  const mask = tancat ? "linear-gradient(to bottom, #000 calc(100% - 1.6em), transparent)" : undefined;

  return (
    <div className={className}>
      <div
        ref={ref}
        id={id}
        style={{ maxHeight, WebkitMaskImage: mask, maskImage: mask }}
        className="overflow-hidden transition-[max-height] duration-300 ease-out motion-reduce:transition-none"
      >
        {children}
      </div>
      {((mides && desborda) || accions) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-4 -ml-6">
          {mides && desborda && (
            <button
              type="button"
              aria-expanded={obert}
              aria-controls={id}
              onClick={(e) => {
                e.stopPropagation();
                setObert((v) => !v);
              }}
              className="inline-flex items-center gap-4 min-h-[32px] px-6 rounded-small text-[12px] font-semibold text-brand hover:bg-brand-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
              {obert ? menysLabel : mesLabel}
              <ChevronDown size={13} aria-hidden className={`transition-transform motion-reduce:transition-none ${obert ? "rotate-180" : ""}`} />
            </button>
          )}
          {accions}
        </div>
      )}
    </div>
  );
}

// ─── Copiar ───────────────────────────────────────────────────────────────────

/** Copia un text al porta-retalls; confirma amb una icona i un avís per a lectors de pantalla. */
export function BotoCopia({ text, label = "Copia el text", ambText = false, className = "" }: { text: string; label?: string; ambText?: boolean; className?: string }) {
  const [copiat, setCopiat] = useState(false);
  const t = useRef<number>();
  useEffect(() => () => window.clearTimeout(t.current), []);
  const copia = useCallback(
    async (e: React.MouseEvent) => {
      e.stopPropagation();
      try {
        await navigator.clipboard.writeText(text);
        setCopiat(true);
        window.clearTimeout(t.current);
        t.current = window.setTimeout(() => setCopiat(false), 1800);
      } catch {
        /* sense permís de porta-retalls: no fem res */
      }
    },
    [text],
  );
  return (
    <button
      type="button"
      onClick={copia}
      aria-label={ambText ? undefined : copiat ? "Text copiat" : label}
      title={ambText ? undefined : label}
      className={`inline-flex items-center justify-center gap-4 min-h-[32px] ${ambText ? "px-8" : "min-w-[32px]"} rounded-small text-[12px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
        copiat ? "text-emerald-700" : "text-text-secondary hover:text-text-primary hover:bg-background"
      } ${className}`}
    >
      {copiat ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
      {ambText && (copiat ? "Copiat" : "Copia")}
      <span className="sr-only" aria-live="polite">
        {copiat ? "Text copiat al porta-retalls" : ""}
      </span>
    </button>
  );
}

// ─── Blocs ────────────────────────────────────────────────────────────────────

const ESTIL_BLOC: Record<TipusBloc, { icon: React.ElementType; label: string; vora: string; fons: string; marca: string }> = {
  pregunta: { icon: MessageSquareQuote, label: "text-sky-800", vora: "border-sky-300", fons: "", marca: "bg-sky-50 text-sky-800 ring-1 ring-sky-200" },
  proposta: { icon: ListChecks, label: "text-brand", vora: "border-brand/40", fons: "", marca: "bg-brand-light text-brand ring-1 ring-brand/20" },
  objecte: { icon: Target, label: "text-orange-800", vora: "border-orange-300", fons: "", marca: "bg-orange-50 text-orange-800 ring-1 ring-orange-200" },
  sollicitud: { icon: Search, label: "text-slate-700", vora: "border-slate-300", fons: "", marca: "bg-slate-100 text-slate-700 ring-1 ring-slate-200" },
  resposta: { icon: Reply, label: "text-emerald-800", vora: "border-emerald-300", fons: "bg-emerald-50/50", marca: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200" },
  text: { icon: FileText, label: "text-text-secondary", vora: "border-border", fons: "", marca: "bg-slate-100 text-text-secondary" },
};

/** Etiqueta de secció d'un bloc («QUÈ ES PREGUNTA»). */
export function EtiquetaBloc({ tipus, children, right }: { tipus: TipusBloc; children: React.ReactNode; right?: React.ReactNode }) {
  const e = ESTIL_BLOC[tipus];
  const Icona = e.icon;
  return (
    <div className="flex items-center gap-6 min-h-[24px]">
      <Icona size={13} className={e.label} aria-hidden />
      <span className={`text-[10.5px] font-bold uppercase tracking-[1.5px] ${e.label}`}>{children}</span>
      {right && <span className="ml-auto flex items-center gap-2">{right}</span>}
    </div>
  );
}

/** Cos del bloc (sense retall): encapçalament, paràgrafs i punts. */
function CosBloc({ b, gran }: { b: BlocCos; gran?: boolean }) {
  const e = ESTIL_BLOC[b.tipus];
  const mida = gran ? "text-[14.5px]" : "text-[13.5px]";
  const cita = b.tipus === "pregunta" || b.tipus === "objecte" || b.tipus === "sollicitud";
  return (
    <div className={`${mida} leading-relaxed text-text-primary space-y-8`}>
      {b.encapcalament && (
        <p className="font-semibold">
          <TextDestacat text={b.encapcalament} />
        </p>
      )}
      {b.paragrafs.map((p, i) => (
        <p key={i} className={cita && b.derivat ? "font-medium" : ""}>
          <TextDestacat text={p} />
        </p>
      ))}
      {b.punts.length > 0 && (
        <ol className="space-y-8">
          {b.punts.map((p, i) => (
            <li key={i} className="grid grid-cols-[22px_1fr] gap-x-8">
              <span
                aria-hidden
                className={`mt-[2px] w-[22px] h-[22px] rounded-full inline-flex items-center justify-center text-[11px] font-bold tabular-nums ${e.marca}`}
              >
                {p.marca ?? (b.tipus === "pregunta" ? "?" : "•")}
              </span>
              <span className="min-w-0">
                <span className="sr-only">{p.marca ? `${p.marca}. ` : ""}</span>
                <TextDestacat text={p.text} />
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Signatura({ s }: { s: NonNullable<BlocCos["signatura"]> }) {
  if (!s.signants.length && !s.data) return null;
  return (
    <p className="mt-10 text-[11.5px] text-text-secondary leading-snug">
      {s.signants.length > 0 && <span className="font-medium text-text-primary">{s.signants.join(" · ")}</span>}
      {s.data && <span className="text-text-secondary">{s.signants.length ? " · " : ""}{s.data}</span>}
    </p>
  );
}

function FontLink({ font }: { font: NonNullable<BlocCos["font"]> }) {
  if (!font.href) return <span className="text-[11.5px] text-text-tertiary">{font.label}</span>;
  return (
    <a
      href={font.href}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => e.stopPropagation()}
      className="inline-flex items-center gap-4 min-h-[32px] px-6 rounded-small text-[12px] font-semibold text-text-secondary hover:text-brand hover:bg-brand-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
    >
      <ExternalLink size={12} aria-hidden /> {font.label}
    </a>
  );
}

/**
 * Bloc etiquetat. Les preguntes i els objectes es pinten com una cita (filet
 * a l'esquerra), les propostes com una llista numerada d'acords i la
 * resposta del Govern amb un fons verd molt suau i la signatura.
 */
export function BlocContingut({ b, linies = 4, retallat = true, gran = false }: { b: BlocCos; linies?: number; retallat?: boolean; gran?: boolean }) {
  const e = ESTIL_BLOC[b.tipus];
  const text = textBloc(b);
  const accions = (
    <>
      <BotoCopia text={text} label={`Copia: ${b.etiqueta.toLowerCase()}`} />
      {b.font && <FontLink font={b.font} />}
    </>
  );
  return (
    <section aria-label={b.etiqueta} className={`rounded-small ${e.fons} ${e.fons ? "px-12 py-10 border border-emerald-100" : ""}`}>
      <EtiquetaBloc tipus={b.tipus}>{b.etiqueta}</EtiquetaBloc>
      {b.meta && <p className="text-[11.5px] text-text-secondary mt-2">{b.meta}</p>}
      <div className={`mt-6 pl-12 border-l-[3px] ${e.vora}`}>
        {retallat ? (
          <CosRetallat linies={linies} accions={accions}>
            <CosBloc b={b} gran={gran} />
            {b.signatura && <Signatura s={b.signatura} />}
          </CosRetallat>
        ) : (
          <>
            <CosBloc b={b} gran={gran} />
            {b.signatura && <Signatura s={b.signatura} />}
            <div className="flex flex-wrap items-center gap-4 mt-6 -ml-6">{accions}</div>
          </>
        )}
      </div>
      {b.derivat && (
        <p className="mt-6 text-[11px] text-text-secondary">
          Segons el títol registrat. El text complet es mostrarà quan es processi la publicació al BOPC.
        </p>
      )}
    </section>
  );
}

/** Llista de blocs (fitxa, vista prèvia). */
export function BlocsContingut({ blocs, linies = 4, retallat = true, gran = false, className = "" }: { blocs: BlocCos[]; linies?: number; retallat?: boolean; gran?: boolean; className?: string }) {
  return (
    <div className={`space-y-16 ${className}`}>
      {blocs.map((b) => (
        <BlocContingut key={b.clau} b={b} linies={linies} retallat={retallat} gran={gran} />
      ))}
    </div>
  );
}

// ─── Panell lateral amb el text complet ───────────────────────────────────────

export interface FontContingut {
  label: string;
  href: string | null;
}

/**
 * Panell lateral amb el text complet: capçalera (avantítol + títol), cos
 * sense retall i peu amb copiar-ho tot i les fonts (BOPC, DSPC, vídeo…).
 */
export function ContingutDrawer({
  open,
  onClose,
  eyebrow,
  titol,
  meta,
  children,
  textCopia,
  fonts = [],
  accions,
}: {
  open: boolean;
  onClose: () => void;
  eyebrow?: React.ReactNode;
  titol: string;
  meta?: React.ReactNode;
  children: React.ReactNode;
  /** Text pla per al botó «Copia» del peu */
  textCopia?: string;
  fonts?: FontContingut[];
  /** Accions principals (a la dreta del peu) */
  accions?: React.ReactNode;
}) {
  return (
    <Drawer
      open={open}
      onClose={onClose}
      label={titol}
      width={600}
      header={
        <div className="px-20 pt-16 pb-14 pr-[56px]">
          {eyebrow && <p className="text-[11px] font-semibold uppercase tracking-[1px] text-text-tertiary">{eyebrow}</p>}
          <h2 className="mt-4 text-[16px] font-semibold leading-snug text-text-primary">{titol}</h2>
          {meta && <div className="mt-8 flex flex-wrap items-center gap-6">{meta}</div>}
        </div>
      }
      footer={
        <>
          {fonts.filter((f) => f.href).map((f) => (
            <a
              key={`${f.label}-${f.href}`}
              href={f.href as string}
              target="_blank"
              rel="noreferrer"
              className="mr-auto first:mr-0 inline-flex items-center gap-6 h-[34px] px-12 rounded-small border border-border bg-surface text-[12.5px] font-semibold text-text-primary hover:border-slate-300 hover:bg-slate-50"
            >
              <ExternalLink size={13} aria-hidden /> {f.label}
            </a>
          ))}
          {textCopia && <BotoCopia text={textCopia} ambText label="Copia tot el text" className="border border-border bg-surface h-[34px]" />}
          {accions}
        </>
      }
    >
      <div className="px-20 py-18">{children}</div>
    </Drawer>
  );
}

/** Botó «Text complet» (obre el panell lateral). */
export function BotoTextComplet({ onClick, label = "Text complet", className = "" }: { onClick: () => void; label?: string; className?: string }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`inline-flex items-center gap-4 min-h-[32px] px-6 rounded-small text-[12px] font-semibold text-text-secondary hover:text-brand hover:bg-brand-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${className}`}
    >
      <Maximize2 size={12} aria-hidden /> {label}
    </button>
  );
}
