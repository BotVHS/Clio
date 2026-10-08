"use client";

/**
 * Peces compartides de les vistes de programa (llista i espai de treball).
 * Complementa el kit de components/programa/ui.tsx.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { AlertTriangle, Check, Loader2, Search, Sparkles, X, RefreshCw, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ApiError, executaIA, useApiPrograma, type IAEvent } from "@/lib/hooks-programa";
import { PUNT_ESTATS, PUNT_ESTAT_LABEL, type PuntEstatT } from "@/lib/programa/constants";
import { POSICIONAMENTS, TIPUS_CATALEG, type TipusElementT } from "@/lib/programa/tipus";
import type { ActivitatDTO, EixDTO, ElementDTO, PuntResum } from "@/lib/programa/types";
import type { CrearElementBody } from "@/lib/hooks-programa";
import { CHIP, EixDot, PUNT_ESTAT_CFG, Modal } from "../ui";
import { ElementFields, valorsABody, INPUT, LABEL, type ElementFormValues } from "../ElementForm";

export { INPUT, LABEL };

export const INPUT_SM =
  "text-[12px] border border-border rounded-small px-8 py-5 bg-surface text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand transition-colors";

// ─── URLs ────────────────────────────────────────────────────────────────────

/**
 * Rutes de pàgina del programa dins de l'espai municipal actual. `basePath` és
 * "" al subdomini del municipi i "/municipi/{slug}" a l'host principal.
 */
export function useRutesPrograma() {
  const { basePath } = useMunicipi();
  return useMemo(() => {
    const arrel = `${basePath}/programa`;
    const tabQs = (tab?: string) => (tab ? `?tab=${tab}` : "");
    return {
      /** Llista de programes de l'espai (`tots` evita la redirecció automàtica) */
      llista: (tots = false) => `${arrel}${tots ? "?tots=1" : ""}`,
      programa: (programaId: string, tab?: string) => `${arrel}/${programaId}${tabQs(tab)}`,
      punt: (programaId: string, puntId: string, tab?: string) => `${arrel}/${programaId}/punts/${puntId}${tabQs(tab)}`,
      documentPrograma: (programaId: string, qs = "") => `${arrel}/${programaId}/document${qs ? `?${qs}` : ""}`,
      documentPunt: (programaId: string, puntId: string, qs = "") => `${arrel}/${programaId}/punts/${puntId}/document${qs ? `?${qs}` : ""}`,
    };
  }, [basePath]);
}

// ─── Errors ──────────────────────────────────────────────────────────────────

export function missatgeError(e: unknown, defecte = "S'ha produït un error"): string {
  if (e instanceof ApiError || e instanceof Error) return e.message || defecte;
  return defecte;
}

export function ErrorState({ error, onRetry, title = "No s'han pogut carregar les dades" }: { error: unknown; onRetry?: () => void; title?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-10 py-40 px-16 text-center border border-dashed border-red-200 rounded-card bg-red-50/40" role="alert">
      <div className="w-[48px] h-[48px] rounded-card border border-red-200 bg-red-50 text-red-600 flex items-center justify-center">
        <AlertTriangle size={22} aria-hidden />
      </div>
      <div>
        <p className="text-[14px] font-medium text-text-primary">{title}</p>
        <p className="text-[12px] text-text-secondary mt-3 max-w-[420px] mx-auto">{missatgeError(error)}</p>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RefreshCw size={12} /> Tornar-ho a provar
        </Button>
      )}
    </div>
  );
}

export function SkeletonGrid({ n = 4, h = 140 }: { n?: number; h?: number }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
      {Array.from({ length: n }).map((_, i) => (
        <div key={i} className="bg-surface border border-border rounded-card p-16 space-y-10" style={{ minHeight: h }}>
          <Skeleton className="h-[16px] w-1/3" />
          <Skeleton className="h-[18px] w-3/4" />
          <Skeleton className="h-[12px] w-full" />
          <Skeleton className="h-[12px] w-2/3" />
        </div>
      ))}
    </div>
  );
}

// ─── Hero ────────────────────────────────────────────────────────────────────

