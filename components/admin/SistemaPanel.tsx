"use client";

import { useState, useEffect, useRef } from "react";
import { useToast } from "@/components/ui/Toast";
import { useParlamentPersons, useCreateParlamentPerson, useDeleteParlamentPerson } from "@/lib/hooks";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ServeiLocalPanel } from "@/components/admin/ServeiLocalPanel";
import Link from "next/link";
import { Trash2, Plus, FileUp, BookOpen, RefreshCw, ScanText, Search, BrainCircuit, X, Loader2, Info, FileText, Database } from "lucide-react";

// ─── Sistema Panel ────────────────────────────────────────────────────────────

interface SyncResult {
  personId: string;
  fetched: number;
  created: number;
  updated: number;
  skipped: number;
  errors: number;
  errorSamples?: Array<{ expedient: string; actuacio: string; message: string }>;
}

interface ReextractProgress {
  type: "start" | "progress" | "done";
  total: number;
  updated: number;
  skipped: number;
  errors: number;
}

interface RestoreJob {
  state: "running" | "done" | "error";
  phase: string;
  name: string;
  startedAt: string;
  finishedAt?: string;
  safetyBackup?: string;
  error?: string;
}

interface BackupFile {
  name: string;
  kind: "diari" | "mensual" | "importat" | "prerestauracio";
  sizeBytes: number;
  createdAt: string;
  copies: number;
}

const BACKUP_CHUNK_SIZE = 8 * 1024 * 1024; // ha de coincidir amb app/api/admin/backup/import

const BACKUP_KIND_LABEL: Record<BackupFile["kind"], string> = {
  diari: "Diari",
  mensual: "Mensual",
  importat: "Importat",
  prerestauracio: "Previ a una restauració",
};

