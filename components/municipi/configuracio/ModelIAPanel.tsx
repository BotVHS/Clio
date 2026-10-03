"use client";

/**
 * Configuració → Model d'IA: quin proveïdor fan servir els decrets (anàlisi,
 * creuament amb els plens i cerca IA) i les fitxes dels regidors (anàlisi de
 * personalitat). Només hi surten com a seleccionables els proveïdors que el
 * servidor té configurats (variables d'entorn).
 */

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, BrainCircuit, Check, Cpu, Loader2, Sparkles } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import type { ConfiguracioIaResponse, PreferenciaIA } from "@/lib/runpod-llm";

const AUTO_DESC = "Model propi de RunPod si està configurat; si no, el primer proveïdor general disponible (Anthropic, DeepSeek, Ollama).";

export function ModelIAPanel({ apiBase }: { apiBase: string }) {
  const { toast } = useToast();
  const [dades, setDades] = useState<ConfiguracioIaResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [desant, setDesant] = useState<PreferenciaIA | null>(null);

  const carrega = useCallback(async () => {
    setError(null);
    try {
      const r = await fetch(`${apiBase}/configuracio/ia`, { cache: "no-store" });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Error ${r.status}`);
      setDades(await r.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "No s'ha pogut carregar la configuració");
    }
  }, [apiBase]);

  useEffect(() => {
    void carrega();
  }, [carrega]);

  const tria = async (preferit: PreferenciaIA) => {
    if (!dades || preferit === dades.preferit || desant) return;
    setDesant(preferit);
    try {
      const r = await fetch(`${apiBase}/configuracio/ia`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ preferit }) });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error(j?.error ?? `Error ${r.status}`);
      setDades(j);
      toast("Model d'IA desat", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "No s'ha pogut desar", "error");
    } finally {
      setDesant(null);
    }
  };

  if (error) {
    return (
      <div role="alert" className="rounded-card border border-red-200 bg-red-50 p-14 text-[13px] text-red-800">
        {error}{" "}
        <button type="button" onClick={() => void carrega()} className="font-semibold underline underline-offset-2">
          Torna-ho a provar
        </button>
      </div>
    );
  }
  if (!dades) {
    return (
      <div className="space-y-8" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-[72px] rounded-card bg-slate-100 animate-pulse" />
        ))}
      </div>
    );
  }

  const opcions: Array<{ id: PreferenciaIA; label: string; model: string | null; descripcio: string; disponible: boolean; motiu: string | null }> = [
    { id: "AUTO", label: "Automàtic", model: null, descripcio: AUTO_DESC, disponible: true, motiu: null },
    ...dades.opcions,
  ];

  return (
    <section aria-labelledby="model-ia-titol" className="space-y-12">
      <div>
        <h2 id="model-ia-titol" className="flex items-center gap-8 text-[15px] font-semibold text-text-primary">
          <BrainCircuit size={16} className="text-brand" aria-hidden /> Model d&apos;IA
        </h2>
        <p className="mt-4 text-[12px] text-text-secondary max-w-[640px]">
          El model que fan servir els <strong>decrets</strong> (anàlisi de cada decret, creuament amb els plens i cerca IA) i les <strong>fitxes dels regidors</strong>{" "}
          (anàlisi de personalitat). Els embeddings de la cerca semàntica continuen amb el model habitual de Clio.
        </p>
      </div>

      <div className={`flex items-start gap-10 rounded-card border p-12 text-[12px] ${dades.efectiu ? "border-border bg-surface" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
        {dades.efectiu ? <Cpu size={15} className="text-brand mt-[1px] shrink-0" aria-hidden /> : <AlertTriangle size={15} className="text-amber-600 mt-[1px] shrink-0" aria-hidden />}
        <p>
          {dades.efectiu ? (
            <>
              Ara s&apos;està fent servir: <strong>{opcions.find((o) => o.id === dades.efectiu!.id)?.label}</strong> · <span className="font-mono">{dades.efectiu.model}</span>
              {dades.efectiu.substitut && <span className="block mt-2 text-amber-800">El model triat no està disponible al servidor: s&apos;usa l&apos;automàtic.</span>}
            </>
          ) : (
            "Cap model d'IA disponible: configura RunPod (runpod/decrets-llm/README.md) o un proveïdor general a l'entorn del servidor."
          )}
        </p>
      </div>

      <div role="radiogroup" aria-labelledby="model-ia-titol" className="grid gap-8 sm:grid-cols-2">
        {opcions.map((o) => {
          const triat = dades.preferit === o.id;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={triat}
              disabled={!o.disponible || !!desant}
              onClick={() => void tria(o.id)}
              className={`relative text-left rounded-card border p-12 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                triat ? "border-brand bg-brand-light/40 shadow-card" : o.disponible ? "border-border bg-surface hover:border-slate-300 hover:bg-slate-50" : "border-dashed border-border bg-background opacity-70 cursor-not-allowed"
              }`}
            >
              <span className="flex items-center gap-8">
                <span className={`flex items-center justify-center w-[18px] h-[18px] rounded-full border shrink-0 ${triat ? "border-brand bg-brand text-white" : "border-slate-300 bg-white"}`} aria-hidden>
                  {desant === o.id ? <Loader2 size={11} className="animate-spin" /> : triat ? <Check size={11} /> : null}
                </span>
                <span className="text-[13px] font-semibold text-text-primary">{o.label}</span>
                {o.id === "AUTO" && <Sparkles size={12} className="text-text-tertiary" aria-hidden />}
                {!o.disponible && <span className="ml-auto text-[10px] font-semibold px-6 py-[1px] rounded-pill bg-slate-100 text-slate-600 border border-slate-200">No configurat</span>}
              </span>
              {o.model && <span className="mt-4 block font-mono text-[11px] text-text-secondary truncate">{o.model}</span>}
              <span className="mt-4 block text-[12px] text-text-secondary">{o.descripcio}</span>
              {!o.disponible && o.motiu && <span className="mt-4 block text-[11px] text-amber-800">{o.motiu}</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
}
