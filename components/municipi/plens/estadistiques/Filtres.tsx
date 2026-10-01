"use client";

/**
 * Barra de filtres globals: rang de PERÍODES (mes/any al qual correspon cada
 * ple, amb dreceres per any i "Últims 12 mesos"), selecció de plens, grups i
 * opcions de càlcul. Afecta tota la pàgina.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarRange, Check, ChevronDown, RotateCcw, SlidersHorizontal } from "lucide-react";
import type { PlensEstadistiquesDataset } from "@/lib/municipi-grups";
import {
  CLAU_ALTRES,
  FILTRE_PER_DEFECTE,
  anysDisponibles,
  dataDia,
  filtreActiu,
  ordenarPlens,
  periodeDeClau,
  periodePle,
  rangAny,
  rangUltims12Mesos,
  type ContextEstadistiques,
  type FiltreEstadistiques,
} from "@/lib/municipi-plens-stats";
import { MESOS, clauPeriode, formatPeriode } from "@/lib/municipi-plens";
import { formatData } from "../ui";
import { PuntColor } from "./charts";

const LLINDARS = [10, 20, 30, 60];

function dreceres(anys: number[]): { id: string; label: string; desde: string | null; fins: string | null }[] {
  const u12 = rangUltims12Mesos(new Date());
  return [
    { id: "tot", label: "Tot", desde: null, fins: null },
    { id: "12m", label: "Últims 12 mesos", desde: u12.desde, fins: u12.fins },
    ...anys.map((a) => ({ id: `a${a}`, label: String(a), ...rangAny(a) })),
  ];
}

const inputCls =
  "h-[30px] rounded-small border border-border bg-surface px-8 text-[12px] text-text-primary focus:outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand/50";

export function FiltresBar({
  dataset,
  ctx,
  filtre,
  setFiltre,
  nPlensSeleccionats,
  sensePeriodeExclosos,
}: {
  dataset: PlensEstadistiquesDataset;
  ctx: ContextEstadistiques;
  filtre: FiltreEstadistiques;
  setFiltre: (f: FiltreEstadistiques) => void;
  nPlensSeleccionats: number;
  /** Plens sense període que el rang deixa fora */
  sensePeriodeExclosos: number;
}) {
  const [obert, setObert] = useState(false);
  const set = (p: Partial<FiltreEstadistiques>) => setFiltre({ ...filtre, ...p });
  const anys = useMemo(() => anysDisponibles(dataset.plens), [dataset.plens]);
  const drec = useMemo(() => dreceres(anys), [anys]);
  const drecActiva = drec.find((d) => d.desde === filtre.desde && d.fins === filtre.fins)?.id;
  const grupsSel = filtre.grups ? new Set(filtre.grups) : null;
  const grups = ctx.grups.filter((g) => g.clau !== CLAU_ALTRES || filtre.incloureAltres);

  function toggleGrup(clau: string) {
    const totes = grups.map((g) => g.clau);
    const actual = new Set(filtre.grups ?? totes);
    if (actual.has(clau)) actual.delete(clau);
    else actual.add(clau);
    const llista = totes.filter((c) => actual.has(c));
    set({ grups: llista.length === totes.length || llista.length === 0 ? null : llista });
  }

  return (
    <div className="bg-surface border border-border rounded-card shadow-card px-14 py-10 space-y-10" role="region" aria-label="Filtres de les estadístiques">
      <div className="flex flex-wrap items-center gap-8">
        <span className="inline-flex items-center gap-5 text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary">
          <CalendarRange size={13} aria-hidden /> Període
        </span>
        <div className="flex gap-4 overflow-x-auto hide-scrollbar" role="group" aria-label="Dreceres de període">
          {drec.map((d) => (
            <button
              key={d.id}
              type="button"
              aria-pressed={drecActiva === d.id}
              onClick={() => set({ desde: d.desde, fins: d.fins })}
              className={`h-[28px] px-10 rounded-pill border text-[11px] font-medium whitespace-nowrap ${
                drecActiva === d.id ? "bg-brand-light text-brand border-brand/30" : "bg-surface text-text-secondary border-border hover:text-text-primary"
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-4 text-[11px] text-text-secondary">
          <SelectorPeriode id="est-desde" label="De" valor={filtre.desde} anys={anys} mesNou={1} onChange={(v) => set({ desde: v && filtre.fins && v > filtre.fins ? filtre.fins : v })} />
          <SelectorPeriode id="est-fins" label="a" valor={filtre.fins} anys={anys} mesNou={12} onChange={(v) => set({ fins: v && filtre.desde && v < filtre.desde ? filtre.desde : v })} />
        </div>
        <SelectorPlens dataset={dataset} filtre={filtre} setFiltre={setFiltre} />
        <button
          type="button"
          onClick={() => setObert((v) => !v)}
          aria-expanded={obert}
          className={`inline-flex items-center gap-5 h-[30px] px-10 rounded-small border text-[12px] font-medium ${obert ? "bg-brand-light text-brand border-brand/30" : "bg-surface text-text-secondary border-border hover:text-text-primary"}`}
        >
          <SlidersHorizontal size={13} aria-hidden /> Opcions
        </button>
        <span className="ml-auto flex items-center gap-8 text-[11px] text-text-secondary">
          <span className="tabular-nums" aria-live="polite">
            {nPlensSeleccionats} de {dataset.plens.length} plens
            {sensePeriodeExclosos > 0 && (
              <span className="text-amber-700" title="Els plens sense mes/any de període no poden entrar en un rang de períodes. Indica'n el període des de la llista de plens.">
                {" "}· {sensePeriodeExclosos} sense període (fora del rang)
              </span>
            )}
          </span>
          {filtreActiu(filtre) && (
            <button type="button" onClick={() => setFiltre(FILTRE_PER_DEFECTE)} className="inline-flex items-center gap-4 font-medium text-brand hover:underline">
              <RotateCcw size={11} aria-hidden /> Restableix
            </button>
          )}
        </span>
      </div>

      {grups.length > 0 && (
        <div className="flex items-center gap-6 overflow-x-auto hide-scrollbar" role="group" aria-label="Grups municipals que es compten">
          <span className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary shrink-0 mr-2">Grups</span>
          {grups.map((g) => {
            const on = !grupsSel || grupsSel.has(g.clau);
            return (
              <button
                key={g.clau}
                type="button"
                aria-pressed={on}
                onClick={() => toggleGrup(g.clau)}
                title={g.nom}
                className={`inline-flex items-center gap-5 h-[26px] px-8 rounded-pill border text-[11px] font-medium whitespace-nowrap shrink-0 ${
                  on ? "bg-surface text-text-primary border-slate-300" : "bg-background text-text-tertiary border-border line-through"
                }`}
              >
                <PuntColor color={on ? g.color : "#cbd5e1"} />
                {g.sigles || g.nom}
                {g.govern && <span className="text-[9px] font-semibold text-emerald-700 no-underline">GOV</span>}
              </button>
            );
          })}
        </div>
      )}

      {obert && (
        <div className="flex flex-wrap items-center gap-x-16 gap-y-8 pt-8 border-t border-border text-[12px] text-text-primary">
          <label className="inline-flex items-center gap-6 cursor-pointer">
            <input type="checkbox" className="accent-[#0f4c81]" checked={filtre.incloureNoIdentificat} onChange={(e) => set({ incloureNoIdentificat: e.target.checked })} />
            Inclou el temps no identificat
          </label>
          <label className="inline-flex items-center gap-6 cursor-pointer">
            <input
              type="checkbox"
              className="accent-[#0f4c81]"
              checked={filtre.incloureAltres}
              onChange={(e) => set({ incloureAltres: e.target.checked, grups: filtre.grups?.filter((g) => e.target.checked || g !== CLAU_ALTRES) ?? null })}
            />
            Inclou rol «Altres» (secretaria, intervenció...)
          </label>
          <label className="inline-flex items-center gap-6">
            Intervenció a partir de
            <select className={inputCls} value={filtre.llindarIntervencio} onChange={(e) => set({ llindarIntervencio: Number(e.target.value) })}>
              {LLINDARS.map((l) => (
                <option key={l} value={l}>{l} s</option>
              ))}
            </select>
          </label>
          <p className="basis-full text-[11px] text-text-tertiary">
            El <strong className="font-semibold text-text-secondary">període</strong> és el mes/any al qual correspon cada ple (p. ex. el ple d&apos;agost celebrat a finals de juliol compta per a l&apos;agost).{" "}
            Un <strong className="font-semibold text-text-secondary">torn</strong> és cada bloc continu d&apos;un parlant; una{" "}
            <strong className="font-semibold text-text-secondary">intervenció</strong> és un torn de {filtre.llindarIntervencio} s o més (la resta són interjeccions: moderació, rèpliques curtes...).
          </p>
        </div>
      )}
    </div>
  );
}

function SelectorPlens({ dataset, filtre, setFiltre }: { dataset: PlensEstadistiquesDataset; filtre: FiltreEstadistiques; setFiltre: (f: FiltreEstadistiques) => void }) {
  const [obert, setObert] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const plens = useMemo(() => ordenarPlens(dataset.plens).reverse(), [dataset.plens]);
  const sel = filtre.plens ? new Set(filtre.plens) : null;

  useEffect(() => {
    if (!obert) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setObert(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setObert(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [obert]);

  function toggle(id: string) {
    const actual = new Set(filtre.plens ?? plens.map((p) => p.id));
    if (actual.has(id)) actual.delete(id);
    else actual.add(id);
    setFiltre({ ...filtre, plens: actual.size === plens.length ? null : Array.from(actual) });
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setObert((v) => !v)}
        aria-expanded={obert}
        aria-haspopup="listbox"
        className={`inline-flex items-center gap-5 h-[30px] px-10 rounded-small border text-[12px] font-medium ${sel ? "bg-brand-light text-brand border-brand/30" : "bg-surface text-text-secondary border-border hover:text-text-primary"}`}
      >
        {sel ? `${sel.size} plens triats` : "Tots els plens"}
        <ChevronDown size={13} aria-hidden />
      </button>
      {obert && (
        <div className="absolute z-30 mt-4 left-0 w-[300px] max-w-[calc(100vw-32px)] rounded-card border border-border bg-surface shadow-card-md">
          <div className="flex items-center justify-between px-12 py-8 border-b border-border text-[11px]">
            <button type="button" className="font-medium text-brand hover:underline" onClick={() => setFiltre({ ...filtre, plens: null })}>Tots</button>
            <button type="button" className="font-medium text-text-secondary hover:underline" onClick={() => setFiltre({ ...filtre, plens: [] })}>Cap</button>
          </div>
          <ul role="listbox" aria-multiselectable="true" aria-label="Plens" className="max-h-[300px] overflow-y-auto py-4">
            {plens.map((p) => {
              const on = !sel || sel.has(p.id);
              const d = dataDia(p);
              const per = periodePle(p);
              return (
                <li key={p.id} role="option" aria-selected={on}>
                  <button type="button" onClick={() => toggle(p.id)} className="w-full flex items-start gap-8 px-12 py-6 text-left hover:bg-slate-50">
                    <span className={`mt-[2px] w-[14px] h-[14px] rounded-[4px] border flex items-center justify-center shrink-0 ${on ? "bg-brand border-brand text-white" : "border-slate-300"}`}>
                      {on && <Check size={10} aria-hidden />}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[12px] text-text-primary truncate">{p.titol || "Ple sense títol"}</span>
                      <span className="block text-[10px] text-text-tertiary">
                        {formatPeriode(per)}
                        {d ? ` · celebrat el ${formatData(d)}` : ""}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Mes + any d'un extrem del rang de períodes ("YYYY-MM" o null). */
function SelectorPeriode({
  id,
  label,
  valor,
  anys,
  mesNou,
  onChange,
}: {
  id: string;
  label: string;
  valor: string | null;
  anys: number[];
  /** Mes que es fa servir en triar un any sense mes */
  mesNou: number;
  onChange: (v: string | null) => void;
}) {
  const p = periodeDeClau(valor);
  const anyValor = p?.any ?? null;
  const opcionsAnys = useMemo(() => {
    const s = new Set(anys);
    if (anyValor !== null) s.add(anyValor);
    return Array.from(s).sort((x, y) => x - y);
  }, [anys, anyValor]);
  return (
    <span className="inline-flex items-center gap-4" role="group" aria-label={label === "De" ? "Període inicial" : "Període final"}>
      <span aria-hidden>{label}</span>
      <label className="sr-only" htmlFor={`${id}-mes`}>Mes</label>
      <select
        id={`${id}-mes`}
        className={inputCls}
        value={p?.mes ?? ""}
        disabled={!p}
        onChange={(e) => p && onChange(clauPeriode({ any: p.any, mes: Number(e.target.value) }))}
      >
        {!p && <option value="">mes</option>}
        {MESOS.map((m, i) => (
          <option key={m} value={i + 1}>{m}</option>
        ))}
      </select>
      <label className="sr-only" htmlFor={`${id}-any`}>Any</label>
      <select
        id={`${id}-any`}
        className={inputCls}
        value={p?.any ?? ""}
        onChange={(e) => onChange(e.target.value ? clauPeriode({ any: Number(e.target.value), mes: p?.mes ?? mesNou }) : null)}
      >
        <option value="">{label === "De" ? "des de l'inici" : "fins ara"}</option>
        {opcionsAnys.map((a) => (
          <option key={a} value={a}>{a}</option>
        ))}
      </select>
    </span>
  );
}
