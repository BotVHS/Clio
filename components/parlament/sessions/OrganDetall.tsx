"use client";

/**
 * Fitxa d'un òrgan (comissió, Mesa, Junta de Portaveus, Diputació Permanent):
 * capçalera amb la composició (mesa de l'òrgan i membres per grup, els nostres
 * ressaltats), llista completa de membres i historial de sessions.
 */

import { useMemo } from "react";
import { ExternalLink, UsersRound } from "lucide-react";
import { ORGAN_CARREC_ORDRE, ORGAN_TIPUS_LABELS } from "@/lib/parlament-sessions-labels";
import { useParlament } from "../ParlamentContext";
import { ErrorState, PageHeader, PersonAvatar, SectionCard, SkeletonRows, StatusBadge } from "../ui";
import { ComissioHeader, SessionsHistory, type MembreComissio } from "../ui/viz";
import { carrecLabel, organVizKey, sessioAHistorial, useOrgan } from "./dades";

export function OrganDetall({ codi }: { codi: string }) {
  const { apiBase, basePath } = useParlament();
  const q = useOrgan(apiBase, codi);
  const d = q.data;

  // Una fila per persona (el càrrec més rellevant) per a la capçalera
  const membresView: MembreComissio[] = useMemo(() => {
    if (!d) return [];
    const perPersona = new Map<string, (typeof d.membres)[number]>();
    for (const m of d.membres.filter((x) => x.actiu)) {
      const prev = perPersona.get(m.diputatCodi);
      if (!prev || ORGAN_CARREC_ORDRE[m.carrec] < ORGAN_CARREC_ORDRE[prev.carrec]) perPersona.set(m.diputatCodi, m);
    }
    return Array.from(perPersona.values()).map((m) => ({
      id: m.id,
      nom: m.nom,
      foto: m.foto,
      grup: m.grup ? { label: m.grup.sigles, color: m.grup.color ?? "#94a3b8", propi: m.grup.propi } : { label: m.grupNom ?? "Sense grup", color: "#94a3b8" },
      carrec: m.carrec === "MEMBRE" ? "Membre" : carrecLabel(m.carrec, m.carrecText),
      propi: m.propi,
    }));
  }, [d]);

  if (q.isError) return <ErrorState title="No s'ha pogut carregar l'òrgan" message={(q.error as Error)?.message} onRetry={() => q.refetch()} />;
  if (q.isLoading || !d) return <SkeletonRows rows={6} />;

  const o = d.organ;
  const nostres = d.membres.filter((m) => m.propi && m.actiu);
  const celebrades = d.sessions.filter((s) => s.estat === "CELEBRADA").length;

  return (
    <div className="max-w-[1200px] space-y-16">
      <PageHeader
        as="h2"
        breadcrumb={[{ label: "Comissions", href: `${basePath}/comissions` }, { label: o.sigla ?? o.nom }]}
        title=""
        className="[&_h2]:hidden"
      />
      <ComissioHeader
        comissio={{
          nom: o.nom,
          sigla: o.sigla,
          tipus: organVizKey(o.tipus, o.nom),
          subtipus: ORGAN_TIPUS_LABELS[o.tipus],
          ambits: o.ambits,
          dataConstitucio: o.dataConstitucio,
          membres: membresView,
          url: o.url,
        }}
        stats={[
          { label: "Sessions", value: celebrades },
          { label: "Els nostres", value: new Set(nostres.map((m) => m.diputatCodi)).size },
        ]}
        actions={
          o.url ? (
            <a href={o.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-4 text-[12px] font-medium text-brand hover:underline underline-offset-2">
              parlament.cat <ExternalLink size={11} aria-hidden />
            </a>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 gap-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start">
        <SectionCard title="Sessions" description="Celebrades, convocades i suspeses (les més recents a dalt)">
          <SessionsHistory sessions={d.sessions.map((s) => sessioAHistorial(s, basePath))} grupPropi={d.grupPropi} />
        </SectionCard>
        <SectionCard
          title="Membres"
          icon={<UsersRound size={15} />}
          description={o.composicioAt ? `Composició llegida el ${new Date(o.composicioAt).toLocaleDateString("ca-ES")}` : "Composició pendent de sincronitzar"}
          padded={false}
        >
          {d.membres.length === 0 ? (
            <p className="px-16 py-14 text-[12.5px] text-text-secondary">Sense dades de composició. Executa la sincronització «Òrgans i composició».</p>
          ) : (
            <ul className="divide-y divide-border">
              {[...d.membres]
                .sort((a, b) => Number(b.actiu) - Number(a.actiu) || ORGAN_CARREC_ORDRE[a.carrec] - ORGAN_CARREC_ORDRE[b.carrec] || a.nom.localeCompare(b.nom, "ca"))
                .map((m) => (
                  <li key={m.id} className={`flex items-center gap-10 px-16 py-8 ${m.propi ? "bg-amber-50/60" : ""} ${m.actiu ? "" : "opacity-60"}`}>
                    <PersonAvatar nom={m.nom} foto={m.foto} color={m.grup?.color ?? "#94a3b8"} size={30} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-semibold text-text-primary truncate">
                        {m.diputatId ? <a href={`${basePath}/composicio?diputat=${m.diputatId}`} className="hover:underline underline-offset-2">{m.nom}</a> : m.nom}
                        {m.propi && <span className="ml-6 text-[10px] font-bold uppercase tracking-[0.8px] text-amber-700">Nostre</span>}
                      </span>
                      <span className="block text-[11.5px] text-text-secondary truncate">
                        {carrecLabel(m.carrec, m.carrecText)} · {m.grup?.sigles ?? m.grupNom ?? "—"}
                      </span>
                    </span>
                    {!m.actiu && <StatusBadge size="xs">Baixa</StatusBadge>}
                  </li>
                ))}
            </ul>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
