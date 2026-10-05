"use client";

/**
 * Avisos d'assignació i arxiu de targetes del tauler municipal.
 *
 * Els avisos són propis de l'espai (no passen per la campana de Clio): una
 * persona hi veu les targetes que algú altre li ha assignat els darrers dies.
 */

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, Bell, BellOff, SearchX } from "lucide-react";
import { clauTasca, type AvisDTO } from "@/lib/parlament-espai-tauler";
import { useArxivades, useAvisos } from "./useTauler";
import { ActionButton, Avatar, EmptyState, MenuLabel, Modal, Popover, SearchInput, TipusIcon, ToolButton, formatDia } from "./ui";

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
    qc.setQueryData<{ avisos: AvisDTO[]; noLlegits: number }>(["parlament-avisos", apiBase], (prev) => (prev ? { ...prev, noLlegits: 0 } : prev));
    fetch(`${apiBase}/tauler/avisos`, { method: "POST" }).catch(() => null);
  };

  return (
    <Popover
      align="right"
      width={340}
      trigger={(open, toggle) => (
        <ToolButton
          active={open}
          onClick={() => { if (!open) marcaVistos(); toggle(); }}
          title="Targetes que t'han assignat"
          aria-label={n ? `Avisos: ${n} ${n === 1 ? "nou" : "nous"}` : "Avisos"}
          aria-haspopup="true"
          aria-expanded={open}
          className="relative w-[32px] justify-center !px-0"
        >
          <Bell size={15} className={n > 0 ? "text-brand" : ""} />
          {n > 0 && (
            <span className="absolute -top-5 -right-5 min-w-[18px] h-[18px] px-4 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums ring-2 ring-background">
              {n > 9 ? "9+" : n}
            </span>
          )}
        </ToolButton>
      )}
    >
      {(close) => (
        <div>
          <MenuLabel right={data?.avisos.length ? <span className="text-[10px] font-semibold text-text-tertiary tabular-nums">Darrers 30 dies</span> : undefined}>
            T&apos;han assignat
          </MenuLabel>
          {!data?.avisos.length ? (
            <EmptyState compact icon={<BellOff size={16} />} title="Tot al dia" text="Cap assignació nova els darrers 30 dies." />
          ) : (
            <ul className="max-h-[340px] overflow-y-auto space-y-2">
              {data.avisos.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => { onOpen(a.tasca.id); close(); }}
                    className={`w-full flex items-start gap-10 px-8 py-8 rounded-small text-left transition-colors ${a.nou ? "bg-brand-light/50 hover:bg-brand-light" : "hover:bg-background"}`}
                  >
                    {a.actor ? <Avatar membre={a.actor} size={28} ring={false} /> : <span className="w-[28px] h-[28px] rounded-full bg-slate-200 shrink-0" />}
                    <span className="flex-1 min-w-0">
                      <span className="block text-[12px] text-text-secondary leading-snug">
                        <span className="font-semibold text-text-primary">{a.actor?.name ?? "Algú"}</span> t&apos;ha assignat{" "}
                        <span className="font-semibold text-text-primary tabular-nums">{clauTasca(slug, a.tasca.numero)}</span>
                      </span>
                      <span className="block text-[13px] font-medium text-text-primary truncate mt-2">{a.tasca.titol}</span>
                      <span className="block text-[11px] text-text-tertiary mt-2">{tempsCurt(a.createdAt)}</span>
                    </span>
                    {a.nou && <span className="mt-6 w-[8px] h-[8px] rounded-full bg-brand shrink-0" role="img" aria-label="Nou" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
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
      <SearchInput
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Cerca per títol o clau..."
        aria-label="Cerca targetes arxivades"
        wrapperClassName="mb-12"
        className="h-[36px]"
      />
      <div className="rounded-card border border-border bg-surface divide-y divide-border max-h-[420px] overflow-y-auto">
        {isLoading &&
          [0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-10 px-12 py-10">
              <span className="w-[18px] h-[18px] rounded-[5px] bg-slate-100 animate-pulse" />
              <span className="h-[10px] w-[48px] rounded bg-slate-100 animate-pulse" />
              <span className="h-[10px] flex-1 rounded bg-slate-100 animate-pulse" />
            </div>
          ))}
        {data?.length === 0 && (
          <EmptyState
            compact
            icon={q ? <SearchX size={16} /> : <Archive size={16} />}
            title={q ? "Cap coincidència" : "L'arxiu és buit"}
            text={q ? "Prova amb un altre títol o clau." : "Les targetes que arxivis del tauler o del backlog apareixeran aquí."}
          />
        )}
        {data?.map((t) => (
          <div key={t.id} className="group flex items-center gap-10 px-12 py-8 hover:bg-slate-50 transition-colors">
            <TipusIcon tipus={t.tipus} size={11} />
            <span className="text-[11px] font-semibold tabular-nums text-text-tertiary w-[60px] shrink-0">{clauTasca(slug, t.numero)}</span>
            <button type="button" onClick={() => onOpen(t.id)} className="flex-1 min-w-0 truncate text-left text-[13px] text-text-primary hover:text-brand">
              {t.titol}
            </button>
            {t.arxivadaAt && <span className="hidden sm:block text-[11px] text-text-tertiary tabular-nums whitespace-nowrap">Arxivada el {formatDia(t.arxivadaAt)}</span>}
            {canEdit && (
              <ActionButton variant="ghost" size="sm" disabled={busy} onClick={() => onRestore([t.id])} className="!text-brand hover:!bg-brand-light">
                <ArchiveRestore size={13} /> Recupera
              </ActionButton>
            )}
          </div>
        ))}
      </div>
    </Modal>
  );
}
