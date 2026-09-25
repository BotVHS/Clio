"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Download, Trash2, Pencil, X, Check, FileText, Image as ImageIcon, AlertTriangle, Sparkles } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useMyPermissions } from "@/lib/hooks";
import { RelatedFilesCard } from "@/components/drive/RelatedFilesCard";
import { TIPUS_LABEL, formatSize, EstatBadge, type TipusDoc, type EstatDoc } from "@/components/coneixement/shared";

interface ConeixementDocDetail {
  id: string;
  nom: string;
  fitxerNom: string;
  tipus: TipusDoc;
  mimetype: string;
  mida: string;
  contingut: string | null;
  tags: string[];
  temesPrincipals: string[];
  processatEstat: EstatDoc;
  processatAt: string | null;
  processatError: string | null;
  embeddingAt: string | null;
  createdAt: string;
  updatedAt: string;
  autor: { id: string; name: string };
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("ca-ES", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export default function ConeixementDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { success: toastSuccess, error: toastError } = useToast();
  const { data: myPerms } = useMyPermissions();
  const [doc, setDoc] = useState<ConeixementDocDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editNom, setEditNom] = useState("");
  const [editTipus, setEditTipus] = useState<TipusDoc>("ALTRE");
  const [saving, setSaving] = useState(false);
  const [regenerantTitol, setRegenerantTitol] = useState(false);

