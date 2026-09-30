"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  Landmark, FileUp, Loader2, ChevronDown, ChevronRight, Brain, BrainCircuit,
  Sparkles, Search, ScrollText,
} from "lucide-react";
import { useMunicipiDecrets } from "@/lib/hooks";
import type { MunicipiDecretListItem } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useQueryClient } from "@tanstack/react-query";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { EmptyState, HeroCard } from "@/components/municipi/tauler/ui";

function formatShortDate(d: string | Date): string {
  return new Date(d).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });
}

export default function MunicipiDecretsPage() {
  const { can } = useMunicipi();
  // Sense aquest guard, un rol sense decrets veia l'esquelet i després «Cap decret importat» (l'API respon 403)
  if (!can("decrets")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet veure els decrets d&apos;aquest municipi.</p>;
  }
  return <DecretsLlista />;
}

function DecretsLlista() {
  const { slug, nom, can } = useMunicipi();
  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useMunicipiDecrets(slug);
  const decrets = data?.pages?.flatMap((p) => p.items) || [];

  return (
    <div className="max-w-4xl space-y-20">
      {/* ─── Capçalera ─────────────────────────────────────────────────────── */}
      <HeroCard
        icon={<ScrollText size={20} />}
        titleAs="h2"
        title="Decrets d'Alcaldia"
        subtitle={<>{nom} · Fiscalització municipal amb l&apos;Analista del partit</>}
        right={
          <div className="hidden sm:flex flex-col items-end">
            <span className="text-[26px] font-bold text-white leading-none tabular-nums">{decrets.length}</span>
            <span className="text-[10px] text-white/70 uppercase tracking-wider mt-4">{decrets.length === 1 ? "Decret" : "Decrets"}</span>
          </div>
        }
      />

      {can("decrets", "EDIT") && <ImportSection />}

      {/* ─── Llista ─────────────────────────────────────────────────────────── */}
      <div className="space-y-10">
        {isLoading ? (
          <div className="space-y-10"><CardSkeleton /><CardSkeleton /><CardSkeleton /></div>
        ) : decrets.length > 0 ? (
          <>
            <div className="space-y-10">
              {decrets.map((d) => <DecretCard key={d.id} decret={d} />)}
            </div>
            {hasNextPage && (
              <button
                onClick={() => fetchNextPage()}
                disabled={isFetchingNextPage}
                className="w-full py-12 text-[13px] font-medium text-text-secondary hover:text-slate-700 border border-border hover:border-slate-300 rounded-card bg-surface hover:bg-slate-50 transition-all disabled:opacity-50 flex items-center justify-center gap-6"
              >
                {isFetchingNextPage ? <><Loader2 size={12} className="animate-spin" />Carregant...</> : <>Carregar més <ChevronDown size={12} /></>}
              </button>
            )}
          </>
        ) : (
          <EmptyState
            className="border border-dashed border-border rounded-card bg-surface"
            icon={<ScrollText size={20} />}
            title="Cap decret importat"
            text={can("decrets", "EDIT") ? "Arrossega PDFs de decrets d'alcaldia més amunt per començar." : "Encara no s'ha importat cap decret en aquest municipi."}
          />
        )}
      </div>
    </div>
  );
}

// ─── Targeta de decret ───────────────────────────────────────────────────────

