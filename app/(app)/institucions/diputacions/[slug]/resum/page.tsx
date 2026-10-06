"use client";

import { useParams } from "next/navigation";
import Link from "next/link";
import { RefreshCw, CheckCircle2, XCircle, Wallet, Gavel, BadgeEuro, Users, HandCoins, ShieldAlert, Handshake } from "lucide-react";
import { useDiputacio, useDiputacioAgregats, useSyncDiputacio } from "@/lib/hooks";
import { useToast } from "@/components/ui/Toast";
import { useQueryClient } from "@tanstack/react-query";
import { QUE_ES_UNA_DIPUTACIO, XIFRES_DIPUTACIO } from "@/lib/diputacions/educatiu";
import { LineChart, Donut } from "@/components/jovent/Charts";
import { ActionButton, HBarList, InstitucioHeader, KpiGrid, SectionCard, SkeletonTiles, Skeleton, StatusBadge, TempsRelatiu, formatEuroCompacte } from "@/components/institucions/ui";

const DONUT_COLORS = ["#0F4C81", "#B0001A", "#15803D", "#B45309", "#7C3AED", "#0891B2", "#BE185D", "#6B7A8D"];

const formatEuroCompact = (v: number) => formatEuroCompacte(v);

export default function DiputacioResumPage() {
  const { slug } = useParams<{ slug: string }>();
  const { data: diputacio, isLoading } = useDiputacio(slug);
  const { data: agregats } = useDiputacioAgregats(slug);
  const sync = useSyncDiputacio();
  const { success: toastSuccess, error: toastError } = useToast();
  const queryClient = useQueryClient();

  async function handleSync() {
    try {
      await sync.mutateAsync(slug);
      toastSuccess("Sincronització iniciada en segon pla: segueix-ne el progrés a Institucions → Configuració");
      queryClient.invalidateQueries({ queryKey: ["diputacio", slug] });
      queryClient.invalidateQueries({ queryKey: ["diputacio-agregats", slug] });
      queryClient.invalidateQueries({ queryKey: ["diputacio-pressupostos", slug] });
      queryClient.invalidateQueries({ queryKey: ["diputacio-licitacions", slug] });
      queryClient.invalidateQueries({ queryKey: ["diputacio-retribucions", slug] });
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error sincronitzant");
    }
  }

  if (isLoading || !diputacio)
    return (
      <div className="max-w-[1080px] space-y-16" aria-busy="true" aria-label="Carregant">
        <Skeleton className="h-[150px] !rounded-card" />
        <SkeletonTiles count={4} />
        <SkeletonTiles count={4} />
      </div>
    );

  const xifres = XIFRES_DIPUTACIO[slug] ?? [];
  const darrerAny = agregats ? [...agregats.pressupostPerAny].reverse().find((p) => p.total > 0) : undefined;
  const pressupostPerHabitant = darrerAny && diputacio.poblacio
    ? Math.round(darrerAny.total / diputacio.poblacio)
    : null;

  const anys = agregats ? agregats.pressupostPerAny.filter((p) => p.total > 0) : [];
  const anterior = anys.length > 1 ? anys[anys.length - 2] : undefined;
  const deltaPressupost = darrerAny && anterior && anterior.total > 0 ? darrerAny.total / anterior.total - 1 : null;
  const deute = agregats?.deute.length ? agregats.deute[agregats.deute.length - 1] : null;

  return (
    <div className="max-w-[1080px] space-y-16">
      <InstitucioHeader
        institucio={{ nom: diputacio.nom, tipus: diputacio.tipus, color: diputacio.colorPrimari, ambit: diputacio.poblacio ? `${diputacio.poblacio.toLocaleString("ca-ES")} habitants` : null }}
        meta={
          agregats && agregats.alertes.noves > 0 ? (
            <Link href={`/institucions/diputacions/${slug}/alertes`}>
              <StatusBadge tone="danger" dot>{agregats.alertes.noves === 1 ? "1 alerta pendent" : `${agregats.alertes.noves} alertes pendents`}</StatusBadge>
            </Link>
          ) : undefined
        }
        actions={
          <ActionButton size="bar" variant="secondary" onClick={handleSync} loading={sync.isPending} disabled={sync.isPending}>
            {!sync.isPending && <RefreshCw size={13} aria-hidden />}
            {sync.isPending ? "Iniciant…" : "Sincronitza ara"}
          </ActionButton>
        }
        xifres={[
          ...(diputacio.poblacio ? [{ label: "Població", value: diputacio.poblacio.toLocaleString("ca-ES") }] : []),
          ...xifres.map((x) => ({ label: x.label, value: x.valor })),
          ...(pressupostPerHabitant ? [{ label: "Pressupost per habitant", value: `${pressupostPerHabitant.toLocaleString("ca-ES")} €` }] : []),
        ]}
      />

      {diputacio.tipus === "DIPUTACIO" && (
        <details className="group rounded-card border border-border bg-background/70 px-14 py-10">
          <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden text-[12.5px] font-semibold text-text-primary flex items-center gap-6">
            {QUE_ES_UNA_DIPUTACIO.titol}
            <span className="ml-auto text-[11px] font-medium text-text-secondary group-open:hidden">Mostra</span>
          </summary>
          <p className="text-[12.5px] text-text-secondary leading-relaxed mt-8">{QUE_ES_UNA_DIPUTACIO.resum}</p>
        </details>
      )}

      {/* ─── KPIs ────────────────────────────────────────────────────────────── */}
      <KpiGrid
        accent={diputacio.colorPrimari ?? undefined}
        kpis={[
          {
            key: "pressupost",
            label: darrerAny ? `Pressupost ${darrerAny.anyExercici}` : "Pressupost",
            icon: <Wallet size={13} />,
            value: agregats ? (darrerAny ? formatEuroCompact(darrerAny.total) : "—") : null,
            delta: deltaPressupost,
            deltaLabel: anterior ? `vs. ${anterior.anyExercici}` : undefined,
            detail: darrerAny ? (pressupostPerHabitant ? `${pressupostPerHabitant} €/hab.` : undefined) : "Sense dades",
            serie: anys.map((p) => p.total),
            href: `/institucions/diputacions/${slug}/pressupostos`,
          },
          {
            key: "contractes",
            label: "Contractes adjudicats",
            icon: <Gavel size={13} />,
            value: agregats ? agregats.licitacions.totalContractes.toLocaleString("ca-ES") : null,
            detail: agregats ? `${formatEuroCompact(agregats.licitacions.importTotal)} · ${agregats.licitacions.menors.n} menors` : undefined,
            href: `/institucions/diputacions/${slug}/licitacions`,
          },
          {
            key: "retribucio",
            label: "Retribució mitjana",
            icon: <BadgeEuro size={13} />,
            value: agregats ? (agregats.retribucions.mitjana ? formatEuroCompact(agregats.retribucions.mitjana) : "—") : null,
            detail: agregats?.retribucions.any ? `${agregats.retribucions.nCarrecs} càrrecs · ${agregats.retribucions.any}` : undefined,
            href: `/institucions/diputacions/${slug}/retribucions`,
          },
          {
            key: "subvencions",
            label: "Subvencions",
            icon: <HandCoins size={13} />,
            value: agregats ? agregats.subvencions.n.toLocaleString("ca-ES") : null,
            detail: agregats ? `${formatEuroCompact(agregats.subvencions.import)} concedits` : undefined,
            href: `/institucions/diputacions/${slug}/subvencions`,
          },
        ]}
      />
      {agregats && (
        <KpiGrid
          accent={diputacio.colorPrimari ?? undefined}
          kpis={[
            {
              key: "alertes",
              label: "Alertes pendents",
              icon: <ShieldAlert size={13} />,
              value: agregats.alertes.noves.toLocaleString("ca-ES"),
              detail: `${agregats.alertes.alta} alta · ${agregats.alertes.mitjana} mitjana`,
              href: `/institucions/diputacions/${slug}/alertes`,
            },
            { key: "oferta", label: "Una sola oferta", icon: <Gavel size={13} />, value: agregats.licitacions.unaOferta.toLocaleString("ca-ES"), detail: "contractes sense competència" },
            { key: "convenis", label: "Convenis", icon: <Handshake size={13} />, value: agregats.convenis.n.toLocaleString("ca-ES"), detail: formatEuroCompact(agregats.convenis.aportacio), href: `/institucions/diputacions/${slug}/convenis` },
            {
              key: "deute",
              label: "Deute viu",
              icon: <Users size={13} />,
              value: deute ? formatEuroCompact(deute.deuteViu) : "—",
              detail: deute ? String(deute.any) : `${agregats.nCarrecsComposicio} càrrecs a la composició`,
            },
          ]}
        />
      )}

      {/* ─── Gràfics ─────────────────────────────────────────────────────────── */}
      {agregats && (agregats.pressupostPerAny.length > 0 || agregats.licitacions.topProveidors.length > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
          {agregats.pressupostPerAny.length > 1 && (
            <SectionCard title="Pressupost per any">
              <LineChart
                data={agregats.pressupostPerAny.map((p) => ({ label: String(p.anyExercici), value: p.total }))}
                color="#0F4C81"
              />
            </SectionCard>
          )}
          {agregats.pressupostPerConcepte.length > 0 && (
            <SectionCard title={`Pressupost per partida${darrerAny ? ` (${darrerAny.anyExercici})` : ""}`}>
              <div className="flex items-center gap-16">
                <Donut
                  data={agregats.pressupostPerConcepte.map((c, i) => ({
                    label: c.concepte, value: c.import, color: DONUT_COLORS[i % DONUT_COLORS.length],
                  }))}
                  center={<span className="text-[11px] font-bold text-text-primary">{formatEuroCompact(darrerAny?.total ?? 0)}</span>}
                />
                <div className="flex-1 space-y-4 min-w-0">
                  {agregats.pressupostPerConcepte.slice(0, 5).map((c, i) => (
                    <div key={c.concepte} className="flex items-center gap-6 text-[11.5px] text-text-secondary">
                      <span className="w-8 h-8 rounded-[2px] flex-shrink-0" style={{ background: DONUT_COLORS[i % DONUT_COLORS.length] }} aria-hidden />
                      <span className="truncate flex-1" title={c.concepte}>{c.concepte}</span>
                      <span className="tabular-nums text-text-primary font-medium">{formatEuroCompact(c.import)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </SectionCard>
          )}
          {agregats.licitacions.topProveidors.length > 0 && (
            <SectionCard
              className="sm:col-span-2"
              title="Principals proveïdors adjudicataris"
              actions={
                agregats.licitacions.concentracioTop3Pct > 0 ? (
                  <p className="text-[12px] text-text-secondary">
                    Top 3 = <b className="text-text-primary tabular-nums">{agregats.licitacions.concentracioTop3Pct}%</b> de l&apos;import total
                  </p>
                ) : undefined
              }
            >
              <HBarList
                label="Principals proveïdors adjudicataris"
                data={agregats.licitacions.topProveidors.map((p, i) => ({
                  key: `${p.nom}-${i}`,
                  label: p.nom,
                  value: Math.round(p.import),
                  valueLabel: formatEuroCompact(p.import),
                  detail: `${p.nContractes} contractes`,
                  color: diputacio.colorPrimari || "#0f4c81",
                }))}
              />
            </SectionCard>
          )}
        </div>
      )}

      {!!diputacio.syncLogs?.length && (
        <SectionCard title="Darreres sincronitzacions" padded={false}>
          <ul className="divide-y divide-border">
            {diputacio.syncLogs.slice(0, 6).map((log) => (
              <li key={log.id} className="flex flex-wrap items-center gap-x-10 gap-y-2 px-16 sm:px-20 py-9 text-[12px] text-text-secondary">
                {log.status === "OK" ? (
                  <CheckCircle2 size={14} className="text-emerald-600 flex-shrink-0" aria-label="Correcta" />
                ) : (
                  <XCircle size={14} className="text-red-600 flex-shrink-0" aria-label="Error" />
                )}
                <span className="font-medium text-text-primary">{log.dataset}</span>
                <span className="text-text-tertiary tabular-nums">
                  {log.itemsCreats} nous · {log.itemsActualitzats} actualitzats
                </span>
                <span className="text-text-tertiary ml-auto">
                  <TempsRelatiu data={log.startedAt} />
                </span>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}
    </div>
  );
}
