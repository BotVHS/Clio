"use client";

/**
 * Secció "Terminis" del panell de detalls d'un fitxer del Drive: terminis
 * parlamentaris (agenda) als quals està vinculat el fitxer, amb enllaç a
 * l'agenda i opció de vincular-lo a un termini proper que l'usuari pot editar.
 * No es mostra si l'usuari no té accés a l'agenda.
 */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarClock, Loader2, Plus, X } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { TERMINI_TIPUS_INFO, formatTerminiDateTime } from "@/lib/terminis-core";
import { apiJson, type Termini } from "@/components/agenda/terminis-client";
import { btn, inputClass } from "./preview/ui";

export function DriveTerminisSection({ nodeId }: { nodeId: string }) {
  const { toast } = useToast();
  const [items, setItems] = useState<Termini[] | null>(null);
  const [hidden, setHidden] = useState(false);
  const [adding, setAdding] = useState(false);
  const [options, setOptions] = useState<Termini[] | null>(null);
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/terminis?${new URLSearchParams({ nodeId })}`);
      if (res.status === 401 || res.status === 403) { setHidden(true); return; }
      if (!res.ok) { setItems([]); return; }
      const data = await res.json();
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch {
      setItems([]);
    }
  }, [nodeId]);

  useEffect(() => { setItems(null); setAdding(false); setOptions(null); load(); }, [load]);

  async function openAdd() {
    setAdding(true);
    if (options) return;
    try {
      const from = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const to = new Date(Date.now() + 180 * 24 * 3600 * 1000).toISOString();
      const data = await apiJson<{ items: Termini[] }>(`/api/terminis?${new URLSearchParams({ from, to })}`);
      setOptions(data.items.filter((t) => t.canEdit));
    } catch (e) {
      toast((e as Error).message, "error");
      setOptions([]);
    }
  }

  async function link() {
    if (!choice) return;
    setBusy("link");
    try {
      const t = await apiJson<Termini>(`/api/terminis/${choice}/documents`, { method: "POST", body: JSON.stringify({ nodeId }) });
      setItems((prev) => [...(prev ?? []).filter((x) => x.id !== t.id), t].sort((a, b) => a.data.localeCompare(b.data)));
      setAdding(false);
      setChoice("");
      toast("Vinculat al termini", "success");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  }

  async function unlink(t: Termini) {
    setBusy(t.id);
    try {
      await apiJson<Termini>(`/api/terminis/${t.id}/documents?${new URLSearchParams({ nodeId })}`, { method: "DELETE" });
      setItems((prev) => (prev ?? []).filter((x) => x.id !== t.id));
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  }

  if (hidden) return null;
  const linked = new Set((items ?? []).map((t) => t.id));

  return (
    <div>
      <div className="flex items-center gap-6 mb-8">
        <span className="text-text-tertiary"><CalendarClock size={12} /></span>
        <p className="text-section-label uppercase text-text-tertiary">Terminis</p>
      </div>

      {items === null ? (
        <p className="text-[12px] text-text-tertiary inline-flex items-center gap-6"><Loader2 size={12} className="animate-spin" /> Carregant…</p>
      ) : items.length === 0 ? (
        <p className="text-[12px] text-text-tertiary mb-8">Sense terminis vinculats</p>
      ) : (
        <ul className="space-y-4 mb-8">
          {items.map((t) => {
            const past = new Date(t.data).getTime() < Date.now();
            return (
              <li key={t.id} className={`flex items-center gap-8 px-8 py-6 rounded-small border border-border bg-surface ${past ? "opacity-70" : ""}`}>
                <span className="w-[3px] self-stretch rounded-full shrink-0" style={{ backgroundColor: TERMINI_TIPUS_INFO[t.tipus].color }} />
                <div className="flex-1 min-w-0">
                  <Link href={`/agenda?termini=${encodeURIComponent(t.id)}`} className="block text-[12px] font-medium text-text-primary hover:text-brand truncate" title={t.titol}>
                    {t.titol}
                  </Link>
                  <p className="text-[11px] text-text-tertiary truncate">
                    {TERMINI_TIPUS_INFO[t.tipus].label} · {formatTerminiDateTime(new Date(t.data))}
                  </p>
                </div>
                {t.canEdit && (
                  <button
                    type="button" onClick={() => unlink(t)} disabled={busy === t.id}
                    aria-label="Desvincular del termini" title="Desvincular del termini"
                    className="w-[28px] h-[28px] shrink-0 inline-flex items-center justify-center rounded-small text-text-tertiary hover:text-red-600 hover:bg-red-50 transition-colors disabled:opacity-40"
                  >
                    {busy === t.id ? <Loader2 size={12} className="animate-spin" /> : <X size={12} />}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {adding ? (
        <div className="flex items-center gap-6">
          {options === null ? (
            <p className="text-[12px] text-text-tertiary inline-flex items-center gap-6"><Loader2 size={12} className="animate-spin" /> Carregant…</p>
          ) : options.filter((o) => !linked.has(o.id)).length === 0 ? (
            <p className="text-[12px] text-text-tertiary flex-1">Cap termini proper que puguis editar.</p>
          ) : (
            <select aria-label="Termini" className={`${inputClass} !min-h-[32px] !py-4 !text-[12px] flex-1`} value={choice} onChange={(e) => setChoice(e.target.value)}>
              <option value="">Tria un termini…</option>
              {options.filter((o) => !linked.has(o.id)).map((o) => (
                <option key={o.id} value={o.id}>{formatTerminiDateTime(new Date(o.data))} — {o.titol}</option>
              ))}
            </select>
          )}
          <button type="button" onClick={link} disabled={!choice || busy === "link"} className={`${btn.primary} !min-h-0 !px-8 !py-4 !text-[12px]`}>
            {busy === "link" ? <Loader2 size={12} className="animate-spin" /> : "Vincular"}
          </button>
          <button type="button" onClick={() => setAdding(false)} className={btn.icon} aria-label="Cancel·lar"><X size={14} /></button>
        </div>
      ) : (
        <button type="button" onClick={openAdd} className={`${btn.ghost} !px-8 !text-[12px]`}>
          <Plus size={13} /> Vincular a un termini
        </button>
      )}
    </div>
  );
}
