"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Bookmark, Clock, GitCompare, Loader2, Minus, Pencil, Plus, RotateCcw, X } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { diffDocuments, type DiffResult } from "@/lib/organigrama/diff";
import { normalizeDocument, type OrgDocument } from "@/lib/organigrama/types";
import { BTN_PRIMARY, INPUT } from "./controls";

interface Versio {
  id: string;
  nom: string | null;
  revisio: number;
  createdAt: string;
  creatPer: { id: string; name: string } | null;
}

function fmt(d: string): string {
  return new Date(d).toLocaleString("ca-ES", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function VersionsPanel({
  organigramaId,
  canEdit,
  onClose,
  onRestored,
  beforeRestore,
  getCurrentDoc,
}: {
  organigramaId: string;
  canEdit: boolean;
  onClose: () => void;
  onRestored: () => void;
  beforeRestore: () => Promise<void>;
  getCurrentDoc: () => OrgDocument;
}) {
  const toast = useToast();
  const [versions, setVersions] = useState<Versio[] | null>(null);
  const [nom, setNom] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [compare, setCompare] = useState<{ versio: Versio; diff: DiffResult } | null>(null);

  const doCompare = async (v: Versio) => {
    setBusy(`cmp-${v.id}`);
    try {
      const res = await fetch(`/api/organigrama/${organigramaId}/versions/${v.id}`, { cache: "no-store" });
      if (!res.ok) throw new Error("No s'ha pogut carregar la versió");
      const body = await res.json();
      setCompare({ versio: v, diff: diffDocuments(normalizeDocument(body.dades), getCurrentDoc()) });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(null);
    }
  };

  const load = useCallback(async () => {
    const res = await fetch(`/api/organigrama/${organigramaId}/versions`, { cache: "no-store" });
    setVersions(res.ok ? await res.json() : []);
  }, [organigramaId]);

  useEffect(() => {
    load();
  }, [load]);

  const create = async () => {
    if (!nom.trim()) return;
    setBusy("new");
    try {
      await beforeRestore(); // assegura que la versió inclou els darrers canvis
      const res = await fetch(`/api/organigrama/${organigramaId}/versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom: nom.trim() }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "No s'ha pogut desar la versió");
      setNom("");
      toast.success("Versió desada");
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(null);
    }
  };

  const restore = async (v: Versio) => {
    setBusy(v.id);
    try {
      await beforeRestore();
      const res = await fetch(`/api/organigrama/${organigramaId}/versions/${v.id}`, { method: "POST" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "No s'ha pogut restaurar");
      onRestored();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
      setBusy(null);
    }
  };

  return (
    <aside className="w-[300px] shrink-0 bg-surface border-l border-border flex flex-col min-h-0" aria-label="Historial de versions">
      <div className="h-[44px] px-16 border-b border-border flex items-center gap-8 shrink-0">
        <span className="text-[13px] font-semibold text-text-primary flex-1">Historial de versions</span>
        <button type="button" onClick={onClose} className="w-[28px] h-[28px] rounded-small flex items-center justify-center text-text-secondary hover:bg-background" aria-label="Tancar">
          <X size={15} />
        </button>
      </div>
      {canEdit && (
        <div className="p-16 border-b border-border space-y-8">
          <p className="text-[12px] text-text-secondary">Desa l&apos;estat actual amb un nom per poder-hi tornar.</p>
          <input className={INPUT} value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Ex.: Després del congrés 2026" maxLength={120} onKeyDown={(e) => e.key === "Enter" && create()} />
          <button type="button" className={`${BTN_PRIMARY} w-full`} onClick={create} disabled={!nom.trim() || busy === "new"}>
            {busy === "new" ? <Loader2 size={14} className="animate-spin" /> : <Bookmark size={14} />} Desa la versió
          </button>
        </div>
      )}
      {compare && <DiffView compare={compare} onBack={() => setCompare(null)} />}
      <div className={`flex-1 overflow-y-auto p-8 ${compare ? "hidden" : ""}`}>
        {versions === null && (
          <div className="p-16 flex justify-center text-text-tertiary">
            <Loader2 size={16} className="animate-spin" />
          </div>
        )}
        {versions?.length === 0 && (
          <p className="p-12 text-[12px] text-text-tertiary">
            Encara no hi ha versions. Se&apos;n crea una automàticament cada 30 minuts d&apos;edició.
          </p>
        )}
        {versions?.map((v) => (
          <div key={v.id} className="group px-8 py-8 rounded-small hover:bg-background flex items-start gap-8">
            {v.nom ? <Bookmark size={13} className="text-brand mt-2 shrink-0" /> : <Clock size={13} className="text-text-tertiary mt-2 shrink-0" />}
            <div className="flex-1 min-w-0">
              <p className={`text-[12px] truncate ${v.nom ? "font-medium text-text-primary" : "text-text-secondary"}`}>{v.nom ?? "Instantània automàtica"}</p>
              <p className="text-[11px] text-text-tertiary">
                {fmt(v.createdAt)}
                {v.creatPer ? ` · ${v.creatPer.name}` : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={() => doCompare(v)}
              disabled={!!busy}
              className="opacity-0 group-hover:opacity-100 focus:opacity-100 inline-flex items-center gap-4 h-[24px] px-8 rounded-small border border-border bg-surface text-[11px] hover:border-brand/40 disabled:opacity-40"
              title="Compara aquesta versió amb l'estat actual"
            >
              {busy === `cmp-${v.id}` ? <Loader2 size={11} className="animate-spin" /> : <GitCompare size={11} />}
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => restore(v)}
                disabled={!!busy}
                className="opacity-0 group-hover:opacity-100 focus:opacity-100 inline-flex items-center gap-4 h-[24px] px-8 rounded-small border border-border bg-surface text-[11px] hover:border-brand/40 disabled:opacity-40"
                title="Restaura aquesta versió (l'estat actual es desa abans a l'historial)"
              >
                {busy === v.id ? <Loader2 size={11} className="animate-spin" /> : <RotateCcw size={11} />} Restaurar
              </button>
            )}
          </div>
        ))}
      </div>
    </aside>
  );
}

function DiffView({ compare, onBack }: { compare: { versio: Versio; diff: DiffResult }; onBack: () => void }) {
  const { diff, versio } = compare;
  const empty = !diff.added.length && !diff.removed.length && !diff.changed.length;
  return (
    <div className="flex-1 overflow-y-auto p-12 space-y-12">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-4 text-[12px] text-brand hover:underline">
        <ArrowLeft size={12} /> Tornar a l&apos;historial
      </button>
      <div>
        <p className="text-[13px] font-semibold text-text-primary">Canvis des de «{versio.nom ?? "instantània automàtica"}»</p>
        <p className="text-[11px] text-text-tertiary">{fmt(versio.createdAt)} → ara</p>
      </div>
      {empty && <p className="text-[12px] text-text-secondary">No hi ha canvis de persones ni càrrecs.</p>}
      {diff.added.length > 0 && (
        <div>
          <p className="text-section-label uppercase text-green-700 mb-4">Afegits ({diff.added.length})</p>
          {diff.added.map((i) => (
            <p key={i.id} className="flex items-center gap-6 text-[12px] py-2">
              <Plus size={11} className="text-green-600 shrink-0" /> <span className="truncate">{i.label}</span>
              <span className="text-[10px] text-text-tertiary ml-auto shrink-0">{i.tipus}</span>
            </p>
          ))}
        </div>
      )}
      {diff.removed.length > 0 && (
        <div>
          <p className="text-section-label uppercase text-red-700 mb-4">Eliminats ({diff.removed.length})</p>
          {diff.removed.map((i) => (
            <p key={i.id} className="flex items-center gap-6 text-[12px] py-2">
              <Minus size={11} className="text-red-600 shrink-0" /> <span className="truncate line-through opacity-80">{i.label}</span>
              <span className="text-[10px] text-text-tertiary ml-auto shrink-0">{i.tipus}</span>
            </p>
          ))}
        </div>
      )}
      {diff.changed.length > 0 && (
        <div>
          <p className="text-section-label uppercase text-amber-700 mb-4">Modificats ({diff.changed.length})</p>
          {diff.changed.map((i) => (
            <div key={i.id} className="py-4">
              <p className="flex items-center gap-6 text-[12px] font-medium">
                <Pencil size={11} className="text-amber-600 shrink-0" /> <span className="truncate">{i.label}</span>
              </p>
              {i.canvis.map((c) => (
                <p key={c} className="text-[11px] text-text-secondary pl-16">{c}</p>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
