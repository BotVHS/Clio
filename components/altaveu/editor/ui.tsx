"use client";

/**
 * Controls de l'editor («estudi» v2, docs/altaveu/revisio-ui.md §2.4-2.5):
 * grisos neutres, un sol accent, controls de 24-28 px, separadors d'1 px,
 * números en mono i camps numèrics arrossegables («scrubby»).
 */

import { forwardRef, useCallback, useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronLeft, ChevronRight, Diamond, type LucideIcon } from "lucide-react";
import { formatNum, parseNum } from "./format";

export const FOCUS = "focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent focus-visible:outline-offset-1";

// ─── Botons ───────────────────────────────────────────────────────────────────

export const BotoIcona = forwardRef<
  HTMLButtonElement,
  {
    icona: LucideIcon;
    label: string;
    drecera?: string;
    onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
    actiu?: boolean;
    /** botó de commutació (aria-pressed) */
    commuta?: boolean;
    disabled?: boolean;
    mida?: 24 | 28 | 32 | 40;
    className?: string;
    ple?: boolean;
  } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick">
>(function BotoIcona({ icona: Icona, label, drecera, onClick, actiu, commuta, disabled, mida = 24, className = "", ple, ...rest }, ref) {
  const m = mida === 24 ? "w-24 h-24" : mida === 28 ? "w-28 h-28" : mida === 32 ? "w-32 h-32" : "w-40 h-40";
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={commuta ? !!actiu : undefined}
      title={drecera ? `${label} (${drecera})` : label}
      className={`${m} shrink-0 inline-flex items-center justify-center rounded-[4px] ${FOCUS} transition-colors disabled:opacity-35 disabled:pointer-events-none ${
        actiu ? "text-accent bg-studio-3" : "text-studio-text-2 hover:text-studio-text hover:bg-studio-4"
      } ${className}`}
      {...rest}
    >
      <Icona size={mida >= 32 ? 18 : 14} strokeWidth={1.75} className={ple ? "fill-current" : undefined} aria-hidden />
    </button>
  );
});

export function BotoText({
  children,
  onClick,
  disabled,
  title,
  actiu,
  className = "",
  type = "button",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  title?: string;
  actiu?: boolean;
  className?: string;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`h-24 px-8 inline-flex items-center gap-4 rounded-[4px] text-[12px] ${FOCUS} transition-colors disabled:opacity-35 disabled:pointer-events-none ${
        actiu ? "bg-studio-4 text-studio-text" : "text-studio-text-2 hover:text-studio-text hover:bg-studio-4"
      } ${className}`}
    >
      {children}
    </button>
  );
}

export function BotoPrimari({ children, onClick, disabled, className = "", title }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; className?: string; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`h-28 px-12 inline-flex items-center gap-6 rounded-[4px] bg-accent-fill hover:bg-accent-fill-hover text-white text-[12px] font-medium ${FOCUS} disabled:opacity-50 disabled:pointer-events-none ${className}`}
    >
      {children}
    </button>
  );
}

// ─── Estructura ───────────────────────────────────────────────────────────────

export function CapcaleraPanell({ titol, children }: { titol: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="h-28 px-10 flex items-center gap-6 border-b border-studio-line shrink-0">
      <h2 className="text-[12px] font-semibold text-studio-text truncate flex-1">{titol}</h2>
      {children}
    </div>
  );
}

