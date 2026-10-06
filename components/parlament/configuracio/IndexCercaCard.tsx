"use client";

/**
 * Configuració → Índex de cerca: «Generar embeddings» (incremental), «Reindexar
 * tot», progrés en directe, estadístiques, model d'embeddings, estat de
 * Meilisearch i darreres execucions (font de sincronització "cerca-index").
 */

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleStop, DatabaseZap, RefreshCw, Sparkles } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { TIPUS_CHUNK_INFO, esTipusChunk } from "@/lib/parlament-cerca-core";
import { ESTAT_SYNC_LABELS, type EstatSync } from "@/lib/parlament-sync-tipus";
import type { ProgresIndex } from "@/lib/parlament-cerca-index";
import type { ExecucioDTO } from "@/lib/parlament-sync";
import { ActionButton, ConfirmDialog, ErrorState, Meter, SectionCard, Skeleton, StatGrid, StatTile, StatusBadge, StatusDot, type Tone } from "../ui";

interface EstatIndex {
  progres: ProgresIndex | null;
  estadistiques: { model: string; total: number; ambEmbedding: number; pendentsPujar: number; perTipus: Record<string, number> };
  proveidor: string;
  model: string;
  meilisearch: boolean;
  enCurs: ExecucioDTO | null;
  historial: ExecucioDTO[];
}

const TO_ESTAT: Record<EstatSync, Tone> = { EN_CURS: "info", OK: "success", AMB_ERRORS: "warning", PARCIAL: "warning", ERROR: "danger", CANCELLADA: "neutral" };

