"use client";

/**
 * Targetes del tauler vinculades a un decret (pàgina de detall del decret), amb
 * la drecera per crear-ne una de seguiment. Només es mostra a qui veu el tauler.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KanbanSquare, Loader2, Plus } from "lucide-react";
import { clauTasca, colorClasses, type MembreTauler } from "@/lib/municipi-tauler";
import { useToast } from "@/components/ui/Toast";
import { useMunicipi } from "./MunicipiContext";
import { AvatarStack } from "./tauler/ui";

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
    <section className="rounded-card border border-border bg-surface p-16 space-y-10">
      <div className="flex items-center gap-8">
        <KanbanSquare size={14} className="text-text-tertiary" />
        <h2 className="text-[13px] font-bold text-text-primary">Seguiment al tauler</h2>
        <span className="text-[12px] text-text-tertiary tabular-nums">{tasques.length}</span>
        {can("tauler", "EDIT") && (
          <button
            type="button"
            onClick={() => crea.mutate()}
            disabled={crea.isPending}
            className="ml-auto inline-flex items-center gap-6 text-[12px] font-semibold px-10 py-5 rounded-small bg-brand text-white hover:bg-brand-hover disabled:opacity-50"
          >
            {crea.isPending ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Crea una targeta
          </button>
        )}
      </div>
      {isLoading ? (
        <p className="text-[12px] text-text-tertiary">Carregant...</p>
      ) : tasques.length === 0 ? (
        <p className="text-[12px] text-text-tertiary">Cap targeta del tauler no fa el seguiment d&apos;aquest decret.</p>
      ) : (
        <ul className="divide-y divide-border rounded-small border border-border">
          {tasques.map((t) => {
            const cc = colorClasses(t.columna.color);
            return (
              <li key={t.id}>
                <Link href={`${basePath}/tauler?tasca=${t.id}`} className="flex items-center gap-10 px-10 py-8 hover:bg-slate-50">
                  <span className="text-[11px] font-semibold tabular-nums text-text-tertiary w-[60px] shrink-0">{clauTasca(slug, t.numero)}</span>
                  <span className={`flex-1 min-w-0 truncate text-[13px] ${t.columna.finalitza || t.arxivada ? "text-text-secondary" : "text-text-primary"}`}>{t.titol}</span>
                  {t.arxivada ? (
                    <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500 bg-slate-100 px-6 py-[2px] rounded-pill">Arxivada</span>
                  ) : (
                    <span className={`inline-flex items-center gap-4 text-[10px] font-bold uppercase tracking-wide px-6 py-[2px] rounded-pill ${cc.soft} ${cc.text}`}>
                      <span className={`w-[6px] h-[6px] rounded-full ${cc.dot}`} /> {t.columna.nom}
                    </span>
                  )}
                  <AvatarStack membres={t.assignats} size={20} max={2} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
