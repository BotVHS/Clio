"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Library, FileUp, Trash2, Download, Loader2, FileText, Image as ImageIcon, Square, CheckSquare } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { useMyPermissions } from "@/lib/hooks";
import { TIPUS_LABEL, formatSize, EstatBadge, type TipusDoc, type EstatDoc } from "@/components/coneixement/shared";
import { UploadProgressModal } from "@/components/coneixement/UploadProgressModal";

interface ConeixementDoc {
  id: string;
  nom: string;
  fitxerNom: string;
  tipus: TipusDoc;
  mimetype: string;
  mida: string;
  tags: string[];
  temesPrincipals: string[];
  processatEstat: EstatDoc;
  processatError: string | null;
  embeddingAt: string | null;
  createdAt: string;
  autor: { id: string; name: string };
}

export default function ConeixementPage() {
  const { success: toastSuccess, error: toastError } = useToast();
  const { data: myPerms } = useMyPermissions();
  const [docs, setDocs] = useState<ConeixementDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [tipus, setTipus] = useState<TipusDoc>("ALTRE");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkConfirm, setBulkConfirm] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [trackedUpload, setTrackedUpload] = useState<{ id: string; fitxerNom: string }[] | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const canEdit = myPerms?.effective?.["coneixement"] === "EDIT";
  const canDelete = myPerms?.effective?.["coneixement.eliminar"] === "EDIT";

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/coneixement");
      if (res.ok) setDocs(await res.json());
    } catch {
      toastError("Error carregant els documents");
    } finally {
      setLoading(false);
    }
  }, [toastError]);

  useEffect(() => { load(); }, [load]);

  // Poll mentre hi hagi documents pendents/processant-se
  useEffect(() => {
    const pending = docs.some((d) => d.processatEstat === "PROCESSANT" || d.processatEstat === "NO_PROCESSAT");
    if (pending && !pollRef.current) {
      pollRef.current = setInterval(load, 4000);
    } else if (!pending && pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    return () => { if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; } };
  }, [docs, load]);

  async function handleFiles(files: FileList | File[]) {
    const arr = Array.from(files);
    if (!arr.length) return;
    setUploading(true);
    try {
      const fd = new FormData();
      arr.forEach((f) => fd.append("files", f));
      fd.append("tipus", tipus);
      const res = await fetch("/api/coneixement", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error pujant documents");
      const created: { id: string; nom: string; fitxerNom: string }[] = data.created ?? [];
      if (created.length > 0) setTrackedUpload(created);
      if (data.errors?.length) toastError(`${data.errors.length} error(s): ${data.errors.map((e: { fitxer: string; error: string }) => e.fitxer).join(", ")}`);
      await load();
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error pujant documents");
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      const res = await fetch(`/api/coneixement/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Error eliminant");
      setConfirmDelete(null);
      await load();
      toastSuccess("Document eliminat");
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error eliminant");
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    setSelectedIds((prev) => (prev.size === docs.length ? new Set() : new Set(docs.map((d) => d.id))));
  }

  async function handleBulkDelete() {
    setBulkDeleting(true);
    try {
      const ids = Array.from(selectedIds);
      const results = await Promise.all(ids.map((id) => fetch(`/api/coneixement/${id}`, { method: "DELETE" })));
      const failed = results.filter((r) => !r.ok).length;
      setSelectedIds(new Set());
      setBulkConfirm(false);
      await load();
      if (failed > 0) toastError(`${failed} document(s) no s'han pogut eliminar`);
      else toastSuccess(`${ids.length} document(s) eliminats`);
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error eliminant documents");
    } finally {
      setBulkDeleting(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-24">
      <div>
        <h1 className="text-page-title flex items-center gap-10">
          <Library size={20} className="text-brand" />
          Base de Coneixement
        </h1>
        <p className="text-[13px] text-text-secondary mt-6">
          Puja el programa electoral, el programa marc, notes de premsa o qualsevol altre document de
          referència (PDF, imatge o text). El text s&apos;extreu automàticament (amb OCR si cal) i es
          vectoritza perquè Cerca IA i l&apos;MCP el facin servir com a context.
        </p>
      </div>

      {canEdit && (
        <section>
          <p className="text-section-label uppercase text-text-tertiary mb-12">Pujar document</p>
          <Card>
            <div className="flex items-center gap-10 mb-12">
              <label className="text-[12px] text-text-tertiary shrink-0">Tipus</label>
              <select
                value={tipus}
                onChange={(e) => setTipus(e.target.value as TipusDoc)}
                className="px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none"
              >
                {(Object.keys(TIPUS_LABEL) as TipusDoc[]).map((t) => (
                  <option key={t} value={t}>{TIPUS_LABEL[t]}</option>
                ))}
              </select>
            </div>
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
                accept=".pdf,.docx,.doc,.odt,.txt,.md,.jpg,.jpeg,.png,.webp"
                multiple
                className="hidden"
                onChange={(e) => e.target.files && handleFiles(e.target.files)}
              />
              {uploading ? (
                <div className="flex items-center justify-center gap-8 text-text-secondary">
                  <Loader2 size={16} className="animate-spin text-brand" />
                  <span className="text-[13px]">Pujant documents...</span>
                </div>
              ) : (
                <div className="space-y-6">
                  <FileUp size={22} className="mx-auto text-text-tertiary" />
                  <p className="text-[13px] font-medium text-text-secondary">Arrossega fitxers o fes clic per seleccionar</p>
                  <p className="text-[11px] text-text-tertiary">PDF · DOCX · ODT · TXT · imatges (JPG/PNG) — màxim 20 MB per fitxer</p>
                </div>
              )}
            </div>
          </Card>
        </section>
      )}

      <section>
        <div className="flex items-center justify-between mb-12">
          <p className="text-section-label uppercase text-text-tertiary">Documents</p>
          {canDelete && docs.length > 0 && (
            <button
              onClick={toggleSelectAll}
              className="flex items-center gap-6 text-[12px] text-text-tertiary hover:text-text-primary transition-colors"
            >
              {selectedIds.size === docs.length ? <CheckSquare size={14} /> : <Square size={14} />}
              Selecciona-ho tot
            </button>
          )}
        </div>

        {selectedIds.size > 0 && (
          <div className="flex items-center justify-between gap-12 mb-8 px-12 py-8 bg-surface border border-border rounded-card">
            <span className="text-[13px] text-text-secondary">{selectedIds.size} seleccionat{selectedIds.size > 1 ? "s" : ""}</span>
            {bulkConfirm ? (
              <div className="flex items-center gap-6">
                <span className="text-[12px] text-text-tertiary">Segur?</span>
                <button
                  onClick={handleBulkDelete}
                  disabled={bulkDeleting}
                  className="text-[12px] text-red-500 font-medium hover:text-red-600 px-8 py-4 rounded-small border border-red-200 disabled:opacity-50"
                >
                  {bulkDeleting ? "Eliminant..." : "Confirmar"}
                </button>
                <button onClick={() => setBulkConfirm(false)} className="text-[12px] text-text-tertiary px-8 py-4">
                  Cancel·lar
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-6">
                <button onClick={() => setSelectedIds(new Set())} className="text-[12px] text-text-tertiary px-8 py-4">
                  Desmarcar
                </button>
                <button
                  onClick={() => setBulkConfirm(true)}
                  className="flex items-center gap-6 text-[12px] text-red-500 font-medium hover:text-red-600 px-8 py-4 rounded-small border border-red-200"
                >
                  <Trash2 size={13} /> Eliminar seleccionats
                </button>
              </div>
            )}
          </div>
        )}

        {loading ? (
          <div className="space-y-8">
            {[1, 2].map((i) => <div key={i} className="h-[64px] bg-surface border border-border rounded-card animate-pulse" />)}
          </div>
        ) : docs.length === 0 ? (
          <p className="text-[13px] text-text-tertiary">Encara no s&apos;ha pujat cap document.</p>
        ) : (
          <div className="space-y-8">
            {docs.map((d) => (
              <Card key={d.id}>
                <div className="flex items-center justify-between gap-12">
                  <div className="flex items-center gap-12 min-w-0">
                    {canDelete && (
                      <button
                        onClick={() => toggleSelect(d.id)}
                        className="shrink-0 text-text-tertiary hover:text-text-primary transition-colors"
                        title="Seleccionar"
                      >
                        {selectedIds.has(d.id) ? <CheckSquare size={16} className="text-brand" /> : <Square size={16} />}
                      </button>
                    )}
                    <Link href={`/coneixement/${d.id}`} className="flex items-center gap-12 min-w-0 group">
                      <div className="w-[32px] h-[32px] rounded-full bg-background border border-border flex items-center justify-center shrink-0">
                        {d.mimetype.startsWith("image/") ? <ImageIcon size={15} className="text-text-tertiary" /> : <FileText size={15} className="text-text-tertiary" />}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-text-primary truncate group-hover:underline">{d.nom}</p>
                        <p className="text-[11px] text-text-tertiary truncate">
                          {TIPUS_LABEL[d.tipus]} · {formatSize(d.mida)} · {d.autor.name} · <EstatBadge estat={d.processatEstat} error={d.processatError} />
                        </p>
                      </div>
                    </Link>
                  </div>
                  <div className="flex items-center gap-6 shrink-0">
                    <a
                      href={`/api/coneixement/${d.id}/download`}
                      className="p-6 text-text-tertiary hover:text-text-primary transition-colors"
                      title="Descarregar"
                    >
                      <Download size={15} />
                    </a>
                    {canDelete && (
                      confirmDelete === d.id ? (
                        <div className="flex items-center gap-6">
                          <button onClick={() => handleDelete(d.id)} className="text-[12px] text-red-500 font-medium hover:text-red-600 px-8 py-4 rounded-small border border-red-200">
                            Confirmar
                          </button>
                          <button onClick={() => setConfirmDelete(null)} className="text-[12px] text-text-tertiary px-8 py-4">
                            Cancel·lar
                          </button>
                        </div>
                      ) : (
                        <button onClick={() => setConfirmDelete(d.id)} className="p-6 text-text-tertiary hover:text-red-500 transition-colors" title="Eliminar">
                          <Trash2 size={15} />
                        </button>
                      )
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {trackedUpload && (
        <UploadProgressModal
          docs={trackedUpload}
          onClose={() => { setTrackedUpload(null); load(); }}
        />
      )}
    </div>
  );
}