function durada(ms: number | null): string {
  if (ms === null) return "—";
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`;
}

const nf = new Intl.NumberFormat("ca-ES");

export function IndexCercaCard({ apiBase, canIndexar }: { apiBase: string; canIndexar: boolean }) {
  const qc = useQueryClient();
  const { success: toastOk, error: toastError } = useToast();
  const [confirmTot, setConfirmTot] = useState(false);
  const [enviant, setEnviant] = useState<null | "inc" | "tot" | "cancel">(null);

  const q = useQuery({
    queryKey: ["parlament-cerca-index", apiBase],
    queryFn: async () => {
      const r = await fetch(`${apiBase}/cerca/index`, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((d as { error?: string }).error || "No s'ha pogut carregar l'estat de l'índex");
      return d as EstatIndex;
    },
    refetchInterval: (query) => {
      const d = query.state.data as EstatIndex | undefined;
      return d && (d.enCurs || d.progres?.enCurs) ? 2000 : false;
    },
  });

  async function llanca(totalment: boolean) {
    setEnviant(totalment ? "tot" : "inc");
    try {
      const r = await fetch(`${apiBase}/cerca/index`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ totalment }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((d as { error?: string }).error || "No s'ha pogut llançar la indexació");
      toastOk(totalment ? "Reindexació completa en marxa" : "Generació d'embeddings en marxa");
      setConfirmTot(false);
      await qc.invalidateQueries({ queryKey: ["parlament-cerca-index", apiBase] });
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut llançar la indexació");
    } finally {
      setEnviant(null);
    }
  }

  async function cancella() {
    setEnviant("cancel");
    try {
      const r = await fetch(`${apiBase}/cerca/index`, { method: "DELETE" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((d as { error?: string }).error || "No s'ha pogut cancel·lar");
      toastOk("Indexació cancel·lada");
      await qc.invalidateQueries({ queryKey: ["parlament-cerca-index", apiBase] });
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut cancel·lar");
    } finally {
      setEnviant(null);
    }
  }

  const d = q.data;
  const enCurs = !!(d?.enCurs || d?.progres?.enCurs);
  const p = d?.progres;
  const darrera = d?.historial.find((h) => h.estat !== "EN_CURS") ?? null;
  const pct = d && d.estadistiques.total ? Math.round((100 * d.estadistiques.ambEmbedding) / d.estadistiques.total) : 0;

  return (
    <SectionCard
      title="Índex de cerca"
      icon={<DatabaseZap size={15} />}
      description="Fragmenta tot el contingut de l'espai (iniciatives, documents, sessions, transcripcions, vídeos, composició), en calcula els embeddings i l'indexa a Meilisearch per al Cercador. Només es recalcula el que ha canviat."
      actions={
        canIndexar ? (
          <div className="flex flex-wrap gap-8">
            {enCurs ? (
              <ActionButton variant="secondary" size="sm" loading={enviant === "cancel"} onClick={cancella}>
                <CircleStop size={13} aria-hidden /> Cancel·la
              </ActionButton>
            ) : (
              <>
                <ActionButton variant="ghost" size="sm" disabled={!!enviant} onClick={() => setConfirmTot(true)}>
                  <RefreshCw size={13} aria-hidden /> Reindexar tot
                </ActionButton>
                <ActionButton size="sm" loading={enviant === "inc"} onClick={() => llanca(false)}>
                  <Sparkles size={13} aria-hidden /> Generar embeddings
                </ActionButton>
              </>
            )}
          </div>
        ) : undefined
      }
    >
      {q.isError ? (
        <ErrorState title="No s'ha pogut carregar l'índex" message={(q.error as Error).message} onRetry={() => q.refetch()} />
      ) : !d ? (
        <div className="space-y-10" aria-busy="true">
          <Skeleton className="h-[64px] w-full" />
          <Skeleton className="h-[14px] w-[60%]" />
        </div>
      ) : (
        <div className="space-y-16">
          <div className="flex flex-wrap items-center gap-x-16 gap-y-6 text-[12px] text-text-secondary">
            <span className="inline-flex items-center gap-6">
              <StatusDot tone={d.meilisearch ? "success" : "danger"} /> Meilisearch {d.meilisearch ? "disponible" : "no disponible (es cerca a PostgreSQL)"}
            </span>
            <span>
              Embeddings: <strong className="text-text-primary font-semibold">{d.model}</strong> ({d.proveidor === "ollama" ? "Ollama" : "OpenAI-compatible"})
            </span>
          </div>

          <StatGrid cols={3}>
            <StatTile label="Fragments" value={nf.format(d.estadistiques.total)} />
            <StatTile label="Amb embedding" value={`${pct}%`} detail={`${nf.format(d.estadistiques.ambEmbedding)} amb ${d.model}`} tone={pct === 100 ? "success" : pct ? "warning" : "default"} />
            <StatTile label="Pendents de pujar" value={nf.format(d.estadistiques.pendentsPujar)} tone={d.estadistiques.pendentsPujar ? "warning" : "default"} />
          </StatGrid>

          {enCurs && (
            <div className="rounded-card border border-brand/20 bg-brand-light/40 p-14 space-y-8" aria-live="polite">
              <div className="flex items-center justify-between gap-8 text-[12px]">
                <span className="font-semibold text-text-primary">{p?.fase ?? "En curs"}{p?.totalment ? " · reindexació completa" : ""}</span>
                <span className="tabular-nums text-text-secondary">{p ? `${nf.format(p.fet)} / ${nf.format(p.total)}` : ""}</span>
              </div>
              <Meter value={p?.fet ?? 0} max={Math.max(p?.total ?? 1, 1)} label="Progrés de la indexació" />
              {p && (
                <p className="text-[11px] text-text-secondary tabular-nums">
                  {nf.format(p.fragmentsDesats)} fragments desats · {nf.format(p.embeddingsNous)} embeddings nous · {nf.format(p.embeddingsReutilitzats)} reutilitzats · {nf.format(p.pujats)} pujats · {nf.format(p.esborrats)} esborrats
                  {p.errorsEmbedding ? ` · ${nf.format(p.errorsEmbedding)} sense embedding` : ""}
                </p>
              )}
            </div>
          )}

          {Object.keys(d.estadistiques.perTipus).length > 0 && (
            <div className="flex flex-wrap gap-6">
              {Object.entries(d.estadistiques.perTipus)
                .sort((a, b) => b[1] - a[1])
                .map(([t, n]) => (
                  <span key={t} className="inline-flex items-center gap-6 h-[24px] px-8 rounded-small border border-border bg-background text-[11px] text-text-secondary">
                    {esTipusChunk(t) ? TIPUS_CHUNK_INFO[t].plural : t}
                    <span className="font-semibold text-text-primary tabular-nums">{nf.format(n)}</span>
                  </span>
                ))}
            </div>
          )}

          {darrera ? (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-8 text-[12px] text-text-secondary">
                <span>Darrera execució:</span>
                <StatusBadge tone={TO_ESTAT[darrera.estat]}>{ESTAT_SYNC_LABELS[darrera.estat]}</StatusBadge>
                <span>{new Date(darrera.inici).toLocaleString("ca-ES", { dateStyle: "medium", timeStyle: "short" })}</span>
                <span>· {durada(darrera.durada)}</span>
                {darrera.detalls && typeof darrera.detalls.embeddingsNous === "number" && (
                  <span>· {nf.format(darrera.detalls.embeddingsNous as number)} embeddings nous, {nf.format(Number(darrera.detalls.reutilitzats ?? 0))} reutilitzats</span>
                )}
              </div>
              {(darrera.error || darrera.errors.length > 0) && (
                <ul className="text-[12px] text-rose-700 bg-rose-50 border border-rose-100 rounded-small p-10 space-y-2">
                  {darrera.error && <li>{darrera.error}</li>}
                  {darrera.errors.slice(0, 8).map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            !enCurs && <p className="text-[12px] text-text-tertiary">Encara no s&apos;ha generat mai l&apos;índex d&apos;aquest espai.</p>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmTot}
        onClose={() => setConfirmTot(false)}
        onConfirm={() => llanca(true)}
        title="Reindexar tot el contingut?"
        confirmLabel="Reindexar tot"
        confirmIcon={<RefreshCw size={13} aria-hidden />}
        tone="primary"
        loading={enviant === "tot"}
      >
        S&apos;esborrarà l&apos;índex actual de l&apos;espai i es tornaran a calcular tots els embeddings. Pot trigar força (minuts o hores segons el volum)
        i, mentrestant, el Cercador tindrà resultats parcials.
      </ConfirmDialog>
    </SectionCard>
  );
}