function DecretCard({ decret }: { decret: MunicipiDecretListItem }) {
  const { basePath } = useMunicipi();
  return (
    <Link
      href={`${basePath}/decrets/${decret.id}`}
      className="group flex items-start gap-14 p-16 rounded-card border border-border bg-surface shadow-card hover:shadow-card-hover hover:border-slate-300 hover:-translate-y-[1px] transition-all"
    >
      <span className="hidden sm:flex w-[40px] h-[40px] rounded-card bg-slate-100 text-slate-600 items-center justify-center shrink-0 group-hover:bg-brand-light group-hover:text-brand transition-colors">
        <ScrollText size={17} />
      </span>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-6 mb-6 flex-wrap">
          {decret.numero && (
            <span className="text-[11px] font-semibold text-text-secondary tabular-nums bg-background px-6 py-[2px] rounded-[6px] border border-border">
              {decret.numero}
            </span>
          )}
          {decret.ajuntament && (
            <span className="flex items-center gap-4 text-[11px] font-medium px-8 py-[2px] rounded-pill border border-slate-200 text-slate-700 bg-slate-50">
              <Landmark size={10} />
              {decret.ajuntament}
            </span>
          )}
          {decret.analisiAt && (
            <span className="flex items-center gap-4 text-[11px] font-semibold px-8 py-[2px] rounded-pill border border-red-200 text-red-700 bg-red-50">
              <Search size={10} />
              Analitzat
            </span>
          )}
          {!decret.processedAt && (
            <span className="flex items-center gap-4 text-[11px] font-semibold px-8 py-[2px] rounded-pill border border-amber-200 text-amber-800 bg-amber-50">
              <span className="w-[6px] h-[6px] rounded-full bg-amber-500" />
              Sense processar amb IA
            </span>
          )}
          <time className="text-[12px] text-text-secondary ml-auto tabular-nums whitespace-nowrap" dateTime={String(decret.data)}>{formatShortDate(decret.data)}</time>
        </div>
        <p className="text-[14px] font-semibold leading-snug text-text-primary group-hover:text-brand transition-colors">{decret.titol}</p>
        {decret.alcalde && <p className="text-[12px] text-text-secondary mt-3">{decret.alcalde}</p>}
        {decret.resum && <p className="text-[13px] text-text-secondary mt-6 leading-relaxed line-clamp-2">{decret.resum}</p>}
        {decret.temesPrincipals?.length > 0 && (
          <div className="flex gap-4 mt-8 flex-wrap">
            {decret.temesPrincipals.slice(0, 3).map((t) => <Badge key={t} label={t} size="sm" />)}
          </div>
        )}
      </div>
      <ChevronRight size={16} className="self-center text-text-tertiary group-hover:text-brand group-hover:translate-x-[2px] transition-all shrink-0" />
    </Link>
  );
}

// ─── Importació + processament ───────────────────────────────────────────────

