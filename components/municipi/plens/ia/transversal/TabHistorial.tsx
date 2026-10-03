"use client";

/**
 * Pestanya «Historial»: totes les versions acceptades de la transversal,
 * la comparació d'indicadors amb l'anterior i la cronologia del mandat.
 */

import { Bot, CheckCircle2 } from "lucide-react";
import type { MultiResponse } from "@/lib/municipi-plens-ia";
import { tempsRelatiu } from "../../ui";
import { dataCurta } from "../comu";
import { Bloc, Buit, DeltaChip, Sparkline } from "./grafics";
import { Cronologia } from "./targetes";
import { valorAmbUnitat } from "./etiquetes";

export function TabHistorial({ d, onVersio }: { d: MultiResponse; onVersio: (id: string | null) => void }) {
  const a = d.vigent!;
  const kpis = d.diff?.kpis ?? [];
  return (
    <div className="space-y-12">
      <Bloc titol="Versions" subtitol="Cada actualització acceptada queda guardada; la vigent és la de dalt.">
        <ol className="relative space-y-12 pl-20 before:absolute before:left-[6px] before:top-4 before:bottom-4 before:w-[2px] before:bg-border">
          {d.versions.map((v) => {
            const on = v.propostaId === d.propostaId;
            return (
              <li key={v.propostaId} className="relative">
                <span className={`absolute -left-20 top-[3px] w-[14px] h-[14px] rounded-full border-2 ${v.vigent ? "bg-violet-600 border-violet-600" : "bg-surface border-slate-300"}`} aria-hidden />
                <div className="flex flex-wrap items-center gap-6">
                  <span className="text-[12px] font-semibold text-text-primary">{v.acceptadaAt ? dataCurta(v.acceptadaAt) : "Sense data"}</span>
                  {v.vigent && (
                    <span className="inline-flex items-center gap-3 text-[11px] font-semibold text-violet-700">
                      <CheckCircle2 size={11} aria-hidden /> Vigent
                    </span>
                  )}
                  <span className="text-[11px] text-text-tertiary tabular-nums">
                    {v.nPlens} plens{v.acceptadaAt ? ` · ${tempsRelatiu(v.acceptadaAt)}` : ""}
                  </span>
                  {v.model && (
                    <span className="inline-flex items-center gap-3 text-[11px] text-text-tertiary">
                      <Bot size={11} aria-hidden /> {v.model}
                    </span>
                  )}
                  {!on && (
                    <button type="button" onClick={() => onVersio(v.vigent ? null : v.propostaId)} className="ml-auto min-h-[28px] text-[12px] font-semibold text-brand hover:underline">
                      Veure-la
                    </button>
                  )}
                  {on && <span className="ml-auto text-[11px] font-semibold text-text-secondary">Mostrant</span>}
                </div>
                {v.titular && <p className="mt-2 text-[12px] text-text-secondary break-words">{v.titular}</p>}
              </li>
            );
          })}
        </ol>
      </Bloc>

      <Bloc
        titol="Indicadors respecte la versió anterior"
        subtitol={d.diff?.anteriorAcceptadaAt ? `Comparat amb la versió del ${dataCurta(d.diff.anteriorAcceptadaAt)}.` : "És la primera versió: encara no hi ha res a comparar."}
      >
        {kpis.length ? (
          <div className="overflow-x-auto -mx-14 px-14">
            <table className="w-full text-[12px] border-separate border-spacing-0">
              <caption className="sr-only">Variació dels indicadors</caption>
              <thead>
                <tr className="text-[10px] font-bold uppercase tracking-[0.8px] text-text-tertiary">
                  <th scope="col" className="text-left py-6 px-6 border-b border-border">Indicador</th>
                  <th scope="col" className="text-right py-6 px-6 border-b border-border">Abans</th>
                  <th scope="col" className="text-right py-6 px-6 border-b border-border">Ara</th>
                  <th scope="col" className="text-right py-6 px-6 border-b border-border">Variació</th>
                  <th scope="col" className="py-6 px-6 border-b border-border w-[120px]">Evolució</th>
                </tr>
              </thead>
              <tbody>
                {kpis.map((k) => {
                  const serie = d.evolucioKpis[k.clau] ?? [];
                  return (
                    <tr key={k.clau}>
                      <th scope="row" className="text-left font-normal py-6 px-6 border-b border-border">
                        <span className="text-text-primary">{k.titol}</span>
                        <span className="ml-6 text-[10px] uppercase tracking-[0.8px] text-text-tertiary">{k.origen === "CLIO" ? "Clio" : "IA"}</span>
                      </th>
                      <td className="text-right tabular-nums py-6 px-6 border-b border-border text-text-secondary">{valorAmbUnitat(k.abans, k.unitat)}</td>
                      <td className="text-right tabular-nums py-6 px-6 border-b border-border font-semibold">{valorAmbUnitat(k.ara, k.unitat)}</td>
                      <td className="text-right py-6 px-6 border-b border-border">
                        <DeltaChip delta={k.delta} sentitBo={k.sentitBo} unitat={k.unitat} />
                      </td>
                      <td className="py-6 px-6 border-b border-border">
                        <Sparkline valors={serie.map((p) => p.valor)} etiquetes={serie.map((p) => (p.propostaId === "ara" ? "Ara" : dataCurta(p.acceptadaAt)))} label={k.titol} alt={24} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Buit text="Sense indicadors." />
        )}
      </Bloc>

      <Bloc titol="Cronologia">{a.cronologia.length ? <Cronologia items={a.cronologia} /> : <Buit text="Sense cronologia." />}</Bloc>
    </div>
  );
}
