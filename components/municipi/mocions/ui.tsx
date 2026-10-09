"use client";

/**
 * Peces visuals del preparador de mocions: xip i stepper d'estat, compte
 * enrere de la data límit, indicador de probabilitat d'aprovació, progrés de
 * les operacions d'IA i navegació secundària «Plens | Mocions».
 */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertCircle, AlertTriangle, CalendarClock, Check, ClipboardList, Gavel, Loader2, RotateCcw } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton } from "@/components/municipi/tauler/ui";
import { Xip, dataCurta } from "@/components/municipi/preparacio/ui";
import type { ColorUI } from "@/lib/municipi-preparacio";
import {
  ESTAT_MOCIO_LABEL,
  FLUX_ESTATS_MOCIO,
  OPERACIO_IA_INFO,
  type EstatMocio,
  type Nivell,
  type OperacioIA,
} from "@/lib/municipi-mocions-api";

// ─── Navegació «Plens | Mocions» ─────────────────────────────────────────────

export function PreparacioSubnav() {
  const { basePath } = useMunicipi();
  const pathname = usePathname();
  const mocions = pathname.includes("/preparacio/mocions");
  const opcions = [
    { href: `${basePath}/preparacio`, label: "Plens", icon: ClipboardList, actiu: !mocions },
    { href: `${basePath}/preparacio/mocions`, label: "Mocions pròpies", icon: Gavel, actiu: mocions },
  ];
  return (
    <nav aria-label="Preparar el ple" className="-mx-16 px-16 sm:mx-0 sm:px-0 overflow-x-auto hide-scrollbar">
      <div className="inline-flex items-center gap-2 p-3 rounded-[10px] bg-slate-200/60 border border-border">
        {opcions.map(({ href, label, icon: Icon, actiu }) => (
          <Link
            key={href}
            href={href}
            aria-current={actiu ? "page" : undefined}
            className={`inline-flex items-center gap-6 h-[34px] px-12 rounded-[7px] text-[12px] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
              actiu ? "bg-surface text-text-primary font-semibold shadow-card" : "font-medium text-text-secondary hover:text-text-primary hover:bg-white/60"
            }`}
          >
            <Icon size={13} className={actiu ? "text-brand" : "text-text-tertiary"} aria-hidden />
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}

// ─── Estat ───────────────────────────────────────────────────────────────────

export const COLOR_ESTAT_MOCIO: Record<EstatMocio, ColorUI> = {
  IDEA: "violet",
  ESBORRANY: "sky",
  EN_REVISIO: "amber",
  LLESTA: "indigo",
  PRESENTADA: "emerald",
  DEBATUDA: "slate",
  RETIRADA: "slate",
  DESCARTADA: "slate",
};

export function EstatMocioXip({ estat, size = "sm" }: { estat: EstatMocio; size?: "xs" | "sm" | "md" }) {
  return (
    <Xip color={COLOR_ESTAT_MOCIO[estat]} size={size}>
      {ESTAT_MOCIO_LABEL[estat]}
    </Xip>
  );
}

/** Stepper compacte (punts) per a les targetes de la llista */
export function StepperCompacte({ estat }: { estat: EstatMocio }) {
  const fora = estat === "RETIRADA" || estat === "DESCARTADA";
  const cur = FLUX_ESTATS_MOCIO.indexOf(estat);
  return (
    <span
      role="img"
      aria-label={fora ? `Estat: ${ESTAT_MOCIO_LABEL[estat]}` : `Pas ${cur + 1} de ${FLUX_ESTATS_MOCIO.length}: ${ESTAT_MOCIO_LABEL[estat]}`}
      className="inline-flex items-center gap-3"
      title={ESTAT_MOCIO_LABEL[estat]}
    >
      {FLUX_ESTATS_MOCIO.map((e, i) => (
        <span
          key={e}
          className={`h-[6px] rounded-full transition-all motion-reduce:transition-none ${
            fora ? "w-[10px] bg-slate-200" : i < cur ? "w-[10px] bg-brand/70" : i === cur ? "w-[18px] bg-brand" : "w-[10px] bg-slate-200"
          }`}
        />
      ))}
    </span>
  );
}

/**
 * Stepper complet de la capçalera: cada pas és un botó (si es pot editar) per
 * canviar l'estat. A mòbil només es veu l'etiqueta del pas actual.
 */
export function StepperEstats({ estat, onCanvia, disabled }: { estat: EstatMocio; onCanvia?: (e: EstatMocio) => void; disabled?: boolean }) {
  const fora = estat === "RETIRADA" || estat === "DESCARTADA";
  const cur = FLUX_ESTATS_MOCIO.indexOf(estat);
  return (
    <ol className="flex items-center w-full min-w-0" aria-label="Estat de la moció">
      {FLUX_ESTATS_MOCIO.map((e, i) => {
        const fet = !fora && i < cur;
        const actual = !fora && i === cur;
        const contingut = (
          <>
            <span
              className={`w-[22px] h-[22px] rounded-full flex items-center justify-center shrink-0 text-[10px] font-bold border transition-colors ${
                fet ? "bg-brand text-white border-brand" : actual ? "bg-brand-light text-brand border-brand ring-4 ring-brand/10" : "bg-surface text-text-tertiary border-border"
              }`}
            >
              {fet ? <Check size={12} aria-hidden /> : i + 1}
            </span>
            <span className={`text-[11px] whitespace-nowrap ${actual ? "font-bold text-text-primary" : fet ? "text-text-secondary" : "text-text-tertiary"} ${actual ? "" : "hidden lg:inline"}`}>
              {ESTAT_MOCIO_LABEL[e]}
              <span className="sr-only">{fet ? " (fet)" : actual ? " (actual)" : ""}</span>
            </span>
          </>
        );
        return (
          <li key={e} className="flex items-center flex-1 last:flex-none min-w-0" aria-current={actual ? "step" : undefined}>
            {onCanvia && !disabled ? (
              <button
                type="button"
                onClick={() => e !== estat && onCanvia(e)}
                title={actual ? "Estat actual" : `Marca com a «${ESTAT_MOCIO_LABEL[e]}»`}
                className="flex items-center gap-6 min-h-[32px] rounded-small px-2 -mx-2 hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
              >
                {contingut}
              </button>
            ) : (
              <span className="flex items-center gap-6 min-h-[32px]">{contingut}</span>
            )}
            {i < FLUX_ESTATS_MOCIO.length - 1 && <span className={`flex-1 h-[2px] mx-6 rounded-full min-w-[8px] ${fet ? "bg-brand/60" : "bg-border"}`} aria-hidden />}
          </li>
        );
      })}
    </ol>
  );
}

// ─── Data límit ──────────────────────────────────────────────────────────────

/** Re-render periòdic (compte enrere) */
export function useAra(ms = 60_000): number {
  const [ara, setAra] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setAra(Date.now()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return ara;
}

export type EstatTermini = "vencut" | "urgent" | "aviat" | "ok";

export function termini(iso: string | null, ara: number): { estat: EstatTermini; text: string } | null {
  if (!iso) return null;
  // Les dates YYYY-MM-DD vencen al final del dia
  const fi = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T23:59:59`).getTime() : new Date(iso).getTime();
  if (isNaN(fi)) return null;
  const ms = fi - ara;
  const hores = ms / 3_600_000;
  if (ms < 0) {
    const dies = Math.floor(-hores / 24);
    return { estat: "vencut", text: dies === 0 ? "Termini vençut avui" : `Vençut fa ${dies} ${dies === 1 ? "dia" : "dies"}` };
  }
  if (hores < 24) return { estat: "urgent", text: hores < 1 ? "Queda menys d'una hora" : `Queden ${Math.floor(hores)} h` };
  const dies = Math.floor(hores / 24);
  if (dies <= 2) return { estat: "urgent", text: `Queden ${dies} ${dies === 1 ? "dia" : "dies"}` };
  if (dies <= 7) return { estat: "aviat", text: `Queden ${dies} dies` };
  return { estat: "ok", text: `Queden ${dies} dies` };
}

const TERMINI_CLS: Record<EstatTermini, string> = {
  vencut: "bg-red-50 text-red-800 border-red-200",
  urgent: "bg-amber-50 text-amber-800 border-amber-300",
  aviat: "bg-amber-50/60 text-amber-800 border-amber-200",
  ok: "bg-background text-text-secondary border-border",
};

/** Xip de la data límit de registre amb compte enrere i color segons urgència */
export function TerminiXip({ dataLimit, actiu = true, compacte = false }: { dataLimit: string | null; actiu?: boolean; compacte?: boolean }) {
  const ara = useAra();
  const t = termini(dataLimit, ara);
  if (!t || !dataLimit) return null;
  if (!actiu) {
    return <span className="text-[11px] text-text-tertiary">Límit: {dataCurta(dataLimit)}</span>;
  }
  const Icon = t.estat === "vencut" ? AlertTriangle : t.estat === "urgent" ? AlertCircle : CalendarClock;
  return (
    <span
      className={`inline-flex items-center gap-4 rounded-pill border font-semibold whitespace-nowrap ${compacte ? "text-[10px] px-6 py-[1px]" : "text-[11px] px-8 py-[2px]"} ${TERMINI_CLS[t.estat]}`}
      title={`Data límit per registrar-la: ${dataCurta(dataLimit)}`}
    >
      <Icon size={compacte ? 10 : 11} aria-hidden />
      <span>
        <span className="sr-only">Data límit de registre: </span>
        {compacte ? t.text : `${dataCurta(dataLimit, false)} · ${t.text.toLowerCase()}`}
      </span>
    </span>
  );
}

/** Estats en què el termini de registre encara importa */
export function terminiActiu(estat: EstatMocio): boolean {
  return estat === "IDEA" || estat === "ESBORRANY" || estat === "EN_REVISIO" || estat === "LLESTA";
}

// ─── Probabilitat ────────────────────────────────────────────────────────────

export function colorProbabilitat(p: number): { text: string; barra: string; paraula: string } {
  if (p >= 60) return { text: "text-emerald-700", barra: "bg-emerald-500", paraula: "alta" };
  if (p >= 35) return { text: "text-amber-800", barra: "bg-amber-500", paraula: "incerta" };
  return { text: "text-rose-700", barra: "bg-rose-500", paraula: "baixa" };
}

export function Probabilitat({ valor, mida = "sm" }: { valor: number | null; mida?: "sm" | "lg" }) {
  if (valor == null) return null;
  const v = Math.max(0, Math.min(100, Math.round(valor)));
  const c = colorProbabilitat(v);
  if (mida === "lg") {
    return (
      <div className="min-w-0">
        <p className="flex items-baseline gap-6">
          <span className={`text-[32px] font-bold tabular-nums leading-none ${c.text}`}>{v}%</span>
          <span className="text-[12px] text-text-secondary">probabilitat {c.paraula} d&apos;aprovar-se</span>
        </p>
        <span role="meter" aria-label="Probabilitat d'aprovació" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v} aria-valuetext={`${v} %, ${c.paraula}`} className="relative mt-8 block h-[8px] rounded-full bg-slate-100 overflow-hidden">
          <span className={`block h-full rounded-full transition-all motion-reduce:transition-none ${c.barra}`} style={{ width: `${v}%` }} />
          <span className="absolute top-0 bottom-0 left-1/2 w-[2px] bg-white" aria-hidden />
        </span>
        <span className="mt-2 flex justify-between text-[10px] text-text-tertiary" aria-hidden>
          <span>0</span>
          <span>majoria</span>
          <span>100</span>
        </span>
      </div>
    );
  }
  return (
    <span className="inline-flex items-center gap-5" title={`Probabilitat d'aprovació: ${v} %`}>
      <span role="meter" aria-label="Probabilitat d'aprovació" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v} className="w-[40px] h-[5px] rounded-full bg-slate-100 overflow-hidden">
        <span className={`block h-full rounded-full ${c.barra}`} style={{ width: `${v}%` }} />
      </span>
      <span className={`text-[11px] font-semibold tabular-nums ${c.text}`}>{v}%</span>
    </span>
  );
}

export const NIVELL_LABEL: Record<Nivell, string> = { ALT: "Alt", MITJA: "Mitjà", BAIX: "Baix" };
export const NIVELL_CLS: Record<Nivell, string> = {
  ALT: "bg-rose-50 text-rose-700 border-rose-200",
  MITJA: "bg-amber-50 text-amber-800 border-amber-200",
  BAIX: "bg-emerald-50 text-emerald-700 border-emerald-200",
};
/** Per a nivells on «alt» és bo (viabilitat, confiança) */
export const NIVELL_BO_CLS: Record<Nivell, string> = {
  ALT: "bg-emerald-50 text-emerald-700 border-emerald-200",
  MITJA: "bg-amber-50 text-amber-800 border-amber-200",
  BAIX: "bg-rose-50 text-rose-700 border-rose-200",
};

export function NivellXip({ nivell, bo = false, prefix }: { nivell: Nivell; bo?: boolean; prefix?: string }) {
  return (
    <span className={`inline-flex items-center px-6 py-[1px] rounded-pill border text-[10px] font-semibold whitespace-nowrap ${(bo ? NIVELL_BO_CLS : NIVELL_CLS)[nivell]}`}>
      {prefix ? `${prefix}: ` : ""}
      {NIVELL_LABEL[nivell].toLowerCase()}
    </span>
  );
}

// ─── Progrés de la IA ────────────────────────────────────────────────────────

/**
 * Banda de progrés d'una operació d'IA en segon pla: operació, fase en
 * paraules, temps transcorregut i barra indeterminada; o l'error amb reintent.
 */
export function ProgresIA({
  operacio,
  fase,
  enCurs,
  error,
  onReintenta,
  reintentant,
  potReintentar,
}: {
  operacio: OperacioIA | null;
  fase: string | null;
  enCurs: boolean;
  error: string | null;
  onReintenta: () => void;
  reintentant: boolean;
  potReintentar: boolean;
}) {
  const inici = useRef<number | null>(null);
  const [ara, setAra] = useState(() => Date.now());
  useEffect(() => {
    if (!enCurs) {
      inici.current = null;
      return;
    }
    if (inici.current == null) inici.current = Date.now();
    const t = window.setInterval(() => setAra(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [enCurs]);

  const nom = operacio ? OPERACIO_IA_INFO[operacio].label : "Operació d'IA";
  if (error && !enCurs) {
    return (
      <div role="alert" className="rounded-card border border-red-200 bg-red-50 px-14 py-12 flex flex-col sm:flex-row sm:items-center gap-10">
        <AlertCircle size={16} className="text-red-700 shrink-0" aria-hidden />
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-semibold text-red-800">No s&apos;ha pogut completar: {nom.toLowerCase()}</p>
          <p className="text-[12px] text-red-800 break-words">{error}</p>
        </div>
        {potReintentar && operacio && (
          <ActionButton variant="secondary" onClick={onReintenta} loading={reintentant}>
            <RotateCcw size={13} aria-hidden /> Torna-ho a provar
          </ActionButton>
        )}
      </div>
    );
  }
  if (!enCurs) return null;
  const s = inici.current ? Math.max(0, Math.round((ara - inici.current) / 1000)) : 0;
  const temps = s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
  return (
    <section aria-label="Operació d'IA en curs" className="rounded-card border border-indigo-200 bg-indigo-50/70 px-14 py-12">
      <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
        <Loader2 size={15} className="text-indigo-700 animate-spin motion-reduce:animate-none shrink-0" aria-hidden />
        <p className="text-[13px] font-semibold text-indigo-900 flex-1 min-w-[200px]" aria-live="polite">
          {nom} · {fase ?? "Treballant"}
        </p>
        <span className="text-[12px] text-indigo-800 tabular-nums" title="Temps transcorregut des que l'has vist començar">
          {temps}
        </span>
      </div>
      <div role="progressbar" aria-label={`Progrés: ${nom}`} aria-valuetext={fase ?? "En curs"} className="mt-8 h-[6px] rounded-full bg-indigo-100 overflow-hidden">
        <div className="h-full w-1/3 rounded-full bg-indigo-500 animate-pulse motion-reduce:animate-none" />
      </div>
      <p className="mt-8 text-[11px] text-indigo-800">Sol trigar entre 30 segons i uns quants minuts. Pots continuar editant altres pestanyes o tancar la pàgina: el resultat es desarà igualment.</p>
    </section>
  );
}
