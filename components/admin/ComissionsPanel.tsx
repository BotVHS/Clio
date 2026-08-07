"use client";

import { useState } from "react";
import { useComissions, useCreateComissio } from "@/lib/hooks";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { Plus } from "lucide-react";

const PRESET_COLORS = [
  "#2563EB", "#D97706", "#16A34A", "#059669", "#DC2626",
  "#7C3AED", "#0891B2", "#EA580C", "#BE185D", "#1D4ED8",
  "#15803D", "#9333EA", "#B45309", "#374151", "#1E3A5F",
  "#C026D3", "#0D9488", "#65A30D", "#F59E0B", "#6366F1",
];

export function ComissionsPanel({ onError }: { onError: (msg: string | null) => void }) {
  const { data: comissions, isLoading } = useComissions();
  const createComissio = useCreateComissio();
  const { success: toastSuccess } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [nom, setNom] = useState("");
  const [color, setColor] = useState(PRESET_COLORS[0]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    try {
      await createComissio.mutateAsync({ nom: nom.trim(), color });
      setNom("");
      setColor(PRESET_COLORS[0]);
      setShowForm(false);
      toastSuccess("Comissió creada correctament");
    } catch (err) {
      onError(err instanceof Error ? err.message : "Error creant comissió");
    }
  }

  return (
    <div className="space-y-8">
      {isLoading ? (
        <div className="h-[40px] bg-surface border border-border rounded-card animate-pulse" />
      ) : (
        <div className="flex flex-wrap gap-8">
          {comissions?.map((c) => (
            <div key={c.id} className="flex items-center gap-6 px-10 py-4 rounded-pill border border-border text-[13px]">
              <div className="w-[8px] h-[8px] rounded-full shrink-0" style={{ backgroundColor: c.color }} />
              <span>{c.nom}</span>
              <span className="text-text-tertiary text-[11px]">{c._count.intervencions}</span>
            </div>
          ))}
        </div>
      )}

      {showForm ? (
        <Card>
          <form onSubmit={handleSubmit} className="space-y-12">
            <div>
              <label className="text-section-label uppercase text-text-tertiary block mb-4">Nom de la comissió</label>
              <input type="text" value={nom} onChange={(e) => setNom(e.target.value)} required
                className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none focus:border-text-primary"
                placeholder="Nom de la comissió..." autoFocus />
            </div>
            <div>
              <label className="text-section-label uppercase text-text-tertiary block mb-8">Color</label>
              <div className="flex flex-wrap gap-6">
                {PRESET_COLORS.map((c) => (
                  <button key={c} type="button" onClick={() => setColor(c)}
                    className="w-[28px] h-[28px] rounded-full border-2 transition-transform hover:scale-110"
                    style={{ backgroundColor: c, borderColor: color === c ? "#000" : "transparent" }} />
                ))}
                <div className="flex items-center gap-6 ml-4">
                  <input type="color" value={color} onChange={(e) => setColor(e.target.value)}
                    className="w-[28px] h-[28px] rounded-full cursor-pointer border-0 bg-transparent" title="Color personalitzat" />
                  <span className="text-[11px] text-text-tertiary">{color}</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-8">
              <Button type="submit" size="sm" loading={createComissio.isPending}>Crear comissió</Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowForm(false)}>Cancel·lar</Button>
            </div>
          </form>
        </Card>
      ) : (
        <button onClick={() => setShowForm(true)}
          className="flex items-center gap-6 text-[13px] text-text-secondary hover:text-text-primary transition-colors">
          <Plus size={14} /> Nova comissió
        </button>
      )}
    </div>
  );
}
