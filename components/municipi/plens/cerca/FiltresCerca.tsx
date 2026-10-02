"use client";

/**
 * Filtres de la Cerca Global: tipus de resultat (només cerca ràpida) i, plegats
 * a «Filtres», regidor/a, grup municipal i interval de mesos.
 */

import { useId, useMemo, useState } from "react";
import { ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { ToolButton, controlCls, labelCls } from "@/components/municipi/tauler/ui";
import type { GrupsIndex } from "../useGrups";
import { TIPUS_META } from "./HitCard";
import { FILTRES_BUITS, nFiltresAvancats, periodeInvertit, type FiltresCerca, type ModeCerca, type TipusFiltrable } from "./model";

const TIPUS_LABEL: Record<TipusFiltrable, string> = {
  transcripcio: "Transcripcions",
  ple: "Plens",
  decret: "Decrets",
};

export function FiltresCercaBar({
  value,
  onChange,
  mode,
  potDecrets,
  grups,
}: {
  value: FiltresCerca;
  onChange: (f: FiltresCerca) => void;
  mode: ModeCerca;
  potDecrets: boolean;
  grups: GrupsIndex | null;
}) {
  const id = useId();
  const nAvancats = nFiltresAvancats(value);
  const [obert, setObert] = useState(nAvancats > 0);
  const tipusDisponibles: TipusFiltrable[] = potDecrets ? ["transcripcio", "ple", "decret"] : ["transcripcio", "ple"];
  const tipusActius = mode === "rapida" ? value.tipus.filter((t) => tipusDisponibles.includes(t)) : [];
  const hiHaFiltres = nAvancats > 0 || tipusActius.length > 0;
  const invertit = periodeInvertit(value);

  function toggleTipus(t: TipusFiltrable) {
    const set = new Set(value.tipus);
    if (set.has(t)) set.delete(t);
    else set.add(t);
    onChange({ ...value, tipus: tipusDisponibles.filter((x) => set.has(x)) });
  }

  // Regidors agrupats pel grup actual; els que ja no tenen l'acta, al final
  const opcionsRegidors = useMemo(() => {
    if (!grups) return [];
    const seccions = new Map<string, { label: string; items: { id: string; nom: string }[] }>();
    const antics: { id: string; nom: string }[] = [];
    for (const r of grups.regidors) {
      if (r.dataBaixa || !r.actiu) {
        antics.push({ id: r.id, nom: r.nom });
        continue;
      }
      const g = r.grupId ? grups.grupPerId.get(r.grupId) : null;
      const key = r.noAdscrit ? "__no_adscrit" : g?.id ?? "__sense";
      const label = r.noAdscrit ? "No adscrits" : g ? g.sigles || g.nom : "Sense grup";
      if (!seccions.has(key)) seccions.set(key, { label, items: [] });
      seccions.get(key)!.items.push({ id: r.id, nom: r.nom });
    }
    const out = Array.from(seccions.values());
    if (antics.length) out.push({ label: "Ja no són regidors", items: antics });
    return out;
  }, [grups]);

  return (
    <div className="space-y-10">
      <div className="flex items-center gap-6 overflow-x-auto hide-scrollbar -mx-16 px-16 sm:mx-0 sm:px-0">
        {mode === "rapida" && (
          <div className="flex gap-6" role="group" aria-label="Tipus de resultat">
            <ToolButton active={tipusActius.length === 0} aria-pressed={tipusActius.length === 0} onClick={() => onChange({ ...value, tipus: [] })}>
              Tot
            </ToolButton>
            {tipusDisponibles.map((t) => {
              const on = tipusActius.includes(t);
              const Icon = TIPUS_META[t].icon;
              return (
                <ToolButton key={t} active={on} aria-pressed={on} onClick={() => toggleTipus(t)}>
                  <Icon size={13} className={on ? "text-brand" : "text-text-tertiary"} aria-hidden />
                  {TIPUS_LABEL[t]}
                </ToolButton>
              );
            })}
            <span className="w-[1px] h-[20px] bg-border shrink-0 mx-2 self-center" aria-hidden />
          </div>
        )}
        <ToolButton active={nAvancats > 0} aria-expanded={obert} aria-controls={`${id}-panell`} onClick={() => setObert((o) => !o)}>
          <SlidersHorizontal size={13} className={nAvancats > 0 ? "text-brand" : "text-text-tertiary"} aria-hidden />
          Filtres
          {nAvancats > 0 && (
            <span className="min-w-[18px] h-[18px] px-4 rounded-pill bg-brand text-white text-[10px] font-bold tabular-nums inline-flex items-center justify-center">
              {nAvancats}
            </span>
          )}
          <ChevronDown size={13} className={`text-text-tertiary transition-transform motion-reduce:transition-none ${obert ? "rotate-180" : ""}`} aria-hidden />
        </ToolButton>
        {hiHaFiltres && (
          <button
            type="button"
            onClick={() => onChange({ ...FILTRES_BUITS })}
            className="inline-flex items-center gap-4 h-[32px] px-8 rounded-small text-[12px] font-medium text-text-secondary hover:text-text-primary hover:bg-surface whitespace-nowrap shrink-0"
          >
            <X size={13} aria-hidden /> Neteja
          </button>
        )}
      </div>

      {obert && (
        <div id={`${id}-panell`} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10 p-12 rounded-card border border-border bg-surface shadow-card">
          <label className="block min-w-0">
            <span className={labelCls}>Regidor/a</span>
            <select value={value.regidorId} onChange={(e) => onChange({ ...value, regidorId: e.target.value })} className={`${controlCls} pr-28`} disabled={!grups}>
              <option value="">{grups ? "Qualsevol" : "Carregant…"}</option>
              {opcionsRegidors.map((s) => (
                <optgroup key={s.label} label={s.label}>
                  {s.items.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.nom}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="block min-w-0">
            <span className={labelCls}>Grup municipal</span>
            <select value={value.grupId} onChange={(e) => onChange({ ...value, grupId: e.target.value })} className={`${controlCls} pr-28`} disabled={!grups}>
              <option value="">{grups ? "Qualsevol" : "Carregant…"}</option>
              {grups?.grups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.sigles && g.sigles !== g.nom ? `${g.sigles} · ${g.nom}` : g.nom}
                  {!g.actiu ? " (històric)" : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="block min-w-0">
            <span className={labelCls}>Des de</span>
            <input
              type="month"
              value={value.desde}
              onChange={(e) => onChange({ ...value, desde: e.target.value })}
              placeholder="AAAA-MM"
              pattern="\d{4}-\d{2}"
              aria-invalid={invertit || undefined}
              aria-describedby={invertit ? `${id}-periode` : undefined}
              className={`${controlCls} tabular-nums ${invertit ? "border-red-300" : ""}`}
            />
          </label>
          <label className="block min-w-0">
            <span className={labelCls}>Fins a</span>
            <input
              type="month"
              value={value.fins}
              onChange={(e) => onChange({ ...value, fins: e.target.value })}
              placeholder="AAAA-MM"
              pattern="\d{4}-\d{2}"
              aria-invalid={invertit || undefined}
              aria-describedby={invertit ? `${id}-periode` : undefined}
              className={`${controlCls} tabular-nums ${invertit ? "border-red-300" : ""}`}
            />
          </label>
          {invertit && (
            <p id={`${id}-periode`} role="alert" className="sm:col-span-2 lg:col-span-4 text-[12px] text-red-700">
              El mes d&apos;inici és posterior al mes final: no s&apos;aplicarà el filtre de període.
            </p>
          )}
          <p className="sm:col-span-2 lg:col-span-4 text-[11px] text-text-tertiary leading-snug">
            El període és el mes al qual correspon cada ple (p. ex. el ple d&apos;agost encara que se celebri al juliol).
          </p>
        </div>
      )}
    </div>
  );
}
