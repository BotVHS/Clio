"use client";

/**
 * "Adaptacions per canal" — secció del panell de detalls d'un fitxer.
 * Genera amb IA (POST /api/drive/nodes/[id]/adaptacions) un fil d'X, un peu
 * d'Instagram, un missatge de WhatsApp/Telegram i una nota breu; cada text es
 * pot copiar, editar (PATCH) i té comptador de caràcters (per missatge a X).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Loader2, Pencil, RefreshCw, Share2 } from "lucide-react";
import { btn } from "./preview/ui";
import { CANALS, CANAL_INFO, charLength, splitThread, validaTextCanal, type Canal } from "@/lib/drive-adaptacions-core";

interface Adaptacio {
  id: string;
  canal: Canal;
  text: string;
  updatedAt: string;
  editatPer: { id: string; name: string } | null;
}

interface Estat {
  adaptacions: Adaptacio[];
  potEditar: boolean;
  potGenerar: boolean;
}

function Comptador({ canal, text }: { canal: Canal; text: string }) {
  const max = CANAL_INFO[canal].max;
  if (canal === "X") {
    const posts = splitThread(text);
    const llargs = posts.filter((p) => charLength(p) > max).length;
    return (
      <span className={`text-[10px] tabular-nums ${llargs ? "text-red-600" : "text-text-tertiary"}`}>
        {posts.length} missatges · màx. {Math.max(0, ...posts.map(charLength))}/{max}
      </span>
    );
  }
  const n = charLength(text);
  return <span className={`text-[10px] tabular-nums ${n > max ? "text-red-600" : "text-text-tertiary"}`}>{n}/{max}</span>;
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className={btn.icon}
      title={label}
      aria-label={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setOk(true);
          setTimeout(() => setOk(false), 1500);
        } catch { /* sense porta-retalls */ }
      }}
    >
      {ok ? <Check size={14} className="text-green-600" /> : <Copy size={14} />}
    </button>
  );
}

