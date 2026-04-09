"use client";

import { useSession } from "next-auth/react";
import Link from "next/link";
import { useComptesSocials, useDeleteCompteSocial } from "@/lib/hooks";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import {
  Share2,
  Plus,
  Music2,
  Twitter,
  Instagram,
  FileText,
  ChevronRight,
  Trash2,
} from "lucide-react";
import type { CompteSocialWithCounts, PlataformaSocial } from "@/lib/types";

const PLATAFORMA_CONFIG: Record<
  PlataformaSocial,
  { label: string; color: string; icon: React.ElementType }
> = {
  TIKTOK: { label: "TikTok", color: "#010101", icon: Music2 },
  TWITTER: { label: "Twitter / X", color: "#1DA1F2", icon: Twitter },
  INSTAGRAM: { label: "Instagram", color: "#E1306C", icon: Instagram },
};

function CompteSocialCard({
  compte,
  isAdmin,
  onDelete,
}: {
  compte: CompteSocialWithCounts;
  isAdmin: boolean;
  onDelete: (id: string, nom: string) => void;
}) {
  const config = PLATAFORMA_CONFIG[compte.plataforma];
  const Icon = config.icon;

  return (
    <Card hover className="flex items-center gap-16">
      {/* Icona plataforma */}
      <div
        className="w-[44px] h-[44px] rounded-card flex items-center justify-center flex-shrink-0"
        style={{ backgroundColor: `${config.color}18` }}
      >
        <Icon size={22} style={{ color: config.color }} strokeWidth={1.8} />
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-8 mb-2">
          <p className="text-[14px] font-semibold text-text-primary truncate">{compte.nom}</p>
          <Badge label={config.label} size="sm" />
        </div>
        <p className="text-[12px] text-text-tertiary">@{compte.handle}</p>
        <p className="text-[12px] text-text-tertiary mt-2">
          {compte._count.posts} post{compte._count.posts !== 1 ? "s" : ""}
        </p>
      </div>

      {/* Accions */}
      <div className="flex items-center gap-8 flex-shrink-0">
        {isAdmin && (
          <button
            onClick={(e) => {
              e.preventDefault();
              onDelete(compte.id, compte.nom);
            }}
            className="w-[32px] h-[32px] flex items-center justify-center rounded-small text-text-tertiary hover:text-red-500 hover:bg-red-50 transition-colors"
            title="Desactivar compte"
          >
            <Trash2 size={14} />
          </button>
        )}
        <Link
          href={`/xarxes-socials/${compte.id}`}
          className="w-[32px] h-[32px] flex items-center justify-center rounded-small text-text-tertiary hover:text-brand hover:bg-brand-light transition-colors"
          title="Veure historial"
        >
          <ChevronRight size={16} />
        </Link>
      </div>
    </Card>
  );
}

export default function XarxesSocialsPage() {
  const { data: session } = useSession();
  const isAdmin = session?.user?.role === "ADMIN";
  const { data: comptes, isLoading } = useComptesSocials();
  const deleteMutation = useDeleteCompteSocial();
  const { toast } = useToast();

  async function handleDelete(id: string, nom: string) {
    if (!confirm(`Segur que vols desactivar el compte "${nom}"?`)) return;
    try {
      await deleteMutation.mutateAsync(id);
      toast("Compte desactivat correctament", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error desactivant el compte", "error");
    }
  }

  // Agrupa per plataforma
  const grouped = (comptes ?? []).reduce<Record<string, CompteSocialWithCounts[]>>(
    (acc, c) => {
      const key = c.plataforma;
      if (!acc[key]) acc[key] = [];
      acc[key].push(c);
      return acc;
    },
    {}
  );

  const platformOrder: PlataformaSocial[] = ["TIKTOK", "TWITTER", "INSTAGRAM"];

  return (
    <div className="space-y-24">
      {/* Capçalera */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-12">
          <Share2 size={22} className="text-brand" strokeWidth={1.8} />
          <div>
            <h1 className="text-[20px] font-bold text-text-primary">Xarxes Socials</h1>
            <p className="text-[13px] text-text-secondary mt-1">
              Monitoratge de comptes vinculats a Aliança Catalana
            </p>
          </div>
        </div>
        {isAdmin && (
          <Link
            href="/xarxes-socials/nou-compte"
            className="flex items-center gap-6 px-14 py-8 bg-brand text-white text-[13px] font-medium rounded-card hover:bg-brand-hover transition-colors shadow-card"
          >
            <Plus size={15} />
            Nou compte
          </Link>
        )}
      </div>

      {/* Contingut */}
      {isLoading ? (
        <div className="space-y-8">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : !comptes?.length ? (
        <div className="text-center py-60 space-y-12">
          <Share2 size={40} className="mx-auto text-text-tertiary opacity-25" />
          <div>
            <p className="text-[15px] font-medium text-text-secondary">Cap compte registrat</p>
            <p className="text-[13px] text-text-tertiary mt-4">
              {isAdmin
                ? 'Afegeix el primer compte amb el botó "Nou compte"'
                : "Un administrador ha d'afegir els comptes a monitorar"}
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-28">
          {platformOrder
            .filter((p) => grouped[p]?.length)
            .map((plataforma) => {
              const config = PLATAFORMA_CONFIG[plataforma];
              const items = grouped[plataforma];
              return (
                <div key={plataforma}>
                  <div className="flex items-center gap-8 mb-12">
                    <config.icon
                      size={14}
                      style={{ color: config.color }}
                      strokeWidth={2}
                    />
                    <p className="text-[11px] font-bold tracking-[1.2px] uppercase text-text-tertiary">
                      {config.label}
                    </p>
                    <span className="text-[11px] text-text-tertiary">
                      ({items.length})
                    </span>
                  </div>
                  <div className="space-y-8">
                    {items.map((c) => (
                      <CompteSocialCard
                        key={c.id}
                        compte={c}
                        isAdmin={isAdmin}
                        onDelete={handleDelete}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
        </div>
      )}

      {/* Resum total */}
      {comptes && comptes.length > 0 && (
        <div className="flex items-center gap-16 p-16 bg-surface border border-border rounded-card">
          <FileText size={16} className="text-text-tertiary" />
          <p className="text-[13px] text-text-secondary">
            <span className="font-semibold text-text-primary">{comptes.length}</span> compte
            {comptes.length !== 1 ? "s" : ""} actiu{comptes.length !== 1 ? "s" : ""} ·{" "}
            <span className="font-semibold text-text-primary">
              {comptes.reduce((sum, c) => sum + c._count.posts, 0)}
            </span>{" "}
            posts registrats
          </p>
        </div>
      )}
    </div>
  );
}