function ImportSection() {
  const { slug, apiBase, basePath, can } = useMunicipi();
  const [aiModel, setAiModel] = useState<string | null | undefined>(undefined);
  const { success: toastSuccess, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ created: number; errors: number } | null>(null);

  const [aiRunning, setAiRunning] = useState(false);
  const [aiProgress, setAiProgress] = useState<{ done: number; errors: number; skipped: number; total: number; currentTitol?: string; status?: string } | null>(null);
  const [aiDone, setAiDone] = useState<{ done: number; skipped: number; errors: number } | null>(null);

  const [embRunning, setEmbRunning] = useState(false);
  const [embProgress, setEmbProgress] = useState<{ done: number; errors: number; skipped: number; total: number; currentTitol?: string } | null>(null);
  const [embDone, setEmbDone] = useState<{ done: number; skipped: number; errors: number } | null>(null);

  function refresh() {
    queryClient.invalidateQueries({ queryKey: ["municipi-decrets", slug] });
  }

  async function handleFiles(files: FileList | File[]) {
    const valid = Array.from(files).filter((f) => /\.(pdf|docx|doc|txt)$/i.test(f.name));
    if (!valid.length) { toastError("Selecciona fitxers PDF, DOCX o TXT"); return; }
    setImporting(true); setImportResult(null);
    try {
      const fd = new FormData();
      valid.forEach((f) => fd.append("files", f));
      const res = await fetch(`${apiBase}/decrets/import`, { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error important");
      setImportResult({ created: data.created, errors: data.errors });
      if (data.created > 0) toastSuccess(`${data.created} decret${data.created > 1 ? "s" : ""} importat${data.created > 1 ? "s" : ""}`);
      if (data.errors > 0) toastError(`${data.errors} error${data.errors > 1 ? "s" : ""} d'importació`);
      refresh();
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error important");
    } finally {
      setImporting(false);
    }
  }

  async function handleProcessAI() {
    setAiRunning(true); setAiProgress(null); setAiDone(null);
    try {
      const res = await fetch(`${apiBase}/decrets/process-ai`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ onlyUnprocessed: true }),
      });
      if (!res.ok || !res.body) throw new Error(`Error ${res.status}`);
      const reader = res.body.getReader(); const decoder = new TextDecoder(); let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const msg = JSON.parse(line);
            if (msg.type === "start") setAiModel(msg.model ?? null);
            else if (msg.type === "progress") setAiProgress(msg);
            else if (msg.type === "done") {
              setAiDone({ done: msg.done, skipped: msg.skipped, errors: msg.errors });
              setAiProgress(null);
              if (msg.errors > 0) toastError(`${msg.done} OK, ${msg.errors} errors`);
              else toastSuccess(`${msg.done} decret${msg.done !== 1 ? "s" : ""} processat${msg.done !== 1 ? "s" : ""} amb IA`);
              refresh();
            } else if (msg.type === "error") throw new Error(msg.error);
          } catch { /* ignore malformed line */ }
        }
      }
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error processant amb IA");
    } finally {
      setAiRunning(false);
    }
  }

  async function handleGenerateEmb() {
    setEmbRunning(true); setEmbProgress(null); setEmbDone(null);
    try {
      const res = await fetch(`${apiBase}/decrets/embeddings`, { method: "POST" });
      if (!res.ok || !res.body) throw new Error(`Error ${res.status}`);
      const reader = res.body.getReader(); const decoder = new TextDecoder(); let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const msg = JSON.parse(line);
            if (msg.type === "progress") setEmbProgress(msg);
            else if (msg.type === "done") { setEmbDone({ done: msg.done, skipped: msg.skipped, errors: msg.errors }); setEmbProgress(null); toastSuccess(`Embeddings: ${msg.done} generats`); refresh(); }
            else if (msg.type === "error") throw new Error(msg.error);
          } catch { /* ignore malformed line */ }
        }
      }
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error generant embeddings");
    } finally {
      setEmbRunning(false);
    }
  }

  return (
    <Card>
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files) handleFiles(e.dataTransfer.files); }}
        onClick={() => fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        aria-label="Importa decrets: arrossega fitxers o prem per seleccionar-los"
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInputRef.current?.click(); } }}
        className={`relative cursor-pointer border-2 border-dashed rounded-card p-20 text-center transition-all ${
          dragging ? "border-brand/50 bg-brand-light/50" : "border-border hover:border-brand/40 hover:bg-brand-light/30"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,.doc,.txt"
          multiple
          className="hidden"
          onChange={(e) => e.target.files && handleFiles(e.target.files)}
        />
        {importing ? (
          <div className="flex items-center justify-center gap-8 text-text-secondary">
            <Loader2 size={16} className="animate-spin text-slate-500" />
            <span className="text-[13px]">Processant documents...</span>
          </div>
        ) : (
          <div className="space-y-6">
            <span className="mx-auto w-[40px] h-[40px] rounded-full bg-brand-light text-brand flex items-center justify-center">
              <FileUp size={18} />
            </span>
            <p className="text-[13px] font-semibold text-text-primary">Arrossega decrets o fes clic per seleccionar</p>
            <p className="text-[11px] text-text-secondary">PDF · DOCX · TXT — pots importar-ne múltiples alhora</p>
          </div>
        )}
      </div>

      {importResult && (
        <div className="mt-10 flex items-center gap-16 text-[12px]">
          {importResult.created > 0 && <span className="text-green-600">{importResult.created} importats</span>}
          {importResult.errors > 0 && <span className="text-red-500">{importResult.errors} errors</span>}
        </div>
      )}

      <div className="mt-16 pt-14 border-t border-border grid grid-cols-1 md:grid-cols-2 gap-x-24 gap-y-16">
      {/* Processament IA estructural */}
      <div className="space-y-10 min-w-0">
        <p className="text-[11px] font-bold uppercase tracking-wider text-text-secondary flex items-center gap-6">
          <Brain size={11} /> Processament IA (estructura)
        </p>
        <p className="text-[12px] text-text-secondary">
          Extreu ajuntament, alcalde, import econòmic, base legal i temes de cada decret.
        </p>
        {(aiModel !== undefined || can("permisos", "EDIT")) && (
          <p className="text-[11px] text-text-tertiary">
            {aiModel !== undefined && <>Model: <span className="font-semibold text-text-secondary">{aiModel ?? "per defecte de Clio"}</span></>}
            {can("permisos", "EDIT") && (
              <Link href={`${basePath}/configuracio`} className="ml-6 text-brand hover:underline">
                {aiModel !== undefined ? "Canviar" : "Triar el model d'IA"}
              </Link>
            )}
          </p>
        )}
        <Button size="sm" onClick={handleProcessAI} loading={aiRunning} disabled={aiRunning}>
          <Sparkles size={13} />
          {aiRunning ? "Processant..." : "Processar pendents"}
        </Button>

        {(aiRunning || aiProgress) && aiProgress && (
          <div className="space-y-6">
            <div className="w-full h-[5px] bg-border rounded-full overflow-hidden">
              <div className="h-full bg-slate-600 transition-all duration-300"
                style={{ width: aiProgress.total > 0 ? `${Math.round(((aiProgress.done + aiProgress.errors + aiProgress.skipped) / aiProgress.total) * 100)}%` : "0%" }} />
            </div>
            <div className="flex gap-12 text-[12px] text-text-secondary flex-wrap">
              <span className="tabular-nums">{aiProgress.done + aiProgress.errors + aiProgress.skipped} / {aiProgress.total}</span>
              {aiProgress.done > 0 && <span className="text-green-600">{aiProgress.done} processats</span>}
              {aiProgress.skipped > 0 && <span className="text-text-tertiary">{aiProgress.skipped} sense text</span>}
              {aiProgress.errors > 0 && <span className="text-red-500">{aiProgress.errors} errors</span>}
            </div>
            {aiProgress.currentTitol && <p className="text-[11px] text-text-tertiary truncate font-mono">→ {aiProgress.currentTitol}</p>}
          </div>
        )}

        {aiDone && !aiRunning && (
          <div className="flex gap-12 text-[12px]">
            <span className="text-green-600 font-medium">{aiDone.done} processats</span>
            {aiDone.skipped > 0 && <span className="text-text-tertiary">{aiDone.skipped} sense text</span>}
            {aiDone.errors > 0 && <span className="text-red-500">{aiDone.errors} errors</span>}
          </div>
        )}
      </div>

      {/* Embeddings */}
      <div className="space-y-10 min-w-0 md:pl-24 md:border-l md:border-border">
        <p className="text-[11px] font-bold uppercase tracking-wider text-text-secondary flex items-center gap-6">
          <BrainCircuit size={11} /> Embeddings (cerca semàntica)
        </p>
        <p className="text-[12px] text-text-secondary">
          Indexa el text dels decrets perquè l&apos;Analista hi pugui fer cerques semàntiques.
        </p>
        <Button size="sm" variant="secondary" onClick={handleGenerateEmb} loading={embRunning} disabled={embRunning}>
          <ScrollText size={13} />
          {embRunning ? "Generant..." : "Generar embeddings"}
        </Button>

        {(embRunning || embProgress) && embProgress && (
          <div className="space-y-6">
            <div className="w-full h-[5px] bg-border rounded-full overflow-hidden">
              <div className="h-full bg-slate-500 transition-all duration-300"
                style={{ width: embProgress.total > 0 ? `${Math.round(((embProgress.done + embProgress.errors + embProgress.skipped) / embProgress.total) * 100)}%` : "0%" }} />
            </div>
            <div className="flex gap-12 text-[12px] text-text-secondary">
              <span className="tabular-nums">{embProgress.done + embProgress.errors + embProgress.skipped} / {embProgress.total}</span>
              {embProgress.done > 0 && <span className="text-green-600">{embProgress.done} generats</span>}
              {embProgress.errors > 0 && <span className="text-red-500">{embProgress.errors} errors</span>}
            </div>
          </div>
        )}

        {embDone && !embRunning && (
          <div className="flex gap-12 text-[12px]">
            <span className="text-green-600 font-medium">{embDone.done} generats</span>
            {embDone.errors > 0 && <span className="text-red-500">{embDone.errors} errors</span>}
          </div>
        )}
      </div>
      </div>
    </Card>
  );
}
