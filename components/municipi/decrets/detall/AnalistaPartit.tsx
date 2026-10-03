"use client";

/**
 * «Analista del partit»: genera preguntes d'investigació sobre el decret, les
 * creua amb el corpus d'intervencions i propostes del partit i en sintetitza
 * l'oportunitat política. Progrés en directe (NDJSON en streaming).
 */

import { useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ChevronDown, CircleAlert, CircleDot, Flame, Loader2, Quote, Search } from "lucide-react";
import type { AnalisiDecret, PreguntaAnalitzada } from "@/lib/municipi-analista";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton } from "@/components/municipi/tauler/ui";
import { useToast } from "@/components/ui/Toast";
import { ETIQUETA_CLS, SECCIONS, Seccio } from "./comu";

const OPORTUNITAT_CFG: Record<string, { label: string; color: string; icon: React.ElementType }> = {
  ALTA: { label: "Oportunitat alta", color: "text-red-800 bg-red-50 border-red-200", icon: Flame },
  MITJANA: { label: "Oportunitat mitjana", color: "text-amber-800 bg-amber-50 border-amber-200", icon: CircleAlert },
  BAIXA: { label: "Oportunitat baixa", color: "text-slate-700 bg-slate-50 border-slate-200", icon: CircleDot },
};

interface AnalisiProgress {
  step?: string;
  msg?: string;
  done?: number;
  total?: number;
  currentPregunta?: string;
  status?: string;
}

