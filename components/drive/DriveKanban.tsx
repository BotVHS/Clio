"use client";

/**
 * Vista kanban de la carpeta actual: una columna per estat del document
 * (Sense estat, Esborrany, En revisió, Aprovat, Arxivat). Arrossegar una
 * targeta a una altra columna fa PATCH /api/drive/nodes/[id]/estat. Cada
 * targeta mostra els assignats (tasques obertes) i el venciment més proper.
 * Només fitxers: les carpetes no tenen flux de revisió.
 */

import { useEffect, useMemo, useState } from "react";
import { CalendarClock } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import type { DriveNode } from "./DriveCard";
import { DriveTypeTile } from "./DriveIcon";
import { DRIVE_ESTAT_CHANGED_EVENT, DriveEstatBadge, patchEstat } from "./DriveEstatBadge";
import { formatVenciment, type TascaUI } from "./DriveTasquesSection";
import { Avatar } from "./preview/ui";
import { DRIVE_ESTATS, ESTAT_INFO, type DriveEstatValue } from "@/lib/drive-tasques-core";

type Col = DriveEstatValue | "CAP";
const COLS: Col[] = ["CAP", ...DRIVE_ESTATS];
const DRAG_MIME = "application/x-clio-drive-kanban";

interface Props {
  nodes: DriveNode[];
  onOpen: (node: DriveNode) => void;
  /** Després d'un canvi d'estat (p. ex. per refrescar la llista) */
  onChanged?: () => void;
}