function formatBytes(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.round(n / 1024)} KB`;
}

export function SistemaPanel() {
  const { success: toastSuccess, error: toastError } = useToast();

  // Sync state
  const [syncing, setSyncing] = useState(false);
  const [lastResults, setLastResults] = useState<SyncResult[] | null>(null);

  // Re-extract state
  const [reextracting, setReextracting] = useState(false);
  const [reextractProgress, setReextractProgress] = useState<ReextractProgress | null>(null);

  // Reindex state
  const [reindexing, setReindexing] = useState(false);
  const [reindexResult, setReindexResult] = useState<{ enqueued?: number; indexed?: number; errors?: number; total?: number; queued: boolean } | null>(null);

  // Embeddings state
  const [embeddingStats, setEmbeddingStats] = useState<{ total: number; withEmbedding: number; pending: number; provider: string; model: string } | null>(null);
  const [embeddingRunning, setEmbeddingRunning] = useState(false);
  const [embeddingDone, setEmbeddingDone] = useState<{ enqueued?: number; done?: number; errors?: number; model: string; queued: boolean } | null>(null);

  // Backups state
  const [backupStatus, setBackupStatus] = useState<{
    lastBackup: { timestamp: string; outcome: string; details: Record<string, unknown> | null } | null;
    lastDrill: { timestamp: string; outcome: string; details: Record<string, unknown> | null } | null;
    restoreJob: RestoreJob | null;
  } | null>(null);
  const [backupRunning, setBackupRunning] = useState(false);
  const [backupList, setBackupList] = useState<BackupFile[] | null>(null);
  const [importProgress, setImportProgress] = useState<number | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const restoreJob = backupStatus?.restoreJob ?? null;
  const restoring = restoreJob?.state === "running";

  useEffect(() => { loadEmbeddingStats(); loadBackupStatus(); loadBackupList(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadBackupStatus() {
    try {
      const res = await fetch("/api/admin/backup/status");
      if (res.ok) setBackupStatus(await res.json());
    } catch {}
  }

  async function loadBackupList() {
    try {
      const res = await fetch("/api/admin/backup/list");
      if (res.ok) setBackupList((await res.json()).backups);
    } catch {}
  }

  // Mentre hi ha una restauració en curs, consulta l'estat cada 3 s
  useEffect(() => {
    if (!restoring) return;
    const t = setInterval(loadBackupStatus, 3000);
    return () => clearInterval(t);
  }, [restoring]);

  const prevRestoreState = useRef<string | undefined>(undefined);
  useEffect(() => {
    const prev = prevRestoreState.current;
    prevRestoreState.current = restoreJob?.state;
    if (prev !== "running" || !restoreJob || restoreJob.state === "running") return;
    if (restoreJob.state === "done") toastSuccess("Backup restaurat. Recarrega la pàgina per veure les dades restaurades.");
    else toastError(`La restauració ha fallat: ${restoreJob.error ?? "error desconegut"}`);
    loadBackupList();
  }, [restoreJob]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleRestore(name: string) {
    const typed = window.prompt(
      `Restaurar "${name}" substituirà TOTES les dades actuals de la base de dades.\n` +
      `Abans es farà automàticament un backup de seguretat de l'estat actual.\n\n` +
      `Escriu RESTAURAR per confirmar:`
    );
    if (typed === null) return;
    if (typed.trim() !== "RESTAURAR") {
      toastError("Confirmació incorrecta: no s'ha restaurat res");
      return;
    }
    try {
      const res = await fetch("/api/admin/backup/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, confirm: "RESTAURAR" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
      prevRestoreState.current = "running";
      setBackupStatus((s) => (s ? { ...s, restoreJob: data.restoreJob } : s));
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error iniciant la restauració");
    }
  }

  async function handleImportFile(file: File) {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    const total = Math.max(1, Math.ceil(file.size / BACKUP_CHUNK_SIZE));
    setImportProgress(0);
    try {
      for (let i = 0; i < total; i++) {
        const chunk = file.slice(i * BACKUP_CHUNK_SIZE, (i + 1) * BACKUP_CHUNK_SIZE);
        let res: Response | null = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          res = await fetch(`/api/admin/backup/import?id=${id}&index=${i}`, {
            method: "PUT",
            headers: { "Content-Type": "application/octet-stream" },
            body: chunk,
          }).catch(() => null);
          if (res?.ok || (res && res.status < 500)) break;
        }
        if (!res?.ok) {
          const data = await res?.json().catch(() => null);
          throw new Error(data?.error || "Error pujant el fitxer");
        }
        setImportProgress(Math.round(((i + 1) / total) * 100));
      }
      const res = await fetch("/api/admin/backup/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, fileName: file.name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
      toastSuccess(`Backup importat i verificat (${data.tableCount} taules). Ja el pots restaurar des de la llista.`);
      await loadBackupList();
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error important el backup");
    } finally {
      setImportProgress(null);
      if (importInputRef.current) importInputRef.current.value = "";
    }
  }

  async function handleRunBackup() {
    setBackupRunning(true);
    try {
      const res = await fetch("/api/admin/backup/run", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
      toastSuccess(
        data.verified
          ? `Backup creat i verificat (${formatBytes(data.sizeBytes)})`
          : `Backup creat però la verificació ha fallat (${formatBytes(data.sizeBytes)})`
      );
      await Promise.all([loadBackupStatus(), loadBackupList()]);
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error fent el backup");
    } finally {
      setBackupRunning(false);
    }
  }

  async function handleSync() {
    setSyncing(true);
    setLastResults(null);
    try {
      const res = await fetch("/api/parlament/sync", {
        method: "POST",
        signal: AbortSignal.timeout(300_000),
      });
      const data = await res.json();
      if (!res.ok && res.status !== 207) {
        throw new Error(data.error || `Error ${res.status}`);
      }
      setLastResults(Array.isArray(data) ? data : []);
      const total = (data as SyncResult[]).reduce(
        (acc, r) => ({
          created: acc.created + r.created,
          updated: acc.updated + r.updated,
          errors: acc.errors + r.errors,
        }),
        { created: 0, updated: 0, errors: 0 }
      );
      const parts = [];
      if (total.created > 0) parts.push(`${total.created} noves`);
      if (total.updated > 0) parts.push(`${total.updated} text extret`);
      if (total.errors > 0) {
        toastError(`${parts.join(", ")} · ${total.errors} errors`);
      } else {
        toastSuccess(`Sincronització completa: ${parts.join(", ") || "res de nou"}`);
      }
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error de sincronització");
    } finally {
      setSyncing(false);
    }
  }

  async function handleReextract() {
    setReextracting(true);
    setReextractProgress(null);
    try {
      const res = await fetch("/api/parlament/reextract", { method: "POST" });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Error ${res.status}`);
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
            const msg: ReextractProgress = JSON.parse(line);
            setReextractProgress(msg);
            if (msg.type === "done") {
              toastSuccess(
                `Re-extracció completa: ${msg.updated} actualitzades, ${msg.skipped} sense text, ${msg.errors} errors`
              );
            }
          } catch {}
        }
      }
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error de re-extracció");
    } finally {
      setReextracting(false);
    }
  }

  async function handleReindex(full: boolean) {
    setReindexing(true);
    setReindexResult(null);
    try {
      const res = await fetch("/api/meilisearch/reindex", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ full }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
      setReindexResult(data);
      toastSuccess(
        data.queued
          ? `${data.enqueued} document${data.enqueued === 1 ? "" : "s"} encuat${data.enqueued === 1 ? "" : "s"} per reindexar`
          : `Reindexació completa: ${data.indexed} documents indexats`
      );
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error reindexant");
    } finally {
      setReindexing(false);
    }
  }

  async function loadEmbeddingStats() {
    try {
      const res = await fetch("/api/embeddings/generate");
      if (res.ok) setEmbeddingStats(await res.json());
    } catch {}
  }

  async function handleGenerateEmbeddings() {
    setEmbeddingRunning(true);
    setEmbeddingDone(null);
    try {
      const res = await fetch("/api/embeddings/generate", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
      setEmbeddingDone(data);
      await loadEmbeddingStats();
      if (data.queued) {
        toastSuccess(`${data.enqueued} embedding${data.enqueued === 1 ? "" : "s"} encuat${data.enqueued === 1 ? "" : "s"} (model: ${data.model})`);
      } else if (data.errors > 0) {
        toastError(`Embeddings: ${data.done} generats, ${data.errors} errors`);
      } else {
        toastSuccess(`Embeddings generats: ${data.done} intervencions (model: ${data.model})`);
      }
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error generant embeddings");
    } finally {
      setEmbeddingRunning(false);
    }
  }

  const reextractPct =
    reextractProgress && reextractProgress.total > 0
      ? Math.round(
          ((reextractProgress.updated + reextractProgress.skipped + reextractProgress.errors) /
            reextractProgress.total) *
            100
        )
      : 0;

  return (
    <div className="space-y-24">
      {/* Persones parlament */}
      <ParlamentPersonsSection />

      {/* Parlament sync */}
      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-4">PARLAMENT</p>
        <p className="text-[13px] text-text-secondary mb-12">
          Recupera totes les intervencions de parlament.cat, desa els PDFs i extreu el text.
          S&apos;executa automàticament a les 00:01 i 12:01 cada dia.
        </p>
        <div className="flex items-center gap-12">
          <Button
            size="sm"
            onClick={handleSync}
            loading={syncing}
            disabled={syncing || reextracting}
          >
            <RefreshCw size={13} />
            {syncing ? "Sincronitzant..." : "Sincronitzar ara"}
          </Button>
          <Link
            href="/admin/parlament"
            className="text-[13px] text-text-tertiary hover:text-text-primary transition-colors flex items-center gap-6"
          >
            <BookOpen size={13} />
            Veure intervencions
          </Link>
        </div>

        {lastResults && (
          <div className="mt-16 space-y-8">
            {lastResults.map((r) => (
              <div key={r.personId} className="space-y-4">
                <div className="flex items-center gap-12 text-[12px] text-text-secondary">
                  <span className="font-medium text-text-primary w-[140px] truncate">{r.personId}</span>
                  <span className="text-text-tertiary">{r.fetched} consultades</span>
                  {r.created > 0 && <span className="text-green-600">+{r.created} noves</span>}
                  {r.updated > 0 && <span className="text-blue-600">+{r.updated} text</span>}
                  {r.skipped > 0 && <span className="text-text-tertiary">{r.skipped} ja existents</span>}
                  {r.errors > 0 && <span className="text-red-500">{r.errors} errors</span>}
                </div>
                {r.errorSamples && r.errorSamples.length > 0 && (
                  <div className="ml-[152px] space-y-2">
                    {r.errorSamples.map((e, i) => (
                      <p key={i} className="text-[11px] text-red-400 font-mono">
                        {e.expedient} / {e.actuacio}: {e.message}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Re-extract */}
      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-4">RE-EXTRACCIÓ DE TEXTOS</p>
        <p className="text-[13px] text-text-secondary mb-12">
          Torna a extreure el text dels PDFs desats en disc per a totes les intervencions,
          aplicant el filtratge per intervinent. Útil per actualitzar registres antics.
        </p>
        <Button
          size="sm"
          variant="secondary"
          onClick={handleReextract}
          loading={reextracting}
          disabled={reextracting || syncing}
        >
          <ScanText size={13} />
          {reextracting ? "Re-extraient..." : "Re-extreure textos"}
        </Button>

        {reextractProgress && (
          <div className="mt-12 space-y-8">
            {/* Progress bar */}
            <div className="w-full h-[4px] bg-border rounded-full overflow-hidden">
              <div
                className="h-full bg-text-primary transition-all duration-200"
                style={{ width: `${reextractPct}%` }}
              />
            </div>
            <div className="flex items-center gap-16 text-[12px] text-text-secondary">
              <span className="text-text-tertiary">
                {reextractProgress.updated + reextractProgress.skipped + reextractProgress.errors}
                {" / "}
                {reextractProgress.total}
              </span>
              {reextractProgress.updated > 0 && (
                <span className="text-green-600">{reextractProgress.updated} actualitzades</span>
              )}
              {reextractProgress.skipped > 0 && (
                <span className="text-text-tertiary">{reextractProgress.skipped} sense text</span>
              )}
              {reextractProgress.errors > 0 && (
                <span className="text-red-500">{reextractProgress.errors} errors</span>
              )}
              {reextractProgress.type === "done" && (
                <span className="text-text-primary font-medium">Completat</span>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Meilisearch reindex */}
      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-4">MEILISEARCH</p>
        <p className="text-[13px] text-text-secondary mb-12">
          Reindexa els documents canviats des de l&apos;última sincronització. &quot;Reindexar tot&quot; força
          un rebuild complet de l&apos;índex (només cal si sembla corrupte).
        </p>
        <div className="flex items-center gap-10">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => handleReindex(false)}
            loading={reindexing}
            disabled={reindexing || syncing || reextracting}
          >
            <Search size={13} />
            {reindexing ? "Reindexant..." : "Reindexar canvis"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => handleReindex(true)}
            loading={reindexing}
            disabled={reindexing || syncing || reextracting}
          >
            Reindexar tot
          </Button>
        </div>
        {reindexResult && (
          <div className="mt-12 flex items-center gap-16 text-[12px] text-text-secondary">
            {reindexResult.queued ? (
              <span className="text-green-600">{reindexResult.enqueued} encuats — veure estat a la cua més avall</span>
            ) : (
              <>
                <span className="text-green-600">{reindexResult.indexed} indexats</span>
                <span className="text-text-tertiary">de {reindexResult.total}</span>
                {!!reindexResult.errors && <span className="text-red-500">{reindexResult.errors} errors</span>}
              </>
            )}
          </div>
        )}
      </section>

      {/* Embeddings */}
      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-4">EMBEDDINGS</p>
        <p className="text-[13px] text-text-secondary mb-12">
          Genera vectors d&apos;embedding per a totes les intervencions sense vectoritzar.
          Els embeddings permeten la cerca semàntica i l&apos;enviament de context rellevant a la IA.
        </p>

        {/* Estadístiques */}
        {embeddingStats && !embeddingRunning && !embeddingDone && (
          <div className="flex items-center gap-16 mb-12 text-[12px] text-text-secondary">
            <span className="text-text-tertiary">
              <span className="font-medium text-text-primary">{embeddingStats.withEmbedding}</span>
              {" / "}
              {embeddingStats.total} vectoritzades
            </span>
            {embeddingStats.pending > 0 && (
              <span className="text-amber-600 font-medium">{embeddingStats.pending} pendents</span>
            )}
            {embeddingStats.pending === 0 && (
              <span className="text-green-600 font-medium">Tot al dia</span>
            )}
            <span className="text-text-tertiary font-mono text-[11px]">
              {embeddingStats.provider} · {embeddingStats.model}
            </span>
          </div>
        )}

        <Button
          size="sm"
          variant="secondary"
          onClick={handleGenerateEmbeddings}
          loading={embeddingRunning}
          disabled={embeddingRunning || syncing || reextracting || reindexing}
        >
          <BrainCircuit size={13} />
          {embeddingRunning ? "Generant embeddings..." : "Generar embeddings"}
        </Button>

        {/* Resultat */}
        {embeddingDone && !embeddingRunning && (
          <div className="mt-12 space-y-6">
            <div className="w-full h-[6px] bg-border rounded-full overflow-hidden">
              <div className="h-full bg-green-500 w-full" />
            </div>
            <div className="flex flex-wrap items-center gap-16 text-[12px] text-text-secondary">
              {embeddingDone.queued ? (
                <span className="text-green-600 font-medium">{embeddingDone.enqueued} encuats — veure estat a la cua més avall</span>
              ) : (
                <>
                  <span className="text-green-600 font-medium">{embeddingDone.done} generats</span>
                  {!!embeddingDone.errors && <span className="text-red-500">{embeddingDone.errors} errors</span>}
                </>
              )}
              <span className="text-text-tertiary font-mono text-[11px]">{embeddingDone.model}</span>
            </div>
          </div>
        )}
      </section>

      {/* Servidor local de GPU (transcripció i LLM propis) */}
      <ServeiLocalPanel />

      {/* Cua de feines en segon pla */}
      <QueueStatusPanel />

      {/* Import PR */}
      <ImportPRSection />

      {/* Import */}
      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-4">IMPORTACIÓ INTERVENCIONS</p>
        <p className="text-[13px] text-text-secondary mb-12">
          Importa intervencions des d&apos;un fitxer CSV o Excel.
        </p>
        <Link
          href="/admin/import"
          className="inline-flex items-center gap-6 text-[13px] font-medium px-12 py-8 rounded-card border border-border text-text-secondary hover:text-text-primary hover:border-text-tertiary transition-colors"
        >
          <FileUp size={13} />
          Anar a importació
        </Link>
      </section>

      {/* Backups */}
      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-4">CÒPIES DE SEGURETAT</p>
        <p className="text-[13px] text-text-secondary mb-12">
          Dump xifrat de la base de dades cada dia a les 02:30, amb verificació automàtica i un
          simulacre real de restauració el dia 1 de cada mes. Es guarden els backups dels últims
          7 dies i una còpia mensual que dura un mes.
        </p>
        <div className="flex flex-wrap items-center gap-8">
          <Button size="sm" variant="secondary" onClick={handleRunBackup} loading={backupRunning} disabled={restoring}>
            <Database size={13} />
            {backupRunning ? "Fent backup..." : "Executar backup ara"}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => importInputRef.current?.click()}
            loading={importProgress !== null}
            disabled={restoring}
          >
            <FileUp size={13} />
            {importProgress !== null ? `Pujant... ${importProgress}%` : "Importar backup"}
          </Button>
          <input
            ref={importInputRef}
            type="file"
            accept=".enc,.dump"
            className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleImportFile(f); }}
          />
        </div>
        <p className="mt-6 text-[11px] text-text-tertiary">
          S&apos;accepten backups de Clio (.dump.enc, xifrats amb la mateixa ENCRYPTION_KEY) o dumps
          de PostgreSQL en format personalitzat (pg_dump -Fc).
        </p>

        {restoreJob && (
          <div
            role="status"
            className={`mt-12 rounded-card border px-12 py-8 text-[12px] ${
              restoreJob.state === "error"
                ? "border-red-300 text-red-600"
                : restoreJob.state === "done"
                  ? "border-green-300 text-green-700"
                  : "border-border text-text-secondary"
            }`}
          >
            <div className="flex items-center gap-6">
              {restoreJob.state === "running" && <Loader2 size={12} className="animate-spin" />}
              <span>
                Restauració de <span className="font-mono">{restoreJob.name}</span>: {restoreJob.phase}
              </span>
            </div>
            {restoreJob.safetyBackup && (
              <p className="mt-4 text-text-tertiary">
                Backup de seguretat previ: <span className="font-mono">{restoreJob.safetyBackup}</span>
              </p>
            )}
            {restoreJob.error && <p className="mt-4 break-words">{restoreJob.error}</p>}
          </div>
        )}

        {backupStatus && (
          <div className="mt-12 space-y-6 text-[12px]">
            <div className="flex items-center gap-8">
              <span className="text-text-tertiary w-[110px] shrink-0">Últim backup</span>
              {backupStatus.lastBackup ? (
                <>
                  <span className={backupStatus.lastBackup.outcome === "SUCCESS" ? "text-green-600" : "text-red-500"}>
                    {new Date(backupStatus.lastBackup.timestamp).toLocaleString("ca-ES")}
                  </span>
                  {backupStatus.lastBackup.details?.sizeBytes != null && (
                    <span className="text-text-tertiary">
                      ({formatBytes(Number(backupStatus.lastBackup.details.sizeBytes))})
                    </span>
                  )}
                </>
              ) : (
                <span className="text-text-tertiary">Cap encara</span>
              )}
            </div>
            <div className="flex items-center gap-8">
              <span className="text-text-tertiary w-[110px] shrink-0">Simulacre restauració</span>
              {backupStatus.lastDrill ? (
                <span className={backupStatus.lastDrill.outcome === "SUCCESS" ? "text-green-600" : "text-red-500"}>
                  {new Date(backupStatus.lastDrill.timestamp).toLocaleString("ca-ES")}
                </span>
              ) : (
                <span className="text-text-tertiary">Cap encara (mensual, dia 1)</span>
              )}
            </div>
          </div>
        )}

        {backupList && backupList.length > 0 && (
          <div className="mt-16">
            <p className="text-[12px] text-text-tertiary mb-6">Backups disponibles</p>
            <ul className="divide-y divide-border border border-border rounded-card text-[12px]">
              {backupList.map((b) => (
                <li key={b.name} className="flex flex-wrap items-center gap-8 px-12 py-6">
                  <span className="text-text-primary">{new Date(b.createdAt).toLocaleString("ca-ES")}</span>
                  <span className="text-text-tertiary">{BACKUP_KIND_LABEL[b.kind]}</span>
                  <span className="text-text-tertiary">{formatBytes(b.sizeBytes)}</span>
                  {b.copies > 1 && <span className="text-text-tertiary">{b.copies} còpies</span>}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ml-auto"
                    onClick={() => handleRestore(b.name)}
                    disabled={restoring || backupRunning || importProgress !== null}
                  >
                    Restaurar
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}

// ─── Cua de feines en segon pla (BullMQ) ───────────────────────────────────────

interface QueueCounts {
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
}

const QUEUE_LABELS: Record<string, string> = {
  ocr: "OCR / IA Drive",
  embeddings: "Embeddings",
  reindex: "Reindexació Meilisearch",
};

function QueueStatusPanel() {
  const { success: toastSuccess, error: toastError } = useToast();
  const [enabled, setEnabled] = useState(true);
  const [queues, setQueues] = useState<Record<string, QueueCounts | null>>({});
  const [retrying, setRetrying] = useState<string | null>(null);

  async function loadStatus() {
    try {
      const res = await fetch("/api/admin/queues/status");
      if (!res.ok) return;
      const data = await res.json();
      setEnabled(data.enabled);
      setQueues(data.queues ?? {});
    } catch {}
  }

  useEffect(() => {
    loadStatus();
    const interval = setInterval(loadStatus, 5000);
    return () => clearInterval(interval);
  }, []);

  async function handleRetryFailed(name: string) {
    setRetrying(name);
    try {
      const res = await fetch(`/api/admin/queues/${name}/retry-failed`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
      toastSuccess(`${data.retried} job${data.retried === 1 ? "" : "s"} reintentat${data.retried === 1 ? "" : "s"}`);
      await loadStatus();
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error reintentant");
    } finally {
      setRetrying(null);
    }
  }

  if (!enabled) {
    return (
      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-4">CUA DE FEINES EN SEGON PLA</p>
        <p className="text-[13px] text-text-secondary">
          Redis no està configurat (REDIS_URL) — OCR, embeddings i reindexació es processen inline sense cua.
        </p>
      </section>
    );
  }

  return (
    <section>
      <p className="text-section-label uppercase text-text-tertiary mb-4">CUA DE FEINES EN SEGON PLA</p>
      <div className="space-y-8">
        {Object.entries(queues).map(([name, counts]) => (
          <Card key={name}>
            <div className="flex items-center justify-between gap-12 flex-wrap">
              <p className="text-[13px] font-medium text-text-primary">{QUEUE_LABELS[name] ?? name}</p>
              {counts ? (
                <div className="flex items-center gap-14 text-[12px] text-text-secondary">
                  <span className="text-text-tertiary">{counts.waiting} en espera</span>
                  <span className="text-blue-600">{counts.active} actius</span>
                  <span className="text-green-600">{counts.completed} completats</span>
                  {counts.failed > 0 && <span className="text-red-500">{counts.failed} fallits</span>}
                  {counts.failed > 0 && (
                    <Button size="sm" variant="ghost" onClick={() => handleRetryFailed(name)} loading={retrying === name}>
                      Reintentar fallits
                    </Button>
                  )}
                </div>
              ) : (
                <span className="text-[12px] text-text-tertiary">No disponible</span>
              )}
            </div>
          </Card>
        ))}
      </div>
    </section>
  );
}

// ─── Import PR Section ────────────────────────────────────────────────────────

function ImportPRSection() {
  const { success: toastSuccess, error: toastError } = useToast();
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [genEmb, setGenEmb] = useState(false);
  const [embDone, setEmbDone] = useState<{ enqueued?: number; done?: number; errors?: number; model: string; queued: boolean } | null>(null);
  const [embStats, setEmbStats] = useState<{ total: number; withEmbedding: number; pending: number; provider: string; model: string } | null>(null);
  const [importResult, setImportResult] = useState<{ created: number; errors: number } | null>(null);

  // AI processing state
  const [aiRunning, setAiRunning] = useState(false);
  const [aiProgress, setAiProgress] = useState<{ done: number; errors: number; skipped: number; total: number; currentTitol?: string; subpropostes?: number; status?: string } | null>(null);
  const [aiDone, setAiDone] = useState<{ done: number; skipped: number; errors: number } | null>(null);
  const [aiStats, setAiStats] = useState<{ total: number; processed: number; pending: number } | null>(null);
  const [reprocessAll, setReprocessAll] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/embeddings/generate-pr")
      .then((r) => r.ok ? r.json() : null)
      .then((d) => d && setEmbStats(d))
      .catch(() => {});
    fetch("/api/propostes-resolucio/process-ai")
      .then((r) => r.ok ? r.json() : null)
      .then((d) => d && setAiStats(d))
      .catch(() => {});
  }, [embDone, aiDone]);

  async function handleFiles(files: FileList | File[]) {
    const pdfFiles = Array.from(files).filter((f) => /\.(pdf|docx|doc|txt)$/i.test(f.name));
    if (!pdfFiles.length) { toastError("Selecciona fitxers PDF, DOCX o TXT"); return; }
    setImporting(true); setImportResult(null);
    try {
      const fd = new FormData();
      pdfFiles.forEach((f) => fd.append("files", f));
      const res = await fetch("/api/import/propostes-resolucio", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error important");
      setImportResult({ created: data.created, errors: data.errors });
      if (data.created > 0) toastSuccess(`${data.created} proposta${data.created > 1 ? "es" : ""} importada${data.created > 1 ? "es" : ""}`);
      if (data.errors > 0) toastError(`${data.errors} error${data.errors > 1 ? "s" : ""} d'importació`);
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error important");
    } finally {
      setImporting(false);
    }
  }

  async function handleProcessAI() {
    setAiRunning(true); setAiProgress(null); setAiDone(null);
    try {
      const res = await fetch("/api/propostes-resolucio/process-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ onlyUnprocessed: !reprocessAll }),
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
            if (msg.type === "progress") setAiProgress({ done: msg.done, errors: msg.errors, skipped: msg.skipped, total: msg.total, currentTitol: msg.currentTitol, subpropostes: msg.subpropostes, status: msg.status });
            else if (msg.type === "done") {
              setAiDone({ done: msg.done, skipped: msg.skipped, errors: msg.errors });
              setAiProgress(null);
              if (msg.errors > 0) toastError(`Processament IA: ${msg.done} OK, ${msg.errors} errors`);
              else toastSuccess(`${msg.done} proposta${msg.done !== 1 ? "es" : ""} processada${msg.done !== 1 ? "es" : ""} amb IA`);
            }
            else if (msg.type === "error") throw new Error(msg.error);
          } catch {}
        }
      }
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error processant amb IA");
    } finally {
      setAiRunning(false);
    }
  }

  async function handleGenerateEmbPR() {
    setGenEmb(true); setEmbDone(null);
    try {
      const res = await fetch("/api/embeddings/generate-pr", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
      setEmbDone(data);
      toastSuccess(data.queued ? `${data.enqueued} embeddings PR encuats` : `Embeddings PR: ${data.done} generats`);
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error generant embeddings");
    } finally {
      setGenEmb(false);
    }
  }

  return (
    <section>
      <p className="text-section-label uppercase text-text-tertiary mb-4">IMPORTACIÓ PROPOSTES DE RESOLUCIÓ</p>
      <p className="text-[13px] text-text-secondary mb-12">
        Importa propostes de resolució des de fitxers PDF. El text s&apos;extreu automàticament del PDF.
        Normalment els fitxers es troben a <span className="font-mono text-[12px] bg-background border border-border px-6 py-1 rounded">Attachments-Fwd_ PRs</span>.
      </p>

      {/* Drop zone */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files) handleFiles(e.dataTransfer.files); }}
        onClick={() => fileInputRef.current?.click()}
        className={`relative cursor-pointer border-2 border-dashed rounded-card p-20 text-center transition-all ${
          dragging ? "border-brand bg-brand-light" : "border-border hover:border-text-tertiary hover:bg-surface"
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
            <Loader2 size={16} className="animate-spin text-brand" />
            <span className="text-[13px]">Processant documents...</span>
          </div>
        ) : (
          <div className="space-y-6">
            <FileUp size={22} className="mx-auto text-text-tertiary" />
            <p className="text-[13px] font-medium text-text-secondary">Arrossega fitxers o fes clic per seleccionar</p>
            <p className="text-[11px] text-text-tertiary">Formats acceptats: PDF · DOCX · TXT — pots importar-ne múltiples alhora</p>
          </div>
        )}
      </div>

      {importResult && (
        <div className="mt-10 flex items-center gap-16 text-[12px]">
          {importResult.created > 0 && <span className="text-green-600">{importResult.created} importades</span>}
          {importResult.errors > 0 && <span className="text-red-500">{importResult.errors} errors</span>}
        </div>
      )}

      {/* Import JSON estructurat */}
      <ImportJSONEstructurat />

      {/* AI Structural Processing */}
      <div className="mt-16 pt-14 border-t border-border space-y-10">
        <div className="flex items-start justify-between gap-12 flex-wrap">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary">Processament IA</p>
            <p className="text-[12px] text-text-secondary mt-3 max-w-md">
              Analitza el text amb IA i divideix cada document en propostes independents (presentador, comissió, exposició de motius, acords numerats, temes i etiquetes).
            </p>
          </div>
          {aiStats && !aiRunning && !aiDone && (
            <div className="text-right">
              <p className="text-[11px] text-text-tertiary">
                <span className="font-bold text-text-primary tabular-nums">{aiStats.processed}</span> / {aiStats.total} estructurades
              </p>
              {aiStats.pending > 0 && <p className="text-[11px] text-violet-600 font-medium">{aiStats.pending} pendents</p>}
              {aiStats.pending === 0 && aiStats.total > 0 && <p className="text-[11px] text-green-600 font-medium">Tot processat</p>}
            </div>
          )}
        </div>

        <div className="flex items-center gap-10 flex-wrap">
          <Button size="sm" onClick={handleProcessAI} loading={aiRunning} disabled={aiRunning}>
            <BrainCircuit size={13} />
            {aiRunning ? "Processant amb IA..." : (reprocessAll ? "Reprocessar totes" : "Processar pendents")}
          </Button>
          <label className="flex items-center gap-6 text-[12px] text-text-secondary cursor-pointer select-none">
            <input type="checkbox" checked={reprocessAll} onChange={(e) => setReprocessAll(e.target.checked)} className="rounded border-border" />
            Reprocessar totes (sobreescriu)
          </label>
        </div>

        {(aiRunning || aiProgress) && aiProgress && (
          <div className="space-y-6">
            <div className="w-full h-[5px] bg-border rounded-full overflow-hidden">
              <div className="h-full bg-gradient-to-r from-violet-500 to-purple-600 transition-all duration-300"
                style={{ width: aiProgress.total > 0 ? `${Math.round(((aiProgress.done + aiProgress.errors + aiProgress.skipped) / aiProgress.total) * 100)}%` : "0%" }} />
            </div>
            <div className="flex gap-12 text-[12px] text-text-secondary flex-wrap">
              <span className="tabular-nums">{aiProgress.done + aiProgress.errors + aiProgress.skipped} / {aiProgress.total}</span>
              {aiProgress.done > 0 && <span className="text-green-600">{aiProgress.done} estructurades</span>}
              {aiProgress.skipped > 0 && <span className="text-text-tertiary">{aiProgress.skipped} sense text</span>}
              {aiProgress.errors > 0 && <span className="text-red-500">{aiProgress.errors} errors</span>}
            </div>
            {aiProgress.currentTitol && (
              <p className="text-[11px] text-text-tertiary truncate font-mono flex items-center gap-6">
                {aiProgress.status === "processing" && <Loader2 size={10} className="animate-spin text-violet-500 flex-shrink-0" />}
                {aiProgress.status === "ok" && <span className="text-green-500 flex-shrink-0">✓</span>}
                {aiProgress.status === "error" && <span className="text-red-500 flex-shrink-0">✗</span>}
                <span className="truncate">{aiProgress.currentTitol}</span>
                {aiProgress.subpropostes !== undefined && aiProgress.subpropostes > 1 && (
                  <span className="ml-2 text-violet-600 flex-shrink-0">({aiProgress.subpropostes} propostes)</span>
                )}
              </p>
            )}
          </div>
        )}

        {aiDone && !aiRunning && (
          <div className="space-y-4">
            <div className="w-full h-[5px] bg-border rounded-full overflow-hidden"><div className="h-full bg-green-500 w-full" /></div>
            <div className="flex gap-12 text-[12px]">
              <span className="text-green-600 font-medium">{aiDone.done} estructurades</span>
              {aiDone.skipped > 0 && <span className="text-text-tertiary">{aiDone.skipped} sense text</span>}
              {aiDone.errors > 0 && <span className="text-red-500">{aiDone.errors} errors</span>}
            </div>
          </div>
        )}
      </div>

      {/* Embeddings PR */}
      <div className="mt-16 pt-14 border-t border-border space-y-8">
        <p className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary">Embeddings de Propostes</p>

        {embStats && !genEmb && !embDone && (
          <div className="flex items-center gap-16 text-[12px] text-text-secondary">
            <span className="text-text-tertiary">
              <span className="font-medium text-text-primary">{embStats.withEmbedding}</span>{" / "}{embStats.total} vectoritzades
            </span>
            {embStats.pending > 0 && <span className="text-amber-600 font-medium">{embStats.pending} pendents</span>}
            {embStats.pending === 0 && embStats.total > 0 && <span className="text-green-600 font-medium">Tot al dia</span>}
          </div>
        )}

        <Button size="sm" variant="secondary" onClick={handleGenerateEmbPR} loading={genEmb} disabled={genEmb}>
          <BrainCircuit size={13} />
          {genEmb ? "Generant..." : "Generar embeddings de PR"}
        </Button>

        {embDone && !genEmb && (
          <div className="space-y-4">
            <div className="w-full h-[5px] bg-border rounded-full overflow-hidden"><div className="h-full bg-green-500 w-full" /></div>
            <div className="flex gap-12 text-[12px]">
              {embDone.queued ? (
                <span className="text-green-600 font-medium">{embDone.enqueued} encuats — veure estat a la cua més avall</span>
              ) : (
                <>
                  <span className="text-green-600 font-medium">{embDone.done} generats</span>
                  {!!embDone.errors && <span className="text-red-500">{embDone.errors} errors</span>}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

// ─── Import JSON estructurat (PR ja parseades) ────────────────────────────────

const JSON_FORMAT_EXAMPLE = `{
  "propostes": [
    {
      "filename": "250SOS00001 - Foment del mecenatge esportiu.docx",
      "numero": "250SOS18062500001",
      "data": "2025-06-18",
      "titol": "Proposta sobre el foment del mecenatge esportiu",
      "estat": "PRESENTADA",
      "estructura": {
        "referencia": "250SOS18062500001",
        "presentador": "Sílvia Orriols Serra",
        "carrec": "presidenta-portaveu del Grup Mixt",
        "comissio": "Comissió d'Esports",
        "articles": "167 i 168",
        "tipusDocument": "individual",
        "tramRelacionat": null,
        "titolPrincipal": "Foment del mecenatge esportiu",
        "subpropostes": [
          {
            "numero": null,
            "titol": "Foment del mecenatge esportiu",
            "exposicioMotius": [
              "Paràgraf 1...",
              "Paràgraf 2..."
            ],
            "acords": [
              { "numero": "1", "text": "Acord 1..." },
              { "numero": "2", "text": "Acord 2..." }
            ],
            "destinatari": "Govern de la Generalitat"
          }
        ],
        "data": "2025-06-18",
        "signatari": "Sílvia Orriols Serra",
        "resum": "Resum de 2-3 frases del contingut.",
        "temesPrincipals": ["esport", "mecenatge", "fiscalitat"],
        "tags": ["mecenatge esportiu", "IRPF", "esport base"]
      }
    }
  ],
  "replaceExisting": false
}`;

function ImportJSONEstructurat() {
  const { success: toastSuccess, error: toastError } = useToast();
  const [importing, setImporting] = useState(false);
  const [showFormat, setShowFormat] = useState(false);
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [result, setResult] = useState<{ created: number; updated: number; errors: number; total: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function handleJSONFile(file: File) {
    setImporting(true); setResult(null);
    try {
      const text = await file.text();
      let parsed;
      try { parsed = JSON.parse(text); } catch { throw new Error("El fitxer no és un JSON vàlid"); }
      if (!Array.isArray(parsed?.propostes)) throw new Error('El JSON ha de contenir un camp "propostes" (array)');

      const res = await fetch("/api/import/propostes-estructurades", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...parsed, replaceExisting }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Error ${res.status}`);

      setResult({ created: data.created, updated: data.updated, errors: data.errors, total: data.total });
      const msg = `${data.created} noves, ${data.updated} actualitzades${data.errors > 0 ? `, ${data.errors} errors` : ""}`;
      if (data.errors > 0) toastError(`Importació JSON: ${msg}`);
      else toastSuccess(`Importació JSON: ${msg}`);
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error important JSON");
    } finally {
      setImporting(false);
    }
  }

  async function copyExample() {
    try {
      await navigator.clipboard.writeText(JSON_FORMAT_EXAMPLE);
      toastSuccess("Exemple copiat al porta-retalls");
    } catch {
      toastError("No s'ha pogut copiar");
    }
  }

  return (
    <div className="mt-16 pt-14 border-t border-border space-y-10">
      <div className="flex items-start justify-between gap-12 flex-wrap">
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary">Importació JSON estructurat</p>
          <p className="text-[12px] text-text-secondary mt-3 max-w-md">
            Importa propostes ja parseejades directament a la BD. Útil per migrar dades preparades fora del sistema.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-10 flex-wrap relative">
        <Button size="sm" variant="secondary" onClick={() => fileInputRef.current?.click()} loading={importing} disabled={importing}>
          <FileUp size={13} />
          {importing ? "Important..." : "Importar JSON estructurat"}
        </Button>

        {/* Info button amb bocadillo */}
        <div className="relative">
          <button
            onClick={() => setShowFormat((v) => !v)}
            className={`w-[28px] h-[28px] rounded-full border flex items-center justify-center transition-colors ${
              showFormat
                ? "border-violet-400 bg-violet-100 text-violet-700"
                : "border-border bg-surface text-text-tertiary hover:text-violet-700 hover:border-violet-300"
            }`}
            title="Veure format esperat del JSON"
          >
            <Info size={13} />
          </button>

          {showFormat && (
            <>
              {/* Backdrop per tancar el popover */}
              <div className="fixed inset-0 z-[40]" onClick={() => setShowFormat(false)} />

              {/* Bocadillo */}
              <div className="absolute z-[41] top-[36px] left-1/2 -translate-x-1/2 w-[640px] max-w-[90vw] bg-surface border border-violet-200 rounded-card shadow-card-lg overflow-hidden">
                {/* Arrow */}
                <div className="absolute -top-[7px] left-1/2 -translate-x-1/2 w-[12px] h-[12px] bg-surface border-l border-t border-violet-200 rotate-45" />

                <div className="relative bg-gradient-to-r from-violet-50 to-purple-50 border-b border-violet-100 px-14 py-10 flex items-center justify-between gap-8">
                  <div className="flex items-center gap-8">
                    <div className="w-[24px] h-[24px] rounded-card bg-violet-500 text-white flex items-center justify-center">
                      <FileText size={11} />
                    </div>
                    <p className="text-[12px] font-semibold text-violet-900">Format del JSON</p>
                  </div>
                  <div className="flex items-center gap-6">
                    <button
                      onClick={copyExample}
                      className="flex items-center gap-4 text-[10px] font-medium text-violet-700 hover:text-violet-900 bg-white/70 hover:bg-white px-8 py-[3px] rounded-pill border border-violet-200 transition-colors"
                    >
                      Copiar exemple
                    </button>
                    <button onClick={() => setShowFormat(false)} className="text-violet-400 hover:text-violet-700">
                      <X size={13} />
                    </button>
                  </div>
                </div>

                <div className="px-14 py-12 space-y-8 text-[12px] text-text-secondary">
                  <p>
                    El JSON ha de tenir un camp arrel <code className="px-4 py-[1px] bg-background border border-border rounded text-[11px] font-mono text-violet-700">propostes</code> (array) i, opcionalment,{" "}
                    <code className="px-4 py-[1px] bg-background border border-border rounded text-[11px] font-mono text-violet-700">replaceExisting</code> (boolean).
                  </p>
                  <p>
                    Camps clau de cada proposta: <span className="text-text-primary font-medium">filename, numero, data (ISO YYYY-MM-DD), titol, estat, estructura</span>.
                  </p>
                  <p>
                    Dins de <span className="font-mono text-violet-700">estructura</span> hi van: referencia, presentador, càrrec, comissió, articles, tipusDocument (<span className="font-mono">individual | subsegüent_debat | transaccional</span>), subpropostes (cada una amb exposicioMotius com array de paràgrafs i acords numerats), resum, temesPrincipals, tags.
                  </p>
                </div>

                <div className="border-t border-violet-100 bg-background">
                  <p className="px-14 pt-8 pb-2 text-[10px] uppercase tracking-wider font-semibold text-text-tertiary">Exemple complet</p>
                  <pre className="px-14 pb-12 pt-4 text-[11px] font-mono text-text-primary leading-relaxed overflow-x-auto max-h-[360px] overflow-y-auto whitespace-pre">
{JSON_FORMAT_EXAMPLE}
                  </pre>
                </div>
              </div>
            </>
          )}
        </div>

        <label className="flex items-center gap-6 text-[12px] text-text-secondary cursor-pointer select-none">
          <input type="checkbox" checked={replaceExisting} onChange={(e) => setReplaceExisting(e.target.checked)} className="rounded border-border" />
          Sobreescriure si ja existeix
        </label>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleJSONFile(f);
            e.target.value = "";
          }}
        />
      </div>

      {result && (
        <div className="flex items-center gap-16 text-[12px] flex-wrap">
          {result.created > 0 && <span className="text-green-600 font-medium">{result.created} noves</span>}
          {result.updated > 0 && <span className="text-blue-600 font-medium">{result.updated} actualitzades</span>}
          {result.errors > 0 && <span className="text-red-500 font-medium">{result.errors} errors</span>}
          <span className="text-text-tertiary">de {result.total}</span>
        </div>
      )}
    </div>
  );
}

