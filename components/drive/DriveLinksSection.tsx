"use client";

/**
 * Secció "Vinculat a" del panell de detalls d'un fitxer del Drive: llista dels
 * registres de Clio (intervencions, propostes, decrets, coneixement, posts) als
 * quals està vinculat, amb botó per treure'n i un selector "Afegir vincle" que
 * cerca registres (/api/drive/links/entitats). Si el fitxer està processat amb
 * IA, mostra també vincles suggerits per similitud.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, Link2, Loader2, Plus, Search, Sparkles, X } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { useMyPermissions } from "@/lib/hooks";
import { ENLLAC_TIPUS_INFO, type DriveEnllacTipus } from "@/lib/drive-enllacos-core";
import { btn, inputClass } from "./preview/ui";

interface Entitat {
  tipus: DriveEnllacTipus;
  id: string;
  title: string;
  subtitle: string | null;
  date: string | null;
  url: string | null;
}

interface Enllac {
  id: string;
  entitatTipus: DriveEnllacTipus;
  entitatId: string;
  createdAt: string;
  creatPer: { id: string; name: string | null } | null;
  entitat: Entitat | null;
  /** Suggerit automàticament per referències parlamentàries (pendent d'acceptar) */
  suggerit?: boolean;
}

const TIPUS_BADGE: Record<DriveEnllacTipus, string> = {
  INTERVENCIO: "bg-blue-50 text-blue-700",
  PROPOSTA_RESOLUCIO: "bg-violet-50 text-violet-700",
  MUNICIPI_DECRET: "bg-amber-50 text-amber-700",
  CONEIXEMENT: "bg-emerald-50 text-emerald-700",
  POST_SOCIAL: "bg-pink-50 text-pink-700",
  MUNICIPI: "bg-teal-50 text-teal-700",
  NOTICIA: "bg-orange-50 text-orange-700",
};

function TipusBadge({ tipus }: { tipus: DriveEnllacTipus }) {
  return (
    <span className={`shrink-0 text-[10px] font-medium px-6 py-[1px] rounded-pill ${TIPUS_BADGE[tipus]}`}>
      {ENLLAC_TIPUS_INFO[tipus].label}
    </span>
  );
}

async function readError(res: Response, fallback: string): Promise<string> {
  const data = await res.json().catch(() => null);
  return (data && typeof data.error === "string" && data.error) || fallback;
}

