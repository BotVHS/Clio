"use client";

/**
 * Reanomenament massiu amb previsualització en viu. La taula es calcula al
 * moment al client (lib/drive-bulk-rename, el mateix motor que el servidor) i
 * es refina amb una crida `dryRun` a /api/drive/bulk, que coneix també els
 * germans existents (col·lisions amb fitxers que no són a la selecció).
 */
import { useEffect, useMemo, useState } from "react";
import { PenLine, AlertTriangle, ArrowRight } from "lucide-react";
import { DriveSheet, btn, inputClass } from "./preview/ui";
import { computeBulkRename, validateRenameOptions, type BulkRenameOptions } from "@/lib/drive-bulk-rename";
import type { BulkItemResult } from "@/lib/drive-bulk";

export interface BulkRenameNode {
  id: string;
  nom: string;
  tipus: "FITXER" | "CARPETA";
  createdAt?: string;
}

interface Props {
  nodes: BulkRenameNode[];
  onClose: () => void;
  /** Resultats (per element) després de desar */
  onDone: (results: BulkItemResult[]) => void;
}

interface PreviewRow { id: string; antic: string; nou: string | null; canvia: boolean; colisio?: boolean; error?: string }

const TOKENS = ["{nom}", "{n}", "{n:03}", "{data:YYYY-MM-DD}", "{ext}"];

