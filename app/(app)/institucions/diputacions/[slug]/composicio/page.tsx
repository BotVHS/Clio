"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Users, Plus, Mail, Phone, Pencil, Trash2 } from "lucide-react";
import { useDiputacioComposicio, useDeleteDiputacioCarrec, useMyPermissions } from "@/lib/hooks";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

export default function DiputacioComposicioPage() {
  const { slug } = useParams<{ slug: string }>();
  const { data, isLoading } = useDiputacioComposicio(slug);
  const { data: perms } = useMyPermissions();
  const canEdit = perms?.effective["institucions.diputacions.composicio"] === "EDIT";
  const del = useDeleteDiputacioCarrec(slug);
  const { success: toastSuccess, error: toastError } = useToast();

  const items = data?.items ?? [];

  async function handleDelete(id: string, nom: string) {
    if (!confirm(`Eliminar el càrrec de ${nom}?`)) return;
    try {
      await del.mutateAsync(id);
      toastSuccess("Càrrec eliminat");
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error eliminant");
    }
  }

  return (
    <div className="max-w-3xl space-y-16">
      <div className="flex items-center justify-between flex-wrap gap-10">
        <div>
          <h1 className="text-[18px] font-bold text-text-primary flex items-center gap-8">
            <Users size={18} /> Composició
          </h1>
          <p className="text-[12px] text-text-tertiary mt-3">
            Diputats i càrrecs — mantingut manualment per l&apos;equip (sense font pública estructurada).
          </p>
        </div>
        {canEdit && (
          <Link href={`/institucions/diputacions/${slug}/composicio/nou`}>
            <Button size="sm"><Plus size={13} /> Afegir diputat</Button>
          </Link>
        )}
      </div>

      {isLoading ? (
        <Card>Carregant…</Card>
      ) : items.length === 0 ? (
        <div className="text-center py-30 text-[13px] text-text-tertiary border border-dashed border-border rounded-card">
          Encara no hi ha cap diputat registrat.
          {canEdit && (
            <div className="mt-10">
              <Link href={`/institucions/diputacions/${slug}/composicio/nou`}>
                <Button size="sm" variant="secondary"><Plus size={13} /> Afegir el primer</Button>
              </Link>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {items.map((c) => {
            const contacte = (c.contacte as { email?: string; telefon?: string } | null) ?? null;
            return (
              <Card key={c.id} className={!c.actiu ? "opacity-50" : ""}>
                <div className="flex items-start justify-between gap-10">
                  <div>
                    <p className="text-[14px] font-semibold text-text-primary">{c.nom}</p>
                    {c.carrec && <p className="text-[12px] text-text-secondary mt-2">{c.carrec}{c.areaDelegada ? ` · ${c.areaDelegada}` : ""}</p>}
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-8 flex-shrink-0">
                      <Link href={`/institucions/diputacions/${slug}/composicio/${c.id}/editar`} className="text-text-tertiary hover:text-text-primary">
                        <Pencil size={14} />
                      </Link>
                      <button onClick={() => handleDelete(c.id, c.nom)} className="text-text-tertiary hover:text-red-500">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-6 mt-8 flex-wrap">
                  {c.grupPolitic && <Badge label={c.grupPolitic} size="sm" />}
                  {c.dedicacio && <Badge label={c.dedicacio} size="sm" color="#6B7A8D" />}
                  {!c.actiu && <Badge label="Inactiu" size="sm" color="#EF4444" />}
                  {contacte?.email && (
                    <a href={`mailto:${contacte.email}`} className="text-[11px] text-text-tertiary hover:text-text-primary flex items-center gap-3">
                      <Mail size={11} /> {contacte.email}
                    </a>
                  )}
                  {contacte?.telefon && (
                    <span className="text-[11px] text-text-tertiary flex items-center gap-3">
                      <Phone size={11} /> {contacte.telefon}
                    </span>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
