"use client";

/**
 * Selector de l'etiqueta de confidencialitat d'un node (panell de detalls del
 * Drive). Llegeix i desa /api/drive/nodes/[id]/classificacio. Mostra
 * l'etiqueta efectiva i l'heretada; els errors de política arriben com a toast.
 */

import { useCallback, useEffect, useState } from "react";
import { Loader2, Shield } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import {
  CLASSIFICACIONS,
  CLASSIFICACIO_DESCRIPCIONS,
  CLASSIFICACIO_LABELS,
  classificacioRank,
  type Classificacio,
} from "@/lib/drive-classificacio";
import { DriveClassificacioBadge } from "./DriveClassificacioBadge";

interface State {
  classificacio: Classificacio | null;
  heretada: Classificacio | null;
  efectiva: Classificacio;
  potPujar: boolean;
  potBaixar: boolean;
  xifratDisponible: boolean;
}

export function DriveClassificacioSelector({
  nodeId,
  onChanged,
}: {
  nodeId: string;
  onChanged?: (classificacio: Classificacio | null) => void;
}) {
  const { toast } = useToast();
  const [state, setState] = useState<State | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/classificacio`);
      if (res.ok) setState(await res.json());
      else setState(null);
    } catch {
      setState(null);
    }
  }, [nodeId]);

  useEffect(() => {
    setState(null);
    load();
  }, [load]);

  if (!state) return null;
  const canEdit = state.potPujar || state.potBaixar;

  async function change(value: string) {
    const next = value === "" ? null : (value as Classificacio);
    setSaving(true);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/classificacio`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ classificacio: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data?.error ?? "No s'ha pogut canviar l'etiqueta", "error");
        return;
      }
      const extra = data.comparticionsEscurcades
        ? ` · ${data.comparticionsEscurcades} comparticions escurçades`
        : "";
      toast(`Etiqueta: ${CLASSIFICACIO_LABELS[data.efectiva as Classificacio]}${extra}`, "success");
      onChanged?.(next);
      await load();
    } catch {
      toast("No s'ha pogut canviar l'etiqueta", "error");
    } finally {
      setSaving(false);
    }
  }

  // Opcions: no es pot triar per sota de l'heretada (l'efectiva és el màxim)
  const minRank = classificacioRank(state.heretada);
  const ownRank = classificacioRank(state.classificacio);
  const allowed = (c: Classificacio) => {
    const r = classificacioRank(c);
    if (r < minRank) return false;
    if (r > ownRank) return state.potPujar;
    if (r < ownRank) return state.potBaixar;
    return true;
  };

  return (
    <div className="pt-4 border-t border-border">
      <div className="flex items-center justify-between gap-8 mb-6">
        <p className="flex items-center gap-6 text-[12px] font-medium text-text-secondary">
          <Shield size={12} aria-hidden /> Confidencialitat
        </p>
        <DriveClassificacioBadge value={state.efectiva} />
      </div>
      <div className="flex items-center gap-8">
        <select
          className="flex-1 h-[30px] rounded-md border border-border bg-surface px-8 text-[12px] disabled:opacity-60"
          value={state.classificacio ?? ""}
          disabled={!canEdit || saving}
          onChange={(e) => change(e.target.value)}
          aria-label="Etiqueta de confidencialitat"
        >
          <option value="" disabled={!state.potBaixar && ownRank >= 0}>
            {state.heretada ? `Heretada (${CLASSIFICACIO_LABELS[state.heretada]})` : "Per defecte (Intern)"}
          </option>
          {CLASSIFICACIONS.map((c) => (
            <option key={c} value={c} disabled={!allowed(c)}>
              {CLASSIFICACIO_LABELS[c]}
            </option>
          ))}
        </select>
        {saving && <Loader2 size={14} className="animate-spin text-text-tertiary" aria-label="Desant" />}
      </div>
      <p className="mt-6 text-[11px] leading-[16px] text-text-tertiary">
        {CLASSIFICACIO_DESCRIPCIONS[state.efectiva]}
        {!state.xifratDisponible && classificacioRank(state.efectiva) >= classificacioRank("CONFIDENCIAL")
          ? " (xifratge en repòs no configurat al servidor)"
          : ""}
      </p>
    </div>
  );
}
