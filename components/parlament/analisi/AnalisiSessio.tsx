"use client";

/**
 * Secció «Anàlisi IA» d'una sessió (Ple o comissió): estat de la feina
 * (automàtica en acabar la transcripció pròpia, o «Analitza amb IA» /
 * «Refés»), propostes pendents de revisar (acceptar / rebutjar, amb
 * previsualització) i l'anàlisi vigent amb les cites enllaçades al visor.
 */

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, RotateCcw, Sparkles, Square, X } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { FASE_LABEL, type AnalisiSessio as AnalisiSessioT, type AnalisiSessioResponse, type MetriquesSessio, type PropostaDetall } from "@/lib/parlament-plens-ia";
import { useParlament } from "../ParlamentContext";
import { ActionButton, ConfirmDialog, EmptyState, ErrorState, JobProgress, SectionCard, SkeletonRows, StatusBadge, textareaCls } from "../ui";
import { AnalisiVista } from "./AnalisiVista";

async function json<T>(res: Response, fallback: string): Promise<T> {
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((d as { error?: string }).error || fallback);
  return d as T;
}

const FONT_LABEL: Record<string, string> = { WHISPERX_QWEN: "Transcripció pròpia revisada amb Qwen", WHISPERX: "Transcripció pròpia (WhisperX)", OFICIAL: "Transcripció del Parlament (no n'hi ha de pròpia)" };

export function AnalisiSessio({ sessioId, organCodi }: { sessioId: string; organCodi: string }) {
  const { apiBase, basePath } = useParlament();
  const qc = useQueryClient();
  const { success: toastOk, error: toastError } = useToast();
  const key = ["parlament-analisi-sessio", apiBase, sessioId];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => json<AnalisiSessioResponse>(await fetch(`${apiBase}/sessions/${sessioId}/analisi-ia`, { cache: "no-store" }), "No s'ha pogut carregar l'anàlisi"),
    refetchInterval: (query) => {
      const f = (query.state.data as AnalisiSessioResponse | undefined)?.feina;
      return f && (f.estat === "PENDENT" || f.estat === "EN_CURS") ? 5000 : false;
    },
  });
  const [fent, setFent] = useState(false);
  const [obert, setObert] = useState<string | null>(null);

  async function accio(a: "analitza" | "refes" | "cancella") {
    setFent(true);
    try {
      await json(await fetch(`${apiBase}/sessions/${sessioId}/analisi-ia`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accio: a }) }), "No s'ha pogut fer");
      toastOk(a === "cancella" ? "Anàlisi cancel·lada" : "Anàlisi encuada");
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      toastError((e as Error).message);
    } finally {
      setFent(false);
    }
  }

  if (q.isError) return <ErrorState title="No s'ha pogut carregar l'anàlisi IA" message={(q.error as Error)?.message} onRetry={() => q.refetch()} />;
  if (q.isLoading || !q.data) return <SkeletonRows rows={2} avatar={false} />;
  const d = q.data;
  const f = d.feina;
  const activa = f && (f.estat === "PENDENT" || f.estat === "EN_CURS");
  const sessio = { id: sessioId, organCodi };

  return (
    <section aria-labelledby="sessio-analisi-titol" className="space-y-10">
      <div className="flex flex-wrap items-center gap-x-10 gap-y-6">
        <h2 id="sessio-analisi-titol" className="flex items-center gap-8 text-[15px] font-semibold text-text-primary">
          <Sparkles size={15} className="text-text-tertiary" aria-hidden /> Anàlisi IA
        </h2>
        {d.vigent && <StatusBadge size="xs" tone="success" dot>Acceptada</StatusBadge>}
        {d.pendents.length > 0 && <StatusBadge size="xs" tone="warning" dot>{d.pendents.length === 1 ? "1 proposta per revisar" : `${d.pendents.length} propostes per revisar`}</StatusBadge>}
        {d.vigent?.font && <span className="text-[11.5px] text-text-tertiary">{FONT_LABEL[d.vigent.font] ?? d.vigent.font}{d.vigent.model ? ` · ${d.vigent.model}` : ""}</span>}
        {d.potAnalitzar && (
          <div className="ml-auto flex flex-wrap gap-6">
            {activa ? (
              <ActionButton size="sm" variant="ghost" onClick={() => accio("cancella")} disabled={fent} className="!text-red-700">
                <Square size={11} aria-hidden /> Cancel·la
              </ActionButton>
            ) : d.vigent || d.pendents.length ? (
              <ActionButton size="sm" variant="secondary" onClick={() => accio("refes")} loading={fent} disabled={!d.model} title={d.model ? `Torna a analitzar amb ${d.model}` : "Cap model d'IA configurat"}>
                <RotateCcw size={12} aria-hidden /> Refés
              </ActionButton>
            ) : (
              <ActionButton size="sm" onClick={() => accio("analitza")} loading={fent} disabled={!d.model} title={d.model ? `Analitza amb ${d.model}` : "Cap model d'IA configurat"}>
                <Sparkles size={12} aria-hidden /> Analitza amb IA
              </ActionButton>
            )}
          </div>
        )}
      </div>

      {activa && f && (
        <div className="rounded-card border border-indigo-200 bg-surface px-16 py-12">
          <JobProgress estat={f.estat === "EN_CURS" ? "running" : "queued"} fet={f.progres} total={100} percentatge fase={f.pas ?? (f.estat === "PENDENT" ? "A la cua" : null)} label="Progrés de l'anàlisi IA" />
        </div>
      )}
      {f?.estat === "ERROR" && !activa && (
        <p role="alert" className="rounded-small border border-red-200 bg-red-50 px-12 py-8 text-[12px] text-red-800">L&apos;última anàlisi ha fallat: {f.error}</p>
      )}

      {d.pendents.map((p) => (
        <SectionCard
          key={p.id}
          tone="muted"
          title={`${FASE_LABEL[p.fase]} pendent de revisar`}
          description={`${p.origen === "AUTO" ? "Generada automàticament" : p.origen === "MCP" ? "Enviada via MCP" : "Llançada a mà"}${p.model ? ` amb ${p.model}` : ""} · ${new Date(p.createdAt).toLocaleString("ca-ES")}${p.font ? ` · ${FONT_LABEL[p.font] ?? p.font}` : ""}`}
          actions={
            <ActionButton size="sm" variant="secondary" onClick={() => setObert(obert === p.id ? null : p.id)}>
              {obert === p.id ? "Amaga" : "Revisa"}
            </ActionButton>
          }
        >
          {p.avisos.length > 0 && (
            <details className="mb-8">
              <summary className="cursor-pointer text-[12px] text-amber-800">{p.avisos.length} avisos de validació</summary>
              <ul className="mt-4 list-disc pl-16 text-[11.5px] text-amber-900">{p.avisos.slice(0, 30).map((a, i) => <li key={i}>{a}</li>)}</ul>
            </details>
          )}
          {p.notes && <p className="text-[12px] text-text-secondary mb-8">{p.notes}</p>}
          {obert === p.id && <Revisio propostaId={p.id} sessio={sessio} d={d} basePath={basePath} apiBase={apiBase} onFet={() => qc.invalidateQueries({ queryKey: key })} />}
        </SectionCard>
      ))}

      {d.vigent ? (
        <AnalisiVista analisi={d.vigent.analisi} metriques={d.vigent.calculat} basePath={basePath} sessio={sessio} grups={d.grups} persones={d.persones} />
      ) : (
        !activa && d.pendents.length === 0 && (
          <EmptyState
            compact
            icon={<Sparkles size={18} />}
            title="Encara no hi ha cap anàlisi IA d'aquesta sessió"
            text={d.motiu ?? "Es genera automàticament quan acaba la transcripció pròpia (i, si n'hi ha, la revisió amb Qwen), i queda pendent de revisar abans d'aplicar-se."}
          />
        )
      )}
    </section>
  );
}