export function DriveKanban({ nodes, onOpen, onChanged }: Props) {
  const { error: toastError } = useToast();
  const files = useMemo(() => nodes.filter((n) => n.tipus === "FITXER"), [nodes]);
  const [overrides, setOverrides] = useState<Record<string, DriveEstatValue | null>>({});
  const [tasques, setTasques] = useState<Record<string, TascaUI[]>>({});
  const [dragOver, setDragOver] = useState<Col | null>(null);

  const idsKey = files.map((f) => f.id).join(",");
  useEffect(() => { setOverrides({}); }, [idsKey]);

  useEffect(() => {
    if (!idsKey) { setTasques({}); return; }
    const ctrl = new AbortController();
    fetch(`/api/drive/tasques?nodeIds=${encodeURIComponent(idsKey)}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : { tasques: [] }))
      .then((d: { tasques: TascaUI[] }) => {
        const by: Record<string, TascaUI[]> = {};
        for (const t of d.tasques ?? []) (by[t.nodeId] ??= []).push(t);
        setTasques(by);
      })
      .catch(() => null);
    return () => ctrl.abort();
  }, [idsKey]);

  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent<{ nodeId: string; estat: DriveEstatValue | null }>).detail;
      if (d?.nodeId) setOverrides((o) => ({ ...o, [d.nodeId]: d.estat }));
    };
    window.addEventListener(DRIVE_ESTAT_CHANGED_EVENT, h);
    return () => window.removeEventListener(DRIVE_ESTAT_CHANGED_EVENT, h);
  }, []);

  const estatOf = (n: DriveNode): DriveEstatValue | null => (n.id in overrides ? overrides[n.id] : n.estat ?? null);

  const byCol = useMemo(() => {
    const m: Record<Col, DriveNode[]> = { CAP: [], ESBORRANY: [], REVISIO: [], APROVAT: [], ARXIVAT: [] };
    for (const f of files) m[estatOf(f) ?? "CAP"].push(f);
    return m;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files, overrides]);

  async function move(nodeId: string, col: Col) {
    const node = files.find((f) => f.id === nodeId);
    if (!node) return;
    const next = col === "CAP" ? null : col;
    const prev = estatOf(node);
    if (prev === next) return;
    setOverrides((o) => ({ ...o, [nodeId]: next }));
    const err = await patchEstat(nodeId, next);
    if (err) {
      setOverrides((o) => ({ ...o, [nodeId]: prev }));
      toastError(err);
      return;
    }
    onChanged?.();
  }

  return (
    <div className="flex gap-12 overflow-x-auto pb-12 min-h-[320px]" role="list" aria-label="Tauler per estats" onClick={(e) => e.stopPropagation()}>
      {COLS.map((col) => {
        const info = col === "CAP" ? null : ESTAT_INFO[col];
        const items = byCol[col];
        return (
          <section
            key={col}
            role="listitem"
            aria-label={info?.label ?? "Sense estat"}
            onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_MIME)) { e.preventDefault(); e.stopPropagation(); setDragOver(col); } }}
            onDragLeave={() => setDragOver((c) => (c === col ? null : c))}
            onDrop={(e) => {
              const id = e.dataTransfer.getData(DRAG_MIME);
              if (!id) return;
              e.preventDefault(); e.stopPropagation();
              setDragOver(null);
              move(id, col);
            }}
            className={`flex flex-col w-[248px] shrink-0 rounded-card border transition-colors ${
              dragOver === col ? "border-brand bg-brand-light/40" : "border-border bg-surface/60"
            }`}
          >
            <header className="flex items-center gap-8 px-12 h-[40px] border-b border-border">
              <span className={`w-[8px] h-[8px] rounded-full ${info?.dot ?? "border border-text-tertiary"}`} aria-hidden />
              <h3 className="flex-1 text-[13px] font-semibold text-text-primary">{info?.label ?? "Sense estat"}</h3>
              <span className="text-[11px] tabular-nums text-text-tertiary">{items.length}</span>
            </header>
            <ul className="flex-1 p-8 space-y-8 min-h-[80px]">
              {items.map((n) => {
                const ts = tasques[n.id] ?? [];
                const assignats = Array.from(new Map(ts.map((t) => [t.assignat.id, t.assignat])).values());
                const proper = ts.find((t) => t.venciment);
                return (
                  <li key={n.id}>
                    <div
                      draggable={n.permis !== "LECTURA"}
                      onDragStart={(e) => { e.dataTransfer.setData(DRAG_MIME, n.id); e.dataTransfer.effectAllowed = "move"; }}
                      onClick={() => onOpen(n)}
                      onKeyDown={(e) => { if (e.key === "Enter") onOpen(n); }}
                      tabIndex={0}
                      role="button"
                      aria-label={n.nom}
                      className="p-10 rounded-small bg-surface border border-border shadow-card hover:shadow-card-hover cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
                    >
                      <div className="flex items-start gap-8">
                        <DriveTypeTile tipus={n.tipus} mimetype={n.mimetype} nom={n.nom} size={20} className="shrink-0 rounded-[5px]" />
                        <p className="flex-1 min-w-0 text-[13px] font-medium leading-[18px] text-text-primary break-words line-clamp-2">{n.nom}</p>
                      </div>
                      <div className="flex items-center gap-6 mt-8 min-h-[20px]">
                        <DriveEstatBadge nodeId={n.id} estat={estatOf(n)} showEmpty editable={n.permis !== "LECTURA"} />
                        <span className="flex-1" />
                        {proper && (
                          <span className={`inline-flex items-center gap-3 text-[11px] ${proper.vencuda ? "text-red-600 font-medium" : "text-text-tertiary"}`}
                            title={`Venciment: ${new Date(proper.venciment!).toLocaleString("ca-ES")}`}>
                            <CalendarClock size={11} aria-hidden /> {formatVenciment(proper.venciment)}
                          </span>
                        )}
                        {assignats.length > 0 && (
                          <span className="flex -space-x-4" title={assignats.map((a) => a.nom).join(", ")}>
                            {assignats.slice(0, 3).map((a) => <Avatar key={a.id} name={a.nom} size={18} className="ring-2 ring-surface" />)}
                            {assignats.length > 3 && <span className="text-[10px] text-text-tertiary pl-6">+{assignats.length - 3}</span>}
                          </span>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
              {items.length === 0 && (
                <li className="text-[12px] text-text-tertiary text-center py-12">Arrossega-hi documents</li>
              )}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
