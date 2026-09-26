"use client";

/**
 * Vigilàncies del Drive: consultes semàntiques guardades que avisen (campana)
 * quan es processa un fitxer nou prou semblant que l'usuari pot veure.
 *
 *  - <DriveVigilanciesManager />: llista, crea, pausa, ajusta el llindar i
 *    esborra les vigilàncies pròpies (pàgina /arxius/vigilancies).
 *  - <VigilaCercaButton />: botó "Vigila aquesta cerca" de la cerca d'arxius.
 */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell, BellOff, Eye, Loader2, Plus, Trash2 } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { DriveIcon } from "./DriveIcon";
import { btn, inputClass, EmptyState, formatRelativeTime } from "./preview/ui";

interface Coincidencia { nodeId: string; nom: string; mimetype: string | null; score: number; createdAt: string }
interface Vigilancia {
  id: string;
  consulta: string;
  filtres: { scope?: string; kind?: string } | null;
  llindar: number;
  actiu: boolean;
  createdAt: string;
  ultimaCoincidenciaAt: string | null;
  totalCoincidencies: number;
  coincidencies: Coincidencia[];
}

const SCOPE_LABEL: Record<string, string> = { personal: "Meus", comu: "Espai Comú" };
const KIND_LABEL: Record<string, string> = { docs: "Documents", images: "Imatges", media: "Vídeo i àudio", other: "Altres" };

async function readError(res: Response, fallback: string): Promise<string> {
  const d = await res.json().catch(() => null);
  return (d && typeof d.error === "string" && d.error) || fallback;
}

async function createVigilancia(consulta: string, filtres?: Record<string, string>): Promise<Vigilancia | string> {
  const res = await fetch("/api/drive/vigilancies", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ consulta, filtres }),
  });
  if (!res.ok) return readError(res, "No s'ha pogut crear la vigilància");
  return (await res.json()) as Vigilancia;
}

export function VigilaCercaButton({ consulta, filtres }: { consulta: string; filtres?: Record<string, string> }) {
  const { toast } = useToast();
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  useEffect(() => setState("idle"), [consulta]);
  if (consulta.trim().length < 3) return null;

  async function onClick() {
    setState("busy");
    const r = await createVigilancia(consulta, filtres);
    if (typeof r === "string") { toast(r, "error"); setState("idle"); return; }
    setState("done");
    toast("Vigilància creada: t'avisarem dels documents nous semblants", "success");
  }

  return state === "done" ? (
    <Link href="/arxius/vigilancies" className={`${btn.ghost} text-[12px]`}>
      <Bell size={13} /> Vigilant · Gestiona
    </Link>
  ) : (
    <button type="button" onClick={onClick} disabled={state === "busy"} className={`${btn.secondary} text-[12px]`} title="Avisa'm quan arribin documents nous semblants a aquesta cerca">
      {state === "busy" ? <Loader2 size={13} className="animate-spin" /> : <Eye size={13} />} Vigila aquesta cerca
    </button>
  );
}

