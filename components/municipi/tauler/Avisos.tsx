"use client";

/**
 * Avisos d'assignació i arxiu de targetes del tauler municipal.
 *
 * Els avisos són propis de l'espai (no passen per la campana de Clio): una
 * persona hi veu les targetes que algú altre li ha assignat els darrers dies.
 */

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArchiveRestore, Bell, Search } from "lucide-react";
import { clauTasca, type AvisDTO } from "@/lib/municipi-tauler";
import { useArxivades, useAvisos } from "./useTauler";
import { Avatar, Modal, Popover, TipusIcon, ToolButton, formatDia } from "./ui";

function tempsCurt(iso: string): string {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 3600) return `fa ${Math.max(1, Math.round(s / 60))} min`;
  if (s < 86400) return `fa ${Math.round(s / 3600)} h`;
  return `fa ${Math.round(s / 86400)} d`;
}

export function AvisosButton({ apiBase, slug, onOpen }: { apiBase: string; slug: string; onOpen: (id: string) => void }) {
  const qc = useQueryClient();
  const { data } = useAvisos(apiBase);
  const n = data?.noLlegits ?? 0;

  const marcaVistos = () => {
    if (!n) return;
    // El comptador es buida de seguida; els punts de "nou" es mantenen fins al proper refresc
    qc.setQueryData<{ avisos: AvisDTO[]; noLlegits: number }>(["municipi-avisos", apiBase], (prev) => (prev ? { ...prev, noLlegits: 0 } : prev));
    fetch(`${apiBase}/tauler/avisos`, { method: "POST" }).catch(() => null);
  };

  return (
    <Popover
      align="right"
      width={320}
      trigger={(open, toggle) => (
        <ToolButton
          active={open}
          onClick={() => { if (!open) marcaVistos(); toggle(); }}
          title="Targetes que t'han assignat"
          aria-label={n ? `Avisos: ${n} nous` : "Avisos"}
          className="relative"
        >
          <Bell size={14} />
          {n > 0 && (
            <span className="absolute -top-6 -right-6 min-w-[18px] h-[18px] px-4 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
              {n > 9 ? "9+" : n}
            </span>
          )}
        </ToolButton>
      )}
    >
      {(close) => (
        <div>
          <p className="px-6 py-4 text-[10px] font-bold uppercase tracking-wide text-text-tertiary">T&apos;han assignat</p>
          {!data?.avisos.length && <p className="px-6 py-8 text-[12px] text-text-tertiary">Cap assignació nova els darrers 30 dies.</p>}
          <div className="max-h-[320px] overflow-y-auto">
            {data?.avisos.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => { onOpen(a.tasca.id); close(); }}
                className="w-full flex items-start gap-8 px-6 py-6 rounded-small text-left hover:bg-background"
              >
                {a.actor ? <Avatar membre={a.actor} size={24} ring={false} /> : <span className="w-[24px] h-[24px] rounded-full bg-slate-200 shrink-0" />}
                <span className="flex-1 min-w-0">
                  <span className="block text-[12px] text-text-secondary">
                    <span className="font-semibold text-text-primary">{a.actor?.name ?? "Algú"}</span> t&apos;ha assignat{" "}
                    <span className="font-semibold tabular-nums">{clauTasca(slug, a.tasca.numero)}</span>
                  </span>
                  <span className="block text-[12px] text-text-primary truncate">{a.tasca.titol}</span>
                  <span className="block text-[10px] text-text-tertiary">{tempsCurt(a.createdAt)}</span>
                </span>
                {a.nou && <span className="mt-6 w-[7px] h-[7px] rounded-full bg-rose-500 shrink-0" aria-label="Nou" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </Popover>
  );
}

export function ArxiuDialog({
  open, apiBase, slug, canEdit, busy, onClose, onOpen, onRestore,
}: {
  open: boolean;
  apiBase: string;
  slug: string;
  canEdit: boolean;
  busy: boolean;
  onClose: () => void;
  onOpen: (id: string) => void;
  onRestore: (ids: string[]) => void;
}) {
  const [q, setQ] = useState("");
  const { data, isLoading } = useArxivades(apiBase, q.trim(), open);
  return (
    <Modal open={open} onClose={onClose} title="Targetes arxivades" subtitle="No surten al tauler ni al backlog. En recuperar-les tornen al backlog." width={620}>
      <label className="relative flex items-center mb-12">
        <Search size={14} className="absolute left-10 text-text-tertiary pointer-events-none" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cerca per títol o clau..."
          className="w-full h-[32px] pl-32 pr-10 rounded-small border border-border bg-surface text-[13px] outline-none focus:border-brand/40"
        />
      </label>
      <div className="rounded-card border border-border divide-y divide-border max-h-[420px] overflow-y-auto">
        {isLoading && <p className="px-12 py-12 text-[12px] text-text-tertiary">Carregant...</p>}
        {data?.length === 0 && <p className="px-12 py-12 text-[12px] text-text-tertiary text-center">No hi ha targetes arxivades{q ? " que coincideixin" : ""}.</p>}
        {data?.map((t) => (
          <div key={t.id} className="flex items-center gap-10 px-10 py-8 hover:bg-slate-50">
            <TipusIcon tipus={t.tipus} size={11} />
            <span className="text-[11px] font-semibold tabular-nums text-text-tertiary w-[60px] shrink-0">{clauTasca(slug, t.numero)}</span>
            <button type="button" onClick={() => onOpen(t.id)} className="flex-1 min-w-0 truncate text-left text-[13px] text-text-primary hover:underline">
              {t.titol}
            </button>
            {t.arxivadaAt && <span className="hidden sm:block text-[11px] text-text-tertiary tabular-nums">{formatDia(t.arxivadaAt)}</span>}
            {canEdit && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onRestore([t.id])}
                className="inline-flex items-center gap-4 text-[12px] font-semibold text-brand px-6 py-3 rounded-small hover:bg-brand-light disabled:opacity-40"
              >
                <ArchiveRestore size={13} /> Recupera
              </button>
            )}
          </div>
        ))}
      </div>
    </Modal>
  );
}
