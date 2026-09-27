"use client";

/**
 * Formulari de traspàs de propietat del Drive (POST /api/admin/drive/traspas).
 * Es fa servir a la pestanya "Drive orfe" i en desactivar un usuari.
 */

import { useState } from "react";
import { useUsers } from "@/lib/hooks";
import { Loader2, FolderInput } from "lucide-react";

export interface TraspasResult {
  nodes: number;
  bytes: string;
  shares: { reassignades: number; eliminades: number; ampliades: number };
  enllacosPublicsEliminats: number;
  quotaSuperada: boolean;
}

export function formatBytes(b: string | number): string {
  const n = Number(b);
  if (!n) return "0 B";
  const u = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i ? 1 : 0)} ${u[i]}`;
}

export function DriveTraspasForm({
  fromUserId, fromName, nodeIds, onDone, onCancel, compact,
}: {
  fromUserId: string;
  fromName?: string | null;
  nodeIds?: string[];
  onDone?: (r: TraspasResult) => void;
  onCancel?: () => void;
  compact?: boolean;
}) {
  const { data: users } = useUsers();
  const [toUserId, setToUserId] = useState("");
  const [shares, setShares] = useState<"reassign" | "delete" | "keep">(nodeIds ? "keep" : "reassign");
  const [revocar, setRevocar] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<TraspasResult | null>(null);

  const candidats = (users ?? []).filter((u: { id: string; active: boolean }) => u.active && u.id !== fromUserId);

  async function submit() {
    if (!toUserId) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/admin/drive/traspas", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fromUserId, toUserId, nodeIds, shares, revocarEnllacosPublics: revocar }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(d.error ?? "Error en el traspàs"); return; }
      setResult(d);
      onDone?.(d);
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <p className="text-[12px] text-green-700 bg-green-50 border border-green-100 rounded-small px-10 py-8">
        Traspassats {result.nodes} elements ({formatBytes(result.bytes)}).
        {" "}Comparticions: {result.shares.reassignades} reassignades, {result.shares.eliminades} eliminades.
        {result.enllacosPublicsEliminats ? ` ${result.enllacosPublicsEliminats} enllaços públics revocats.` : ""}
        {result.quotaSuperada ? " Atenció: el destinatari supera la seva quota." : ""}
      </p>
    );
  }

  return (
    <div className={`space-y-8 ${compact ? "" : "p-12 border border-border rounded-small bg-background/40"}`}>
      <p className="text-[12px] text-text-secondary">
        Traspassa {nodeIds ? `${nodeIds.length} element(s)` : "tot el Drive"}
        {fromName ? <> de <strong>{fromName}</strong></> : null} a:
      </p>
      <select value={toUserId} onChange={(e) => setToUserId(e.target.value)} aria-label="Destinatari"
        className="w-full px-8 py-6 bg-background border border-border rounded-small text-[12px] outline-none focus:border-text-primary">
        <option value="">— Tria el destinatari —</option>
        {candidats.map((u: { id: string; name: string; email: string }) => (
          <option key={u.id} value={u.id}>{u.name} ({u.email})</option>
        ))}
      </select>
      <div className="flex flex-wrap gap-12 text-[12px] text-text-secondary">
        <label className="flex items-center gap-6">
          Comparticions rebudes:
          <select value={shares} onChange={(e) => setShares(e.target.value as typeof shares)}
            className="px-6 py-4 bg-background border border-border rounded-small text-[12px]">
            <option value="reassign">Reassignar al destinatari</option>
            <option value="delete">Eliminar</option>
            <option value="keep">Deixar-les</option>
          </select>
        </label>
        <label className="flex items-center gap-6">
          <input type="checkbox" checked={revocar} onChange={(e) => setRevocar(e.target.checked)} />
          Revocar enllaços públics
        </label>
      </div>
      {err && <p className="text-[11px] text-red-500">{err}</p>}
      <div className="flex gap-8">
        <button type="button" onClick={submit} disabled={!toUserId || busy}
          className="flex items-center gap-6 px-12 py-6 bg-brand text-white text-[12px] font-medium rounded-small hover:bg-brand-hover disabled:opacity-50">
          {busy ? <Loader2 size={12} className="animate-spin" /> : <FolderInput size={12} />} Traspassar
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="px-12 py-6 text-[12px] text-text-tertiary border border-border rounded-small">
            Ara no
          </button>
        )}
      </div>
    </div>
  );
}