function AdaptacioItem({ nodeId, a, potEditar, onSaved }: { nodeId: string; a: Adaptacio; potEditar: boolean; onSaved: (a: Adaptacio) => void }) {
  const [editant, setEditant] = useState(false);
  const [draft, setDraft] = useState(a.text);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (!editant) setDraft(a.text); }, [a.text, editant]);

  async function desa() {
    const invalid = validaTextCanal(a.canal, draft);
    if (invalid) { setError(invalid); return; }
    setSaving(true); setError(null);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/adaptacions`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ canal: a.canal, text: draft }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? "No s'ha pogut desar");
      onSaved(data.adaptacio);
      setEditant(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error de connexió");
    } finally {
      setSaving(false);
    }
  }

  const posts = a.canal === "X" && !editant ? splitThread(a.text) : null;

  return (
    <div className="rounded-small border border-border bg-background/40 p-8 space-y-6">
      <div className="flex items-center gap-6">
        <span className="text-[12px] font-semibold text-text-primary">{CANAL_INFO[a.canal].label}</span>
        {a.editatPer && <span className="text-[10px] text-text-tertiary">editat per {a.editatPer.name}</span>}
        <span className="ml-auto" />
        <Comptador canal={a.canal} text={editant ? draft : a.text} />
        {potEditar && !editant && (
          <button type="button" className={btn.icon} title="Editar" aria-label={`Editar ${CANAL_INFO[a.canal].label}`} onClick={() => setEditant(true)}>
            <Pencil size={14} />
          </button>
        )}
        {!editant && <CopyButton text={a.text} label={`Copiar ${CANAL_INFO[a.canal].label}`} />}
      </div>

      {editant ? (
        <div className="space-y-6">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={8}
            className="w-full rounded-small border border-border bg-surface p-8 text-[12px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-brand/40"
            aria-label={`Text per a ${CANAL_INFO[a.canal].label}`}
          />
          {a.canal === "X" && <p className="text-[10px] text-text-tertiary">Separa els missatges amb una línia «---».</p>}
          {error && <p role="alert" className="text-[11px] text-red-600">{error}</p>}
          <div className="flex justify-end gap-6">
            <button type="button" className={`${btn.ghost} !text-[12px]`} onClick={() => { setEditant(false); setError(null); }} disabled={saving}>Cancel·la</button>
            <button type="button" className={`${btn.primary} !text-[12px]`} onClick={desa} disabled={saving}>
              {saving && <Loader2 size={13} className="animate-spin" />} Desa
            </button>
          </div>
        </div>
      ) : posts ? (
        <ol className="space-y-6">
          {posts.map((p, i) => (
            <li key={i} className="flex gap-6 items-start">
              <p className="flex-1 text-[12px] text-text-primary whitespace-pre-wrap leading-relaxed">{p}</p>
              <span className={`text-[10px] tabular-nums pt-2 ${charLength(p) > CANAL_INFO.X.max ? "text-red-600" : "text-text-tertiary"}`}>{charLength(p)}</span>
              <CopyButton text={p} label={`Copiar missatge ${i + 1}`} />
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-[12px] text-text-primary whitespace-pre-wrap leading-relaxed max-h-[240px] overflow-y-auto">{a.text}</p>
      )}
    </div>
  );
}

export function DriveAdaptacionsPanel({ nodeId }: { nodeId: string }) {
  const [data, setData] = useState<Estat | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [triats, setTriats] = useState<Set<Canal>>(() => new Set(CANALS));
  const nodeRef = useRef(nodeId);
  nodeRef.current = nodeId;

  const carrega = useCallback(async () => {
    const forNode = nodeId;
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/adaptacions`, { cache: "no-store" });
      if (nodeRef.current !== forNode) return;
      if (res.status === 403 || res.status === 404) { setData(null); return; }
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Error carregant les adaptacions");
      setData(await res.json());
      setError(null);
    } catch (e) {
      if (nodeRef.current === forNode) setError(e instanceof Error ? e.message : "Error de connexió");
    } finally {
      if (nodeRef.current === forNode) setLoading(false);
    }
  }, [nodeId]);

  useEffect(() => {
    setData(null); setLoading(true); setError(null);
    void carrega();
  }, [carrega]);

  async function genera() {
    if (!triats.size) return;
    setBusy(true); setError(null);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/adaptacions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ canals: CANALS.filter((c) => triats.has(c)) }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error ?? "No s'han pogut generar les adaptacions");
      if (nodeRef.current === nodeId) setData((d) => (d ? { ...d, adaptacions: json.adaptacions } : d));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error de connexió");
    } finally {
      setBusy(false);
    }
  }

  if (!loading && !data && !error) return null;
  const hiHa = !!data?.adaptacions.length;

  return (
    <div className="pt-4 border-t border-border">
      <p className="flex items-center gap-6 text-[11px] font-semibold uppercase tracking-wide text-text-tertiary mb-8">
        <Share2 size={12} /> Adaptacions per canal
      </p>
      {loading ? (
        <div className="h-[34px] rounded-small bg-background animate-pulse" />
      ) : (
        <div className="space-y-8">
          {data?.potGenerar && (
            <div className="space-y-6">
              <div className="flex flex-wrap gap-4" role="group" aria-label="Canals">
                {CANALS.map((c) => {
                  const on = triats.has(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={on}
                      title={CANAL_INFO[c].ajuda}
                      onClick={() => setTriats((s) => { const n = new Set(s); if (on) n.delete(c); else n.add(c); return n; })}
                      className={`px-8 py-2 rounded-pill border text-[11px] font-medium transition-colors ${on ? "bg-brand-light text-brand-text border-brand/30" : "bg-surface text-text-tertiary border-border"}`}
                    >
                      {CANAL_INFO[c].label}
                    </button>
                  );
                })}
              </div>
              <button type="button" onClick={genera} disabled={busy || !triats.size} className={`${btn.secondary} w-full !text-[12px]`}>
                {busy ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                {busy ? "Generant…" : hiHa ? "Regenera els canals triats" : "Genera adaptacions"}
              </button>
            </div>
          )}
          {error && <p role="alert" className="text-[11px] text-red-600">{error}</p>}
          {data?.adaptacions.map((a) => (
            <AdaptacioItem
              key={a.id}
              nodeId={nodeId}
              a={a}
              potEditar={data.potEditar}
              onSaved={(nou) => setData((d) => (d ? { ...d, adaptacions: d.adaptacions.map((x) => (x.id === nou.id ? nou : x)) } : d))}
            />
          ))}
          {!hiHa && !data?.potGenerar && <p className="text-[12px] text-text-tertiary">Encara no hi ha adaptacions.</p>}
        </div>
      )}
    </div>
  );
}