export function AnalistaPartit({ decretId, isProcessed, initialAnalisi }: { decretId: string; isProcessed: boolean; initialAnalisi: AnalisiDecret | null }) {
  const { slug, apiBase, can, clioUser } = useMunicipi();
  const { success: toastSuccess, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<AnalisiProgress | null>(null);
  const [analisi, setAnalisi] = useState<AnalisiDecret | null>(initialAnalisi);

  async function handleAnalitzar() {
    setRunning(true);
    setProgress(null);
    try {
      const res = await fetch(`${apiBase}/decrets/${decretId}/analitzar`, { method: "POST" });
      if (!res.ok || !res.body) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || `Error ${res.status}`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const msg = JSON.parse(line);
            if (msg.type === "step") setProgress({ step: msg.step, msg: msg.msg });
            else if (msg.type === "questions") setProgress({ step: "analysing", total: msg.total, done: 0 });
            else if (msg.type === "progress") setProgress({ step: "analysing", done: msg.done, total: msg.total, currentPregunta: msg.currentPregunta, status: msg.status });
            else if (msg.type === "done") {
              setAnalisi(msg.analisi);
              setProgress(null);
              toastSuccess("Anàlisi completada");
              queryClient.invalidateQueries({ queryKey: ["municipi-decret", slug, decretId] });
              queryClient.invalidateQueries({ queryKey: ["municipi-decrets", slug] });
            } else if (msg.type === "error") {
              throw new Error(msg.error);
            }
          } catch (e) {
            if (e instanceof SyntaxError) continue; // línia parcial
            throw e;
          }
        }
      }
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error executant l'anàlisi");
    } finally {
      setRunning(false);
    }
  }

  const oportunitatCfg = analisi ? OPORTUNITAT_CFG[analisi.oportunitatGlobal] : null;
  const OportunitatIcon = oportunitatCfg?.icon;
  const pct = progress?.total ? Math.round(((progress.done ?? 0) / progress.total) * 100) : null;
  const potAnalitzar = can("decrets.analisi", "EDIT") && clioUser;

  return (
    <Seccio
      id={SECCIONS.analista}
      titol="Analista del partit"
      icon={<Search size={14} />}
      subtitol="Creuament amb el corpus d'intervencions i propostes del partit"
      dreta={
        !running && potAnalitzar ? (
          <ActionButton size="sm" variant={analisi ? "secondary" : "primary"} onClick={handleAnalitzar} disabled={!isProcessed} className="h-[32px]">
            <Search size={12} aria-hidden />
            {analisi ? "Reanalitza" : "Analitza amb IA"}
          </ActionButton>
        ) : undefined
      }
    >
      {!isProcessed && !analisi && (
        <p className="text-[12px] text-text-secondary">Cal l&apos;anàlisi IA del decret abans de poder-lo creuar amb el corpus del partit.</p>
      )}
      {isProcessed && !analisi && !running && (
        <p className="text-[12px] text-text-secondary">
          {potAnalitzar ? "Encara no s'ha executat. Genera preguntes d'investigació i en valora l'oportunitat política." : "Encara no s'ha executat l'Analista per a aquest decret."}
        </p>
      )}

      {running && (
        <div className="rounded-small border border-sky-200 bg-sky-50 px-12 py-10 space-y-8" aria-live="polite">
          <div className="flex items-center gap-8 text-[12px] text-sky-900">
            <Loader2 size={13} className="animate-spin motion-reduce:animate-none shrink-0" aria-hidden />
            <span className="flex-1">
              {progress?.step === "questions" && "Generant preguntes d'investigació…"}
              {progress?.step === "synthesis" && "Sintetitzant el veredicte global…"}
              {progress?.step === "analysing" && progress?.total !== undefined && (
                <>Analitzant la pregunta {Math.min((progress.done ?? 0) + 1, progress.total)} de {progress.total}…</>
              )}
              {!progress?.step && "Preparant l'anàlisi…"}
            </span>
            {pct != null && <span className="tabular-nums font-semibold">{pct}%</span>}
          </div>
          {progress?.currentPregunta && <p className="text-[11px] text-sky-800 italic truncate">«{progress.currentPregunta}»</p>}
          {pct != null && (
            <div role="progressbar" aria-label="Progrés de l'Analista" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="w-full h-[6px] bg-sky-100 rounded-full overflow-hidden">
              <div className="h-full bg-sky-600 transition-all duration-300 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
            </div>
          )}
        </div>
      )}

      {analisi && !running && (
        <div className="space-y-10">
          <div className={`rounded-small border p-14 space-y-6 ${oportunitatCfg?.color ?? ""}`}>
            <p className="flex items-center gap-8 text-[13px] font-bold">
              {OportunitatIcon && <OportunitatIcon size={15} aria-hidden />}
              {oportunitatCfg?.label}
            </p>
            {analisi.titularSuggerit && <p className="text-[15px] font-semibold leading-snug">«{analisi.titularSuggerit}»</p>}
            <p className="text-[13px] leading-relaxed">{analisi.resumExecutiu}</p>
          </div>
          <ul className="space-y-8">
            {analisi.preguntes.map((p, i) => (
              <li key={i}>
                <PreguntaCard pregunta={p} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </Seccio>
  );
}

function PreguntaCard({ pregunta }: { pregunta: PreguntaAnalitzada }) {
  const { clioUser } = useMunicipi();
  const [expanded, setExpanded] = useState(false);
  const cfg = OPORTUNITAT_CFG[pregunta.oportunitat] ?? OPORTUNITAT_CFG.BAIXA;
  const Icon = cfg.icon;

  return (
    <div className="rounded-small border border-border">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="w-full flex items-start justify-between gap-12 text-left px-12 py-10 rounded-small hover:bg-background/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
      >
        <span className="flex items-start gap-10 flex-1 min-w-0">
          <span className={`w-[24px] h-[24px] rounded-full flex items-center justify-center flex-shrink-0 border ${cfg.color}`} aria-hidden>
            <Icon size={11} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-medium text-text-primary leading-snug">{pregunta.pregunta}</span>
            <span className={`inline-flex items-center gap-4 text-[10px] font-semibold mt-4 px-6 py-[2px] rounded-pill border ${cfg.color}`}>{cfg.label}</span>
          </span>
        </span>
        <ChevronDown size={14} className={`text-text-tertiary flex-shrink-0 mt-2 transition-transform motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`} aria-hidden />
      </button>

      {expanded && (
        <div className="px-12 pb-12 pt-10 border-t border-border space-y-10">
          <div>
            <p className={`${ETIQUETA_CLS} mb-4 flex items-center gap-6`}>
              <AlertTriangle size={10} className="text-red-600" aria-hidden />
              Angle d&apos;atac
            </p>
            <p className="text-[13px] text-text-primary leading-relaxed">{pregunta.angleAtac}</p>
          </div>

          {pregunta.connexioPropia && (
            <div>
              <p className={`${ETIQUETA_CLS} mb-4`}>Connexió amb la nostra posició</p>
              <p className="text-[13px] text-text-secondary leading-relaxed">{pregunta.connexioPropia}</p>
            </div>
          )}

          <div>
            <p className={`${ETIQUETA_CLS} mb-4 flex items-center gap-6`}>
              <Quote size={10} aria-hidden />
              El nostre corpus
            </p>
            {pregunta.respostaPartit ? (
              <p className="text-[12px] text-text-secondary leading-relaxed whitespace-pre-wrap">{pregunta.respostaPartit}</p>
            ) : (
              <p className="text-[12px] text-text-tertiary italic">Només visible per als usuaris amb accés al corpus de Clio.</p>
            )}
          </div>

          {pregunta.cites.length > 0 && (
            <div className="flex flex-wrap gap-6">
              {pregunta.cites.map((c) =>
                // Els comptes exclusius de municipi no tenen accés a les fitxes de Clio
                clioUser ? (
                  <Link
                    key={c.id}
                    href={c.docType === "proposta_resolucio" ? `/propostes-resolucio/${c.id}` : `/intervencio/${c.id}`}
                    className="text-[11px] px-8 py-[3px] rounded-pill border border-border text-text-secondary hover:text-brand hover:border-brand/30 transition-colors"
                  >
                    {c.titol || c.politic || "Document"}
                  </Link>
                ) : (
                  <span key={c.id} className="text-[11px] px-8 py-[3px] rounded-pill border border-border text-text-tertiary">
                    {c.titol || c.politic || "Document"}
                  </span>
                ),
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
