"use client";

/**
 * Targetes del tauler vinculades a un decret (pàgina de detall del decret), amb
 * la drecera per crear-ne una de seguiment. Només es mostra a qui veu el tauler.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, KanbanSquare, Plus } from "lucide-react";
import { clauTasca, colorClasses, type MembreTauler } from "@/lib/municipi-tauler";
import { useToast } from "@/components/ui/Toast";
import { useMunicipi } from "./MunicipiContext";
import { ActionButton, AvatarStack, EmptyState } from "./tauler/ui";

interface TascaVinculada {
  id: string;
  numero: number;
  titol: string;
  arxivada: boolean;
  columna: { nom: string; color: string; finalitza: boolean };
  sprint: { nom: string; estat: string } | null;
  assignats: MembreTauler[];
}

export function DecretTasques({ decretId, decretTitol }: { decretId: string; decretTitol: string }) {
  const { slug, apiBase, basePath, can } = useMunicipi();
  const qc = useQueryClient();
  const router = useRouter();
  const { error: toastError } = useToast();
  const key = ["municipi-decret-tasques", apiBase, decretId];
  const veuTauler = can("tauler", "VIEW");

  const { data, isLoading } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const res = await fetch(`${apiBase}/decrets/${decretId}/tasques`);
      if (!res.ok) throw new Error();
      return (await res.json()) as { tasques: TascaVinculada[] };
    },
    enabled: veuTauler,
  });

  const crea = useMutation({
    mutationFn: async () => {
      const res = await fetch(`${apiBase}/tauler/tasques`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ titol: `Seguiment: ${decretTitol}`.slice(0, 200), decretId }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((d as { error?: string }).error || "No s'ha pogut crear la targeta");
      return d as { id: string };
    },
    onSuccess: (t) => {
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ["municipi-tauler", apiBase] });
      router.push(`${basePath}/tauler?vista=backlog&tasca=${t.id}`);
    },
    onError: (e) => toastError(e instanceof Error ? e.message : "No s'ha pogut crear la targeta"),
  });

  if (!veuTauler) return null;
  const tasques = data?.tasques ?? [];

  return (
    <section className="rounded-card border border-border bg-surface shadow-card" aria-labelledby="decret-tauler-titol">
      <div className="flex flex-wrap items-center gap-x-10 gap-y-8 px-16 py-12 border-b border-border">
        <span className="w-[28px] h-[28px] rounded-[8px] bg-brand-light text-brand flex items-center justify-center shrink-0">
          <KanbanSquare size={14} />
        </span>
        <div className="flex-1 min-w-[160px]">
          <h2 id="decret-tauler-titol" className="text-[14px] font-bold text-text-primary flex items-center gap-6">
            Seguiment al tauler
            {tasques.length > 0 && (
              <span className="min-w-[20px] h-[18px] px-6 inline-flex items-center justify-center rounded-pill bg-slate-100 text-[11px] font-bold text-text-secondary tabular-nums">{tasques.length}</span>
            )}
          </h2>
          <p className="text-[12px] text-text-secondary">Targetes del tauler vinculades a aquest decret</p>
        </div>
        {can("tauler", "EDIT") && (
          <ActionButton size="sm" onClick={() => crea.mutate()} loading={crea.isPending}>
            {!crea.isPending && <Plus size={13} />} Crea una targeta
          </ActionButton>
        )}
      </div>
      {isLoading ? (
        <div className="divide-y divide-border">
          {[0, 1].map((i) => (
            <div key={i} className="flex items-center gap-10 px-16 py-12">
              <span className="h-[10px] w-[48px] rounded bg-slate-100 animate-pulse" />
              <span className="h-[10px] flex-1 rounded bg-slate-100 animate-pulse" />
            </div>
          ))}
        </div>
      ) : tasques.length === 0 ? (
        <EmptyState compact icon={<KanbanSquare size={15} />} title="Encara no se'n fa el seguiment" text="Cap targeta del tauler no fa el seguiment d'aquest decret." />
      ) : (
        <ul className="divide-y divide-border rounded-b-card overflow-hidden">
          {tasques.map((t) => {
            const cc = colorClasses(t.columna.color);
            return (
              <li key={t.id}>
                <Link href={`${basePath}/tauler?tasca=${t.id}`} className="group flex items-center gap-10 px-16 py-10 hover:bg-slate-50 transition-colors">
                  <span className="text-[11px] font-semibold tabular-nums text-text-secondary w-[56px] shrink-0">{clauTasca(slug, t.numero)}</span>
                  <span className={`flex-1 min-w-0 truncate text-[13px] group-hover:text-brand ${t.columna.finalitza || t.arxivada ? "text-text-secondary" : "text-text-primary"}`}>{t.titol}</span>
                  {t.arxivada ? (
                    <span className="text-[10px] font-bold uppercase tracking-wide text-slate-600 bg-slate-100 px-6 py-[2px] rounded-pill">Arxivada</span>
                  ) : (
                    <span className={`hidden sm:inline-flex items-center gap-4 text-[10px] font-bold uppercase tracking-wide px-6 py-[2px] rounded-pill ${cc.soft} ${cc.text}`}>
                      <span className={`w-[6px] h-[6px] rounded-full ${cc.dot}`} /> {t.columna.nom}
                    </span>
                  )}
                  <AvatarStack membres={t.assignats} size={20} max={2} />
                  <ChevronRight size={14} className="text-text-tertiary group-hover:text-text-secondary shrink-0" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
