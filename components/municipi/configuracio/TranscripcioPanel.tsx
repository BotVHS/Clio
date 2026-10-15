"use client";

/**
 * Configuració → Transcripció dels plens: qui transcriu els vídeos.
 *  - Servidor propi: un PC amb GPU (p. ex. RTX 2060) publicat amb un Cloudflare Tunnel. Gratuït.
 *  - RunPod: GPU al núvol, de pagament per segon d'ús.
 *  - Automàtic: el servidor propi si respon; si no, RunPod.
 * Mostra en viu si el servidor propi respon, quina GPU té i quina cua porta.
 */

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, Cloud, Cpu, Loader2, RefreshCw, Server, Sparkles } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { NOM_TRANSCRIPTOR, type ConfiguracioTranscripcioResponse, type PreferenciaTranscriptor } from "@/lib/municipi-plens-transcriptor";

const DESCRIPCIO: Record<PreferenciaTranscriptor, string> = {
  AUTO: "El servidor propi si està configurat i respon; si no, RunPod. Recomanat si tens tots dos.",
  LOCAL: "PC propi amb GPU NVIDIA, accessible per un Cloudflare Tunnel. Sense cost per ple; només transcriu si el PC està engegat.",
  RUNPOD: "GPU al núvol: sempre disponible i ràpid, de pagament per segon d'ús.",
};

const ICONA: Record<PreferenciaTranscriptor, typeof Server> = { AUTO: Sparkles, LOCAL: Server, RUNPOD: Cloud };

export function TranscripcioPanel({ apiBase }: { apiBase: string }) {
  const { toast } = useToast();
  const [dades, setDades] = useState<ConfiguracioTranscripcioResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [desant, setDesant] = useState<PreferenciaTranscriptor | null>(null);
  const [comprovant, setComprovant] = useState(false);

  const carrega = useCallback(async () => {
    setError(null);
    setComprovant(true);
    try {
      const r = await fetch(`${apiBase}/configuracio/transcripcio`, { cache: "no-store" });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Error ${r.status}`);
      setDades(await r.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "No s'ha pogut carregar la configuració");
    } finally {
      setComprovant(false);
    }
  }, [apiBase]);

  useEffect(() => {
    void carrega();
  }, [carrega]);

  const tria = async (preferit: PreferenciaTranscriptor) => {
    if (!dades || preferit === dades.preferit || desant) return;
    setDesant(preferit);
    try {
      const r = await fetch(`${apiBase}/configuracio/transcripcio`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ preferit }) });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error(j?.error ?? `Error ${r.status}`);
      setDades(j);
      toast("Transcriptor desat", "success");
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
        {[0, 1].map((i) => (
          <div key={i} className="h-[72px] rounded-card bg-slate-100 animate-pulse" />
        ))}
      </div>
    );
  }

  const opcions: Array<{ id: PreferenciaTranscriptor; label: string; disponible: boolean; motiu: string | null }> = [
    { id: "AUTO", label: "Automàtic", disponible: true, motiu: null },
    ...dades.opcions,
  ];
  const local = dades.local;

  return (
    <section aria-labelledby="transcripcio-titol" className="space-y-16">
      <div>
        <h2 id="transcripcio-titol" className="flex items-center gap-8 text-[15px] font-semibold text-text-primary">
          <Cpu size={16} className="text-brand" aria-hidden /> Transcripció dels plens
        </h2>
        <p className="mt-4 text-[12px] text-text-secondary max-w-[640px]">
          Quina GPU transcriu els vídeos dels plens (Whisper + identificació de parlants). El canvi s&apos;aplica als plens que
          s&apos;enviïn a partir d&apos;ara; els que ja són a la GPU acaben on eren.
        </p>
      </div>

      <div className={`flex items-start gap-10 rounded-card border p-12 text-[12px] ${dades.efectiu ? "border-border bg-surface" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
        {dades.efectiu ? <Cpu size={15} className="text-brand mt-[1px] shrink-0" aria-hidden /> : <AlertTriangle size={15} className="text-amber-600 mt-[1px] shrink-0" aria-hidden />}
        <p>
          {dades.efectiu ? (
            <>
              El pròxim ple el transcriurà: <strong>{NOM_TRANSCRIPTOR[dades.efectiu]}</strong>
              {dades.efectiu === "LOCAL" && local && !local.viu && (
                <span className="block mt-2 text-amber-800">El servidor propi no respon ara mateix: els plens hi esperaran o fallaran fins que el PC i el túnel tornin a estar engegats.</span>
              )}
            </>
          ) : (
            dades.motiu ?? "Cap transcriptor disponible."
          )}
        </p>
      </div>

      {local && (
        <div className="rounded-card border border-border bg-surface p-12 text-[12px]">
          <div className="flex items-center gap-8">
            <span className={`w-[8px] h-[8px] rounded-full shrink-0 ${local.viu ? "bg-emerald-500" : "bg-red-500"}`} aria-hidden />
            <span className="font-semibold text-text-primary">Servidor propi: {local.viu ? "connectat" : "no respon"}</span>
            <button
              type="button"
              onClick={() => void carrega()}
              disabled={comprovant}
              className="ml-auto inline-flex items-center gap-4 h-[28px] px-8 rounded-small text-[12px] font-medium text-text-secondary hover:text-text-primary hover:bg-background disabled:opacity-60"
            >
              <RefreshCw size={12} className={comprovant ? "animate-spin motion-reduce:animate-none" : ""} aria-hidden /> Comprova
            </button>
          </div>
          {local.viu ? (
            <p className="mt-4 text-text-secondary">
              {local.gpu ? <>GPU: <span className="font-mono">{local.gpu}</span></> : "Sense GPU detectada (anirà per CPU, molt lent)"}
              {" · "}
              {local.enCurs ? "transcrivint un ple" : "lliure"}
              {local.enCua > 0 && ` · ${local.enCua} a la cua`}
            </p>
          ) : (
            local.error && <p className="mt-4 text-red-700 break-words">{local.error}</p>
          )}
        </div>
      )}

      <div role="radiogroup" aria-labelledby="transcripcio-titol" className="grid gap-8 sm:grid-cols-3">
        {opcions.map((o) => {
          const triat = dades.preferit === o.id;
          const Icona = ICONA[o.id];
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
                <Icona size={13} className="text-text-tertiary shrink-0" aria-hidden />
                <span className="text-[13px] font-semibold text-text-primary">{o.id === "AUTO" ? o.label : o.id === "LOCAL" ? "Servidor propi" : "RunPod"}</span>
              </span>
              <span className="mt-4 block text-[12px] text-text-secondary">{DESCRIPCIO[o.id]}</span>
              {!o.disponible && (
                <>
                  <span className="mt-6 inline-block text-[10px] font-semibold px-6 py-[1px] rounded-pill bg-slate-100 text-slate-600 border border-slate-200">No configurat</span>
                  {o.motiu && <span className="mt-4 block text-[11px] text-amber-800">{o.motiu}</span>}
                </>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
