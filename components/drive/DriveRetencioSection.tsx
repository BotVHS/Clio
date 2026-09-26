"use client";

/**
 * Secció "Retenció" del panell de detalls del Drive:
 *  - Insígnia "Retenció legal" per a qualsevol usuari amb accés, si el node (o
 *    una carpeta superior) està sota retenció legal.
 *  - Per als admins: activar/aixecar la retenció legal (amb motiu) i definir la
 *    política d'eliminació automàtica (dies) per a carpetes.
 * Vegeu lib/drive-retencio.ts i /api/drive/nodes/[id]/retencio.
 */

import { useCallback, useEffect, useState } from "react";
import { Lock, Loader2, Timer } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { btn, inputClass } from "./preview/ui";

interface RetencioInfo {
  legalHold: boolean;
  directe: boolean;
  heretatDe: { id: string; nom: string } | null;
  canManage: boolean;
  holdMotiu?: string | null;
  holdAt?: string | null;
  holdPer?: { id: string; name: string } | null;
  eliminarDespresDies?: number | null;
  eliminarDespresDiesEfectiu?: number | null;
  politicaHeretadaDe?: { id: string; nom: string } | null;
}

async function readError(res: Response, fallback: string): Promise<string> {
  const data = await res.json().catch(() => null);
  return (data && typeof data.error === "string" && data.error) || fallback;
}

export function RetencioBadge({ heretatDe }: { heretatDe?: { nom: string } | null }) {
  return (
    <span
      className="inline-flex items-center gap-4 text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200 px-8 py-2 rounded-pill"
      title={heretatDe ? `Heretada de la carpeta «${heretatDe.nom}»` : "No es pot eliminar definitivament"}
    >
      <Lock size={11} /> Retenció legal
    </span>
  );
}

export function DriveRetencioSection({ nodeId, isFolder }: { nodeId: string; isFolder: boolean }) {
  const { toast } = useToast();
  const [info, setInfo] = useState<RetencioInfo | null>(null);
  const [editing, setEditing] = useState(false);
  const [motiu, setMotiu] = useState("");
  const [dies, setDies] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/retencio`);
      if (!res.ok) { setInfo(null); return; }
      const data: RetencioInfo = await res.json();
      setInfo(data);
      setDies(data.eliminarDespresDies != null ? String(data.eliminarDespresDies) : "");
    } catch {
      setInfo(null);
    }
  }, [nodeId]);

  useEffect(() => { setInfo(null); setEditing(false); setMotiu(""); load(); }, [load]);

  const save = async (payload: Record<string, unknown>, ok: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/retencio`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) { toast(await readError(res, "No s'ha pogut desar la retenció"), "error"); return; }
      toast(ok, "success");
      setEditing(false);
      setMotiu("");
      await load();
    } finally {
      setBusy(false);
    }
  };

  if (!info) return null;
  if (!info.canManage && !info.legalHold) return null;

  const diesNum = dies.trim() === "" ? null : Number(dies);
  const diesValid = diesNum === null || (Number.isInteger(diesNum) && diesNum >= 1 && diesNum <= 36500);

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-6">
        <span className="text-text-tertiary"><Lock size={12} /></span>
        <p className="text-section-label uppercase text-text-tertiary">Retenció</p>
        {info.legalHold && <span className="ml-auto"><RetencioBadge heretatDe={info.heretatDe} /></span>}
      </div>

      {info.legalHold && (
        <p className="text-[12px] text-text-secondary leading-relaxed">
          {info.heretatDe ? <>Heretada de la carpeta «{info.heretatDe.nom}». </> : null}
          No es pot eliminar definitivament ni purgar-ne versions mentre duri la retenció.
          {info.canManage && info.holdMotiu ? <> Motiu: <span className="text-text-primary">{info.holdMotiu}</span>.</> : null}
          {info.canManage && info.holdPer ? <> Activada per {info.holdPer.name}.</> : null}
        </p>
      )}

      {info.canManage && (
        <div className="space-y-8">
          {info.directe ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => save({ legalHold: false }, "Retenció legal aixecada")}
              className={`${btn.secondary} w-full !text-[12px]`}
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Lock size={14} />} Aixecar la retenció legal
            </button>
          ) : !info.heretatDe && !editing ? (
            <button type="button" onClick={() => setEditing(true)} className={`${btn.ghost} w-full !justify-start !px-8 !text-[12px]`}>
              <Lock size={14} /> Aplicar retenció legal
            </button>
          ) : null}

          {editing && (
            <form
              className="space-y-6"
              onSubmit={(e) => { e.preventDefault(); if (motiu.trim()) save({ legalHold: true, holdMotiu: motiu }, "Retenció legal aplicada"); }}
            >
              <input
                autoFocus
                value={motiu}
                onChange={(e) => setMotiu(e.target.value)}
                maxLength={500}
                placeholder="Motiu (p. ex. requeriment judicial, expedient…)"
                aria-label="Motiu de la retenció legal"
                className={inputClass}
              />
              <div className="flex gap-6">
                <button type="submit" disabled={busy || !motiu.trim()} className={`${btn.primary} !text-[12px]`}>
                  {busy && <Loader2 size={14} className="animate-spin" />} Aplicar
                </button>
                <button type="button" onClick={() => { setEditing(false); setMotiu(""); }} className={`${btn.ghost} !text-[12px]`}>
                  Cancel·lar
                </button>
              </div>
            </form>
          )}

          {isFolder && (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (diesValid) save({ eliminarDespresDies: diesNum }, diesNum === null ? "Política de retenció eliminada" : "Política de retenció desada");
              }}
            >
              <label className="flex items-center gap-6 text-[12px] text-text-secondary" htmlFor={`ret-dies-${nodeId}`}>
                <Timer size={12} className="text-text-tertiary" /> Enviar a la paperera els fitxers amb més de
              </label>
              <div className="flex items-center gap-6">
                <input
                  id={`ret-dies-${nodeId}`}
                  type="number"
                  min={1}
                  max={36500}
                  inputMode="numeric"
                  value={dies}
                  onChange={(e) => setDies(e.target.value)}
                  placeholder="—"
                  className={`${inputClass} !w-[96px]`}
                />
                <span className="text-[12px] text-text-secondary">dies</span>
                <button type="submit" disabled={busy || !diesValid} className={`${btn.secondary} ml-auto !text-[12px]`}>Desar</button>
              </div>
              {info.politicaHeretadaDe && info.eliminarDespresDies == null && info.eliminarDespresDiesEfectiu != null && (
                <p className="text-[11px] text-text-tertiary">
                  Ara s&apos;aplica la de «{info.politicaHeretadaDe.nom}»: {info.eliminarDespresDiesEfectiu} dies.
                </p>
              )}
              <p className="text-[11px] text-text-tertiary">Buit = sense eliminació automàtica. Mai s&apos;aplica sota retenció legal.</p>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
