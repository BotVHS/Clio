"use client";

/**
 * Opcions de "kit de premsa" d'un enllaç públic (dins DriveShareModal):
 * portada amb el comunicat i, opcionalment, demanar el mitjà abans de descarregar.
 * També mostra si l'enllaç està embargat. API: /api/drive/shares/[id]/kit.
 */

import { useEffect, useState } from "react";
import { Newspaper } from "lucide-react";
import { EmbargoBadge } from "./DriveComunicatSection";

interface Kit { kitPremsa: boolean; demanaMitja: boolean; actiuDes: string | null }

export function DriveShareKitOptions({ shareId, isFolder }: { shareId: string; isFolder: boolean }) {
  const [kit, setKit] = useState<Kit | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/drive/shares/${shareId}/kit`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (alive) setKit(d); })
      .catch(() => null);
    return () => { alive = false; };
  }, [shareId]);

  async function save(patch: Partial<Kit>) {
    if (!kit) return;
    const prev = kit;
    setKit({ ...kit, ...patch });
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/drive/shares/${shareId}/kit`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(d?.error || "No s'ha pogut desar");
      setKit(d);
    } catch (err) {
      setKit(prev);
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (!kit) return null;

  return (
    <div className="space-y-6 pt-4">
      {kit.actiuDes && <EmbargoBadge until={kit.actiuDes} />}
      {isFolder && (
        <>
          <label className="flex items-center gap-8 text-[12px] text-text-secondary cursor-pointer">
            <input type="checkbox" checked={kit.kitPremsa} disabled={saving} onChange={(e) => save({ kitPremsa: e.target.checked })} />
            <Newspaper size={12} className="text-text-tertiary" /> Kit de premsa (portada amb el comunicat i contacte)
          </label>
          {kit.kitPremsa && (
            <label className="flex items-center gap-8 text-[12px] text-text-secondary cursor-pointer pl-20">
              <input type="checkbox" checked={kit.demanaMitja} disabled={saving} onChange={(e) => save({ demanaMitja: e.target.checked })} />
              Demanar el mitjà abans de descarregar
            </label>
          )}
        </>
      )}
      {error && <p className="text-[12px] text-red-600">{error}</p>}
    </div>
  );
}
