"use client";

import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";
import { TERRITORIS } from "@/lib/jovent-data";
import { Globe, MapPin, Plus } from "lucide-react";
import type { UserRecord } from "@/lib/hooks";

const ROL_LABELS: Record<string, string> = {
  ASSESSOR_GENERAL: "Assessor General",
  CAP_TERRITORIAL:  "Cap Territorial",
};

export function JoventRolSection({
  user,
  onSuccess,
  onError,
}: {
  user: UserRecord;
  onSuccess: () => void;
  onError: (msg: string) => void;
}) {
  const { data: session } = useSession();
  const isAdmin = session?.user?.role === "ADMIN";
  const queryClient = useQueryClient();
  const hasRole = !!user.joventResponsable;
  const [editing, setEditing] = useState(false);
  const [rol, setRol] = useState(user.joventResponsable?.rol ?? "ASSESSOR_GENERAL");
  const [territori, setTerritori] = useState(user.joventResponsable?.territori ?? "");
  const [saving, setSaving] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [revoking, setRevoking] = useState(false);

  // Reset form when user data changes
  useEffect(() => {
    setRol(user.joventResponsable?.rol ?? "ASSESSOR_GENERAL");
    setTerritori(user.joventResponsable?.territori ?? "");
    setEditing(false);
    setConfirmRevoke(false);
  }, [user.joventResponsable?.rol, user.joventResponsable?.territori]);

  async function handleSave() {
    setSaving(true);
    try {
      // If already has role, delete first then re-create
      if (hasRole) {
        const del = await fetch(`/api/jovent/permisos?userId=${user.id}`, { method: "DELETE" });
        if (!del.ok && del.status !== 204) {
          const d = await del.json().catch(() => ({}));
          throw new Error(d.error || "Error revocant rol anterior");
        }
      }
      const res = await fetch("/api/jovent/permisos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.id,
          rol,
          territori: rol === "CAP_TERRITORIAL" ? territori || null : null,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Error assignant rol");
      }
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      setEditing(false);
      onSuccess();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Error desant rol Jovent");
    } finally {
      setSaving(false);
    }
  }

  async function handleRevoke() {
    setRevoking(true);
    try {
      const res = await fetch(`/api/jovent/permisos?userId=${user.id}`, { method: "DELETE" });
      if (!res.ok && res.status !== 204) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Error revocant rol");
      }
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      setConfirmRevoke(false);
      setEditing(false);
      onSuccess();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Error revocant rol Jovent");
    } finally {
      setRevoking(false);
    }
  }

  return (
    <div className="space-y-8 pt-4 border-t border-border">
      <p className="text-[11px] uppercase font-semibold text-text-tertiary flex items-center gap-4">
        <Globe size={11} /> Rol Jovent
      </p>

      {/* Current state badge */}
      {hasRole && !editing && (
        <div className="flex items-center gap-8 flex-wrap">
          <span
            className="inline-flex items-center gap-6 text-[12px] font-medium px-10 py-4 rounded-pill border"
            style={{ borderColor: "#0F4C81", color: "#0F4C81", background: "#e8f0f9" }}
          >
            {user.joventResponsable!.rol === "CAP_TERRITORIAL" ? (
              <MapPin size={11} />
            ) : (
              <Globe size={11} />
            )}
            {ROL_LABELS[user.joventResponsable!.rol] ?? user.joventResponsable!.rol}
            {user.joventResponsable!.territori && (
              <span className="opacity-70">· {TERRITORIS.find((t) => t.id === user.joventResponsable!.territori)?.nom ?? user.joventResponsable!.territori}</span>
            )}
          </span>
          <button
            onClick={() => setEditing(true)}
            className="text-[12px] text-text-tertiary hover:text-text-primary transition-colors underline underline-offset-2"
          >
            Canviar
          </button>
          {confirmRevoke ? (
            <div className="flex items-center gap-6">
              <button
                onClick={handleRevoke}
                disabled={revoking}
                className="text-[12px] text-red-500 font-medium px-8 py-3 border border-red-200 rounded-small hover:bg-red-50"
              >
                {revoking ? "Revocant…" : "Confirmar revocació"}
              </button>
              <button
                onClick={() => setConfirmRevoke(false)}
                className="text-[12px] text-text-tertiary px-6"
              >
                Cancel·lar
              </button>
            </div>
          ) : (
            <button
              onClick={() => setConfirmRevoke(true)}
              className="text-[12px] text-text-tertiary hover:text-red-500 transition-colors"
            >
              Revocar rol
            </button>
          )}
        </div>
      )}

      {/* No role + not editing */}
      {!hasRole && !editing && (
        <button
          onClick={() => setEditing(true)}
          className="flex items-center gap-6 text-[12px] text-text-tertiary hover:text-text-primary transition-colors"
        >
          <Plus size={12} /> Assignar rol Jovent
        </button>
      )}

      {/* Edit / assign form */}
      {editing && (
        <div className="space-y-10 p-10 rounded-card border border-border bg-surface">
          <div className="grid grid-cols-2 gap-8">
            <div>
              <label className="text-[10px] uppercase text-text-tertiary font-semibold block mb-4">Rol</label>
              <select
                value={rol}
                onChange={(e) => { setRol(e.target.value); setTerritori(""); }}
                className="w-full px-8 py-5 bg-background border border-border rounded-small text-[12px] outline-none focus:border-text-primary"
              >
                {isAdmin && <option value="ASSESSOR_GENERAL">Assessor General</option>}
                <option value="CAP_TERRITORIAL">Cap Territorial</option>
              </select>
            </div>
            {rol === "CAP_TERRITORIAL" && (
              <div>
                <label className="text-[10px] uppercase text-text-tertiary font-semibold block mb-4">Territori</label>
                <select
                  value={territori}
                  onChange={(e) => setTerritori(e.target.value)}
                  className="w-full px-8 py-5 bg-background border border-border rounded-small text-[12px] outline-none focus:border-text-primary"
                >
                  <option value="">— Selecciona territori —</option>
                  {TERRITORIS.map((t) => (
                    <option key={t.id} value={t.id}>{t.nom}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <div className="flex items-center gap-8">
            <button
              onClick={handleSave}
              disabled={saving || (rol === "CAP_TERRITORIAL" && !territori)}
              className="flex items-center gap-6 text-[12px] font-medium px-10 py-5 rounded-small border border-text-primary text-text-primary hover:bg-surface disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              {saving ? "Desant…" : hasRole ? "Actualitzar rol" : "Assignar rol"}
            </button>
            <button
              onClick={() => { setEditing(false); setConfirmRevoke(false); }}
              className="text-[12px] text-text-tertiary hover:text-text-primary transition-colors px-8"
            >
              Cancel·lar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
