"use client";

/**
 * Etiquetar massivament: afegeix o treu etiquetes a tots els elements
 * seleccionats (POST /api/drive/bulk, op "tag"/"untag").
 */
import { useMemo, useState } from "react";
import { Tag, X, AlertTriangle } from "lucide-react";
import { DriveSheet, btn, inputClass } from "./preview/ui";
import type { BulkItemResult } from "@/lib/drive-bulk";

export interface BulkTagNode { id: string; nom: string; tags?: string[] }

interface Props {
  nodes: BulkTagNode[];
  onClose: () => void;
  onDone: (op: "tag" | "untag", results: BulkItemResult[]) => void;
}

const key = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function DriveBulkTagModal({ nodes, onClose, onDone }: Props) {
  const [mode, setMode] = useState<"tag" | "untag">("tag");
  const [draft, setDraft] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Etiquetes presents a la selecció (amb quants elements la tenen)
  const existing = useMemo(() => {
    const m = new Map<string, { tag: string; n: number }>();
    for (const n of nodes) for (const t of n.tags ?? []) {
      const k = key(t);
      const e = m.get(k);
      if (e) e.n++; else m.set(k, { tag: t, n: 1 });
    }
    return Array.from(m.values()).sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag, "ca"));
  }, [nodes]);

  function addDraft(raw = draft) {
    const parts = raw.split(",").map((s) => s.trim().replace(/\s+/g, " ")).filter((s) => s && s.length <= 100);
    if (!parts.length) return;
    setTags((prev) => {
      const out = [...prev];
      for (const p of parts) if (!out.some((t) => key(t) === key(p))) out.push(p);
      return out.slice(0, 50);
    });
    setDraft("");
  }

  const pending = draft.trim() ? [...tags, ...draft.split(",").map((s) => s.trim()).filter(Boolean)] : tags;

  async function save() {
    if (!pending.length) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/drive/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: nodes.map((n) => n.id), op: mode, tags: pending }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) { setError((d && d.error) || "No s'han pogut actualitzar les etiquetes"); return; }
      onDone(mode, d.results as BulkItemResult[]);
    } catch {
      setError("Error de connexió");
    } finally {
      setSaving(false);
    }
  }

  return (
    <DriveSheet
      onClose={onClose}
      locked={saving}
      icon={<Tag size={17} />}
      title="Etiquetar"
      subtitle={`${nodes.length} element${nodes.length === 1 ? "" : "s"}`}
      widthClass="sm:max-w-[480px]"
      mobile="bottom"
      footer={
        <div className="flex gap-8 justify-end">
          <button type="button" onClick={onClose} disabled={saving} className={`${btn.secondary} flex-1 sm:flex-none`}>Cancel·lar</button>
          <button type="button" onClick={save} disabled={saving || !pending.length}
            className={`${mode === "untag" ? btn.danger : btn.primary} flex-1 sm:flex-none`}>
            {saving ? "Desant…" : mode === "tag" ? "Afegir etiquetes" : "Treure etiquetes"}
          </button>
        </div>
      }
    >
      <div className="space-y-14">
        <div role="radiogroup" aria-label="Operació" className="inline-flex p-2 rounded-small bg-background border border-border">
          {(["tag", "untag"] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
              className={`px-12 py-5 rounded-[6px] text-[12px] font-medium transition-colors ${
                mode === m ? "bg-surface shadow-card text-text-primary" : "text-text-tertiary hover:text-text-primary"}`}>
              {m === "tag" ? "Afegir" : "Treure"}
            </button>
          ))}
        </div>

        <div className="space-y-6">
          <label htmlFor="bulk-tag-input" className="block text-[12px] font-medium text-text-secondary">
            Etiquetes <span className="font-normal text-text-tertiary">(separa-les amb comes o Enter)</span>
          </label>
          <div className="flex flex-wrap gap-6">
            {tags.map((t) => (
              <span key={t} className="inline-flex items-center gap-4 pl-8 pr-4 py-2 rounded-pill bg-brand-light text-brand text-[12px]">
                {t}
                <button type="button" aria-label={`Treure ${t}`} onClick={() => setTags((p) => p.filter((x) => x !== t))}
                  className="inline-flex items-center justify-center w-[18px] h-[18px] rounded-full hover:bg-brand/10">
                  <X size={11} aria-hidden />
                </button>
              </span>
            ))}
          </div>
          <input id="bulk-tag-input" data-autofocus value={draft}
            onChange={(e) => { const v = e.target.value; if (v.endsWith(",")) addDraft(v); else setDraft(v); }}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (draft.trim()) addDraft(); else save(); } }}
            className={inputClass} maxLength={100} autoComplete="off" placeholder="p. ex. pressupostos" />
        </div>

        {existing.length > 0 && (
          <div className="space-y-6">
            <p className="text-[12px] font-medium text-text-secondary">A la selecció</p>
            <div className="flex flex-wrap gap-6">
              {existing.map((e) => (
                <button key={e.tag} type="button" onClick={() => addDraft(e.tag)}
                  className="inline-flex items-center gap-4 px-8 py-2 rounded-pill border border-border text-[12px] text-text-secondary hover:border-brand hover:text-brand">
                  {e.tag} <span className="text-text-tertiary tabular-nums">{e.n}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {error && (
          <p className="flex items-center gap-6 p-10 rounded-small bg-red-50 border border-red-200 text-[12px] text-red-600">
            <AlertTriangle size={14} aria-hidden /> {error}
          </p>
        )}
      </div>
    </DriveSheet>
  );
}