export function DriveLinksSection({ nodeId }: { nodeId: string }) {
  const { toast } = useToast();
  const { data: perms } = useMyPermissions();
  const canEdit = perms?.role === "ADMIN" || perms?.effective?.drive === "EDIT";
  const canIA = perms?.role === "ADMIN" || (perms?.effective?.["drive.ia"] ?? "NONE") !== "NONE";

  const [links, setLinks] = useState<Enllac[] | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<Entitat[] | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/links`);
      if (!res.ok) { setLinks([]); return; }
      const data = await res.json();
      setLinks(Array.isArray(data.links) ? data.links : []);
    } catch {
      setLinks([]);
    }
  }, [nodeId]);

  useEffect(() => { setLinks(null); setSuggestions(null); setPickerOpen(false); load(); }, [load]);

  async function addLink(e: Entitat) {
    setBusy(`${e.tipus}:${e.id}`);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/links`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entitatTipus: e.tipus, entitatId: e.id }),
      });
      if (!res.ok) { toast(await readError(res, "No s'ha pogut afegir el vincle"), "error"); return; }
      const link = (await res.json()) as Enllac;
      setLinks((prev) => [link, ...(prev ?? []).filter((l) => l.id !== link.id)]);
      setSuggestions((prev) => prev?.filter((s) => !(s.tipus === e.tipus && s.id === e.id)) ?? null);
      setPickerOpen(false);
      toast("Vincle afegit", "success");
    } finally {
      setBusy(null);
    }
  }

  async function removeLink(l: Enllac) {
    setBusy(l.id);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/links/${l.id}`, { method: "DELETE" });
      if (!res.ok) { toast(await readError(res, "No s'ha pogut treure el vincle"), "error"); return; }
      setLinks((prev) => (prev ?? []).filter((x) => x.id !== l.id));
    } finally {
      setBusy(null);
    }
  }

  async function loadSuggestions() {
    setBusy("suggest");
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/links/suggestions`);
      if (!res.ok) { toast(await readError(res, "No s'han pogut obtenir suggeriments"), "error"); return; }
      const data = await res.json();
      setSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
    } finally {
      setBusy(null);
    }
  }

  const linkedKeys = new Set((links ?? []).filter((l) => !l.suggerit).map((l) => `${l.entitatTipus}:${l.entitatId}`));
  const detectats = (links ?? []).filter((l) => l.suggerit && l.entitat);
  const acceptats = links === null ? null : links.filter((l) => !l.suggerit);

  async function acceptLink(l: Enllac) {
    setBusy(l.id);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/links/${l.id}/acceptar`, { method: "POST" });
      if (!res.ok) { toast(await readError(res, "No s'ha pogut acceptar el vincle"), "error"); return; }
      setLinks((prev) => (prev ?? []).map((x) => (x.id === l.id ? { ...x, suggerit: false } : x)));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="flex items-center gap-6 mb-8">
        <span className="text-text-tertiary"><Link2 size={12} /></span>
        <p className="text-section-label uppercase text-text-tertiary">Vinculat a</p>
      </div>

      {canEdit && detectats.length > 0 && (
        <div className="mb-8">
          <p className="text-[11px] text-text-secondary mb-4">Detectats al document (tram / registre)</p>
          <div className="flex flex-wrap gap-4">
            {detectats.map((l) => (
              <span key={l.id} className="inline-flex items-center gap-4 max-w-full pl-8 pr-2 py-2 rounded-pill border border-dashed border-brand/40 bg-brand-light text-[11px] text-text-primary">
                <span className="truncate max-w-[180px]" title={`${ENLLAC_TIPUS_INFO[l.entitatTipus].label}: ${l.entitat!.title}`}>{l.entitat!.title}</span>
                <button type="button" onClick={() => acceptLink(l)} disabled={busy === l.id} aria-label="Acceptar el vincle" title="Acceptar" className="w-[22px] h-[22px] inline-flex items-center justify-center rounded-full text-emerald-700 hover:bg-emerald-50 disabled:opacity-40">
                  {busy === l.id ? <Loader2 size={11} className="animate-spin" /> : <Check size={12} />}
                </button>
                <button type="button" onClick={() => removeLink(l)} disabled={busy === l.id} aria-label="Rebutjar el vincle" title="Rebutjar" className="w-[22px] h-[22px] inline-flex items-center justify-center rounded-full text-text-tertiary hover:text-red-600 hover:bg-red-50 disabled:opacity-40">
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      {acceptats === null ? (
        <p className="text-[12px] text-text-tertiary inline-flex items-center gap-6"><Loader2 size={12} className="animate-spin" /> Carregant…</p>
      ) : acceptats.length === 0 ? (
        <p className="text-[12px] text-text-tertiary mb-8">Sense vincles</p>
      ) : (
        <ul className="space-y-4 mb-8">
          {acceptats.map((l) => (
            <li key={l.id} className="flex items-center gap-8 px-8 py-6 rounded-small border border-border bg-surface">
              <div className="flex-1 min-w-0">
                <TipusBadge tipus={l.entitatTipus} />
                {l.entitat ? (
                  l.entitat.url ? (
                    <Link href={l.entitat.url} {...(/^https?:/i.test(l.entitat.url) ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="block text-[12px] font-medium text-text-primary hover:text-brand truncate mt-2" title={l.entitat.title}>
                      {l.entitat.title}
                    </Link>
                  ) : (
                    <p className="text-[12px] font-medium text-text-primary truncate mt-2" title={l.entitat.title}>{l.entitat.title}</p>
                  )
                ) : (
                  <p className="text-[12px] text-text-tertiary italic mt-2">Registre eliminat</p>
                )}
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => removeLink(l)}
                  disabled={busy === l.id}
                  aria-label="Treure el vincle"
                  title="Treure el vincle"
                  className="w-[28px] h-[28px] shrink-0 inline-flex items-center justify-center rounded-small text-text-tertiary hover:text-red-600 hover:bg-red-50 transition-colors disabled:opacity-40"
                >
                  {busy === l.id ? <Loader2 size={12} className="animate-spin" /> : <X size={12} />}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {canEdit && (
        pickerOpen ? (
          <EntitatPicker
            onPick={addLink}
            onClose={() => setPickerOpen(false)}
            busyKey={busy}
            linkedKeys={linkedKeys}
          />
        ) : (
          <div className="flex flex-wrap gap-6">
            <button type="button" onClick={() => setPickerOpen(true)} className={`${btn.ghost} !px-8 !text-[12px]`}>
              <Plus size={13} /> Afegir vincle
            </button>
            {canIA && suggestions === null && (
              <button type="button" onClick={loadSuggestions} disabled={busy === "suggest"} className={`${btn.ghost} !px-8 !text-[12px]`}>
                {busy === "suggest" ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} Suggerir vincles
              </button>
            )}
          </div>
        )
      )}

      {canEdit && suggestions !== null && (
        <div className="mt-8">
          <p className="text-[11px] text-text-secondary mb-4">Suggerits per IA</p>
          {suggestions.length === 0 ? (
            <p className="text-[12px] text-text-tertiary">Cap suggeriment (el fitxer ha d&apos;estar processat amb IA).</p>
          ) : (
            <ul className="space-y-4">
              {suggestions.map((s) => {
                const key = `${s.tipus}:${s.id}`;
                return (
                  <li key={key}>
                    <button
                      type="button"
                      onClick={() => addLink(s)}
                      disabled={busy === key || linkedKeys.has(key)}
                      className="w-full text-left flex items-center gap-8 px-8 py-6 rounded-small border border-dashed border-brand/40 hover:bg-brand-light transition-colors disabled:opacity-50"
                    >
                      <Plus size={12} className="text-brand shrink-0" />
                      <span className="flex-1 min-w-0">
                        <TipusBadge tipus={s.tipus} />
                        <span className="block text-[12px] text-text-primary truncate mt-2">{s.title}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Selector d'entitats ─────────────────────────────────────────────────────

function EntitatPicker({
  onPick, onClose, busyKey, linkedKeys,
}: {
  onPick: (e: Entitat) => void;
  onClose: () => void;
  busyKey: string | null;
  linkedKeys: Set<string>;
}) {
  const [q, setQ] = useState("");
  const [tipus, setTipus] = useState<DriveEnllacTipus | "">("");
  const [hits, setHits] = useState<Entitat[]>([]);
  const [loading, setLoading] = useState(false);
  const reqId = useRef(0);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) { setHits([]); setLoading(false); return; }
    const id = ++reqId.current;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const sp = new URLSearchParams({ q: query });
        if (tipus) sp.set("tipus", tipus);
        const res = await fetch(`/api/drive/links/entitats?${sp}`);
        const data = res.ok ? await res.json() : { hits: [] };
        if (id === reqId.current) setHits(Array.isArray(data.hits) ? data.hits : []);
      } catch {
        if (id === reqId.current) setHits([]);
      } finally {
        if (id === reqId.current) setLoading(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [q, tipus]);

  return (
    <div className="rounded-small border border-border bg-background/60 p-8 space-y-6">
      <div className="flex items-center gap-6">
        <div className="relative flex-1">
          <Search size={13} className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}
            placeholder="Cerca un registre…"
            aria-label="Cerca un registre per vincular"
            className={`${inputClass} !pl-28 !min-h-[34px] !text-[12px]`}
          />
        </div>
        <button type="button" onClick={onClose} aria-label="Tancar el selector" className="w-[28px] h-[28px] inline-flex items-center justify-center rounded-small text-text-tertiary hover:text-text-primary hover:bg-background">
          <X size={13} />
        </button>
      </div>
      <select
        value={tipus}
        onChange={(e) => setTipus(e.target.value as DriveEnllacTipus | "")}
        aria-label="Tipus de registre"
        className={`${inputClass} !min-h-[32px] !py-4 !text-[12px]`}
      >
        <option value="">Tots els tipus</option>
        {(Object.keys(ENLLAC_TIPUS_INFO) as DriveEnllacTipus[]).map((t) => (
          <option key={t} value={t}>{ENLLAC_TIPUS_INFO[t].label}</option>
        ))}
      </select>

      {loading ? (
        <p className="text-[12px] text-text-tertiary inline-flex items-center gap-6 px-4 py-4"><Loader2 size={12} className="animate-spin" /> Cercant…</p>
      ) : q.trim().length < 2 ? (
        <p className="text-[11px] text-text-tertiary px-4">Escriu com a mínim 2 caràcters.</p>
      ) : hits.length === 0 ? (
        <p className="text-[12px] text-text-tertiary px-4">Cap resultat</p>
      ) : (
        <ul className="max-h-[240px] overflow-y-auto space-y-2" role="listbox" aria-label="Resultats">
          {hits.map((h) => {
            const key = `${h.tipus}:${h.id}`;
            const linked = linkedKeys.has(key);
            return (
              <li key={key}>
                <button
                  type="button"
                  onClick={() => onPick(h)}
                  disabled={linked || busyKey === key}
                  className="w-full text-left px-8 py-6 rounded-small hover:bg-surface transition-colors disabled:opacity-50"
                >
                  <span className="flex items-center gap-6">
                    <TipusBadge tipus={h.tipus} />
                    {linked && <span className="text-[10px] text-text-tertiary">Ja vinculat</span>}
                    {busyKey === key && <Loader2 size={11} className="animate-spin text-text-tertiary" />}
                  </span>
                  <span className="block text-[12px] font-medium text-text-primary truncate mt-2">{h.title}</span>
                  {h.subtitle && <span className="block text-[11px] text-text-tertiary truncate">{h.subtitle}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
