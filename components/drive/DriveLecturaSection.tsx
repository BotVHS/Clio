"use client";

/**
 * Secció "Lectura obligatòria" del panell de detalls d'un fitxer del Drive.
 *  - Destinatari: bàner amb el botó «He llegit i entès».
 *  - Qui la gestiona (propietari/admin o ADMIN_GRUP/SECRETARIA del grup):
 *    crear-ne, barra de progrés, pendents (i si l'han obert) i confirmats.
 * Autònoma: parla amb /api/drive/nodes/[id]/lectures i /api/drive/lectures/[id].
 */

import { useCallback, useEffect, useState } from "react";
import { BookOpenCheck, CalendarClock, Check, ChevronDown, ChevronUp, Eye, EyeOff, Loader2, Plus, Trash2, UsersRound, X } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { Avatar, btn, formatFullDate, formatRelativeTime, inputClass } from "./preview/ui";

interface Persona { id: string; nom: string | null; email?: string; actiu?: boolean }
interface LecturaEstat {
  id: string;
  grup: { id: string; nom: string } | null;
  creatPer: { id: string; nom: string | null };
  createdAt: string;
  dataLimit: string | null;
  total: number;
  confirmades: number;
  percent: number;
  oberts: number;
  vencuda: boolean;
  confirmats: Array<Persona & { confirmadaAt: string }>;
  pendents: Array<Persona & { obertAt: string | null }>;
}
interface Meva { id: string; creatPer: { id: string; nom: string | null }; dataLimit: string | null; confirmadaAt: string | null }
interface Dades { canCreate: boolean; grupsPermesos: Array<{ id: string; nom: string }> | null; lectures: LecturaEstat[]; meves: Meva[] }
type Membre = { type: "user"; id: string; name: string | null; email: string } | { type: "group"; id: string; nom: string; membres: number };

async function readError(res: Response, fallback: string): Promise<string> {
  const d = await res.json().catch(() => null);
  return (d && typeof d.error === "string" && d.error) || fallback;
}

function dataCurta(iso: string): string {
  return new Date(iso).toLocaleDateString("ca-ES", { day: "numeric", month: "short" });
}