// ─── Parlament Persons Section ────────────────────────────────────────────────

function ParlamentPersonsSection() {
  const { data: persons, isLoading } = useParlamentPersons();
  const createPerson = useCreateParlamentPerson();
  const deletePerson = useDeleteParlamentPerson();
  const { success: toastSuccess, error: toastError } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [nom, setNom] = useState("");
  const [codiPersona, setCodiPersona] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await createPerson.mutateAsync({ nom: nom.trim(), codiPersona: codiPersona.trim() });
      setNom("");
      setCodiPersona("");
      setShowForm(false);
      toastSuccess("Persona afegida correctament");
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error afegint persona");
    }
  }

  async function handleDelete(id: string) {
    try {
      await deletePerson.mutateAsync(id);
      setConfirmDelete(null);
      toastSuccess("Persona eliminada");
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error eliminant persona");
    }
  }

  return (
    <section>
      <p className="text-section-label uppercase text-text-tertiary mb-4">PERSONES PARLAMENT</p>
      <p className="text-[13px] text-text-secondary mb-12">
        Persones seguides al Parlament de Catalunya per a la sincronització automàtica.
      </p>

      {isLoading ? (
        <div className="h-[40px] bg-surface border border-border rounded-card animate-pulse" />
      ) : (
        <div className="space-y-6 mb-12">
          {persons?.map((person) => (
            <div key={person.id} className="flex items-center justify-between gap-12 px-12 py-8 bg-surface border border-border rounded-card">
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-text-primary truncate">{person.nom}</p>
                <p className="text-[11px] text-text-tertiary">ID: {person.codiPersona}</p>
              </div>
              <div>
                {confirmDelete === person.id ? (
                  <div className="flex items-center gap-6">
                    <button
                      onClick={() => handleDelete(person.id)}
                      disabled={deletePerson.isPending}
                      className="text-[12px] text-red-500 font-medium hover:text-red-600 px-8 py-4 rounded-small border border-red-200"
                    >
                      Confirmar
                    </button>
                    <button
                      onClick={() => setConfirmDelete(null)}
                      className="text-[12px] text-text-tertiary px-8 py-4"
                    >
                      Cancel·lar
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirmDelete(person.id)}
                    className="flex items-center gap-4 text-[12px] px-8 py-4 rounded-small border border-border text-text-secondary hover:text-red-500 hover:border-red-300 transition-colors"
                  >
                    <Trash2 size={12} /> Eliminar
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {showForm ? (
        <Card>
          <form onSubmit={handleCreate} className="space-y-12">
            <div className="grid grid-cols-2 gap-12">
              <div>
                <label className="text-section-label uppercase text-text-tertiary block mb-4">Nom</label>
                <input
                  type="text"
                  value={nom}
                  onChange={(e) => setNom(e.target.value)}
                  required
                  placeholder="Nom complet de la persona"
                  className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none focus:border-text-primary"
                  autoFocus
                />
              </div>
              <div>
                <label className="text-section-label uppercase text-text-tertiary block mb-4">ID Parlament (codiPersona)</label>
                <input
                  type="text"
                  value={codiPersona}
                  onChange={(e) => setCodiPersona(e.target.value)}
                  required
                  placeholder="p.ex. 2510"
                  className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none focus:border-text-primary"
                />
              </div>
            </div>
            <div className="flex items-center gap-8">
              <Button type="submit" size="sm" loading={createPerson.isPending}>Afegir persona</Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowForm(false)}>Cancel·lar</Button>
            </div>
          </form>
        </Card>
      ) : (
        <button
          onClick={() => setShowForm(true)}
          className="flex items-center gap-6 text-[13px] text-text-secondary hover:text-text-primary transition-colors"
        >
          <Plus size={14} /> Nova persona
        </button>
      )}
    </section>
  );
}

