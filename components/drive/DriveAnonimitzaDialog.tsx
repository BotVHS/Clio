"use client";

/**
 * Diàleg d'anonimització (RGPD) en dos passos:
 *  1. Es carrega la proposta (GET .../anonimitza/proposta) i l'usuari revisa
 *     cada element: ocultar o mantenir. Opcionalment es poden afegir noms de
 *     persones detectats per la IA LOCAL (Ollama; mai un servei extern).
 *  2. Es crea la còpia "<nom> (anonimitzat).ext" (POST .../anonimitza).
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { EyeOff, Loader2, ShieldAlert, Sparkles } from "lucide-react";
import { DriveSheet, btn } from "./preview/ui";
import { PII_ETIQUETES, type PiiTipus } from "@/lib/pii-detector";

interface PropostaItem {
  tipus: PiiTipus;
  valor: string;
  count: number;
  accioSuggerida: "ocultar" | "mantenir";
}

interface Proposta {
  format: "docx" | "text" | "pdf";
  nomResultat: string;
  items: PropostaItem[];
  llm: "ok" | "desactivat" | "no-local" | "error";
  truncat: boolean;
}

const LLM_MSG: Record<Proposta["llm"], string | null> = {
  ok: null,
  desactivat: null,
  "no-local": "La IA configurada no és local: per protecció de dades no s'hi envia el document.",
  error: "La IA local no ha respost; només es mostren les deteccions automàtiques.",
};

const key = (i: { tipus: string; valor: string }) => `${i.tipus}\u0000${i.valor}`;

export function DriveAnonimitzaDialog({ nodeId, nodeName, onClose }: { nodeId: string; nodeName: string; onClose: () => void }) {
  const [proposta, setProposta] = useState<Proposta | null>(null);
  const [accions, setAccions] = useState<Record<string, "ocultar" | "mantenir">>({});
  const [loading, setLoading] = useState(true);
  const [llm, setLlm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<{ nom: string; substitucions: number } | null>(null);

  const load = useCallback(async (withLlm: boolean, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/anonimitza/proposta${withLlm ? "?llm=1" : ""}`, { signal });
      const data = await res.json().catch(() => null);
      if (!res.ok) { setError(data?.error ?? "No s'ha pogut analitzar el document"); return; }
      const p = data as Proposta;
      setProposta(p);
      // Es conserven les decisions ja preses; els elements nous prenen la suggerida
      setAccions((prev) => Object.fromEntries(p.items.map((i) => [key(i), prev[key(i)] ?? i.accioSuggerida])));
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") setError("Error de connexió");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [nodeId]);

  useEffect(() => {
    const ctrl = new AbortController();
    load(false, ctrl.signal);
    return () => ctrl.abort();
  }, [load]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape" && !saving) { e.stopImmediatePropagation(); onClose(); } };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [onClose, saving]);

  const grups = useMemo(() => {
    const m = new Map<PiiTipus, PropostaItem[]>();
    for (const i of proposta?.items ?? []) m.set(i.tipus, [...(m.get(i.tipus) ?? []), i]);
    return Array.from(m.entries());
  }, [proposta]);

  const nOcultar = Object.values(accions).filter((a) => a === "ocultar").length;

  function setGrup(tipus: PiiTipus, accio: "ocultar" | "mantenir") {
    setAccions((prev) => {
      const next = { ...prev };
      for (const i of proposta?.items ?? []) if (i.tipus === tipus) next[key(i)] = accio;
      return next;
    });
  }

  async function crear() {
    if (!proposta) return;
    setSaving(true);
    setError(null);
    try {
      const revisio = proposta.items.map((i) => ({ tipus: i.tipus, valor: i.valor, accio: accions[key(i)] ?? i.accioSuggerida }));
      const res = await fetch(`/api/drive/nodes/${nodeId}/anonimitza`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revisio }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) { setError(data?.error ?? "No s'ha pogut crear la còpia"); return; }
      setDone({ nom: data.nom, substitucions: data.substitucions });
      window.dispatchEvent(new Event("drive:nodes-changed"));
      window.dispatchEvent(new Event("drive:quota-changed"));
    } catch {
      setError("Error de connexió");
    } finally {
      setSaving(false);
    }
  }

  const footer = done ? (
    <div className="flex justify-end"><button type="button" className={btn.primary} onClick={onClose}>Tancar</button></div>
  ) : (
    <div className="flex items-center justify-between gap-12">
      <span className="text-[12px] text-text-secondary">{nOcultar} element{nOcultar === 1 ? "" : "s"} a ocultar</span>
      <div className="flex gap-8">
        <button type="button" className={btn.ghost} onClick={onClose} disabled={saving}>Cancel·lar</button>
        <button type="button" className={btn.primary} onClick={crear} disabled={saving || loading || nOcultar === 0}>
          {saving ? <Loader2 size={14} className="animate-spin" /> : <EyeOff size={14} />}
          Crear còpia anonimitzada
        </button>
      </div>
    </div>
  );

  return (
    <DriveSheet
      onClose={onClose}
      locked={saving}
      title="Anonimitzar document"
      subtitle={nodeName}
      icon={<ShieldAlert size={17} />}
      widthClass="sm:max-w-[620px]"
      bodyClassName="px-16 sm:px-20 py-14"
      footer={footer}
    >
      {done ? (
        <div className="space-y-10">
          <p className="text-[13px] text-text-primary">
            S&apos;ha creat <strong>{done.nom}</strong> al costat de l&apos;original ({done.substitucions} substitucions).
          </p>
          <p className="text-[12px] text-amber-800 bg-amber-50 border border-amber-200 rounded-small px-12 py-8">
            Revisió humana obligatòria: la detecció automàtica pot deixar-se dades. Revisa la còpia abans de difondre-la.
          </p>
        </div>
      ) : (
        <div className="space-y-14">
          <p className="text-[12px] text-text-secondary leading-relaxed">
            Revisa què s&apos;ha d&apos;ocultar. L&apos;original no es modifica: es crearà{" "}
            <strong className="text-text-primary">{proposta?.nomResultat ?? "una còpia"}</strong>.
            {proposta?.format === "pdf" && " Els PDF es regeneren en un format simplificat (només text)."}
          </p>

          <label className="flex items-center gap-8 text-[12px] text-text-secondary">
            <input
              type="checkbox"
              checked={llm}
              disabled={loading}
              onChange={(e) => { setLlm(e.target.checked); if (e.target.checked) load(true); }}
            />
            <Sparkles size={12} /> Detectar també noms de persones amb la IA local
          </label>
          {proposta && LLM_MSG[proposta.llm] && <p className="text-[11px] text-amber-700">{LLM_MSG[proposta.llm]}</p>}

          {error && <p role="alert" className="text-[12px] text-red-700 bg-red-50 border border-red-200 rounded-small px-12 py-8">{error}</p>}

          {loading ? (
            <div className="flex items-center gap-8 text-[12px] text-text-secondary py-20"><Loader2 size={14} className="animate-spin" /> Analitzant el document…</div>
          ) : proposta && proposta.items.length === 0 ? (
            <p className="text-[12px] text-text-secondary py-10">No s&apos;han detectat dades personals. Pots activar la detecció de noms amb la IA local.</p>
          ) : (
            <div className="space-y-14">
              {grups.map(([tipus, items]) => (
                <section key={tipus}>
                  <div className="flex items-center justify-between mb-6">
                    <h3 className="text-[11px] font-semibold uppercase tracking-[0.5px] text-text-tertiary">
                      {PII_ETIQUETES[tipus]} <span className="font-normal">({items.length})</span>
                    </h3>
                    <div className="flex gap-4 text-[11px]">
                      <button type="button" className="text-brand hover:underline" onClick={() => setGrup(tipus, "ocultar")}>Ocultar tots</button>
                      <span className="text-text-tertiary">·</span>
                      <button type="button" className="text-text-secondary hover:underline" onClick={() => setGrup(tipus, "mantenir")}>Mantenir tots</button>
                    </div>
                  </div>
                  <ul className="border border-border rounded-small divide-y divide-border">
                    {items.map((i) => {
                      const k = key(i);
                      const hide = accions[k] === "ocultar";
                      return (
                        <li key={k} className="flex items-center gap-10 px-10 py-6">
                          <span className={`flex-1 min-w-0 truncate text-[12px] font-mono ${hide ? "line-through text-text-tertiary" : "text-text-primary"}`} title={i.valor}>
                            {i.valor}
                          </span>
                          <span className="text-[11px] text-text-tertiary shrink-0">×{i.count}</span>
                          <select
                            aria-label={`Acció per a ${i.valor}`}
                            value={accions[k] ?? i.accioSuggerida}
                            onChange={(e) => setAccions((p) => ({ ...p, [k]: e.target.value as "ocultar" | "mantenir" }))}
                            className="text-[12px] border border-border rounded-small px-6 py-4 bg-surface"
                          >
                            <option value="ocultar">Ocultar</option>
                            <option value="mantenir">Mantenir</option>
                          </select>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
              {proposta?.truncat && <p className="text-[11px] text-text-tertiary">Es mostren els primers 500 elements.</p>}
            </div>
          )}
        </div>
      )}
    </DriveSheet>
  );
}
