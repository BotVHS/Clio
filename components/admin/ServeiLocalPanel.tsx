"use client";

/**
 * Admin → Sistema → Servidor local de GPU (servei-local/): estat en viu del PC
 * (GPU, cua de transcripcions, models d'Ollama) i les tries globals:
 *  - qui transcriu els plens, les reunions i el Parlament (RunPod o el servidor local);
 *  - quin model fa la correcció de transcripcions del Parlament.
 * L'LLM local es tria per a cada ús a Configuració → Model d'IA de cada espai.
 */

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, Cpu, Loader2, RefreshCw, Server, Sparkles } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import type { ProveidorTranscripcio, ServeiLocalResponse } from "@/lib/servei-local";

const OPCIONS_TRANSCRIPCIO: Array<{ id: ProveidorTranscripcio; label: string; descripcio: string }> = [
  { id: "AUTO", label: "Automàtic", descripcio: "RunPod si està configurat; si no, el servidor local." },
  { id: "RUNPOD", label: "RunPod", descripcio: "GPU al núvol de 24 GB: ràpid i en paral·lel, però de pagament per ús." },
  { id: "LOCAL", label: "Servidor local", descripcio: "La GPU pròpia: sense cost per ús i l'àudio no surt de casa. Una transcripció alhora." },
];

const LABEL_REVISIO: Record<string, { label: string; descripcio: string }> = {
  RUNPOD: { label: "Model propi (RunPod)", descripcio: "L'endpoint dels decrets." },
  RUNPOD_QUALITAT: { label: "Model propi d'alta qualitat (RunPod)", descripcio: "L'endpoint de les fitxes dels regidors." },
  LOCAL: { label: "Servidor local", descripcio: "Qwen al PC propi: sense cost, més lent." },
};