/** Pestanyes de text (subratllat d'1 px d'accent a l'activa) */
export function Pestanyes<T extends string>({ valor, opcions, onChange, label, className = "" }: { valor: T; opcions: Array<{ id: T; nom: string }>; onChange: (v: T) => void; label: string; className?: string }) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  // Amb moltes pestanyes (panell esquerre: 12) la fila desborda: esvaïment a la vora
  // amb contingut amagat i la pestanya activa sempre visible (abans quedava «Ef», «Co»)
  const cont = useRef<HTMLDivElement>(null);
  const [vores, setVores] = useState({ esq: false, dre: false });
  const mesura = useCallback(() => {
    const el = cont.current;
    if (!el) return;
    const esq = el.scrollLeft > 1;
    const dre = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setVores((v) => (v.esq === esq && v.dre === dre ? v : { esq, dre }));
  }, []);
  useEffect(() => {
    const el = cont.current;
    if (!el) return;
    mesura();
    const ro = new ResizeObserver(mesura);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mesura, opcions.length]);
  const iActiu = opcions.findIndex((o) => o.id === valor);
  useEffect(() => {
    const el = cont.current;
    const b = refs.current[iActiu];
    if (!el || !b) return;
    const r = b.getBoundingClientRect();
    const c = el.getBoundingClientRect();
    if (r.left < c.left + 20) el.scrollLeft += r.left - c.left - 28;
    else if (r.right > c.right - 20) el.scrollLeft += r.right - c.right + 28;
  }, [iActiu]);
  const mascara = vores.esq || vores.dre ? `linear-gradient(to right, ${vores.esq ? "transparent 0, #000 24px" : "#000 0"}, ${vores.dre ? "#000 calc(100% - 24px), transparent 100%" : "#000 100%"})` : undefined;
  return (
    <div
      ref={cont}
      role="tablist"
      aria-label={label}
      onScroll={mesura}
      style={mascara ? { maskImage: mascara, WebkitMaskImage: mascara } : undefined}
      className={`h-28 flex items-stretch gap-12 px-10 border-b border-studio-line shrink-0 overflow-x-auto hide-scrollbar ${className}`}
    >
      {opcions.map((o, i) => {
        const on = o.id === valor;
        return (
          <button
            key={o.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            role="tab"
            type="button"
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(o.id)}
            onKeyDown={(e) => {
              if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
              e.preventDefault();
              const j = (i + (e.key === "ArrowRight" ? 1 : -1) + opcions.length) % opcions.length;
              onChange(opcions[j].id);
              refs.current[j]?.focus();
            }}
            className={`relative text-[12px] whitespace-nowrap ${FOCUS} ${on ? "text-studio-text" : "text-studio-text-2 hover:text-studio-text"}`}
          >
            {o.nom}
            {on && <span className="absolute left-0 right-0 bottom-0 h-1 bg-accent" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}

/** Grup plegable de propietats */
export function Seccio({ titol, children, obert: obertInicial = true, accio }: { titol: string; children: React.ReactNode; obert?: boolean; accio?: React.ReactNode }) {
  const [obert, setObert] = useState(obertInicial);
  const id = useId();
  return (
    <section className="border-b border-studio-line">
      <div className="h-28 px-10 flex items-center gap-4">
        <button
          type="button"
          aria-expanded={obert}
          aria-controls={id}
          onClick={() => setObert((o) => !o)}
          className={`flex-1 h-full flex items-center gap-4 text-left text-[11px] font-semibold text-studio-text-2 hover:text-studio-text ${FOCUS}`}
        >
          <ChevronDown size={10} strokeWidth={2} className={`transition-transform motion-reduce:transition-none ${obert ? "" : "-rotate-90"}`} aria-hidden />
          {titol}
        </button>
        {accio}
      </div>
      {obert && (
        <div id={id} className="px-10 pb-8 space-y-2">
          {children}
        </div>
      )}
    </section>
  );
}

/** Fila de propietat: etiqueta | control */
export function Fila({ etiqueta, children, modificat, onRestableix, htmlFor }: { etiqueta: React.ReactNode; children: React.ReactNode; modificat?: boolean; onRestableix?: () => void; htmlFor?: string }) {
  return (
    <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-x-8 items-center min-h-28">
      <div className="flex items-center gap-4 min-w-0">
        {modificat && onRestableix ? (
          <button type="button" onClick={onRestableix} title="Restableix" aria-label="Restableix" className={`w-4 h-4 rounded-full bg-accent shrink-0 ${FOCUS}`} />
        ) : (
          <span className="w-4 shrink-0" aria-hidden />
        )}
        <label htmlFor={htmlFor} className="text-[11px] text-studio-text-2 truncate">
          {etiqueta}
        </label>
      </div>
      <div className="flex items-center gap-4 min-w-0">{children}</div>
    </div>
  );
}

// ─── Camps ────────────────────────────────────────────────────────────────────

/**
 * Camp numèric arrossegable: arrossegar horitzontalment el valor (1 px = 1 pas;
 * Maj ×10; Alt ×0,1), clic o Intro per escriure, Esc cancel·la, ↑/↓ ±pas.
 */
export function CampNumeric({
  valor,
  onChange,
  onFinal,
  min = -Infinity,
  max = Infinity,
  pas = 0.01,
  decimals = 2,
  unitat,
  format,
  parse,
  label,
  id,
  className = "",
  opcions,
  disabled,
  ample = "w-full",
}: {
  valor: number;
  /** cada canvi (arrossegant: agrupat a l'historial per l'editor) */
  onChange: (v: number) => void;
  /** en acabar el gest */
  onFinal?: () => void;
  min?: number;
  max?: number;
  pas?: number;
  decimals?: number;
  unitat?: string;
  format?: (v: number) => string;
  parse?: (t: string) => number | null;
  label: string;
  id?: string;
  className?: string;
  opcions?: Array<{ nom: string; fes: () => void }>;
  disabled?: boolean;
  ample?: string;
}) {
  const [editant, setEditant] = useState(false);
  const [text, setText] = useState("");
  const [menu, setMenu] = useState(false);
  const arr = useRef<{ x: number; v: number; mogut: boolean; id: number } | null>(null);
  const clampV = useCallback((v: number) => Math.min(max, Math.max(min, v)), [min, max]);
  const mostra = format ? format(valor) : formatNum(valor, decimals);
  const llegeix = parse ?? parseNum;

  const confirma = () => {
    const v = llegeix(text);
    setEditant(false);
    if (v != null && Number.isFinite(v)) {
      onChange(clampV(v));
      onFinal?.();
    }
  };

  if (editant) {
    return (
      <input
        id={id}
        autoFocus
        aria-label={label}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={confirma}
        onFocus={(e) => e.currentTarget.select()}
        onKeyDown={(e) => {
          if (e.key === "Enter") confirma();
          else if (e.key === "Escape") setEditant(false);
          e.stopPropagation();
        }}
        className={`${ample} h-24 px-6 font-mono tabular-nums text-[12px] bg-studio-0 text-studio-text border border-accent rounded-[4px] outline-none ${className}`}
      />
    );
  }
  return (
    <div className={`relative ${ample} ${className}`}>
      <div
        id={id}
        role="spinbutton"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuenow={Number.isFinite(valor) ? valor : undefined}
        aria-valuemin={Number.isFinite(min) ? min : undefined}
        aria-valuemax={Number.isFinite(max) ? max : undefined}
        aria-valuetext={`${mostra}${unitat ? ` ${unitat}` : ""}`}
        aria-disabled={disabled || undefined}
        onPointerDown={(e) => {
          if (disabled || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          arr.current = { x: e.clientX, v: valor, mogut: false, id: e.pointerId };
        }}
        onPointerMove={(e) => {
          const a = arr.current;
          if (!a || a.id !== e.pointerId) return;
          const dx = e.clientX - a.x;
          if (!a.mogut && Math.abs(dx) < 3) return;
          a.mogut = true;
          const k = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
          onChange(clampV(Math.round((a.v + dx * pas * k) / (pas * (e.altKey ? 0.1 : 1))) * (pas * (e.altKey ? 0.1 : 1))));
        }}
        onPointerUp={(e) => {
          const a = arr.current;
          arr.current = null;
          if (!a || a.id !== e.pointerId) return;
          if (a.mogut) onFinal?.();
          else {
            setText(mostra);
            setEditant(true);
          }
        }}
        onPointerCancel={() => {
          arr.current = null;
          onFinal?.();
        }}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            e.stopPropagation();
            const d = (e.key === "ArrowUp" ? 1 : -1) * pas * (e.shiftKey ? 10 : 1);
            onChange(clampV(valor + d));
            onFinal?.();
          } else if (e.key === "Enter") {
            e.preventDefault();
            setText(mostra);
            setEditant(true);
          }
        }}
        className={`h-24 pl-6 ${opcions ? "pr-16" : "pr-6"} flex items-center gap-4 font-mono tabular-nums text-[12px] bg-studio-3 border border-studio-line-strong rounded-[4px] select-none ${
          disabled ? "text-studio-mute" : "text-studio-text cursor-ew-resize hover:border-studio-text-3"
        } ${FOCUS}`}
      >
        <span className="truncate">{mostra}</span>
        {unitat && <span className="text-studio-text-3 text-[11px]">{unitat}</span>}
      </div>
      {opcions && !disabled && (
        <>
          <button
            type="button"
            aria-label={`Valors de ${label}`}
            aria-haspopup="menu"
            aria-expanded={menu}
            onClick={() => setMenu((m) => !m)}
            className={`absolute right-1 top-1 bottom-1 w-14 flex items-center justify-center text-studio-text-3 hover:text-studio-text ${FOCUS}`}
          >
            <ChevronDown size={10} aria-hidden />
          </button>
          {menu && (
            <Menu onTanca={() => setMenu(false)} className="right-0 top-[26px]">
              {opcions.map((o) => (
                <ItemMenu
                  key={o.nom}
                  onClick={() => {
                    o.fes();
                    setMenu(false);
                  }}
                >
                  {o.nom}
                </ItemMenu>
              ))}
            </Menu>
          )}
        </>
      )}
    </div>
  );
}

/** Lliscador compacte (volums, intensitats) + camp */
export function Lliscador({ valor, onChange, onFinal, min, max, pas, label, decimals = 2, unitat, format }: { valor: number; onChange: (v: number) => void; onFinal?: () => void; min: number; max: number; pas: number; label: string; decimals?: number; unitat?: string; format?: (v: number) => string }) {
  return (
    <div className="flex items-center gap-6 w-full min-w-0">
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={pas}
        value={valor}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={onFinal}
        onKeyUp={onFinal}
        className="flex-1 min-w-0 h-16 accent-accent cursor-pointer"
      />
      <CampNumeric valor={valor} onChange={onChange} onFinal={onFinal} min={min} max={max} pas={pas} decimals={decimals} unitat={unitat} format={format} label={label} ample="w-[64px]" />
    </div>
  );
}

export function Interruptor({ actiu, onChange, label, id, disabled }: { actiu: boolean; onChange: (v: boolean) => void; label: string; id?: string; disabled?: boolean }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={actiu}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!actiu)}
      className={`relative w-28 h-16 rounded-full transition-colors motion-reduce:transition-none shrink-0 ${actiu ? "bg-accent" : "bg-studio-4"} ${FOCUS} disabled:opacity-35`}
    >
      <span className={`absolute top-2 w-12 h-12 rounded-full bg-white transition-all motion-reduce:transition-none ${actiu ? "left-14" : "left-2"}`} aria-hidden />
    </button>
  );
}