export function DriveBulkRenameModal({ nodes, onClose, onDone }: Props) {
  const [patro, setPatro] = useState("{nom}");
  const [cerca, setCerca] = useState("");
  const [substitueix, setSubstitueix] = useState("");
  const [regex, setRegex] = useState(false);
  const [majuscules, setMajuscules] = useState(false);
  const [inici, setInici] = useState("1");
  const [saving, setSaving] = useState(false);
  const [serverPreview, setServerPreview] = useState<{ key: string; rows: PreviewRow[] } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const opts: BulkRenameOptions = useMemo(() => ({
    patro, cerca, substitueix, regex, majuscules,
    inici: inici.trim() === "" ? undefined : Number(inici),
  }), [patro, cerca, substitueix, regex, majuscules, inici]);
  const optsKey = JSON.stringify(opts);
  const optsError = validateRenameOptions(opts);
  const idsKey = nodes.map((n) => n.id).join(",");

  // Previsualització local immediata (sense conèixer els germans)
  const localRows: PreviewRow[] = useMemo(
    () => computeBulkRename(nodes.map((n) => ({ id: n.id, nom: n.nom, tipus: n.tipus, data: n.createdAt ?? null, parentId: "" })), opts),
    [nodes, opts]
  );

  // Previsualització exacta del servidor (debounced)
  useEffect(() => {
    if (optsError) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch("/api/drive/bulk", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: nodes.map((n) => n.id), op: "rename", rename: opts, dryRun: true }),
          signal: ctrl.signal,
        });
        if (!res.ok) return;
        const d = (await res.json()) as { results: BulkItemResult[] };
        setServerPreview({
          key: optsKey,
          rows: d.results.map((r) => ({
            id: r.id, antic: r.antic ?? nodes.find((n) => n.id === r.id)?.nom ?? "", nou: r.ok ? r.nou ?? null : null,
            canvia: r.ok && !r.senseCanvis, colisio: r.colisio, error: r.ok ? undefined : r.error,
          })),
        });
      } catch { /* abortada */ }
    }, 350);
    return () => { clearTimeout(t); ctrl.abort(); };
    // `nodes`/`opts` canvien d'identitat a cada render de la pàgina: es depèn de les claus
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optsKey, optsError, idsKey]);

  const rows = serverPreview?.key === optsKey ? serverPreview.rows : localRows;
  const nCanvis = rows.filter((r) => r.canvia).length;
  const nErrors = rows.filter((r) => r.error).length;

  async function save() {
    setSaving(true);
    setSaveError(null);
    try {
      const res = await fetch("/api/drive/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: nodes.map((n) => n.id), op: "rename", rename: opts }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) { setSaveError((d && d.error) || "No s'ha pogut reanomenar"); return; }
      onDone(d.results as BulkItemResult[]);
    } catch {
      setSaveError("Error de connexió");
    } finally {
      setSaving(false);
    }
  }

  const insertToken = (tok: string) => setPatro((p) => p + tok);

  return (
    <DriveSheet
      onClose={onClose}
      locked={saving}
      icon={<PenLine size={17} />}
      title="Reanomenar"
      subtitle={`${nodes.length} element${nodes.length === 1 ? "" : "s"}`}
      widthClass="sm:max-w-[640px]"
      footer={
        <div className="flex flex-col gap-10 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[12px] text-text-secondary" aria-live="polite">
            {optsError ? <span className="text-red-600">{optsError}</span> : (
              <>{nCanvis} canvi{nCanvis === 1 ? "" : "s"}{nErrors ? <span className="text-red-600"> · {nErrors} amb errors</span> : null}</>
            )}
          </p>
          <div className="flex gap-8 shrink-0">
            <button type="button" onClick={onClose} disabled={saving} className={`${btn.secondary} flex-1 sm:flex-none`}>Cancel·lar</button>
            <button type="button" onClick={save} disabled={saving || !!optsError || nCanvis === 0} className={`${btn.primary} flex-1 sm:flex-none`}>
              {saving ? "Reanomenant…" : `Reanomenar ${nCanvis || ""}`.trim()}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-14">
        <div className="space-y-6">
          <label htmlFor="bulk-patro" className="block text-[12px] font-medium text-text-secondary">Patró del nom</label>
          <input id="bulk-patro" data-autofocus value={patro} onChange={(e) => setPatro(e.target.value)}
            className={inputClass} spellCheck={false} autoComplete="off" />
          <div className="flex flex-wrap gap-6">
            {TOKENS.map((t) => (
              <button key={t} type="button" onClick={() => insertToken(t)}
                className="px-8 py-3 rounded-pill border border-border bg-background text-[11px] font-mono text-text-secondary hover:text-brand hover:border-brand">
                {t}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-text-tertiary">
            Si el patró no inclou <code>{"{ext}"}</code>, es conserva l&apos;extensió original.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_88px] gap-10">
          <div className="space-y-6">
            <label htmlFor="bulk-cerca" className="block text-[12px] font-medium text-text-secondary">Cerca</label>
            <input id="bulk-cerca" value={cerca} onChange={(e) => setCerca(e.target.value)} className={inputClass} spellCheck={false} autoComplete="off" />
          </div>
          <div className="space-y-6">
            <label htmlFor="bulk-subst" className="block text-[12px] font-medium text-text-secondary">Substitueix per</label>
            <input id="bulk-subst" value={substitueix} onChange={(e) => setSubstitueix(e.target.value)} className={inputClass} spellCheck={false} autoComplete="off" />
          </div>
          <div className="space-y-6">
            <label htmlFor="bulk-inici" className="block text-[12px] font-medium text-text-secondary">{"{n}"} des de</label>
            <input id="bulk-inici" type="number" min={0} value={inici} onChange={(e) => setInici(e.target.value)} className={inputClass} />
          </div>
        </div>
        <div className="flex flex-wrap gap-16 text-[12px] text-text-secondary">
          <label className="inline-flex items-center gap-6 cursor-pointer">
            <input type="checkbox" checked={regex} onChange={(e) => setRegex(e.target.checked)} /> Expressió regular
          </label>
          <label className="inline-flex items-center gap-6 cursor-pointer">
            <input type="checkbox" checked={majuscules} onChange={(e) => setMajuscules(e.target.checked)} /> Distingeix majúscules
          </label>
        </div>

        {saveError && (
          <p className="flex items-center gap-6 p-10 rounded-small bg-red-50 border border-red-200 text-[12px] text-red-600">
            <AlertTriangle size={14} aria-hidden /> {saveError}
          </p>
        )}

        <div className="border border-border rounded-small overflow-hidden">
          <table className="w-full text-[12px] table-fixed">
            <caption className="sr-only">Previsualització dels noms nous</caption>
            <thead className="bg-background text-text-tertiary">
              <tr>
                <th scope="col" className="text-left font-medium px-10 py-6">Nom actual</th>
                <th scope="col" className="w-[24px]" aria-hidden />
                <th scope="col" className="text-left font-medium px-10 py-6">Nom nou</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {rows.map((r) => (
                <tr key={r.id} className={r.error ? "bg-red-50/60" : ""}>
                  <td className="px-10 py-6 truncate text-text-secondary" title={r.antic}>{r.antic}</td>
                  <td className="text-text-tertiary"><ArrowRight size={12} aria-hidden /></td>
                  <td className="px-10 py-6 truncate" title={r.error ?? r.nou ?? ""}>
                    {r.error ? <span className="text-red-600">{r.error}</span> : (
                      <span className={r.canvia ? "text-text-primary font-medium" : "text-text-tertiary"}>
                        {r.nou}
                        {r.colisio && <span className="ml-6 text-[11px] font-normal text-amber-700">(nom repetit)</span>}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </DriveSheet>
  );
}