export function DriveVigilanciesManager() {
  const { toast } = useToast();
  const [items, setItems] = useState<Vigilancia[] | null>(null);
  const [consulta, setConsulta] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/drive/vigilancies");
      const d = res.ok ? await res.json() : null;
      setItems(Array.isArray(d?.vigilancies) ? d.vigilancies : []);
    } catch {
      setItems([]);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    if (consulta.trim().length < 3) return;
    setBusy("new");
    const r = await createVigilancia(consulta.trim());
    setBusy(null);
    if (typeof r === "string") { toast(r, "error"); return; }
    setItems((prev) => [r, ...(prev ?? [])]);
    setConsulta("");
  }

  async function patch(v: Vigilancia, body: Partial<Pick<Vigilancia, "actiu" | "llindar">>) {
    setBusy(v.id);
    try {
      const res = await fetch(`/api/drive/vigilancies/${v.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) { toast(await readError(res, "No s'ha pogut desar"), "error"); return; }
      const updated = (await res.json()) as Vigilancia;
      setItems((prev) => (prev ?? []).map((x) => (x.id === v.id ? updated : x)));
    } finally {
      setBusy(null);
    }
  }

  async function remove(v: Vigilancia) {
    if (!window.confirm(`Esborrar la vigilància «${v.consulta}»?`)) return;
    setBusy(v.id);
    try {
      const res = await fetch(`/api/drive/vigilancies/${v.id}`, { method: "DELETE" });
      if (!res.ok) { toast(await readError(res, "No s'ha pogut esborrar"), "error"); return; }
      setItems((prev) => (prev ?? []).filter((x) => x.id !== v.id));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-16">
      <form onSubmit={onCreate} className="flex items-center gap-8">
        <input
          value={consulta}
          onChange={(e) => setConsulta(e.target.value)}
          maxLength={300}
          placeholder="Què vols vigilar? p. ex. «pressupostos municipals de Girona»"
          aria-label="Nova vigilància"
          className={`${inputClass} flex-1 min-w-0`}
        />
        <button type="submit" className={`${btn.primary} shrink-0`} disabled={busy === "new" || consulta.trim().length < 3}>
          {busy === "new" ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Vigila
        </button>
      </form>

      {items === null ? (
        <div className="flex justify-center py-24"><Loader2 size={18} className="animate-spin text-text-tertiary" /></div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Bell size={22} />}
          title="Cap vigilància"
          description="Crea'n una aquí o des de la cerca d'arxius. Rebràs una notificació quan es processi un document nou semblant a la consulta."
        />
      ) : (
        <ul className="space-y-10">
          {items.map((v) => (
            <li key={v.id} className={`rounded-card border border-border bg-surface px-14 py-12 space-y-10 ${v.actiu ? "" : "opacity-70"}`}>
              <div className="flex items-start gap-10">
                <div className="flex-1 min-w-0">
                  <p className="text-[14px] font-semibold text-text-primary break-words">{v.consulta}</p>
                  <p className="text-[11px] text-text-tertiary mt-2">
                    {v.totalCoincidencies} {v.totalCoincidencies === 1 ? "coincidència" : "coincidències"}
                    {v.ultimaCoincidenciaAt && <> · última {formatRelativeTime(v.ultimaCoincidenciaAt)}</>}
                    {v.filtres?.scope && <> · {SCOPE_LABEL[v.filtres.scope] ?? v.filtres.scope}</>}
                    {v.filtres?.kind && <> · {KIND_LABEL[v.filtres.kind] ?? v.filtres.kind}</>}
                  </p>
                </div>
                <button type="button" className={btn.icon} disabled={busy === v.id} onClick={() => patch(v, { actiu: !v.actiu })}
                  aria-label={v.actiu ? "Pausa la vigilància" : "Reactiva la vigilància"} title={v.actiu ? "Pausa" : "Reactiva"}>
                  {v.actiu ? <Bell size={15} /> : <BellOff size={15} />}
                </button>
                <button type="button" className={btn.icon} disabled={busy === v.id} onClick={() => remove(v)} aria-label="Esborra la vigilància" title="Esborra">
                  <Trash2 size={15} />
                </button>
              </div>
              <label className="flex items-center gap-8 text-[11px] text-text-secondary">
                <span className="shrink-0">Sensibilitat</span>
                <select
                  value={v.llindar}
                  disabled={busy === v.id}
                  onChange={(e) => patch(v, { llindar: Number(e.target.value) })}
                  className="min-h-[28px] px-6 rounded-small border border-border bg-surface text-[12px]"
                >
                  {Array.from(new Set([0.7, 0.74, 0.78, 0.82, 0.86, v.llindar])).sort().map((l) => (
                    <option key={l} value={l}>{l <= 0.72 ? "Àmplia" : l >= 0.84 ? "Estricta" : "Normal"} ({l.toFixed(2)})</option>
                  ))}
                </select>
              </label>
              {v.coincidencies.length > 0 && (
                <ul className="space-y-4 border-t border-border pt-8">
                  {v.coincidencies.map((c) => (
                    <li key={c.nodeId}>
                      <Link href={`/arxius?obrir=${encodeURIComponent(c.nodeId)}`} className="flex items-center gap-8 min-h-[28px] text-[12px] text-text-primary hover:text-brand">
                        <DriveIcon tipus="FITXER" mimetype={c.mimetype} nom={c.nom} size={14} />
                        <span className="flex-1 min-w-0 truncate">{c.nom}</span>
                        <span className="text-[10px] tabular-nums text-text-tertiary">{Math.round(c.score * 100)}%</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