export function Seleccio<T extends string>({ valor, onChange, opcions, label, id, className = "w-full" }: { valor: T; onChange: (v: T) => void; opcions: Array<{ id: T; nom: string }>; label: string; id?: string; className?: string }) {
  return (
    <div className={`relative ${className}`}>
      <select
        id={id}
        aria-label={label}
        value={valor}
        onChange={(e) => onChange(e.target.value as T)}
        className={`w-full h-24 pl-6 pr-20 appearance-none text-[12px] bg-studio-3 text-studio-text border border-studio-line-strong rounded-[4px] ${FOCUS}`}
      >
        {opcions.map((o) => (
          <option key={o.id} value={o.id}>
            {o.nom}
          </option>
        ))}
      </select>
      <ChevronDown size={10} className="absolute right-6 top-7 text-studio-text-3 pointer-events-none" aria-hidden />
    </div>
  );
}

export function CampText({ valor, onChange, label, id, placeholder, multilinia, className = "" }: { valor: string; onChange: (v: string) => void; label: string; id?: string; placeholder?: string; multilinia?: boolean; className?: string }) {
  const base = `w-full px-6 text-[12px] bg-studio-3 text-studio-text placeholder:text-studio-mute border border-studio-line-strong rounded-[4px] ${FOCUS}`;
  if (multilinia)
    return <textarea id={id} aria-label={label} value={valor} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => e.stopPropagation()} rows={3} className={`${base} py-4 resize-y leading-[1.4] ${className}`} />;
  return <input id={id} aria-label={label} value={valor} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => e.stopPropagation()} className={`${base} h-24 ${className}`} />;
}

