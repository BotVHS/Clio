"use client";

/**
 * Configuració de l'espai: model d'IA per als decrets (catàleg de models
 * gratuïts al núvol, lib/ia-models.ts). Es mostra a /municipi/{slug}/configuracio.
 */

import { useEffect, useState } from "react";
import { AlertTriangle, BrainCircuit, CheckCircle2, ExternalLink, KeyRound, PlugZap, ShieldAlert, XCircle } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { ActionButton, Field, HeroCard, controlCls } from "@/components/municipi/tauler/ui";

interface Opcio {
  id: string;
  label: string;
  proveidor: string;
  descripcio: string;
  model: string;
  limits: string;
  context: string;
  urlClau: string;
  envKey: string;
  avisDades: string | null;
  disponible: boolean;
}

interface Config {
  iaModel: string;
  iaAnalista: boolean;
  efectiu: { id: string; label: string } | null;
  opcions: Opcio[];
}

const DEFECTE = "defecte";

async function jsonOrThrow<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || fallback);
  return data as T;
}

export function ConfiguracioIA({ apiBase }: { apiBase: string }) {
  const { success: toastSuccess, error: toastError } = useToast();
  const [config, setConfig] = useState<Config | null>(null);
  const [triat, setTriat] = useState(DEFECTE);
  const [analista, setAnalista] = useState(false);
  const [desant, setDesant] = useState(false);
  const [provant, setProvant] = useState(false);
  const [prova, setProva] = useState<{ ok: boolean; ms: number; error?: string } | null>(null);

  useEffect(() => {
    fetch(`${apiBase}/configuracio`)
      .then((r) => jsonOrThrow<Config>(r, "No s'ha pogut carregar la configuració"))
      .then((c) => {
        setConfig(c);
        setTriat(c.iaModel);
        setAnalista(c.iaAnalista);
      })
      .catch((e) => toastError(e instanceof Error ? e.message : "Error"));
  }, [apiBase]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!config) {
    return <div className="max-w-3xl h-[320px] rounded-card bg-surface border border-border animate-pulse" />;
  }

  const opcio = config.opcions.find((o) => o.id === triat) ?? null;
  const canvis = triat !== config.iaModel || analista !== config.iaAnalista;

  async function desa() {
    setDesant(true);
    try {
      const c = await jsonOrThrow<Config>(
        await fetch(`${apiBase}/configuracio`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ iaModel: triat, iaAnalista: analista }),
        }),
        "No s'ha pogut desar"
      );
      setConfig(c);
      toastSuccess(c.efectiu ? `Els decrets es processaran amb ${c.efectiu.label}` : "Es farà servir el model per defecte de Clio");
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut desar");
    } finally {
      setDesant(false);
    }
  }

  async function provar() {
    if (!opcio) return;
    setProvant(true);
    setProva(null);
    try {
      const r = await jsonOrThrow<{ ok: boolean; ms: number; error?: string }>(
        await fetch(`${apiBase}/configuracio/provar`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ iaModel: opcio.id }),
        }),
        "No s'ha pogut provar"
      );
      setProva(r);
    } catch (e) {
      setProva({ ok: false, ms: 0, error: e instanceof Error ? e.message : "Error" });
    } finally {
      setProvant(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-16">
      <HeroCard
        titleAs="h2"
        icon={<BrainCircuit size={20} />}
        eyebrow="Configuració"
        title="Intel·ligència artificial dels decrets"
        subtitle="Tria el model al núvol amb què s'extreu l'estructura dels decrets. Tots els de la llista tenen nivell gratuït."
      />

      <section className="rounded-card border border-border bg-surface shadow-card p-20 space-y-16">
        <Field label="Model per als decrets">
          <select
            className={controlCls}
            value={triat}
            onChange={(e) => {
              setTriat(e.target.value);
              setProva(null);
            }}
          >
            <option value={DEFECTE}>Per defecte de Clio (el proveïdor configurat al servidor)</option>
            <optgroup label="Models gratuïts al núvol (de més a menys potent)">
              {config.opcions.map((o, i) => (
                <option key={o.id} value={o.id} disabled={!o.disponible}>
                  {o.label}
                  {i === 0 ? " — recomanat" : ""}
                  {o.disponible ? "" : " — cal configurar la clau"}
                </option>
              ))}
            </optgroup>
          </select>
        </Field>

        {opcio ? (
          <div className="rounded-card border border-border bg-background/60 p-14 space-y-10">
            <div className="flex flex-wrap items-center gap-6">
              <span className="text-[14px] font-bold text-text-primary">{opcio.label}</span>
              <span className="text-[10px] font-bold uppercase tracking-wide px-6 py-[2px] rounded-pill bg-emerald-50 text-emerald-700">Gratuït</span>
              {config.opcions[0]?.id === opcio.id && (
                <span className="text-[10px] font-bold uppercase tracking-wide px-6 py-[2px] rounded-pill bg-brand-light text-brand">Recomanat</span>
              )}
              <span
                className={`ml-auto inline-flex items-center gap-4 text-[11px] font-semibold ${opcio.disponible ? "text-emerald-700" : "text-amber-700"}`}
              >
                {opcio.disponible ? <CheckCircle2 size={13} /> : <KeyRound size={13} />}
                {opcio.disponible ? "Clau configurada" : `Falta ${opcio.envKey}`}
              </span>
            </div>
            <p className="text-[13px] text-text-secondary leading-relaxed">{opcio.descripcio}</p>
            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-10 text-[12px]">
              <div>
                <dt className="text-text-tertiary">Model</dt>
                <dd className="font-mono text-text-primary break-all">{opcio.model}</dd>
              </div>
              <div>
                <dt className="text-text-tertiary">Context</dt>
                <dd className="text-text-primary">{opcio.context}</dd>
              </div>
              <div className="sm:col-span-3">
                <dt className="text-text-tertiary">Límits gratuïts</dt>
                <dd className="text-text-primary">{opcio.limits}</dd>
              </div>
            </dl>
            {opcio.avisDades && (
              <p className="flex items-start gap-6 text-[12px] text-amber-800 bg-amber-50 border border-amber-100 rounded-small px-10 py-8">
                <ShieldAlert size={14} className="shrink-0 mt-[1px]" />
                {opcio.avisDades}
              </p>
            )}
            {!opcio.disponible && (
              <p className="text-[12px] text-text-secondary">
                Un administrador del servidor ha de definir la variable <code className="font-mono text-[11px] bg-surface border border-border rounded px-4">{opcio.envKey}</code>.{" "}
                <a href={opcio.urlClau} target="_blank" rel="noreferrer" className="inline-flex items-center gap-3 text-brand hover:underline">
                  Obtenir una clau gratuïta <ExternalLink size={11} />
                </a>
              </p>
            )}
            {opcio.disponible && (
              <div className="flex flex-wrap items-center gap-10">
                <ActionButton variant="secondary" size="sm" loading={provant} onClick={provar}>
                  {!provant && <PlugZap size={13} />} Provar la connexió
                </ActionButton>
                {prova && (
                  <span className={`inline-flex items-center gap-4 text-[12px] ${prova.ok ? "text-emerald-700" : "text-rose-700"}`} role="status">
                    {prova.ok ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                    {prova.ok ? `Funciona (${(prova.ms / 1000).toFixed(1)} s)` : prova.error}
                  </span>
                )}
              </div>
            )}
          </div>
        ) : (
          <p className="text-[12px] text-text-secondary">
            Es fa servir el proveïdor per defecte del servidor de Clio (Anthropic, DeepSeek o Ollama, segons la configuració).
          </p>
        )}

        <label className={`flex items-start gap-10 rounded-card border p-12 ${analista ? "border-amber-200 bg-amber-50/60" : "border-border"} ${triat === DEFECTE ? "opacity-50" : ""}`}>
          <input
            type="checkbox"
            className="mt-2 w-[16px] h-[16px] accent-brand"
            checked={analista}
            disabled={triat === DEFECTE}
            onChange={(e) => setAnalista(e.target.checked)}
          />
          <span>
            <span className="block text-[13px] font-semibold text-text-primary">Usar-lo també per a l&apos;Analista del partit</span>
            <span className="flex items-start gap-4 text-[12px] text-text-secondary mt-2">
              <AlertTriangle size={12} className="shrink-0 mt-[2px] text-amber-600" />
              L&apos;Analista envia al model fragments del corpus intern de Clio (intervencions i propostes). Amb un nivell gratuït
              que pugui usar les dades per entrenar, deixa-ho desactivat.
            </span>
          </span>
        </label>

        <div className="flex items-center justify-between gap-12 pt-4 border-t border-border">
          <p className="text-[12px] text-text-tertiary">
            Ara mateix: <span className="font-semibold text-text-secondary">{config.efectiu ? config.efectiu.label : "per defecte de Clio"}</span>
            {config.iaModel !== DEFECTE && !config.efectiu && " (el model triat no té clau: es fa servir el per defecte)"}
          </p>
          <ActionButton loading={desant} disabled={!canvis} onClick={desa}>
            Desar
          </ActionButton>
        </div>
      </section>

      <p className="text-[11px] text-text-tertiary">
        Si el model triat falla o se n&apos;esgota el límit gratuït, el processament continua automàticament amb el proveïdor per defecte.
      </p>
    </div>
  );
}
