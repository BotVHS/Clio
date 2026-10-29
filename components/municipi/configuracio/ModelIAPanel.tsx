"use client";

/**
 * Configuració → Model d'IA, per a cada ús:
 *  - Decrets (anàlisi, creuament amb els plens i cerca IA): milers de crides, barat.
 *  - Fitxes dels regidors (anàlisi de personalitat): poques crides, qualitat.
 *  - Preparació del ple (informe i xat del preparador): raonament i redacció.
 *  - Reunions (anàlisi prèvia i conclusions): contingut sensible, primer el model propi.
 * Només hi surten com a seleccionables els proveïdors que el servidor té configurats.
 */

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, BrainCircuit, Check, ClipboardList, Cpu, Loader2, MessagesSquare, ScrollText, Sparkles, UserRound } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import type { ConfiguracioIaResponse, PreferenciaIA, UsIA } from "@/lib/runpod-llm";

const USOS: Array<{ us: UsIA; titol: string; icon: typeof ScrollText; descripcio: string; auto: string }> = [
  {
    us: "DECRETS",
    titol: "Decrets",
    icon: ScrollText,
    descripcio: "Anàlisi de cada decret, creuament amb els plens i cerca IA. Són milers de crides: convé el model més barat.",
    auto: "Model propi de RunPod si està configurat; si no, el primer proveïdor general disponible.",
  },
  {
    us: "PERFILS",
    titol: "Fitxes dels regidors",
    icon: UserRound,
    descripcio: "Anàlisi de personalitat amb tota l'activitat als plens i els documents adjunts. Són poques crides i molt llargues: convé el model de més qualitat.",
    auto: "Model propi d'alta qualitat de RunPod si està configurat; si no, Anthropic, i si no, el model propi dels decrets.",
  },
  {
    us: "PREPARACIO",
    titol: "Preparació del ple",
    icon: ClipboardList,
    descripcio: "Informe estratègic del preparador del ple (vots, fiscalització, preguntes, argumentari) i el xat del projecte. Poques crides amb molt de context: convé el model que millor raoni i redacti.",
    auto: "Anthropic si està configurat; si no, el model propi d'alta qualitat de RunPod, i si no, el primer disponible.",
  },
  {
    us: "REUNIONS",
    titol: "Reunions",
    icon: MessagesSquare,
    descripcio: "Anàlisi prèvia i conclusions de les reunions del grup (amb la transcripció i el que han dit abans els interlocutors). Contingut sensible: convé el model propi.",
    auto: "Model propi d'alta qualitat de RunPod si està configurat; si no, el model propi dels decrets, i si no, el primer proveïdor general.",
  },
];

export function ModelIAPanel({ apiBase }: { apiBase: string }) {
  const { toast } = useToast();
  const [dades, setDades] = useState<ConfiguracioIaResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [desant, setDesant] = useState<string | null>(null);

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

  const tria = async (us: UsIA, preferit: PreferenciaIA) => {
    if (!dades || preferit === dades.usos[us].preferit || desant) return;
    setDesant(`${us}:${preferit}`);
    try {
      const r = await fetch(`${apiBase}/configuracio/ia`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ us, preferit }) });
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

  const labelDe = (id: string) => dades.opcions.find((o) => o.id === id)?.label ?? id;

  return (
    <section aria-labelledby="model-ia-titol" className="space-y-20">
      <div>
        <h2 id="model-ia-titol" className="flex items-center gap-8 text-[15px] font-semibold text-text-primary">
          <BrainCircuit size={16} className="text-brand" aria-hidden /> Model d&apos;IA
        </h2>
        <p className="mt-4 text-[12px] text-text-secondary max-w-[640px]">
          Tria un model per a cada ús. Els embeddings de la cerca semàntica continuen amb el model habitual de Clio.
        </p>
      </div>

      {USOS.map(({ us, titol, icon: Icon, descripcio, auto }) => {
        const u = dades.usos[us];
        const opcions: Array<{ id: PreferenciaIA; label: string; model: string | null; descripcio: string; disponible: boolean; motiu: string | null }> = [
          { id: "AUTO", label: "Automàtic", model: null, descripcio: auto, disponible: true, motiu: null },
          ...dades.opcions,
        ];
        const idTitol = `model-ia-${us.toLowerCase()}`;
        return (
          <div key={us} className="space-y-10">
            <div>
              <h3 id={idTitol} className="flex items-center gap-6 text-[13px] font-semibold text-text-primary">
                <Icon size={14} className="text-text-tertiary" aria-hidden /> {titol}
              </h3>
              <p className="mt-2 text-[12px] text-text-secondary max-w-[640px]">{descripcio}</p>
            </div>

            <div className={`flex items-start gap-10 rounded-card border p-12 text-[12px] ${u.efectiu ? "border-border bg-surface" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
              {u.efectiu ? <Cpu size={15} className="text-brand mt-[1px] shrink-0" aria-hidden /> : <AlertTriangle size={15} className="text-amber-600 mt-[1px] shrink-0" aria-hidden />}
              <p>
                {u.efectiu ? (
                  <>
                    Ara s&apos;està fent servir: <strong>{labelDe(u.efectiu.id)}</strong> · <span className="font-mono">{u.efectiu.model}</span>
                    {u.efectiu.substitut && <span className="block mt-2 text-amber-800">El model triat no està disponible al servidor: s&apos;usa l&apos;automàtic.</span>}
                  </>
                ) : (
                  "Cap model d'IA disponible: configura RunPod (runpod/decrets-llm/README.md) o un proveïdor general a l'entorn del servidor."
                )}
              </p>
            </div>

            <div role="radiogroup" aria-labelledby={idTitol} className="grid gap-8 sm:grid-cols-2">
              {opcions.map((o) => {
                const triat = u.preferit === o.id;
                const clau = `${us}:${o.id}`;
                return (
                  <button
                    key={o.id}
                    type="button"
                    role="radio"
                    aria-checked={triat}
                    disabled={!o.disponible || !!desant}
                    onClick={() => void tria(us, o.id)}
                    className={`relative text-left rounded-card border p-12 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                      triat ? "border-brand bg-brand-light/40 shadow-card" : o.disponible ? "border-border bg-surface hover:border-slate-300 hover:bg-slate-50" : "border-dashed border-border bg-background opacity-70 cursor-not-allowed"
                    }`}
                  >
                    <span className="flex items-center gap-8">
                      <span className={`flex items-center justify-center w-[18px] h-[18px] rounded-full border shrink-0 ${triat ? "border-brand bg-brand text-white" : "border-slate-300 bg-white"}`} aria-hidden>
                        {desant === clau ? <Loader2 size={11} className="animate-spin" /> : triat ? <Check size={11} /> : null}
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
          </div>
        );
      })}
    </section>
  );
}