export function CampColor({ valor, onChange, label }: { valor: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className={`h-24 flex items-center gap-6 px-4 bg-studio-3 border border-studio-line-strong rounded-[4px] cursor-pointer focus-within:outline focus-within:outline-1 focus-within:outline-accent`}>
      <span className="w-14 h-14 rounded-[2px] border border-black/40" style={{ background: valor }} aria-hidden />
      <span className="font-mono text-[11px] text-studio-text-2 uppercase">{valor}</span>
      <input type="color" aria-label={label} value={valor} onChange={(e) => onChange(e.target.value.toUpperCase())} className="sr-only" />
    </label>
  );
}

/** Segmentat de text petit */
export function Segmentat<T extends string>({ valor, opcions, onChange, label }: { valor: T; opcions: Array<{ id: T; nom: string; title?: string }>; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex h-24 p-1 gap-1 bg-studio-3 border border-studio-line-strong rounded-[4px]">
      {opcions.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={o.id === valor}
          title={o.title}
          onClick={() => onChange(o.id)}
          className={`px-6 rounded-[2px] text-[11px] ${FOCUS} ${o.id === valor ? "bg-studio-4 text-studio-text" : "text-studio-text-2 hover:text-studio-text"}`}
        >
          {o.nom}
        </button>
      ))}
    </div>
  );
}

