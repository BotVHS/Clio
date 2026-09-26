"use client";

/**
 * Safata "Per a mi" del Drive: tasques obertes pròpies, notificacions no
 * llegides, suggeriments de la IA pendents i pujades recents a les safates.
 *
 * Teclat: j/k (o fletxes) per moure's, Enter obre, e = fet/descartar,
 * a = acceptar el suggeriment de la IA, p = posposar 1 dia, P = posposar 1 setmana.
 *
 * Posposar una notificació es desa al servidor (Notificacio.posposadaFins); la
 * resta d'elements es posposen/amaguen només en aquest navegador (localStorage).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bell, CalendarClock, Check, CheckCheck, Clock, FolderInput, Inbox, ListChecks, Loader2, RefreshCw, Sparkles, Upload,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import type { InboxItem, InboxTipus } from "@/lib/drive-tasques-core";
import { formatVenciment } from "./DriveTasquesSection";
import { formatRelativeTime, Kbd } from "./preview/ui";

const LOCAL_KEY = "drive.inbox.amagats";
const DIA = 24 * 3600_000;

function readLocal(): Record<string, number> {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    const obj = raw ? JSON.parse(raw) : {};
    const now = Date.now();
    // Neteja les entrades caducades
    return Object.fromEntries(Object.entries(obj).filter(([, v]) => typeof v === "number" && v > now)) as Record<string, number>;
  } catch {
    return {};
  }
}
function writeLocal(v: Record<string, number>) {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(v)); } catch { /* mode privat */ }
}

const TIPUS_ICON: Record<InboxTipus, React.ElementType> = {
  tasca: ListChecks,
  notificacio: Bell,
  suggeriment: Sparkles,
  pujada: Upload,
};
const TIPUS_LABEL: Record<InboxTipus, string> = {
  tasca: "Tasca",
  notificacio: "Notificació",
  suggeriment: "Suggeriment IA",
  pujada: "Safata",
};

async function readError(res: Response, fallback: string): Promise<string> {
  const d = await res.json().catch(() => null);
  return (d && typeof d.error === "string" && d.error) || fallback;
}

