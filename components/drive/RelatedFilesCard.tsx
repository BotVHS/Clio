"use client";

/**
 * Targeta "Arxius relacionats" per a les pàgines de detall de registres de Clio
 * (intervencions, propostes de resolució, coneixement…): mostra els fitxers del
 * Drive vinculats al registre (DriveEnllac) amb miniatura, els obre al Drive
 * (/arxius?obrir=<id>) i permet vincular-ne de nous amb un selector que cerca
 * al Drive (/api/drive/search). No es mostra si l'usuari no té accés al Drive.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FolderOpen, Link2, Loader2, Paperclip, Plus, Search, X } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { useMyPermissions } from "@/lib/hooks";
import { canGenerateThumbnail } from "@/lib/drive-file-types";
import type { DriveEnllacTipus } from "@/lib/drive-enllacos-core";
import { DriveIcon } from "./DriveIcon";
import { DriveSheet, EmptyState, btn, inputClass } from "./preview/ui";

interface RelatedFile {
  linkId: string;
  id: string;
  nom: string;
  tipus: "FITXER" | "CARPETA";
  mimetype: string | null;
  mida: string | null;
  updatedAt: string;
}

export interface SearchHit {
  id: string;
  nom: string;
  tipus: "FITXER" | "CARPETA";
  mimetype: string | null;
  resumIA?: string | null;
}

async function readError(res: Response, fallback: string): Promise<string> {
  const data = await res.json().catch(() => null);
  return (data && typeof data.error === "string" && data.error) || fallback;
}

function FileThumb({ file }: { file: Pick<RelatedFile, "id" | "nom" | "tipus" | "mimetype"> }) {
  const [failed, setFailed] = useState(false);
  const thumb = !failed && canGenerateThumbnail(file.mimetype, file.nom);
  return (
    <div className="relative w-full aspect-[4/3] rounded-small bg-background border border-border overflow-hidden flex items-center justify-center">
      {thumb ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/api/drive/thumb/${file.id}?w=320`}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <DriveIcon tipus={file.tipus} mimetype={file.mimetype} nom={file.nom} size={28} />
      )}
    </div>
  );
}

export function RelatedFilesCard({ entitatTipus, entitatId }: { entitatTipus: DriveEnllacTipus; entitatId: string }) {
  const { toast } = useToast();
  const { data: perms } = useMyPermissions();
  const canEdit = perms?.role === "ADMIN" || perms?.effective?.drive === "EDIT";

  const [files, setFiles] = useState<RelatedFile[] | null>(null);
  const [hidden, setHidden] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const sp = new URLSearchParams({ entitatTipus, entitatId });
      const res = await fetch(`/api/drive/links?${sp}`);
      // Sense accés al Drive (o al mòdul): la targeta no es mostra
      if (res.status === 401 || res.status === 403) { setHidden(true); return; }
      if (!res.ok) { setFiles([]); return; }
      const data = await res.json();
      setFiles(Array.isArray(data.files) ? data.files : []);
    } catch {
      setFiles([]);
    }
  }, [entitatTipus, entitatId]);

  useEffect(() => { load(); }, [load]);

  async function linkFile(hit: SearchHit) {
    setBusy(hit.id);
    try {
      const res = await fetch(`/api/drive/nodes/${hit.id}/links`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entitatTipus, entitatId }),
      });
      if (!res.ok) { toast(await readError(res, "No s'ha pogut vincular l'arxiu"), "error"); return; }
      toast("Arxiu vinculat", "success");
      setPickerOpen(false);
      await load();
    } finally {
      setBusy(null);
    }
  }

  async function unlink(f: RelatedFile) {
    setBusy(f.linkId);
    try {
      const res = await fetch(`/api/drive/nodes/${f.id}/links/${f.linkId}`, { method: "DELETE" });
      if (!res.ok) { toast(await readError(res, "No s'ha pogut treure el vincle"), "error"); return; }
      setFiles((prev) => (prev ?? []).filter((x) => x.linkId !== f.linkId));
    } finally {
      setBusy(null);
    }
  }

  if (hidden) return null;

  return (
    <section>
      <div className="flex items-center gap-8 mb-10">
        <span className="w-[3px] h-[14px] rounded-full bg-brand" />
        <p className="text-section-label uppercase text-text-tertiary">Arxius relacionats</p>
        {canEdit && (
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="ml-auto inline-flex items-center gap-4 px-10 py-4 rounded-card border border-border bg-surface text-[12px] font-medium text-text-secondary hover:text-brand hover:border-brand transition-all"
          >
            <Plus size={12} /> Vincular arxiu
          </button>
        )}
      </div>

      <Card>
        {files === null ? (
          <p className="text-[12px] text-text-tertiary inline-flex items-center gap-6"><Loader2 size={12} className="animate-spin" /> Carregant…</p>
        ) : files.length === 0 ? (
          <p className="text-[13px] text-text-tertiary inline-flex items-center gap-6">
            <Paperclip size={13} /> Encara no hi ha cap arxiu del Drive vinculat.
          </p>
        ) : (
          <ul className="grid grid-cols-2 sm:grid-cols-3 gap-12">
            {files.map((f) => (
              <li key={f.linkId} className="group relative">
                <Link href={`/arxius?obrir=${encodeURIComponent(f.id)}`} className="block space-y-6" title={f.nom}>
                  <FileThumb file={f} />
                  <span className="block text-[12px] font-medium text-text-primary truncate group-hover:text-brand transition-colors">{f.nom}</span>
                </Link>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => unlink(f)}
                    disabled={busy === f.linkId}
                    aria-label={`Desvincular ${f.nom}`}
                    title="Desvincular"
                    className="absolute top-6 right-6 w-[26px] h-[26px] inline-flex items-center justify-center rounded-full bg-surface/90 border border-border text-text-tertiary hover:text-red-600 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity disabled:opacity-50"
                  >
                    {busy === f.linkId ? <Loader2 size={11} className="animate-spin" /> : <X size={11} />}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {pickerOpen && (
        <DriveFilePicker
          onClose={() => setPickerOpen(false)}
          onPick={linkFile}
          busyId={busy}
          linkedIds={new Set((files ?? []).map((f) => f.id))}
        />
      )}
    </section>
  );
}

// ─── Selector de fitxers del Drive ───────────────────────────────────────────

export function DriveFilePicker({
  onClose, onPick, busyId, linkedIds,
}: {
  onClose: () => void;
  onPick: (hit: SearchHit) => void;
  busyId: string | null;
  linkedIds: Set<string>;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const reqId = useRef(0);

  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === "Escape") onClose(); }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) { setHits([]); setLoading(false); return; }
    const id = ++reqId.current;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/drive/search?${new URLSearchParams({ q: query, limit: "20" })}`);
        const data = res.ok ? await res.json() : { hits: [] };
        const all: SearchHit[] = Array.isArray(data.hits) ? data.hits : [];
        if (id === reqId.current) setHits(all.filter((h) => h.tipus === "FITXER"));
      } catch {
        if (id === reqId.current) setHits([]);
      } finally {
        if (id === reqId.current) setLoading(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <DriveSheet
      onClose={onClose}
      title="Vincular arxiu"
      subtitle="Cerca un fitxer del Drive"
      icon={<Link2 size={16} />}
      mobile="bottom"
      bodyClassName="sm:h-[420px]"
    >
      <div className="p-16 space-y-12">
        <div className="relative">
          <Search size={14} className="absolute left-12 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" />
          <input
            data-autofocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Nom o contingut del fitxer…"
            aria-label="Cerca un fitxer del Drive"
            className={`${inputClass} !pl-32`}
          />
        </div>

        {loading ? (
          <p className="text-[12px] text-text-tertiary inline-flex items-center gap-6"><Loader2 size={12} className="animate-spin" /> Cercant…</p>
        ) : q.trim().length < 2 ? (
          <EmptyState compact icon={<FolderOpen size={20} />} title="Cerca al Drive" description="Escriu com a mínim 2 caràcters." />
        ) : hits.length === 0 ? (
          <EmptyState compact icon={<Search size={20} />} title="Cap fitxer trobat" />
        ) : (
          <ul className="space-y-2">
            {hits.map((h) => {
              const linked = linkedIds.has(h.id);
              return (
                <li key={h.id}>
                  <button
                    type="button"
                    onClick={() => onPick(h)}
                    disabled={linked || busyId === h.id}
                    className="w-full text-left flex items-center gap-10 px-10 py-8 rounded-small hover:bg-background transition-colors disabled:opacity-50"
                  >
                    <DriveIcon tipus={h.tipus} mimetype={h.mimetype} nom={h.nom} size={18} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[13px] font-medium text-text-primary truncate">{h.nom}</span>
                      {h.resumIA && <span className="block text-[11px] text-text-tertiary truncate">{h.resumIA}</span>}
                    </span>
                    {linked ? (
                      <span className="text-[11px] text-text-tertiary shrink-0">Ja vinculat</span>
                    ) : busyId === h.id ? (
                      <Loader2 size={13} className="animate-spin text-text-tertiary shrink-0" />
                    ) : (
                      <span className={`${btn.ghost} !min-h-0 !px-8 !py-2 !text-[12px] shrink-0`}><Plus size={12} /> Vincular</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </DriveSheet>
  );
}