/** Contenidor del hero amb gradient slate i cercles decoratius (recepta de Decrets). */
export function HeroShell({ children, gran = false }: { children: ReactNode; gran?: boolean }) {
  return (
    <div className={`relative overflow-hidden rounded-card bg-gradient-to-br from-slate-600 via-slate-700 to-slate-900 shadow-card-md ${gran ? "px-20 sm:px-28 py-24" : "px-24 py-20"}`}>
      <div className={`absolute rounded-full bg-white/5 pointer-events-none ${gran ? "-top-16 -right-16 w-[180px] h-[180px]" : "-top-12 -right-12 w-[140px] h-[140px]"}`} />
      <div className={`absolute rounded-full bg-white/5 pointer-events-none ${gran ? "-bottom-12 -left-12 w-[120px] h-[120px]" : "-bottom-8 -left-8 w-[80px] h-[80px]"}`} />
      <div className="relative">{children}</div>
    </div>
  );
}

export const HERO_CHIP = "inline-flex items-center gap-5 text-[11px] font-bold px-10 py-[4px] rounded-pill bg-white/15 backdrop-blur-sm text-white border border-white/20";
export const HERO_CHIP_SOFT = "inline-flex items-center gap-4 text-[10px] text-white/80 bg-white/10 backdrop-blur-sm border border-white/15 px-8 py-[3px] rounded-pill";

// ─── Dates i compte enrere ───────────────────────────────────────────────────

export function diesFins(d: string | null | undefined): number | null {
  if (!d) return null;
  const avui = new Date();
  avui.setHours(0, 0, 0, 0);
  const t = new Date(d);
  t.setHours(0, 0, 0, 0);
  return Math.round((t.getTime() - avui.getTime()) / 86400_000);
}

export function textCompteEnrere(d: string | null | undefined): string | null {
  const n = diesFins(d);
  if (n == null) return null;
  if (n > 1) return `Falten ${n.toLocaleString("ca-ES")} dies`;
  if (n === 1) return "Falta 1 dia";
  if (n === 0) return "Avui són les eleccions";
  return "Eleccions celebrades";
}

/** Quart diumenge de maig (art. 42.3 LOREG): data de les eleccions municipals. */
export function dataEleccionsMunicipals(any: number): string {
  const d = new Date(Date.UTC(any, 4, 1));
  const primerDiumenge = 1 + ((7 - d.getUTCDay()) % 7);
  const dia = primerDiumenge + 21;
  return `${any}-05-${String(dia).padStart(2, "0")}`;
}

/** Properes eleccions municipals (cicle de 4 anys des del 2023). */
export function properesEleccions(): number {
  const avui = new Date().toISOString().slice(0, 10);
  let any = new Date().getFullYear();
  while ((any - 2023) % 4 !== 0 || dataEleccionsMunicipals(any) < avui) any++;
  return any;
}

// ─── Barra apilada d'estats ──────────────────────────────────────────────────