function durada(desDeMs: number): string {
  const min = Math.max(0, Math.round((Date.now() - desDeMs) / 60_000));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

function Opcio({ triat, disponible, desant, label, descripcio, motiu, onClick }: { triat: boolean; disponible: boolean; desant: boolean; label: string; descripcio: string; motiu?: string | null; onClick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={triat}
      disabled={!disponible || desant}
      onClick={onClick}
      className={`text-left rounded-card border p-12 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
        triat ? "border-brand bg-brand-light/40 shadow-card" : disponible ? "border-border bg-surface hover:border-slate-300 hover:bg-slate-50" : "border-dashed border-border bg-background opacity-70 cursor-not-allowed"
      }`}
    >
      <span className="flex items-center gap-8">
        <span className={`flex items-center justify-center w-[18px] h-[18px] rounded-full border shrink-0 ${triat ? "border-brand bg-brand text-white" : "border-slate-300 bg-white"}`} aria-hidden>
          {desant ? <Loader2 size={11} className="animate-spin" /> : triat ? <Check size={11} /> : null}
        </span>
        <span className="text-[13px] font-semibold text-text-primary">{label}</span>
        {!disponible && <span className="ml-auto text-[10px] font-semibold px-6 py-[1px] rounded-pill bg-slate-100 text-slate-600 border border-slate-200">No configurat</span>}
      </span>
      <span className="mt-4 block text-[12px] text-text-secondary">{descripcio}</span>
      {!disponible && motiu && <span className="mt-4 block text-[11px] text-amber-800">{motiu}</span>}
    </button>
  );
}

export function ServeiLocalPanel() {
  const { success: toastSuccess, error: toastError } = useToast();
  const [dades, setDades] = useState<ServeiLocalResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [carregant, setCarregant] = useState(false);
  const [desant, setDesant] = useState<string | null>(null);

  const carrega = useCallback(async () => {
    setCarregant(true);
    try {
      const r = await fetch("/api/admin/servei-local", { cache: "no-store" });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error(j?.error ?? `Error ${r.status}`);
      setDades(j);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No s'ha pogut carregar l'estat del servidor local");
    } finally {
      setCarregant(false);
    }
  }, []);

  useEffect(() => {
    void carrega();
    const t = setInterval(() => void carrega(), 15_000);
    return () => clearInterval(t);
  }, [carrega]);

  const desa = async (camp: "transcripcio" | "revisio", valor: string) => {
    if (desant) return;
    setDesant(`${camp}:${valor}`);
    try {
      const r = await fetch("/api/admin/servei-local", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ [camp]: valor }) });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error(j?.error ?? `Error ${r.status}`);
      setDades(j);
      toastSuccess(camp === "transcripcio" ? "Transcripcions: configuració desada" : "Correcció de transcripcions: model desat");
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut desar");
    } finally {
      setDesant(null);
    }
  };

  const estat = dades?.estat;
  const viu = estat?.ok ? estat.estat : null;

  return (
    <section aria-labelledby="servei-local-titol">
      <div className="flex items-center justify-between gap-12 mb-4">
        <p id="servei-local-titol" className="text-section-label uppercase text-text-tertiary">SERVIDOR LOCAL DE GPU</p>
        <Button size="sm" variant="ghost" onClick={() => void carrega()} loading={carregant} aria-label="Actualitza l'estat del servidor local">
          <RefreshCw size={13} />
        </Button>
      </div>
      <p className="text-[13px] text-text-secondary mb-12 max-w-[720px]">
        PC propi amb GPU que transcriu (Whisper large-v3 i separació de parlants) i serveix un model de llenguatge amb Ollama, amb el mateix
        funcionament que RunPod. L&apos;LLM local es tria per a cada ús a <strong>Configuració → Model d&apos;IA</strong> de cada espai.
      </p>

      {error && (
        <div role="alert" className="rounded-card border border-red-200 bg-red-50 p-12 text-[13px] text-red-800 mb-12">
          {error}
        </div>
      )}

      {!dades && !error && <div className="h-[120px] rounded-card bg-slate-100 animate-pulse" aria-busy="true" />}

      {dades && (
        <div className="space-y-16">
          {/* Connexió i estat */}
          <Card>
            {!dades.configurat ? (
              <div className="flex items-start gap-10 text-[13px]">
                <AlertTriangle size={15} className="text-amber-600 mt-[2px] shrink-0" aria-hidden />
                <div>
                  <p className="font-medium text-text-primary">No configurat</p>
                  <p className="text-text-secondary mt-2">{dades.motiu}</p>
                  <p className="text-text-tertiary mt-4 text-[12px]">
                    Instal·lació del servei: <span className="font-mono">servei-local/README.md</span>. A l&apos;entorn de Clio:{" "}
                    <span className="font-mono">SERVEI_LOCAL_URL</span> i <span className="font-mono">SERVEI_LOCAL_API_KEY</span>.
                  </p>
                </div>
              </div>
            ) : !viu ? (
              <div className="flex items-start gap-10 text-[13px]">
                <AlertTriangle size={15} className="text-red-500 mt-[2px] shrink-0" aria-hidden />
                <div>
                  <p className="font-medium text-text-primary">
                    Fora de línia · <span className="font-mono text-[12px] text-text-secondary">{dades.url}</span>
                  </p>
                  <p className="text-text-secondary mt-2">{estat && !estat.ok ? estat.error : "Sense resposta"}</p>
                </div>
              </div>
            ) : (
              <div className="space-y-12">
                <div className="flex items-center gap-10 flex-wrap text-[13px]">
                  <span className="inline-flex items-center gap-6 font-medium text-green-700">
                    <span className="w-[8px] h-[8px] rounded-full bg-green-500" aria-hidden /> En línia
                  </span>
                  <span className="font-mono text-[12px] text-text-secondary">{dades.url}</span>
                  {estat?.ok && <span className="text-[12px] text-text-tertiary">{estat.latenciaMs} ms · v{viu.versio}</span>}
                </div>

                <div className="grid gap-12 sm:grid-cols-3 text-[12px]">
                  <div>
                    <p className="text-text-tertiary flex items-center gap-4"><Cpu size={12} aria-hidden /> GPU</p>
                    {viu.gpu ? (
                      <>
                        <p className="font-medium text-text-primary mt-2">{viu.gpu.nom}</p>
                        <div className="mt-6 h-[6px] bg-border rounded-full overflow-hidden" role="meter" aria-valuemin={0} aria-valuemax={viu.gpu.memoriaTotalMb} aria-valuenow={viu.gpu.memoriaUsadaMb} aria-label="Memòria de la GPU">
                          <div className="h-full bg-brand" style={{ width: `${Math.min(100, (viu.gpu.memoriaUsadaMb / viu.gpu.memoriaTotalMb) * 100)}%` }} />
                        </div>
                        <p className="text-text-secondary mt-4">
                          {(viu.gpu.memoriaUsadaMb / 1024).toFixed(1)} / {(viu.gpu.memoriaTotalMb / 1024).toFixed(1)} GB · {viu.gpu.usPercent}% d&apos;ús
                        </p>
                      </>
                    ) : (
                      <p className="text-text-secondary mt-2">No disponible</p>
                    )}
                  </div>

                  <div>
                    <p className="text-text-tertiary">Transcripcions</p>
                    {viu.transcripcio.enCurs ? (
                      <>
                        <p className="font-medium text-text-primary mt-2 truncate">{viu.transcripcio.enCurs.fase ?? "Transcrivint"}</p>
                        <div className="mt-6 h-[6px] bg-border rounded-full overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={viu.transcripcio.enCurs.progres ?? 0} aria-label="Progrés de la transcripció en curs">
                          <div className="h-full bg-blue-500" style={{ width: `${viu.transcripcio.enCurs.progres ?? 0}%` }} />
                        </div>
                        <p className="text-text-secondary mt-4">
                          {viu.transcripcio.enCurs.progres ?? 0}%{viu.transcripcio.enCurs.iniciMs ? ` · fa ${durada(viu.transcripcio.enCurs.iniciMs)}` : ""}
                          {viu.transcripcio.cua > 0 && ` · ${viu.transcripcio.cua} a la cua`}
                        </p>
                      </>
                    ) : (
                      <p className="font-medium text-text-primary mt-2">{viu.transcripcio.cua > 0 ? `${viu.transcripcio.cua} a la cua` : "Lliure"}</p>
                    )}
                    <p className="text-text-tertiary mt-4">
                      {viu.transcripcio.completades} completades{viu.transcripcio.fallides > 0 && <span className="text-red-500"> · {viu.transcripcio.fallides} fallides</span>}
                    </p>
                    {!viu.transcripcio.diaritzacio && <p className="text-amber-800 mt-4">Sense separació de parlants: falta HF_TOKEN al servei</p>}
                  </div>

                  <div>
                    <p className="text-text-tertiary">Model de llenguatge</p>
                    <p className="font-mono font-medium text-text-primary mt-2 truncate">{viu.llm.model}</p>
                    <p className="text-text-secondary mt-4">
                      Context {Math.round(viu.llm.context / 1024)}K
                      {viu.llm.enCurs > 0 && ` · ${viu.llm.enCurs} en curs`}
                      {viu.ollama.carregats.length > 0 && ` · carregat (${viu.ollama.carregats.some((m) => m.nom === viu.llm.model && m.gpu) ? "GPU" : "CPU"})`}
                    </p>
                    {!viu.ollama.ok && <p className="text-red-500 mt-4">Ollama no respon al PC</p>}
                    {viu.ollama.ok && !viu.llm.modelInstallat && <p className="text-amber-800 mt-4">El model no està instal·lat a Ollama</p>}
                    {viu.gpuReservadaPerTranscripcio && <p className="text-text-tertiary mt-4">GPU ocupada transcrivint: l&apos;LLM va amb CPU</p>}
                  </div>
                </div>
              </div>
            )}
          </Card>

          {/* Qui transcriu */}
          <div>
            <p className="text-[13px] font-semibold text-text-primary flex items-center gap-6" id="servei-local-transcripcio">
              <Server size={14} className="text-text-tertiary" aria-hidden /> Transcripcions de plens, reunions i Parlament
            </p>
            <p className="mt-2 text-[12px] text-text-secondary">
              Ara transcriu:{" "}
              <strong>{dades.transcripcio.efectiu === "LOCAL" ? "el servidor local" : dades.transcripcio.efectiu === "RUNPOD" ? "RunPod" : "ningú (cap configurat)"}</strong>. Les
              feines ja enviades acaben on van començar.
            </p>
            <div role="radiogroup" aria-labelledby="servei-local-transcripcio" className="mt-8 grid gap-8 sm:grid-cols-3">
              {OPCIONS_TRANSCRIPCIO.map((o) => (
                <Opcio
                  key={o.id}
                  triat={dades.transcripcio.preferit === o.id}
                  disponible={o.id === "AUTO" || (o.id === "RUNPOD" ? dades.transcripcio.runpodDisponible : dades.transcripcio.localDisponible)}
                  desant={desant === `transcripcio:${o.id}`}
                  label={o.label}
                  descripcio={o.descripcio}
                  motiu={o.id === "LOCAL" ? dades.motiu : o.id === "RUNPOD" ? "Falten RUNPOD_API_KEY i RUNPOD_PLENS_ENDPOINT_ID" : null}
                  onClick={() => dades.transcripcio.preferit !== o.id && void desa("transcripcio", o.id)}
                />
              ))}
            </div>
          </div>

          {/* Correcció de transcripcions */}
          <div>
            <p className="text-[13px] font-semibold text-text-primary flex items-center gap-6" id="servei-local-revisio">
              <Sparkles size={14} className="text-text-tertiary" aria-hidden /> Correcció de transcripcions amb IA (Parlament)
            </p>
            <p className="mt-2 text-[12px] text-text-secondary">Model que corregeix el text i identifica els parlants de les transcripcions pròpies.</p>
            <div role="radiogroup" aria-labelledby="servei-local-revisio" className="mt-8 grid gap-8 sm:grid-cols-3">
              {(["RUNPOD", "RUNPOD_QUALITAT", "LOCAL"] as const).map((id) => (
                <Opcio
                  key={id}
                  triat={dades.revisio.preferit === id}
                  disponible={dades.revisio.disponibles.includes(id)}
                  desant={desant === `revisio:${id}`}
                  label={LABEL_REVISIO[id].label}
                  descripcio={LABEL_REVISIO[id].descripcio}
                  motiu={id === "LOCAL" ? dades.motiu : "Endpoint de RunPod no configurat"}
                  onClick={() => dades.revisio.preferit !== id && void desa("revisio", id)}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
