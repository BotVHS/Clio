"use client";

/**
 * Pestanya «Temes»: temps dedicat a cada tema per mes (mapa de calor calculat
 * per Clio) i posició de cada grup per tema (gràfic de punts −1…1 de la IA).
 */

import { useMemo } from "react";
import type { MultiResponse } from "@/lib/municipi-plens-ia";
import { labelMes } from "@/lib/municipi-plens-multi-calc";
import { durada, nomGrup, useRefs } from "../comu";
import { colorDeGrup, grupPerClau } from "../../regidors-ui";
import { Bloc, Buit, EixPostura, EscalaCalor, Llegenda, Refs, fonsCalor, textCalor } from "./grafics";
import { num } from "./etiquetes";

export function TabTemes({ d }: { d: MultiResponse }) {
  const a = d.vigent!;
  const c = d.esVigent ? d.calcul : d.calculVersio ?? d.calcul;
  const refs = useRefs();
  const { periodes, temes } = c.mapaTemes;
  const max = useMemo(() => Math.max(1, ...temes.flatMap((t) => Object.values(t.perPeriode))), [temes]);
  const grupsPosicions = useMemo(() => Array.from(new Set(a.posicionsTema.flatMap((t) => t.posicions.map((p) => p.grupId)))), [a.posicionsTema]);

  return (
    <div className="space-y-12">
      <Bloc titol="Temes al llarg del temps" subtitol="Temps dedicat a cada tema per mes, segons les anàlisis de ple. Els temes més tractats, a dalt.">
        {temes.length && periodes.length ? (
          <div className="space-y-8">
            <div className="overflow-x-auto -mx-14 px-14">
              <table className="border-separate border-spacing-[2px] text-[11px]">
                <caption className="sr-only">Minuts dedicats a cada tema per mes</caption>
                <thead>
                  <tr>
                    <th scope="col" className="sticky left-0 bg-surface z-10 text-left text-[10px] font-bold uppercase tracking-[0.8px] text-text-tertiary pr-8">
                      Tema
                    </th>
                    {periodes.map((p) => (
                      <th key={p} scope="col" className="px-2 pb-4 font-medium text-text-tertiary whitespace-nowrap">
                        {p === "sense" ? "s/d" : labelMes(p)}
                      </th>
                    ))}
                    <th scope="col" className="pl-6 text-right text-[10px] font-bold uppercase tracking-[0.8px] text-text-tertiary">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {temes.map((t) => (
                    <tr key={t.tema}>
                      <th scope="row" className="sticky left-0 bg-surface z-10 pr-8 text-left font-medium text-text-primary max-w-[180px] truncate" title={t.tema}>
                        {t.tema}
                      </th>
                      {periodes.map((p) => {
                        const s = t.perPeriode[p] ?? 0;
                        const v = s / max;
                        return (
                          <td
                            key={p}
                            className="w-[36px] h-[28px] rounded-[4px] text-center tabular-nums"
                            style={{ backgroundColor: s ? fonsCalor(v) : "#f8fafc", color: textCalor(v) }}
                            title={`${t.tema} · ${p === "sense" ? "sense data" : labelMes(p)}: ${s ? durada(s) : "no se'n parla"}`}
                          >
                            {s ? Math.round(s / 60) : ""}
                            <span className="sr-only">{s ? " minuts" : "0"}</span>
                          </td>
                        );
                      })}
                      <td className="pl-6 text-right tabular-nums text-text-secondary whitespace-nowrap">{t.segons ? durada(t.segons) : `${t.mencions}×`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <EscalaCalor min="Poc temps" max="Molt temps (minuts)" />
          </div>
        ) : (
          <Buit text="Les anàlisis encara no tenen temes amb temps." />
        )}
      </Bloc>

      <Bloc titol="Posició de cada grup per tema" subtitol="−1 en contra · 0 neutral · +1 a favor. Els punts més transparents són posicions poc estables. Valoració de la IA.">
        {a.posicionsTema.length ? (
          <div className="space-y-12">
            <Llegenda items={grupsPosicions.map((g) => ({ label: nomGrup(refs, g), color: colorDeGrup(grupPerClau(g, refs.index)) }))} />
            <ul className="space-y-12">
              {a.posicionsTema.map((t) => (
                <li key={t.tema} className="space-y-4">
                  <p className="text-[12px] font-semibold text-text-primary break-words">{t.tema}</p>
                  <EixPostura
                    punts={t.posicions.map((p) => ({
                      id: p.grupId,
                      label: `${nomGrup(refs, p.grupId)} (estabilitat ${num(p.estabilitat * 100, 0)} %)`,
                      valor: p.postura,
                      color: colorDeGrup(grupPerClau(p.grupId, refs.index)),
                      opacitat: 0.35 + 0.65 * p.estabilitat,
                    }))}
                  />
                  <div className="flex justify-between text-[10px] text-text-tertiary" aria-hidden>
                    <span>En contra</span>
                    <span>A favor</span>
                  </div>
                  <details className="text-[11px] text-text-secondary">
                    <summary className="cursor-pointer min-h-[28px] inline-flex items-center font-medium">Evidències</summary>
                    <ul className="mt-4 space-y-6">
                      {t.posicions
                        .filter((p) => p.refs.length)
                        .map((p) => (
                          <li key={p.grupId} className="space-y-4">
                            <span className="font-semibold text-text-primary">{nomGrup(refs, p.grupId)}</span>
                            <Refs refs={p.refs} max={2} />
                          </li>
                        ))}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <Buit text="Aquesta versió no inclou posicions per tema." />
        )}
      </Bloc>
    </div>
  );
}
