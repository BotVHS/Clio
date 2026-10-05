"use client";

/**
 * Inici d'un espai parlamentari: resum de l'equip i del tauler, accessos
 * directes i les funcionalitats que vindran (plens, comissions, iniciatives...).
 */

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight, ClipboardList, FileText, Gavel, KanbanSquare, Landmark, Route, Search, Settings, Users, UsersRound, type LucideIcon,
} from "lucide-react";
import { PARLAMENT_CARRECS, PARLAMENT_CARREC_LABELS, PARLAMENT_FEATURE_MAP } from "@/lib/parlament-espai-permissions";
import { useParlament } from "./ParlamentContext";
import { formatDia } from "./tauler/ui";

interface DetallEspai {
  espai: { descripcio: string | null };
  resum: {
    membres: Record<string, number>;
    tasquesObertes: number | null;
    sprintActiu: { id: string; nom: string; dataFi: string | null } | null;
  };
}

const PROPERAMENT: Array<{ key: string; icon: LucideIcon }> = [
  { key: "plens", icon: Landmark },
  { key: "comissions", icon: UsersRound },
  { key: "iniciatives", icon: FileText },
  { key: "tramitacio", icon: Route },
  { key: "govern", icon: Gavel },
  { key: "preparacio", icon: ClipboardList },
  { key: "cerca", icon: Search },
];

export function ParlamentInici() {
  const { apiBase, basePath, nom, legislatura, grupPropi, can } = useParlament();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["parlament-espai", apiBase],
    queryFn: async (): Promise<DetallEspai> => {
      const r = await fetch(apiBase, { cache: "no-store" });
      if (!r.ok) throw new Error(`Error ${r.status}`);
      return r.json();
    },
  });

  const totalMembres = data ? Object.values(data.resum.membres).reduce((a, b) => a + b, 0) : null;
  const veuTauler = can("tauler");
  const properament = PROPERAMENT.filter((p) => can(p.key));

  return (
    <div className="max-w-5xl space-y-20">
      <section className="relative overflow-hidden rounded-[16px] bg-gradient-to-br from-slate-600 via-slate-700 to-slate-900 px-20 sm:px-24 py-22 shadow-card-md">
        <div className="absolute -top-16 -right-16 w-[180px] h-[180px] rounded-full bg-white/[0.06] pointer-events-none" />
        <div className="relative space-y-4">
          <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-white/60">Parlament de Catalunya{legislatura ? ` · ${legislatura} legislatura` : ""}</p>
          <h2 className="text-[20px] font-bold text-white leading-tight">{grupPropi || nom}</h2>
          <p className="text-[12px] text-white/75 leading-relaxed max-w-2xl">
            {data?.espai.descripcio || "Espai de treball del grup parlamentari: coordinació de l'equip i, properament, seguiment de plens, comissions, iniciatives i tramitació."}
          </p>
        </div>
      </section>

      {isError && <p className="text-[12px] text-rose-600">No s&apos;ha pogut carregar el resum de l&apos;espai.</p>}

      {!isError && (
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-10" aria-busy={isLoading || undefined}>
        <Kpi
          icon={Users}
          label="Membres de l'equip"
          value={totalMembres}
          detall={
            data
              ? PARLAMENT_CARRECS.filter((c) => data.resum.membres[c]).map((c) => `${data.resum.membres[c]} ${PARLAMENT_CARREC_LABELS[c].toLowerCase()}`).join(" · ") || "—"
              : null
          }
          href={can("membres") ? `${basePath}/membres` : undefined}
        />
        {veuTauler && (
          <>
            <Kpi icon={KanbanSquare} label="Targetes obertes" value={data?.resum.tasquesObertes ?? null} detall="Al tauler i al backlog" href={`${basePath}/tauler`} />
            <Kpi
              icon={ArrowRight}
              label="Sprint actiu"
              value={data ? data.resum.sprintActiu?.nom ?? "Cap" : null}
              detall={data?.resum.sprintActiu?.dataFi ? `Fins al ${formatDia(data.resum.sprintActiu.dataFi, { day: "numeric", month: "long" })}` : "Planifica'l des del tauler"}
              href={`${basePath}/tauler`}
            />
          </>
        )}
      </section>
      )}

      {properament.length > 0 && (
        <section className="space-y-8">
          <p className="text-[11px] font-bold uppercase tracking-[1px] text-text-secondary px-2">Properament</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-10">
            {properament.map(({ key, icon: Icon }) => {
              const f = PARLAMENT_FEATURE_MAP[key];
              return (
                <div key={key} className="flex gap-12 px-16 py-14 rounded-card border border-dashed border-border bg-surface/60">
                  <span className="w-[32px] h-[32px] rounded-card bg-slate-100 text-slate-500 flex items-center justify-center shrink-0">
                    <Icon size={15} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-text-primary">{f?.label ?? key}</p>
                    <p className="text-[11px] text-text-secondary leading-relaxed">{f?.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {can("configuracio") && (
        <Link href={`${basePath}/configuracio`} className="inline-flex items-center gap-6 text-[12px] font-medium text-text-secondary hover:text-brand transition-colors">
          <Settings size={13} /> Configuració de l&apos;espai
        </Link>
      )}
    </div>
  );
}

function Kpi({ icon: Icon, label, value, detall, href }: { icon: LucideIcon; label: string; value: string | number | null; detall: string | null; href?: string }) {
  const body = (
    <>
      <div className="flex items-center gap-8 text-text-secondary">
        <Icon size={14} className="text-text-tertiary" />
        <span className="text-[11px] font-bold uppercase tracking-[0.8px]">{label}</span>
      </div>
      {value === null ? (
        <span className="block h-[26px] w-[60px] rounded bg-slate-100 animate-pulse mt-8" />
      ) : (
        <p className="text-[22px] font-bold text-text-primary tabular-nums mt-6 truncate">{value}</p>
      )}
      {detall && <p className="text-[11px] text-text-secondary truncate mt-2">{detall}</p>}
    </>
  );
  const cls = "block px-16 py-14 rounded-card border border-border bg-surface shadow-card";
  return href ? (
    <Link href={href} className={`${cls} hover:shadow-card-hover hover:border-slate-300 transition-all`}>{body}</Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
