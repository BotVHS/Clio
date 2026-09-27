"use client";

/**
 * Secció "Estat i tasques" del panell de detalls d'un fitxer del Drive:
 * selector d'estat del document i tasques/revisions assignades (qui, què i per
 * quan), amb casella per marcar-les fetes. Autònoma: parla directament amb
 * /api/drive/nodes/[id]/estat, /tasques, /tasques/candidats i /api/drive/tasques/[id].
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarClock, Check, ListChecks, Loader2, Plus, Trash2, X } from "lucide-react";
import { useSession } from "next-auth/react";
import { useToast } from "@/components/ui/Toast";
import { DriveEstatBadge } from "./DriveEstatBadge";
import { Avatar, btn, inputClass } from "./preview/ui";
import type { DriveEstatValue } from "@/lib/drive-tasques-core";

export interface TascaUI {
  id: string;
  nodeId: string;
  text: string;
  venciment: string | null;
  fetaAt: string | null;
  vencuda: boolean;
  assignat: { id: string; nom: string | null };
  creatPer: { id: string; nom: string | null };
}

interface Candidat { id: string; nom: string | null; email: string; jo?: boolean }

async function readError(res: Response, fallback: string): Promise<string> {
  const d = await res.json().catch(() => null);
  return (d && typeof d.error === "string" && d.error) || fallback;
}

export function formatVenciment(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const today = new Date();
  const days = Math.round((new Date(d.toDateString()).getTime() - new Date(today.toDateString()).getTime()) / 86_400_000);
  if (days === 0) return "Avui";
  if (days === 1) return "Demà";
  if (days === -1) return "Ahir";
  return d.toLocaleDateString("ca-ES", { day: "numeric", month: "short", ...(d.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}) });
}

/** Data (yyyy-mm-dd) → fi del dia local en ISO */
function dateInputToIso(v: string): string | null {
  if (!v) return null;
  const d = new Date(`${v}T18:00:00`);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

export function DriveTasquesSection({ nodeId }: { nodeId: string }) {
  const { error: toastError } = useToast();
  const { data: session } = useSession();
  const myId = session?.user?.id ?? null;

  const [estat, setEstat] = useState<DriveEstatValue | null>(null);
  const [canEditEstat, setCanEditEstat] = useState(false);
  const [tasques, setTasques] = useState<TascaUI[] | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  // Formulari
  const [text, setText] = useState("");
  const [data, setData] = useState("");
  const [assignat, setAssignat] = useState<Candidat | null>(null);
  const [q, setQ] = useState("");
  const [candidats, setCandidats] = useState<Candidat[]>([]);
  const textRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const [rE, rT] = await Promise.all([
        fetch(`/api/drive/nodes/${nodeId}/estat`),
        fetch(`/api/drive/nodes/${nodeId}/tasques`),
      ]);
      if (rE.ok) { const d = await rE.json(); setEstat(d.estat ?? null); setCanEditEstat(!!d.canEdit); }
      if (rT.ok) { const d = await rT.json(); setTasques(d.tasques ?? []); setCanEdit(!!d.canEdit); }
      else setTasques([]);
    } catch {
      setTasques([]);
    }
  }, [nodeId]);

  useEffect(() => { setTasques(null); setAdding(false); load(); }, [load]);

  // Candidats (usuaris que poden veure el node)
  useEffect(() => {
    if (!adding) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/drive/nodes/${nodeId}/tasques/candidats${q ? `?q=${encodeURIComponent(q)}` : ""}`, { signal: ctrl.signal });
        if (res.ok) setCandidats(await res.json());
      } catch { /* abort */ }
    }, 200);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [adding, q, nodeId]);

  function resetForm() {
    setText(""); setData(""); setAssignat(null); setQ(""); setAdding(false);
  }

  async function create() {
    if (!text.trim() || !assignat) return;
    setBusy("new");
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/tasques`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, assignatId: assignat.id, venciment: dateInputToIso(data) }),
      });
      if (!res.ok) { toastError(await readError(res, "No s'ha pogut crear la tasca")); return; }
      const t: TascaUI = await res.json();
      setTasques((prev) => [...(prev ?? []), t]);
      resetForm();
    } finally {
      setBusy(null);
    }
  }

  async function toggle(t: TascaUI) {
    setBusy(t.id);
    try {
      const res = await fetch(`/api/drive/tasques/${t.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ feta: !t.fetaAt }),
      });
      if (!res.ok) { toastError(await readError(res, "No s'ha pogut actualitzar la tasca")); return; }
      const u: TascaUI = await res.json();
      setTasques((prev) => prev?.map((x) => (x.id === u.id ? u : x)) ?? null);
    } finally {
      setBusy(null);
    }
  }

  async function remove(t: TascaUI) {
    setBusy(t.id);
    try {
      const res = await fetch(`/api/drive/tasques/${t.id}`, { method: "DELETE" });
      if (!res.ok) { toastError(await readError(res, "No s'ha pogut esborrar la tasca")); return; }
      setTasques((prev) => prev?.filter((x) => x.id !== t.id) ?? null);
    } finally {
      setBusy(null);
    }
  }

  const obertes = tasques?.filter((t) => !t.fetaAt).length ?? 0;

  return (
    <section aria-label="Estat i tasques" className="space-y-8">
      <div className="flex items-center gap-8">
        <ListChecks size={14} className="text-text-tertiary" aria-hidden />
        <h3 className="flex-1 text-[12px] font-semibold uppercase tracking-wide text-text-tertiary">
          Estat i tasques{obertes > 0 ? ` · ${obertes}` : ""}
        </h3>
        <DriveEstatBadge nodeId={nodeId} estat={estat} showEmpty editable={canEditEstat} onChange={setEstat} />
      </div>

      {tasques === null ? (
        <div className="flex items-center gap-6 text-[12px] text-text-tertiary"><Loader2 size={12} className="animate-spin" aria-hidden /> Carregant…</div>
      ) : (
        <ul className="space-y-4">
          {tasques.map((t) => {
            const canToggle = canEdit || t.assignat.id === myId;
            const canDelete = canEdit || t.creatPer.id === myId;
            return (
              <li key={t.id} className="group flex items-start gap-8 px-8 py-6 rounded-small hover:bg-background">
                <button type="button" disabled={!canToggle || busy === t.id} onClick={() => toggle(t)}
                  aria-label={t.fetaAt ? "Marcar com a pendent" : "Marcar com a feta"} aria-pressed={!!t.fetaAt}
                  className={`mt-[1px] shrink-0 w-[18px] h-[18px] rounded-[5px] border inline-flex items-center justify-center transition-colors disabled:opacity-50 ${
                    t.fetaAt ? "bg-brand border-brand text-white" : "border-border hover:border-brand"
                  }`}>
                  {t.fetaAt && <Check size={12} aria-hidden />}
                </button>
                <div className="flex-1 min-w-0">
                  <p className={`text-[13px] leading-[18px] break-words ${t.fetaAt ? "line-through text-text-tertiary" : "text-text-primary"}`}>{t.text}</p>
                  <p className="flex items-center gap-6 mt-2 text-[11px] text-text-tertiary">
                    <Avatar name={t.assignat.nom} size={16} />
                    <span className="truncate">{t.assignat.id === myId ? "Tu" : t.assignat.nom}</span>
                    {t.venciment && (
                      <span className={`inline-flex items-center gap-3 ${t.vencuda ? "text-red-600 font-medium" : ""}`}>
                        <CalendarClock size={11} aria-hidden /> {formatVenciment(t.venciment)}
                      </span>
                    )}
                  </p>
                </div>
                {canDelete && (
                  <button type="button" onClick={() => remove(t)} disabled={busy === t.id} aria-label="Esborrar la tasca"
                    className="shrink-0 opacity-0 group-hover:opacity-100 focus:opacity-100 p-4 rounded-small text-text-tertiary hover:text-red-600">
                    <Trash2 size={13} aria-hidden />
                  </button>
                )}
              </li>
            );
          })}
          {tasques.length === 0 && !adding && <li className="text-[12px] text-text-tertiary px-8">Cap tasca assignada.</li>}
        </ul>
      )}

      {canEdit && !adding && (
        <button type="button" onClick={() => { setAdding(true); setTimeout(() => textRef.current?.focus(), 0); }} className={btn.ghost}>
          <Plus size={13} aria-hidden /> Assignar tasca o revisió
        </button>
      )}

      {adding && (
        <div className="space-y-6 p-8 rounded-small border border-border bg-background">
          <input ref={textRef} value={text} onChange={(e) => setText(e.target.value)} maxLength={500}
            placeholder="Què cal fer? (p. ex. Revisar les esmenes)" className={inputClass}
            onKeyDown={(e) => { if (e.key === "Enter") create(); if (e.key === "Escape") resetForm(); }} />
          {assignat ? (
            <div className="flex items-center gap-6 text-[12px]">
              <Avatar name={assignat.nom} size={18} />
              <span className="flex-1 truncate">{assignat.jo ? "Tu" : assignat.nom}</span>
              <button type="button" onClick={() => setAssignat(null)} aria-label="Canviar la persona" className="p-2 text-text-tertiary hover:text-text-primary"><X size={12} aria-hidden /></button>
            </div>
          ) : (
            <div>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Assignar a…" className={inputClass} aria-label="Cercar persona" />
              {candidats.length > 0 && (
                <ul className="mt-4 max-h-[160px] overflow-auto bg-surface border border-border rounded-small">
                  {candidats.map((c) => (
                    <li key={c.id}>
                      <button type="button" onClick={() => setAssignat(c)} className="w-full flex items-center gap-6 px-8 h-[30px] text-left text-[12px] hover:bg-background">
                        <Avatar name={c.nom} size={16} />
                        <span className="truncate">{c.jo ? `${c.nom} (tu)` : c.nom}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <label className="flex items-center gap-6 text-[12px] text-text-secondary">
            <CalendarClock size={13} aria-hidden /> Venciment
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} className={`${inputClass} !w-auto`} />
          </label>
          <div className="flex justify-end gap-6">
            <button type="button" onClick={resetForm} className={btn.ghost}>Cancel·lar</button>
            <button type="button" onClick={create} disabled={!text.trim() || !assignat || busy === "new"} className={btn.primary}>
              {busy === "new" ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <Plus size={13} aria-hidden />} Assignar
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
