"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { CalendarDays, Plus, MapPin, Pencil, Trash2 } from "lucide-react";
import { useDiputacioAgenda, useDeleteDiputacioAgenda, useMyPermissions } from "@/lib/hooks";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

function formatDateTime(v: string | Date, hora: string | null): string {
  const d = new Date(v).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });
  return hora ? `${d} · ${hora}` : d;
}

export default function DiputacioAgendaPage() {
  const { slug } = useParams<{ slug: string }>();
  const { data, isLoading } = useDiputacioAgenda(slug);
  const { data: perms } = useMyPermissions();
  const canEdit = perms?.effective["institucions.diputacions.agenda"] === "EDIT" && data?.editableManualment;
  const del = useDeleteDiputacioAgenda(slug);
  const { success: toastSuccess, error: toastError } = useToast();

  const items = data?.items ?? [];

  async function handleDelete(id: string) {
    if (!confirm("Eliminar aquesta entrada de l'agenda?")) return;
    try {
      await del.mutateAsync(id);
      toastSuccess("Entrada eliminada");
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error eliminant");
    }
  }

  return (
    <div className="max-w-3xl space-y-16">
      <div className="flex items-center justify-between flex-wrap gap-10">
        <div>
          <h1 className="text-[18px] font-bold text-text-primary flex items-center gap-8">
            <CalendarDays size={18} /> Agenda
          </h1>
          <p className="text-[12px] text-text-tertiary mt-3">
            {data?.editableManualment === false
              ? "Sincronitzada automàticament des de les dades obertes de la diputació."
              : "Mantinguda manualment per l'equip (sense font pública automàtica)."}
          </p>
        </div>
        {canEdit && (
          <Link href={`/institucions/diputacions/${slug}/agenda/nou`}>
            <Button size="sm"><Plus size={13} /> Afegir entrada</Button>
          </Link>
        )}
      </div>

      {isLoading ? (
        <Card>Carregant…</Card>
      ) : items.length === 0 ? (
        <div className="text-center py-30 text-[13px] text-text-tertiary border border-dashed border-border rounded-card">
          Cap entrada d&apos;agenda registrada.
        </div>
      ) : (
        <div className="space-y-6">
          {items.map((a) => (
            <Card key={a.id}>
              <div className="flex items-start justify-between gap-10">
                <div>
                  <p className="text-[13px] font-semibold text-text-primary">{a.activitat}</p>
                  <p className="text-[12px] text-text-secondary mt-2">{a.persona}</p>
                </div>
                {canEdit && a.font === "MANUAL" && (
                  <div className="flex items-center gap-8 flex-shrink-0">
                    <Link href={`/institucions/diputacions/${slug}/agenda/${a.id}/editar`} className="text-text-tertiary hover:text-text-primary">
                      <Pencil size={14} />
                    </Link>
                    <button onClick={() => handleDelete(a.id)} className="text-text-tertiary hover:text-red-500">
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-8 mt-8 flex-wrap">
                <Badge label={formatDateTime(a.data, a.horaInici)} size="sm" color="#0F4C81" />
                {a.lloc && (
                  <span className="text-[11px] text-text-tertiary flex items-center gap-3">
                    <MapPin size={11} /> {a.lloc}
                  </span>
                )}
                {a.font === "AUTO" && <Badge label="Sincronitzat" size="sm" color="#15803D" />}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