// ─── Fotogrames clau ──────────────────────────────────────────────────────────

/**
 * ◆ d'una propietat: buit si no està animada, contorn d'accent si ho està i
 * ple si hi ha un fotograma clau al capçal. ◀ ▶ salten entre fotogrames clau.
 */
export function ControlKeyframe({
  estat,
  onAlterna,
  onAnterior,
  onSeguent,
  label,
}: {
  estat: "cap" | "animat" | "aqui";
  onAlterna: () => void;
  onAnterior?: (() => void) | null;
  onSeguent?: (() => void) | null;
  label: string;
}) {
  return (
    <div className="flex items-center shrink-0">
      {estat !== "cap" && (
        <button type="button" disabled={!onAnterior} onClick={onAnterior ?? undefined} aria-label={`Fotograma clau anterior de ${label}`} title="Anterior" className={`w-12 h-24 flex items-center justify-center text-studio-text-3 hover:text-studio-text disabled:opacity-30 ${FOCUS}`}>
          <ChevronLeft size={10} aria-hidden />
        </button>
      )}
      <button
        type="button"
        onClick={onAlterna}
        aria-label={estat === "aqui" ? `Treu el fotograma clau de ${label}` : `Afegeix un fotograma clau a ${label}`}
        aria-pressed={estat === "aqui"}
        title={estat === "cap" ? "Anima" : estat === "aqui" ? "Treu el fotograma clau" : "Afegeix un fotograma clau"}
        className={`w-20 h-24 flex items-center justify-center rounded-[4px] hover:bg-studio-4 ${FOCUS} ${estat === "cap" ? "text-studio-mute hover:text-studio-text-2" : "text-accent"}`}
      >
        <Diamond size={11} strokeWidth={2} className={estat === "aqui" ? "fill-current" : undefined} aria-hidden />
      </button>
      {estat !== "cap" && (
        <button type="button" disabled={!onSeguent} onClick={onSeguent ?? undefined} aria-label={`Fotograma clau següent de ${label}`} title="Següent" className={`w-12 h-24 flex items-center justify-center text-studio-text-3 hover:text-studio-text disabled:opacity-30 ${FOCUS}`}>
          <ChevronRight size={10} aria-hidden />
        </button>
      )}
    </div>
  );
}