export function DriveLecturaSection({ nodeId }: { nodeId: string }) {
  const { success: toastSuccess, error: toastError } = useToast();
  const [dades, setDades] = useState<Dades | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [obert, setObert] = useState<string | null>(null);
  const [creant, setCreant] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/lectures`);
      setDades(res.ok ? await res.json() : null);
    } catch {
      setDades(null);
    }
  }, [nodeId]);

  useEffect(() => { setDades(null); setCreant(false); setObert(null); load(); }, [load]);

  async function confirmar(id: string) {
    setBusy(id);
    try {
      const res = await fetch(`/api/drive/lectures/${id}/confirmar`, { method: "POST" });
      if (!res.ok) { toastError(await readError(res, "No s'ha pogut confirmar")); return; }
      toastSuccess("Lectura confirmada");
      await load();
    } finally {
      setBusy(null);
    }
  }

  async function anullar(id: string) {
    if (!confirm("Anul·lar aquesta lectura obligatòria? Es deixaran d'enviar recordatoris.")) return;
    setBusy(id);
    try {
      const res = await fetch(`/api/drive/lectures/${id}`, { method: "DELETE" });
      if (!res.ok) { toastError(await readError(res, "No s'ha pogut anul·lar")); return; }
      setDades((d) => (d ? { ...d, lectures: d.lectures.filter((l) => l.id !== id) } : d));
    } finally {
      setBusy(null);
    }
  }

  if (!dades) return null;
  const pendentsMeves = dades.meves.filter((m) => !m.confirmadaAt);
  const confirmadesMeves = dades.meves.filter((m) => m.confirmadaAt);
  if (!dades.canCreate && !dades.lectures.length && !dades.meves.length) return null;

  return (
    <section aria-label="Lectura obligatòria" className="space-y-8">
      {/* Destinatari: bàner */}
      {pendentsMeves.map((m) => {
        const vencuda = !!m.dataLimit && new Date(m.dataLimit).getTime() < Date.now();
        return (
          <div key={m.id} role="status"
            className={`rounded-card border px-12 py-10 space-y-8 ${vencuda ? "border-red-200 bg-red-50" : "border-amber-200 bg-amber-50"}`}>
            <p className="flex items-start gap-8 text-[13px] leading-[18px] text-text-primary">
              <BookOpenCheck size={16} className={`mt-[1px] shrink-0 ${vencuda ? "text-red-600" : "text-amber-600"}`} aria-hidden />
              <span>
                <strong className="font-semibold">Lectura obligatòria.</strong>{" "}
                {m.creatPer.nom ?? "Algú"} et demana que llegeixis aquest document
                {m.dataLimit ? <> {vencuda ? "(venia el " : "abans del "}{dataCurta(m.dataLimit)}{vencuda ? ")" : ""}</> : null}.
              </span>
            </p>
            <button type="button" className={`${btn.primary} w-full`} disabled={busy === m.id} onClick={() => confirmar(m.id)}>
              {busy === m.id ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Check size={14} aria-hidden />}
              He llegit i entès
            </button>
          </div>
        );
      })}
      {confirmadesMeves.length > 0 && !dades.lectures.length && !dades.canCreate && (
        <p className="flex items-center gap-6 text-[12px] text-green-700">
          <Check size={13} aria-hidden /> Has confirmat la lectura {formatRelativeTime(confirmadesMeves[0].confirmadaAt!).toLowerCase()}
        </p>
      )}

      {/* Gestió i seguiment */}
      {(dades.canCreate || dades.lectures.length > 0) && (
        <>
          <div className="flex items-center gap-8">
            <BookOpenCheck size={14} className="text-text-tertiary" aria-hidden />
            <h3 className="flex-1 text-[12px] font-semibold uppercase tracking-wide text-text-tertiary">Lectura obligatòria</h3>
            {dades.canCreate && !creant && (
              <button type="button" onClick={() => setCreant(true)} className="inline-flex items-center gap-4 text-[12px] text-brand hover:underline">
                <Plus size={12} aria-hidden /> Demanar lectura
              </button>
            )}
          </div>

          {creant && (
            <CrearLectura
              nodeId={nodeId}
              grupsPermesos={dades.grupsPermesos}
              onCancel={() => setCreant(false)}
              onCreated={async (msg) => { setCreant(false); toastSuccess(msg); await load(); }}
              onError={toastError}
            />
          )}

          <ul className="space-y-6">
            {dades.lectures.map((l) => {
              const expanded = obert === l.id;
              return (
                <li key={l.id} className="rounded-small border border-border px-10 py-8 space-y-6">
                  <div className="flex items-center gap-8">
                    <div className="flex-1 min-w-0">
                      <p className="text-[12px] text-text-primary truncate">
                        {l.grup ? <><UsersRound size={11} className="inline mr-3 -mt-[2px]" aria-hidden />{l.grup.nom}</> : `${l.total} persones`}
                        <span className="text-text-tertiary"> · {formatRelativeTime(l.createdAt).toLowerCase()}</span>
                      </p>
                      {l.dataLimit && (
                        <p className={`flex items-center gap-3 text-[11px] ${l.vencuda ? "text-red-600 font-medium" : "text-text-tertiary"}`}>
                          <CalendarClock size={11} aria-hidden /> Límit: {dataCurta(l.dataLimit)}
                        </p>
                      )}
                    </div>
                    <span className="text-[12px] font-semibold tabular-nums text-text-primary">{l.percent}%</span>
                    <button type="button" className="p-4 text-text-tertiary hover:text-text-primary" aria-expanded={expanded}
                      aria-label={expanded ? "Amagar el detall" : "Veure el detall"} onClick={() => setObert(expanded ? null : l.id)}>
                      {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>
                  </div>
                  <div className="h-[6px] rounded-full bg-background overflow-hidden" role="progressbar"
                    aria-valuenow={l.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Confirmacions">
                    <div className={`h-full rounded-full transition-all ${l.percent === 100 ? "bg-green-500" : "bg-brand"}`} style={{ width: `${l.percent}%` }} />
                  </div>
                  <p className="text-[11px] text-text-tertiary">
                    {l.confirmades}/{l.total} confirmades · {l.oberts} l&apos;han obert
                  </p>

                  {expanded && (
                    <div className="space-y-8 pt-4">
                      {l.pendents.length > 0 && (
                        <div>
                          <p className="text-[11px] font-semibold uppercase text-text-tertiary mb-4">Pendents ({l.pendents.length})</p>
                          <ul className="space-y-2">
                            {l.pendents.map((p) => (
                              <li key={p.id} className="flex items-center gap-6 text-[12px]">
                                <Avatar name={p.nom} size={16} />
                                <span className={`flex-1 truncate ${p.actiu === false ? "line-through text-text-tertiary" : "text-text-primary"}`}>{p.nom ?? p.email ?? "—"}</span>
                                {p.obertAt ? (
                                  <span className="inline-flex items-center gap-3 text-[11px] text-text-secondary" title={formatFullDate(p.obertAt)}>
                                    <Eye size={11} aria-hidden /> Obert {formatRelativeTime(p.obertAt).toLowerCase()}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-3 text-[11px] text-text-tertiary"><EyeOff size={11} aria-hidden /> No obert</span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {l.confirmats.length > 0 && (
                        <div>
                          <p className="text-[11px] font-semibold uppercase text-text-tertiary mb-4">Confirmats ({l.confirmats.length})</p>
                          <ul className="space-y-2">
                            {l.confirmats.map((c) => (
                              <li key={c.id} className="flex items-center gap-6 text-[12px]">
                                <Avatar name={c.nom} size={16} />
                                <span className="flex-1 truncate text-text-primary">{c.nom ?? c.email ?? "—"}</span>
                                <span className="inline-flex items-center gap-3 text-[11px] text-green-700" title={formatFullDate(c.confirmadaAt)}>
                                  <Check size={11} aria-hidden /> {formatRelativeTime(c.confirmadaAt)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      <button type="button" onClick={() => anullar(l.id)} disabled={busy === l.id}
                        className="inline-flex items-center gap-4 text-[11px] text-text-tertiary hover:text-red-600">
                        <Trash2 size={11} aria-hidden /> Anul·lar
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

function CrearLectura({
  nodeId, grupsPermesos, onCancel, onCreated, onError,
}: {
  nodeId: string;
  grupsPermesos: Array<{ id: string; nom: string }> | null;
  onCancel: () => void;
  onCreated: (msg: string) => void | Promise<void>;
  onError: (msg: string) => void;
}) {
  const [q, setQ] = useState("");
  const [resultats, setResultats] = useState<Membre[]>([]);
  const [seleccio, setSeleccio] = useState<Membre[]>([]);
  const [grupId, setGrupId] = useState<string>(grupsPermesos?.[0]?.id ?? "");
  const [data, setData] = useState("");
  const [enviant, setEnviant] = useState(false);
  const lliure = grupsPermesos === null; // gestor del node: grup + usuaris

  useEffect(() => {
    if (!lliure || !q.trim()) { setResultats([]); return; }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/drive/members?q=${encodeURIComponent(q.trim())}`, { signal: ctrl.signal });
        if (res.ok) setResultats(await res.json());
      } catch { /* abort */ }
    }, 200);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [q, lliure]);

  const grupSel = lliure ? seleccio.find((s) => s.type === "group") : null;
  const usuarisSel = seleccio.filter((s) => s.type === "user");

  function afegir(m: Membre) {
    setSeleccio((prev) => {
      if (prev.some((p) => p.type === m.type && p.id === m.id)) return prev;
      // Un sol grup per lectura
      return m.type === "group" ? [...prev.filter((p) => p.type !== "group"), m] : [...prev, m];
    });
    setQ("");
    setResultats([]);
  }

  async function enviar() {
    const body: { grupId: string | null; userIds?: string[] } = lliure
      ? { grupId: grupSel?.id ?? null, userIds: usuarisSel.map((u) => u.id) }
      : { grupId: grupId || null };
    if (!body.grupId && !body.userIds?.length) return;
    setEnviant(true);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/lectures`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...body, dataLimit: data ? new Date(`${data}T23:59:00`).toISOString() : null }),
      });
      if (!res.ok) { onError(await readError(res, "No s'ha pogut crear la lectura")); return; }
      const r: { destinataris: number; senseAcces: Array<{ nom: string | null }> } = await res.json();
      const extra = r.senseAcces.length ? ` (${r.senseAcces.length} sense accés al document, exclosos)` : "";
      await onCreated(`Lectura demanada a ${r.destinataris} persones${extra}`);
    } finally {
      setEnviant(false);
    }
  }

  const potEnviar = lliure ? !!grupSel || usuarisSel.length > 0 : !!grupId;

  return (
    <div className="rounded-small border border-border bg-background/40 p-10 space-y-8">
      {lliure ? (
        <>
          {seleccio.length > 0 && (
            <div className="flex flex-wrap gap-4">
              {seleccio.map((s) => (
                <span key={`${s.type}:${s.id}`} className="inline-flex items-center gap-4 px-8 py-2 rounded-pill bg-brand/10 text-brand text-[11px]">
                  {s.type === "group" ? <><UsersRound size={11} aria-hidden /> {s.nom}</> : s.name ?? s.email}
                  <button type="button" aria-label="Treure" onClick={() => setSeleccio((p) => p.filter((x) => !(x.type === s.type && x.id === s.id)))}>
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
          )}
          <input className={inputClass} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Grup o persona…" aria-label="Cerca un grup o una persona" />
          {resultats.length > 0 && (
            <ul className="border border-border rounded-small bg-surface max-h-[180px] overflow-y-auto">
              {resultats.map((m) => (
                <li key={`${m.type}:${m.id}`}>
                  <button type="button" onClick={() => afegir(m)} className="w-full flex items-center gap-8 px-10 py-6 text-left text-[12px] hover:bg-background">
                    {m.type === "group"
                      ? <><UsersRound size={13} className="text-text-tertiary" aria-hidden /> <span className="flex-1 truncate">{m.nom}</span><span className="text-[11px] text-text-tertiary">{m.membres} membres</span></>
                      : <><Avatar name={m.name} size={16} /> <span className="flex-1 truncate">{m.name ?? m.email}</span></>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <select className={inputClass} value={grupId} onChange={(e) => setGrupId(e.target.value)} aria-label="Grup">
          {(grupsPermesos ?? []).map((g) => <option key={g.id} value={g.id}>{g.nom}</option>)}
        </select>
      )}
      <label className="flex items-center gap-8 text-[12px] text-text-secondary">
        <CalendarClock size={13} aria-hidden /> Data límit (opcional)
        <input type="date" className={`${inputClass} flex-1`} value={data} onChange={(e) => setData(e.target.value)} />
      </label>
      <div className="flex gap-8">
        <button type="button" className={btn.primary} disabled={!potEnviar || enviant} onClick={enviar}>
          {enviant ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <BookOpenCheck size={13} aria-hidden />} Demanar lectura
        </button>
        <button type="button" className={btn.ghost} onClick={onCancel}>Cancel·lar</button>
      </div>
    </div>
  );
}