export function EstatsBar({
  perEstat, height = 8, onDark = false, legend = false, ometreDescartats = false, className = "",
}: {
  perEstat: Partial<Record<PuntEstatT, number>>;
  height?: number;
  onDark?: boolean;
  legend?: boolean;
  ometreDescartats?: boolean;
  className?: string;
}) {
  const estats = PUNT_ESTATS.filter((e) => !(ometreDescartats && e === "DESCARTAT"));
  const total = estats.reduce((a, e) => a + (perEstat[e] ?? 0), 0);
  const resum = estats.filter((e) => (perEstat[e] ?? 0) > 0).map((e) => `${PUNT_ESTAT_LABEL[e]}: ${perEstat[e]}`).join(", ");
  return (
    <div className={className}>
      <div
        className={`flex w-full overflow-hidden rounded-full ${onDark ? "bg-white/15" : "bg-border"}`}
        style={{ height }}
        role="img"
        aria-label={total ? `Punts per estat — ${resum}` : "Encara no hi ha punts"}
      >
        {total > 0 &&
          estats.map((e) => {
            const n = perEstat[e] ?? 0;
            if (!n) return null;
            return <div key={e} className={`${PUNT_ESTAT_CFG[e].bar} h-full transition-all duration-300 first:rounded-l-full last:rounded-r-full`} style={{ width: `${(n / total) * 100}%` }} title={`${PUNT_ESTAT_LABEL[e]}: ${n}`} />;
          })}
      </div>
      {legend && (
        <div className="flex flex-wrap gap-x-12 gap-y-4 mt-8">
          {estats.map((e) => (
            <span key={e} className={`inline-flex items-center gap-5 text-[11px] ${onDark ? "text-white/75" : "text-text-secondary"}`}>
              <span className={`w-[8px] h-[8px] rounded-full ${PUNT_ESTAT_CFG[e].bar}`} aria-hidden />
              {PUNT_ESTAT_LABEL[e]}
              <span className={`font-semibold tabular-nums ${onDark ? "text-white" : "text-text-primary"}`}>{perEstat[e] ?? 0}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Posicionament i influència (mapa d'actors) ──────────────────────────────

export const POSICIONAMENT_LABEL: Record<string, string> = Object.fromEntries(POSICIONAMENTS.map((o) => [o.value, o.label]));

export function colorPosicionament(p: string | null | undefined): string {
  if (p === "ALIAT" || p === "FAVORABLE") return "text-green-700 bg-green-50 border-green-200";
  if (p === "CRITIC" || p === "HOSTIL") return "text-red-700 bg-red-50 border-red-200";
  if (p === "NEUTRAL") return "text-slate-700 bg-slate-50 border-slate-200";
  return "text-text-secondary bg-background border-border";
}

export function PosicionamentChip({ valor }: { valor: string | null | undefined }) {
  return <span className={`${CHIP} ${colorPosicionament(valor)}`}>{valor ? POSICIONAMENT_LABEL[valor] ?? valor : "Desconegut"}</span>;
}

export function InfluenciaDots({ valor }: { valor: string | null | undefined }) {
  const n = valor === "ALTA" ? 3 : valor === "MITJANA" ? 2 : valor === "BAIXA" ? 1 : 0;
  const label = n ? `Influència ${valor === "ALTA" ? "alta" : valor === "MITJANA" ? "mitjana" : "baixa"}` : "Influència no indicada";
  return (
    <span className="inline-flex items-center gap-[3px]" role="img" aria-label={label} title={label}>
      {[1, 2, 3].map((i) => (
        <span key={i} className={`w-[7px] h-[7px] rounded-full ${i <= n ? "bg-slate-700" : "bg-border"}`} />
      ))}
    </span>
  );
}

// ─── Activitat ───────────────────────────────────────────────────────────────

const ACCIO_LABEL: Record<string, string> = {
  PROGRAMA_CREAT: "ha creat el programa",
  PROGRAMA_ACTUALITZAT: "ha actualitzat les dades del programa",
  PROGRAMA_ESTAT: "ha canviat l'estat del programa",
  MEMBRE_AFEGIT: "ha afegit a l'equip",
  MEMBRE_ROL: "ha canviat el rol de",
  MEMBRE_ELIMINAT: "ha tret de l'equip",
  EIX_CREAT: "ha creat l'eix",
  EIX_ELIMINAT: "ha eliminat l'eix",
  PUNT_CREAT: "ha creat el punt",
  PUNT_ACTUALITZAT: "ha editat el punt",
  PUNT_ELIMINAT: "ha eliminat el punt",
  PUNTS_REORDENATS: "ha reordenat els punts",
  ESTAT_CANVIAT: "ha canviat l'estat d'un punt",
  TEXT_DEFINITIU_DESAT: "ha desat el text definitiu",
  ELEMENT_AFEGIT: "ha afegit",
  ELEMENT_ACTUALITZAT: "ha actualitzat",
  ELEMENT_ELIMINAT: "ha eliminat",
  CONVERTIT_A_MESURA: "ha convertit en mesura",
  IDEES_FUSIONADES: "ha fusionat idees",
  COMENTARI_AFEGIT: "ha comentat",
  DOCUMENT_EXPORTAT: "ha exportat un document",
  IA_EXECUTADA: "ha fet servir l'assistent IA",
};

export function descriuActivitat(a: ActivitatDTO): { qui: string; que: string; objecte: string | null } {
  const d = (a.detalls ?? {}) as Record<string, unknown>;
  const qui = a.usuariNom ?? a.clientNom ?? "Algú";
  let que = ACCIO_LABEL[a.accio] ?? a.accio.toLowerCase().replace(/_/g, " ");
  let objecte: string | null = null;
  const tipus = typeof d.tipus === "string" && d.tipus in TIPUS_CATALEG ? TIPUS_CATALEG[d.tipus as TipusElementT].label.toLowerCase() : null;
  if (typeof d.titol === "string") objecte = d.titol;
  else if (typeof d.nom === "string") objecte = d.nom;
  if (a.accio.startsWith("ELEMENT_") && tipus) que = `${que} ${a.accio === "ELEMENT_AFEGIT" ? "un/a" : ""} ${tipus}`.replace(/\s+/g, " ");
  if ((a.accio === "ESTAT_CANVIAT" || a.accio === "PROGRAMA_ESTAT") && typeof d.a === "string") {
    const a2 = d.a as string;
    objecte = a.accio === "ESTAT_CANVIAT" ? `→ ${PUNT_ESTAT_LABEL[a2 as PuntEstatT] ?? a2}` : `→ ${a2.replace(/_/g, " ").toLowerCase()}`;
  }
  if (a.accio === "IA_EXECUTADA" && typeof d.operacio === "string") objecte = d.operacio.replace(/_/g, " ");
  if (a.accio === "TEXT_DEFINITIU_DESAT" && typeof d.versio === "number") objecte = `versió ${d.versio}`;
  return { qui, que, objecte };
}

// ─── Assistent IA ────────────────────────────────────────────────────────────

export function useIA<R = Record<string, unknown>>() {
  const api = useApiPrograma();
  const [running, setRunning] = useState(false);
  const [steps, setSteps] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [resultat, setResultat] = useState<R | null>(null);
  const ctrl = useRef<AbortController | null>(null);

  useEffect(() => () => ctrl.current?.abort(), []);

  const run = useCallback(async (ambit: { punt: string } | { programa: string }, operacio: string, params: Record<string, unknown> = {}): Promise<R | null> => {
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    setRunning(true);
    setSteps([]);
    setError(null);
    setResultat(null);
    let err: string | null = null;
    try {
      const r = await executaIA(api, ambit, operacio, params, (ev: IAEvent) => {
        if (ev.type === "step") setSteps((s) => s.concat(ev.message));
        if (ev.type === "error") { err = ev.error; setError(ev.error); }
      }, c.signal);
      if (r && !err) setResultat(r as unknown as R);
      else if (!r && !err) setError("L'assistent no ha retornat cap resultat");
      return err ? null : ((r as unknown as R) ?? null);
    } catch (e) {
      if ((e as { name?: string })?.name === "AbortError") return null;
      setError(missatgeError(e, "Error executant l'assistent"));
      return null;
    } finally {
      if (ctrl.current === c) setRunning(false);
    }
  }, [api]);

  const cancel = useCallback(() => { ctrl.current?.abort(); setRunning(false); }, []);
  const reset = useCallback(() => { ctrl.current?.abort(); setRunning(false); setSteps([]); setError(null); setResultat(null); }, []);
  return { run, running, steps, error, resultat, cancel, reset };
}

/** Progrés en directe d'una execució de l'assistent. */
export function IAProgress({ running, steps, error, onCancel }: { running: boolean; steps: string[]; error: string | null; onCancel?: () => void }) {
  if (!running && !error) return null;
  if (error && !running) {
    return (
      <div className="flex items-start gap-10 bg-red-50 border border-red-200 rounded-card p-12 text-[12px] text-red-700" role="alert">
        <AlertTriangle size={14} className="flex-shrink-0 mt-[1px]" aria-hidden />
        <span>{error}</span>
      </div>
    );
  }
  const darrer = steps[steps.length - 1];
  return (
    <div className="flex items-start gap-10 bg-violet-50 border border-violet-200 rounded-card p-12" role="status" aria-live="polite">
      <Loader2 size={14} className="animate-spin text-violet-600 flex-shrink-0 mt-[1px]" aria-hidden />
      <div className="flex-1 min-w-0">
        <p className="text-[12px] font-semibold text-violet-800">L&apos;assistent hi està treballant…</p>
        {darrer && <p className="text-[11px] text-violet-700 mt-2 truncate">{darrer}</p>}
        {steps.length > 1 && (
          <ul className="mt-6 space-y-2">
            {steps.slice(0, -1).slice(-4).map((s, i) => (
              <li key={i} className="flex items-center gap-5 text-[11px] text-violet-600/80"><Check size={10} aria-hidden />{s}</li>
            ))}
          </ul>
        )}
      </div>
      {onCancel && <button type="button" onClick={onCancel} className="text-[11px] font-medium text-violet-700 hover:text-violet-900 underline underline-offset-2">Aturar</button>}
    </div>
  );
}

/** Botó "✦ …" de les accions de l'assistent. */
export function BotoIA({ children, onClick, loading, disabled, size = "sm", variant = "secondary" }: { children: ReactNode; onClick: () => void; loading?: boolean; disabled?: boolean; size?: "sm" | "md"; variant?: "secondary" | "ghost" }) {
  return (
    <Button variant={variant} size={size} onClick={onClick} loading={loading} disabled={disabled} className="text-violet-700 hover:text-violet-800">
      {!loading && <Sparkles size={12} className="text-violet-600" aria-hidden />}
      {children}
    </Button>
  );
}

// ─── Selector múltiple de punts ──────────────────────────────────────────────

export function PuntsMultiSelect({
  punts, eixos, value, onChange, id, max,
}: {
  punts: PuntResum[];
  eixos: EixDTO[];
  value: string[];
  onChange: (v: string[]) => void;
  id?: string;
  max?: number;
}) {
  const [q, setQ] = useState("");
  const [obert, setObert] = useState(false);
  const eixColor = useMemo(() => new Map(eixos.map((e) => [e.id, e.color])), [eixos]);
  const seleccionats = punts.filter((p) => value.includes(p.id));
  const filtrats = punts
    .filter((p) => p.estat !== "DESCARTAT")
    .filter((p) => !q.trim() || `${p.codi} ${p.titol}`.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (pid: string) => onChange(value.includes(pid) ? value.filter((x) => x !== pid) : max && value.length >= max ? value : value.concat(pid));
  return (
    <div className="space-y-6">
      {seleccionats.length > 0 && (
        <div className="flex flex-wrap gap-4">
          {seleccionats.map((p) => (
            <span key={p.id} className="inline-flex items-center gap-5 text-[11px] pl-8 pr-5 py-[3px] rounded-pill border border-border bg-background text-text-secondary max-w-full">
              <EixDot color={eixColor.get(p.eixId ?? "") ?? null} size={6} />
              <span className="font-mono text-[10px] text-text-tertiary">{p.codi}</span>
              <span className="truncate max-w-[220px]">{p.titol}</span>
              <button type="button" onClick={() => toggle(p.id)} aria-label={`Treure ${p.titol}`} className="text-text-tertiary hover:text-red-500 p-1"><X size={10} /></button>
            </span>
          ))}
        </div>
      )}
      <div className="relative">
        <Search size={12} className="absolute left-9 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" aria-hidden />
        <input
          id={id}
          className={`${INPUT} pl-[28px]`}
          placeholder={punts.length ? "Cerca un punt per codi o títol…" : "Encara no hi ha punts"}
          value={q}
          onChange={(e) => { setQ(e.target.value); setObert(true); }}
          onFocus={() => setObert(true)}
          aria-controls={id ? `${id}-llista` : undefined}
          disabled={!punts.length}
        />
      </div>
      {obert && punts.length > 0 && (
        <div id={id ? `${id}-llista` : undefined} className="max-h-[180px] overflow-y-auto border border-border rounded-small divide-y divide-border bg-surface">
          {filtrats.length === 0 && <p className="text-[12px] text-text-tertiary px-10 py-8">Cap punt coincideix amb la cerca</p>}
          {filtrats.map((p) => {
            const sel = value.includes(p.id);
            return (
              <label key={p.id} className={`flex items-center gap-8 px-10 py-6 text-[12px] cursor-pointer hover:bg-background ${sel ? "bg-brand-light/50" : ""}`}>
                <input type="checkbox" checked={sel} onChange={() => toggle(p.id)} className="accent-[#0f4c81]" />
                <EixDot color={eixColor.get(p.eixId ?? "") ?? null} size={7} />
                <span className="font-mono text-[10px] text-text-tertiary w-[34px] flex-shrink-0">{p.codi}</span>
                <span className="text-text-primary truncate">{p.titol}</span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Xips compactes amb enllaç als punts relacionats. */
export function PuntsChips({ ids, punts, programaId, max = 3 }: { ids: string[]; punts: PuntResum[]; programaId: string; max?: number }) {
  const rutes = useRutesPrograma();
  const map = new Map(punts.map((p) => [p.id, p]));
  const llista = ids.map((i) => map.get(i)).filter((p): p is PuntResum => !!p);
  if (!llista.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-4">
      {llista.slice(0, max).map((p) => (
        <Link key={p.id} href={rutes.punt(programaId, p.id)} className="inline-flex items-center gap-4 text-[10px] font-medium px-7 py-[2px] rounded-pill border border-border bg-background text-text-secondary hover:border-brand hover:text-brand transition-colors max-w-[200px]" title={p.titol}>
          <span className="font-mono">{p.codi}</span>
          <span className="truncate">{p.titol}</span>
        </Link>
      ))}
      {llista.length > max && <span className="text-[10px] text-text-tertiary self-center">+{llista.length - max}</span>}
    </span>
  );
}

// ─── Etiquetes (tags) ────────────────────────────────────────────────────────

export function TagsField({ value, onChange, placeholder, id, disabled }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string; id: string; disabled?: boolean }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const t = draft.trim();
    if (t && !value.includes(t)) onChange(value.concat(t));
    setDraft("");
  };
  return (
    <div className="space-y-6">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-4">
          {value.map((v) => (
            <span key={v} className="inline-flex items-center gap-4 text-[11px] px-8 py-[3px] rounded-pill border border-border bg-background text-text-secondary">
              {v}
              {!disabled && (
                <button type="button" onClick={() => onChange(value.filter((x) => x !== v))} aria-label={`Treure ${v}`} className="text-text-tertiary hover:text-red-500"><X size={10} /></button>
              )}
            </span>
          ))}
        </div>
      )}
      {!disabled && (
        <input
          id={id}
          className={INPUT}
          value={draft}
          placeholder={placeholder ?? "Escriu i prem Enter"}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); } }}
          onBlur={add}
        />
      )}
    </div>
  );
}

// ─── Modal d'element amb punts relacionats ───────────────────────────────────

function valorsDe(tipus: TipusElementT, el?: Partial<ElementDTO> | null): ElementFormValues {
  return {
    titol: el?.titol ?? "",
    contingut: el?.contingut ?? "",
    dades: (el?.dades as Record<string, unknown>) ?? {},
    estat: el?.estat ?? TIPUS_CATALEG[tipus].estatInicial,
    prioritat: el?.prioritat ?? null,
    data: el?.data ? el.data.slice(0, 10) : null,
    assignatId: el?.assignat?.id ?? null,
    dataLimit: el?.dataLimit ? el.dataLimit.slice(0, 10) : null,
    confidencial: el?.confidencial ?? false,
  };
}

/**
 * Variant d'ElementModal per a elements de nivell de programa (ENTITAT, ACTA…)
 * que afegeix la selecció de punts relacionats (puntIds).
 */
export function ElementProgramaModal({
  open, onClose, tipus, element, punts, eixos, onSubmit, loading, ajudaPunts,
}: {
  open: boolean;
  onClose: () => void;
  tipus: TipusElementT;
  element?: ElementDTO | null;
  punts: PuntResum[];
  eixos: EixDTO[];
  onSubmit: (body: Omit<CrearElementBody, "tipus">) => void | Promise<void>;
  loading?: boolean;
  ajudaPunts?: string;
}) {
  const [values, setValues] = useState<ElementFormValues>(() => valorsDe(tipus, element));
  const [puntIds, setPuntIds] = useState<string[]>(element?.puntIds ?? []);
  const [clau, setClau] = useState("");
  const k = `${tipus}-${element?.id ?? "nou"}-${open}`;
  if (k !== clau) {
    setClau(k);
    setValues(valorsDe(tipus, element));
    setPuntIds(element?.puntIds ?? []);
  }
  const spec = TIPUS_CATALEG[tipus];
  const submit = async () => {
    if (!values.titol.trim()) return;
    await onSubmit({ ...valorsABody(tipus, values), puntId: null, puntIds });
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={element?.id ? `Editar ${spec.label.toLowerCase()}` : `Nova ${spec.label.toLowerCase()}`}
      subtitle={spec.descripcio}
      width={680}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>Cancel·lar</Button>
          <Button size="sm" onClick={() => submit()} loading={loading} disabled={!values.titol.trim()}>{element?.id ? "Desar canvis" : "Afegir"}</Button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit(); }} className="space-y-16">
        <ElementFields tipus={tipus} values={values} onChange={setValues} />
        <div>
          <label htmlFor={`pr-${tipus}-punts`} className={LABEL}>Punts relacionats</label>
          <PuntsMultiSelect id={`pr-${tipus}-punts`} punts={punts} eixos={eixos} value={puntIds} onChange={setPuntIds} />
          {ajudaPunts && <p className="text-[11px] text-text-tertiary mt-4">{ajudaPunts}</p>}
        </div>
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  );
}

// ─── Mini estadística ────────────────────────────────────────────────────────

export function Stat({ label, value, sub, icon: I, tone = "default" }: { label: string; value: ReactNode; sub?: ReactNode; icon?: LucideIcon; tone?: "default" | "green" | "amber" | "red" | "violet" }) {
  const toneCls = { default: "text-text-primary", green: "text-green-700", amber: "text-amber-700", red: "text-red-600", violet: "text-violet-700" }[tone];
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary flex items-center gap-5">
        {I && <I size={11} className="text-slate-500" aria-hidden />}
        {label}
      </p>
      <p className={`text-[20px] font-bold leading-tight tabular-nums mt-3 ${toneCls}`}>{value}</p>
      {sub && <p className="text-[11px] text-text-tertiary mt-1">{sub}</p>}
    </div>
  );
}

/** Percentatge segur (0 si el denominador és 0). */
export function pct(n: number, d: number): number {
  return d > 0 ? Math.round((n / d) * 100) : 0;
}

// ─── Abast dels documents ────────────────────────────────────────────────────

export type AbastDocument = "aprovats" | "revisio" | "tots";

/** Paràmetres extra de l'exportació segons l'abast triat (vegeu la ruta exportar). */
export function extraAbast(a: AbastDocument): Record<string, string> {
  if (a === "aprovats") return { nomesAprovats: "1" };
  if (a === "revisio") return { nomesAprovats: "1", incloureEnRevisio: "1" };
  return { nomesAprovats: "0" };
}

export const ABAST_OPCIONS: { key: AbastDocument; label: string }[] = [
  { key: "aprovats", label: "Només aprovats" },
  { key: "revisio", label: "Aprovats i en revisió" },
  { key: "tots", label: "Tots (esborrany)" },
];

/** Abast a partir dels paràmetres de la URL (per defecte, només aprovats). */
export function abastDeParams(sp: { get: (k: string) => string | null }): AbastDocument {
  const na = sp.get("nomesAprovats");
  if (na === "0") return "tots";
  return sp.get("incloureEnRevisio") === "1" ? "revisio" : "aprovats";
}