export function DriveInbox({ onOpen }: { onOpen: (nodeId: string) => void }) {
  const { error: toastError, success: toastSuccess } = useToast();
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [amagats, setAmagats] = useState<Record<string, number>>({});
  const [cursor, setCursor] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/drive/inbox");
      if (!res.ok) { toastError(await readError(res, "No s'ha pogut carregar la safata")); setItems([]); return; }
      const d = await res.json();
      setItems(Array.isArray(d.items) ? d.items : []);
    } catch {
      setItems([]);
    }
  }, [toastError]);

  useEffect(() => { setAmagats(readLocal()); load(); }, [load]);

  const visibles = useMemo(() => (items ?? []).filter((i) => !amagats[i.key]), [items, amagats]);
  useEffect(() => { setCursor((c) => Math.min(c, Math.max(0, visibles.length - 1))); }, [visibles.length]);

  const treure = (key: string) => setItems((prev) => prev?.filter((i) => i.key !== key) ?? null);

  function amagarLocal(key: string, ms: number) {
    const next = { ...readLocal(), [key]: Date.now() + ms };
    writeLocal(next);
    setAmagats(next);
  }

  async function fet(item: InboxItem) {
    setBusy(item.key);
    try {
      if (item.tipus === "tasca") {
        const res = await fetch(`/api/drive/tasques/${item.id}`, {
          method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ feta: true }),
        });
        if (!res.ok) { toastError(await readError(res, "No s'ha pogut completar la tasca")); return; }
        treure(item.key);
        toastSuccess("Tasca feta");
      } else if (item.tipus === "notificacio") {
        const res = await fetch("/api/drive/inbox", {
          method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accio: "llegir", notificacioId: item.id }),
        });
        if (!res.ok) { toastError(await readError(res, "No s'ha pogut marcar com a llegida")); return; }
        treure(item.key);
      } else if (item.tipus === "suggeriment") {
        // Descarta els suggeriments (carpeta i etiquetes)
        const reqs: Promise<Response>[] = [];
        if (item.carpetaSuggerida) {
          reqs.push(fetch(`/api/drive/nodes/${item.id}/carpeta-suggerida`, {
            method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accio: "descartar" }),
          }));
        }
        if (item.tagsSuggerits?.length) {
          reqs.push(fetch(`/api/drive/nodes/${item.id}/tags-suggerits`, {
            method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accepta: [], rebutja: item.tagsSuggerits }),
          }));
        }
        const res = await Promise.all(reqs);
        const bad = res.find((r) => !r.ok);
        if (bad) { toastError(await readError(bad, "No s'ha pogut descartar el suggeriment")); return; }
        treure(item.key);
      } else {
        amagarLocal(item.key, 30 * DIA);
      }
    } catch {
      toastError("Error de connexió");
    } finally {
      setBusy(null);
    }
  }

  async function acceptar(item: InboxItem) {
    if (item.tipus !== "suggeriment") return;
    setBusy(item.key);
    try {
      if (item.tagsSuggerits?.length) {
        const r = await fetch(`/api/drive/nodes/${item.id}/tags-suggerits`, {
          method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accepta: item.tagsSuggerits }),
        });
        if (!r.ok) { toastError(await readError(r, "No s'han pogut acceptar les etiquetes")); return; }
      }
      if (item.carpetaSuggerida) {
        const r = await fetch(`/api/drive/nodes/${item.id}/carpeta-suggerida`, {
          method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accio: "moure" }),
        });
        if (!r.ok) { toastError(await readError(r, "No s'ha pogut moure l'arxiu")); return; }
      }
      treure(item.key);
      toastSuccess(item.carpetaSuggerida ? `Mogut a «${item.carpetaSuggerida.nom}»` : "Etiquetes afegides");
    } catch {
      toastError("Error de connexió");
    } finally {
      setBusy(null);
    }
  }

  async function posposar(item: InboxItem, fins: "1d" | "1w") {
    const ms = fins === "1d" ? DIA : 7 * DIA;
    if (item.tipus !== "notificacio") { amagarLocal(item.key, ms); return; }
    setBusy(item.key);
    try {
      const res = await fetch("/api/drive/inbox", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accio: "posposar", notificacioId: item.id, fins }),
      });
      if (!res.ok) { toastError(await readError(res, "No s'ha pogut posposar")); return; }
      treure(item.key);
    } catch {
      toastError("Error de connexió");
    } finally {
      setBusy(null);
    }
  }

  // Dreceres de teclat (j/k, Enter, e, a, p/P)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const cur = visibles[cursor];
      if (e.key === "j" || e.key === "ArrowDown") { e.preventDefault(); setCursor((c) => Math.min(c + 1, visibles.length - 1)); }
      else if (e.key === "k" || e.key === "ArrowUp") { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)); }
      else if (!cur || busy) return;
      else if (e.key === "Enter") { if (cur.nodeId) onOpen(cur.nodeId); }
      else if (e.key === "e") { e.preventDefault(); fet(cur); }
      else if (e.key === "a") { e.preventDefault(); acceptar(cur); }
      else if (e.key === "p") { e.preventDefault(); posposar(cur, "1d"); }
      else if (e.key === "P") { e.preventDefault(); posposar(cur, "1w"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibles, cursor, busy, onOpen]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${cursor}"]`)?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  const ACTION = "inline-flex items-center gap-4 h-[28px] px-8 rounded-small text-[12px] font-medium text-text-secondary hover:text-text-primary hover:bg-background disabled:opacity-50";

  return (
    <div className="max-w-[860px] mx-auto" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-10 mb-12">
        <Inbox size={18} className="text-brand" aria-hidden />
        <h2 className="flex-1 text-[16px] font-semibold text-text-primary">Per a mi</h2>
        <span className="hidden md:flex items-center gap-6 text-[11px] text-text-tertiary">
          <Kbd>j</Kbd><Kbd>k</Kbd> moure · <Kbd>e</Kbd> fet · <Kbd>a</Kbd> acceptar · <Kbd>p</Kbd> posposar
        </span>
        <button type="button" onClick={() => { setItems(null); load(); }} className={ACTION} aria-label="Actualitzar">
          <RefreshCw size={13} aria-hidden />
        </button>
      </div>

      {items === null ? (
        <div className="flex items-center gap-8 text-[13px] text-text-tertiary py-24 justify-center">
          <Loader2 size={14} className="animate-spin" aria-hidden /> Carregant…
        </div>
      ) : visibles.length === 0 ? (
        <div className="flex flex-col items-center gap-8 py-48 text-center">
          <CheckCheck size={32} className="text-emerald-500" aria-hidden />
          <p className="text-[14px] font-medium text-text-primary">Ho tens tot al dia</p>
          <p className="text-[12px] text-text-tertiary">No tens tasques, notificacions ni suggeriments pendents.</p>
        </div>
      ) : (
        <ul ref={listRef} role="listbox" aria-label="Elements pendents" aria-activedescendant={visibles[cursor] ? `inbox-${cursor}` : undefined}
          className="bg-surface border border-border rounded-card shadow-card overflow-hidden divide-y divide-border/70">
          {visibles.map((item, idx) => {
            const Icon = TIPUS_ICON[item.tipus];
            const active = idx === cursor;
            return (
              <li key={item.key} id={`inbox-${idx}`} data-idx={idx} role="option" aria-selected={active}
                onMouseEnter={() => setCursor(idx)}
                className={`group flex items-start gap-10 px-12 py-10 ${active ? "bg-brand-light/50" : ""}`}>
                <span className={`mt-[2px] shrink-0 w-[28px] h-[28px] rounded-full inline-flex items-center justify-center ${
                  item.vencuda ? "bg-red-50 text-red-600" : "bg-background text-text-tertiary"}`} aria-hidden>
                  <Icon size={14} />
                </span>
                <button type="button" className="flex-1 min-w-0 text-left" onClick={() => item.nodeId && onOpen(item.nodeId)} disabled={!item.nodeId}>
                  <p className="text-[13px] font-medium text-text-primary break-words">{item.titol}</p>
                  <p className="flex flex-wrap items-center gap-x-8 gap-y-2 mt-2 text-[11px] text-text-tertiary">
                    <span>{TIPUS_LABEL[item.tipus]}</span>
                    {item.detall && <span className="truncate max-w-[360px]">{item.detall}</span>}
                    {item.venciment ? (
                      <span className={`inline-flex items-center gap-3 ${item.vencuda ? "text-red-600 font-medium" : ""}`}>
                        <CalendarClock size={11} aria-hidden /> {item.vencuda ? "Vençuda · " : ""}{formatVenciment(item.venciment)}
                      </span>
                    ) : (
                      <span>{formatRelativeTime(item.data)}</span>
                    )}
                  </p>
                </button>
                <span className={`shrink-0 flex items-center gap-2 ${active ? "" : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"}`}>
                  {item.tipus === "suggeriment" && (
                    <button type="button" onClick={() => acceptar(item)} disabled={busy === item.key} className={ACTION} title="Acceptar (a)">
                      {item.carpetaSuggerida ? <FolderInput size={13} aria-hidden /> : <Sparkles size={13} aria-hidden />} Acceptar
                    </button>
                  )}
                  <button type="button" onClick={() => fet(item)} disabled={busy === item.key} className={ACTION}
                    title={item.tipus === "suggeriment" ? "Descartar (e)" : "Fet (e)"}>
                    {busy === item.key ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <Check size={13} aria-hidden />}
                    <span className="hidden sm:inline">{item.tipus === "suggeriment" ? "Descartar" : "Fet"}</span>
                  </button>
                  <button type="button" onClick={() => posposar(item, "1d")} disabled={busy === item.key} className={ACTION} title="Posposar 1 dia (p)">
                    <Clock size={13} aria-hidden /> 1d
                  </button>
                  <button type="button" onClick={() => posposar(item, "1w")} disabled={busy === item.key} className={ACTION} title="Posposar 1 setmana (P)">
                    1s
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