// ─── Menús i avisos ───────────────────────────────────────────────────────────

export function Menu({ children, onTanca, className = "", label }: { children: React.ReactNode; onTanca: () => void; className?: string; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const fora = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onTanca();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onTanca();
      }
    };
    const t = window.setTimeout(() => document.addEventListener("pointerdown", fora), 0);
    document.addEventListener("keydown", esc, true);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("keydown", esc, true);
    };
  }, [onTanca]);
  return (
    <div ref={ref} role="menu" aria-label={label} className={`absolute z-40 min-w-[160px] py-4 bg-studio-3 border border-studio-line-strong rounded-[6px] shadow-[0_6px_20px_rgba(0,0,0,0.45)] ${className}`}>
      {children}
    </div>
  );
}

export function ItemMenu({ children, onClick, actiu, drecera, disabled, perill }: { children: React.ReactNode; onClick: () => void; actiu?: boolean; drecera?: string; disabled?: boolean; perill?: boolean }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      className={`w-full min-h-28 py-4 px-10 flex items-center gap-8 text-left text-[12px] ${FOCUS} disabled:opacity-35 ${perill ? "text-danger" : actiu ? "text-accent" : "text-studio-text"} hover:bg-studio-4`}
    >
      <span className="flex-1 truncate">{children}</span>
      {drecera && <span className="font-mono text-[10px] text-studio-text-3">{drecera}</span>}
    </button>
  );
}

export function SeparadorMenu() {
  return <div className="my-4 h-1 bg-studio-line" role="separator" />;
}

/** Avís d'una línia: icona de 12 px + text secundari (mai fons de color) */
export function Avis({ children, error, accio }: { children: React.ReactNode; error?: boolean; accio?: { nom: string; fes: () => void } }) {
  return (
    <p className="flex items-start gap-6 text-[11px] leading-[16px] text-studio-text-2">
      <AlertTriangle size={12} strokeWidth={2} className={`mt-2 shrink-0 ${error ? "text-danger" : "text-warn"}`} aria-hidden />
      <span className="min-w-0">
        {children}
        {accio && (
          <>
            {" · "}
            <button type="button" onClick={accio.fes} className={`text-accent font-medium hover:underline ${FOCUS}`}>
              {accio.nom}
            </button>
          </>
        )}
      </span>
    </p>
  );
}

/** Separador redimensionable d'1 px (zona activa de 4 px en hover) */
export function Separador({ orientacio, onArrossega, onFinal, label }: { orientacio: "vertical" | "horitzontal"; onArrossega: (delta: number) => void; onFinal?: () => void; label: string }) {
  const ini = useRef<number | null>(null);
  const vertical = orientacio === "vertical";
  return (
    <div
      role="separator"
      aria-orientation={vertical ? "vertical" : "horizontal"}
      aria-label={label}
      tabIndex={0}
      onKeyDown={(e) => {
        const d = e.key === (vertical ? "ArrowLeft" : "ArrowUp") ? -16 : e.key === (vertical ? "ArrowRight" : "ArrowDown") ? 16 : 0;
        if (!d) return;
        e.preventDefault();
        onArrossega(d);
        onFinal?.();
      }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        ini.current = vertical ? e.clientX : e.clientY;
      }}
      onPointerMove={(e) => {
        if (ini.current == null) return;
        const p = vertical ? e.clientX : e.clientY;
        onArrossega(p - ini.current);
        ini.current = p;
      }}
      onPointerUp={() => {
        ini.current = null;
        onFinal?.();
      }}
      className={`relative shrink-0 bg-studio-line group ${vertical ? "w-1 cursor-col-resize" : "h-1 cursor-row-resize"} ${FOCUS}`}
    >
      <span className={`absolute ${vertical ? "inset-y-0 -left-2 w-4" : "inset-x-0 -top-2 h-4"} group-hover:bg-accent/40 transition-colors motion-reduce:transition-none`} aria-hidden />
    </div>
  );
}

/** Text mono de temps */
export function Mono({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <span className={`font-mono tabular-nums ${className}`}>{children}</span>;
}