  const canEdit = myPerms?.effective?.["coneixement"] === "EDIT";
  const canDelete = myPerms?.effective?.["coneixement.eliminar"] === "EDIT";

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/coneixement/${id}`);
      if (res.status === 404) { setNotFound(true); return; }
      if (res.ok) {
        const data = await res.json();
        setDoc(data);
        setEditNom(data.nom);
        setEditTipus(data.tipus);
      }
    } catch {
      toastError("Error carregant el document");
    } finally {
      setLoading(false);
    }
  }, [id, toastError]);

  useEffect(() => { load(); }, [load]);

  // Poll mentre s'estigui processant
  useEffect(() => {
    if (!doc || (doc.processatEstat !== "PROCESSANT" && doc.processatEstat !== "NO_PROCESSAT")) return;
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [doc, load]);

  async function handleSave() {
    setSaving(true);
    try {
      const res = await fetch(`/api/coneixement/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom: editNom, tipus: editTipus }),
      });
      if (!res.ok) throw new Error("Error desant els canvis");
      setEditing(false);
      await load();
      toastSuccess("Document actualitzat");
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error desant els canvis");
    } finally {
      setSaving(false);
    }
  }

  async function handleRegenerarTitol() {
    setRegenerantTitol(true);
    try {
      const res = await fetch(`/api/coneixement/${id}/regenerar-titol`, { method: "POST" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Error regenerant el títol");
      await load();
      toastSuccess("Títol regenerat");
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error regenerant el títol");
    } finally {
      setRegenerantTitol(false);
    }
  }

  async function handleDelete() {
    try {
      const res = await fetch(`/api/coneixement/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Error eliminant");
      toastSuccess("Document eliminat");
      router.push("/coneixement");
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error eliminant");
    }
  }

  if (notFound) {
    return (
      <div className="max-w-2xl">
        <p className="text-[14px] text-red-600">Document no trobat.</p>
        <Link href="/coneixement" className="text-[13px] text-brand hover:underline mt-8 inline-block">← Tornar a la Base de Coneixement</Link>
      </div>
    );
  }

  if (loading || !doc) {
    return (
      <div className="max-w-2xl space-y-16">
        <div className="h-[32px] w-[240px] bg-surface border border-border rounded-card animate-pulse" />
        <div className="h-[300px] bg-surface border border-border rounded-card animate-pulse" />
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-20">
      <Link href="/coneixement" className="flex items-center gap-6 text-[13px] text-text-tertiary hover:text-text-primary transition-colors w-fit">
        <ArrowLeft size={14} /> Base de Coneixement
      </Link>

      <div className="flex items-start justify-between gap-16">
        <div className="min-w-0 flex-1">
          {editing ? (
            <div className="space-y-8">
              <input
                value={editNom}
                onChange={(e) => setEditNom(e.target.value)}
                maxLength={200}
                className="w-full text-[19px] font-bold text-text-primary bg-background border border-border rounded-small px-10 py-6 outline-none focus:border-brand"
              />
              <select
                value={editTipus}
                onChange={(e) => setEditTipus(e.target.value as TipusDoc)}
                className="px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none"
              >
                {(Object.keys(TIPUS_LABEL) as TipusDoc[]).map((t) => (
                  <option key={t} value={t}>{TIPUS_LABEL[t]}</option>
                ))}
              </select>
              <div className="flex gap-8">
                <Button size="sm" onClick={handleSave} loading={saving}><Check size={13} /> Desar</Button>
                <Button size="sm" variant="secondary" onClick={() => { setEditing(false); setEditNom(doc.nom); setEditTipus(doc.tipus); }}>
                  <X size={13} /> Cancel·lar
                </Button>
              </div>
            </div>
          ) : (
            <>
              <h1 className="text-page-title flex items-center gap-10">
                {doc.mimetype.startsWith("image/") ? <ImageIcon size={18} className="text-text-tertiary shrink-0" /> : <FileText size={18} className="text-text-tertiary shrink-0" />}
                <span className="truncate">{doc.nom}</span>
              </h1>
              <p className="text-[13px] text-text-tertiary mt-6">
                {TIPUS_LABEL[doc.tipus]} · {formatSize(doc.mida)} · pujat per {doc.autor.name} el {formatDate(doc.createdAt)}
              </p>
            </>
          )}
        </div>

        {!editing && (
          <div className="flex items-center gap-6 shrink-0">
            <a href={`/api/coneixement/${doc.id}/download`} className="p-8 text-text-tertiary hover:text-text-primary transition-colors" title="Descarregar original">
              <Download size={16} />
            </a>
            {canEdit && doc.contingut && (
              <button
                onClick={handleRegenerarTitol}
                disabled={regenerantTitol}
                className="p-8 text-text-tertiary hover:text-brand transition-colors disabled:opacity-50"
                title="Reprocessar títol amb IA"
              >
                <Sparkles size={16} className={regenerantTitol ? "animate-pulse" : ""} />
              </button>
            )}
            {canEdit && (
              <button onClick={() => setEditing(true)} className="p-8 text-text-tertiary hover:text-text-primary transition-colors" title="Editar">
                <Pencil size={16} />
              </button>
            )}
            {canDelete && (
              confirmDelete ? (
                <div className="flex items-center gap-6">
                  <button onClick={handleDelete} className="text-[12px] text-red-500 font-medium hover:text-red-600 px-10 py-6 rounded-small border border-red-200">Confirmar</button>
                  <button onClick={() => setConfirmDelete(false)} className="text-[12px] text-text-tertiary px-10 py-6">Cancel·lar</button>
                </div>
              ) : (
                <button onClick={() => setConfirmDelete(true)} className="p-8 text-text-tertiary hover:text-red-500 transition-colors" title="Eliminar">
                  <Trash2 size={16} />
                </button>
              )
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-16 text-[12px]">
        <EstatBadge estat={doc.processatEstat} error={doc.processatError} />
        {doc.embeddingAt && <span className="text-text-tertiary">Vectoritzat el {formatDate(doc.embeddingAt)}</span>}
        {doc.temesPrincipals.length > 0 && (
          <span className="text-text-tertiary truncate">Temes: {doc.temesPrincipals.join(", ")}</span>
        )}
      </div>

      {doc.processatEstat === "ERROR" && doc.processatError && (
        <div className="flex items-start gap-10 px-14 py-10 bg-red-50 border border-red-100 rounded-card">
          <AlertTriangle size={15} className="text-red-500 mt-1 shrink-0" />
          <p className="text-[13px] text-red-700">No s&apos;ha pogut processar el document: {doc.processatError}</p>
        </div>
      )}
      {(doc.processatEstat === "PROCESSANT" || doc.processatEstat === "NO_PROCESSAT") && (
        <p className="text-[13px] text-amber-700 bg-amber-50 border border-amber-200 rounded-card px-14 py-10">
          Encara s&apos;està extraient el text d&apos;aquest document (amb OCR si cal). Aquesta pàgina
          s&apos;actualitzarà automàticament.
        </p>
      )}

      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-12">Contingut extret</p>
        <Card>
          {doc.contingut ? (
            <p className="text-[14px] text-text-primary leading-relaxed whitespace-pre-wrap">{doc.contingut}</p>
          ) : (
            <p className="text-[13px] text-text-tertiary">Encara no hi ha text disponible per a aquest document.</p>
          )}
        </Card>
      </section>

      {/* Arxius del Drive vinculats */}
      <RelatedFilesCard entitatTipus="CONEIXEMENT" entitatId={doc.id} />
    </div>
  );
}