function Revisio({
  propostaId, sessio, d, basePath, apiBase, onFet,
}: { propostaId: string; sessio: { id: string; organCodi: string }; d: AnalisiSessioResponse; basePath: string; apiBase: string; onFet: () => void }) {
  const { success: toastOk, error: toastError } = useToast();
  const q = useQuery({
    queryKey: ["parlament-analisi-proposta", apiBase, propostaId],
    queryFn: async () => json<PropostaDetall & { potRevisar: boolean }>(await fetch(`${apiBase}/analisi-ia/propostes/${propostaId}`, { cache: "no-store" }), "No s'ha pogut carregar la proposta"),
  });
  const [rebutja, setRebutja] = useState(false);
  const [motiu, setMotiu] = useState("");
  const [fent, setFent] = useState(false);
  async function envia(body: Record<string, unknown>, ok: string) {
    setFent(true);
    try {
      await json(await fetch(`${apiBase}/analisi-ia/propostes/${propostaId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), "No s'ha pogut fer");
      toastOk(ok);
      setRebutja(false);
      onFet();
    } catch (e) {
      toastError((e as Error).message);
    } finally {
      setFent(false);
    }
  }
  if (q.isError) return <p className="text-[12px] text-red-700">{(q.error as Error).message}</p>;
  if (!q.data) return <SkeletonRows rows={2} avatar={false} />;
  return (
    <div className="space-y-12">
      {q.data.potRevisar && (
        <div className="flex flex-wrap gap-6">
          <ActionButton size="sm" variant="success" onClick={() => envia({ accio: "acceptar" }, "Anàlisi acceptada")} loading={fent}>
            <Check size={12} aria-hidden /> Accepta
          </ActionButton>
          <ActionButton size="sm" variant="ghost" onClick={() => setRebutja(true)} disabled={fent} className="!text-red-700">
            <X size={12} aria-hidden /> Rebutja
          </ActionButton>
        </div>
      )}
      <AnalisiVista analisi={q.data.contingut as AnalisiSessioT} metriques={q.data.calculat as MetriquesSessio | null} basePath={basePath} sessio={sessio} grups={d.grups} persones={d.persones} />
      <ConfirmDialog open={rebutja} onClose={() => setRebutja(false)} onConfirm={() => envia({ accio: "rebutjar", motiu }, "Proposta rebutjada")} title="Rebutjar la proposta" confirmLabel="Rebutja" tone="danger" loading={fent}>
        <label className="block space-y-4">
          <span className="text-[12px] text-text-secondary">Motiu (opcional)</span>
          <textarea className={textareaCls} rows={3} value={motiu} onChange={(e) => setMotiu(e.target.value)} maxLength={2000} />
        </label>
      </ConfirmDialog>
    </div>
  );
}
