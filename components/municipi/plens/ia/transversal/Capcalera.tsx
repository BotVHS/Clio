"use client";

/**
 * Capçalera evolutiva de la transversal: titular, versió (selector), cobertura
 * de plens (amb els pendents), botó per actualitzar-la (guia MCP) i avís.
 */

import { useId, useState } from "react";
import { Bot, ChevronDown, Info, Layers, RefreshCw, RotateCcw } from "lucide-react";
import { ActionButton, Modal } from "@/components/municipi/tauler/ui";
import type { MultiResponse } from "@/lib/municipi-plens-ia";
import { tempsRelatiu } from "../../ui";
import { PleRef, dataCurta } from "../comu";
import { McpGuia } from "../McpGuia";
import { MOTIU_PENDENT_LABEL } from "./etiquetes";

export function Capcalera({ d, onVersio, onVeuProposta }: { d: MultiResponse; onVersio: (id: string | null) => void; onVeuProposta: (id: string) => void }) {
  const a = d.vigent!;
  const [guia, setGuia] = useState(false);
  const [cobertura, setCobertura] = useState(false);
  const selId = useId();
  const pendents = d.cobertura.pendents;
  const versio = d.versions.find((v) => v.propostaId === d.propostaId);

  return (
    <header className="bg-surface border border-border rounded-card shadow-card px-14 py-12 space-y-10">
      {!d.esVigent && (
        <div role="status" className="flex flex-wrap items-center gap-8 rounded-small border border-amber-200 bg-amber-50 px-10 py-8 text-[12px] text-amber-900">
          <History2 /> Estàs veient una versió anterior ({dataCurta(d.acceptadaAt)}). Els indicadors de Clio són els que es van congelar aleshores.
          <button type="button" onClick={() => onVersio(null)} className="ml-auto inline-flex items-center gap-4 min-h-[28px] font-semibold underline underline-offset-2">
            <RotateCcw size={12} aria-hidden /> Torna a la vigent
          </button>
        </div>
      )}

      <div className="flex flex-col lg:flex-row lg:items-start gap-10">
        <div className="flex-1 min-w-0">
          <p className="flex flex-wrap items-center gap-x-8 gap-y-2 text-[11px] text-text-tertiary">
            <span className="inline-flex items-center gap-4 font-semibold uppercase tracking-[1.2px] text-violet-700">
              <Layers size={12} aria-hidden /> Anàlisi transversal
            </span>
            {a.dataTall && <span>Dades fins al {dataCurta(a.dataTall)}</span>}
            {d.acceptadaAt && <span>· Acceptada {tempsRelatiu(d.acceptadaAt)}</span>}
            {versio?.model && (
              <span className="inline-flex items-center gap-3">
                · <Bot size={11} aria-hidden /> {versio.model}
              </span>
            )}
          </p>
          <h3 className="mt-4 text-[17px] sm:text-[19px] font-bold text-text-primary leading-snug break-words">{a.titular || "Anàlisi transversal dels plens"}</h3>
        </div>
        <div className="flex flex-wrap items-center gap-6 lg:justify-end">
          {d.versions.length > 1 && (
            <label htmlFor={selId} className="inline-flex items-center gap-6 text-[12px] text-text-secondary">
              <span className="sr-only">Versió</span>
              <select
                id={selId}
                value={d.propostaId ?? ""}
                onChange={(e) => onVersio(d.versions.find((v) => v.vigent)?.propostaId === e.target.value ? null : e.target.value)}
                className="h-[34px] pl-10 pr-28 rounded-small border border-border bg-surface text-[12px] font-medium text-text-primary hover:border-slate-300 focus:border-brand/60 focus:ring-[3px] focus:ring-brand/15 outline-none max-w-[240px]"
              >
                {d.versions.map((v) => (
                  <option key={v.propostaId} value={v.propostaId}>
                    {v.vigent ? "Vigent · " : ""}
                    {v.acceptadaAt ? dataCurta(v.acceptadaAt) : "Sense data"} · {v.nPlens} plens
                  </option>
                ))}
              </select>
            </label>
          )}
          <ActionButton size="sm" onClick={() => setGuia(true)}>
            <RefreshCw size={13} aria-hidden /> Actualitza la transversal
          </ActionButton>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-8">
        <button
          type="button"
          onClick={() => setCobertura((v) => !v)}
          aria-expanded={cobertura}
          disabled={!pendents.length}
          className={`inline-flex items-center gap-6 h-[30px] px-10 rounded-pill border text-[12px] font-medium tabular-nums transition-colors ${
            pendents.length ? "border-amber-200 bg-amber-50 text-amber-900 hover:border-amber-300" : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {d.cobertura.inclosos} de {d.cobertura.total} plens
          {pendents.length > 0 ? (
            <>
              <span aria-hidden>·</span> {pendents.length === 1 ? "1 pendent" : `${pendents.length} pendents`}
              <ChevronDown size={12} className={`transition-transform motion-reduce:transition-none ${cobertura ? "rotate-180" : ""}`} aria-hidden />
            </>
          ) : (
            <span> · al dia</span>
          )}
        </button>
        {d.propostaId && (
          <button type="button" onClick={() => onVeuProposta(d.propostaId!)} className="min-h-[30px] text-[12px] font-medium text-brand underline underline-offset-2 hover:text-brand-hover">
            Veure la proposta original
          </button>
        )}
        {d.v1 && <span className="text-[11px] text-amber-800">Versió antiga en format text: actualitza-la per tenir-ne les dades.</span>}
      </div>

      {cobertura && pendents.length > 0 && (
        <ul className="space-y-4 rounded-small bg-background px-10 py-8">
          {pendents.map((p) => (
            <li key={p.pleId} className="flex flex-wrap items-center gap-6 text-[12px] text-text-secondary">
              <PleRef id={p.pleId} />
              <span>{MOTIU_PENDENT_LABEL[p.motiu]}</span>
            </li>
          ))}
        </ul>
      )}

      <p className="flex items-start gap-6 text-[11px] text-text-tertiary leading-relaxed">
        <Info size={12} className="mt-[1px] shrink-0" aria-hidden />
        La valoració l&apos;ha feta una IA i l&apos;ha acceptada una persona; els indicadors marcats «Calculat per Clio» surten directament de les dades i s&apos;actualitzen sols.
        Contrasta-ho al vídeo abans de citar-ho.
      </p>

      <Modal open={guia} onClose={() => setGuia(false)} title="Actualitza la transversal" subtitle="La IA hi afegeix els plens nous i verifica els compromisos pendents. Arribarà a la quarantena." width={600}>
        <McpGuia fase="MULTI" compacte />
      </Modal>
    </header>
  );
}

function History2() {
  return <RotateCcw size={13} className="shrink-0" aria-hidden />;
}
