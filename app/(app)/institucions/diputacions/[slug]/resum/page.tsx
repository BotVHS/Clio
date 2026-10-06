"use client";

import { useParams } from "next/navigation";
import Link from "next/link";
import { RefreshCw, CheckCircle2, XCircle, Wallet, Gavel, BadgeEuro, Users, HandCoins, ShieldAlert, Handshake } from "lucide-react";
import { useDiputacio, useDiputacioAgregats, useSyncDiputacio } from "@/lib/hooks";
import { useToast } from "@/components/ui/Toast";
import { useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { QUE_ES_UNA_DIPUTACIO, XIFRES_DIPUTACIO } from "@/lib/diputacions/educatiu";
import { KpiCard, LineChart, Donut, HBarList } from "@/components/jovent/Charts";

const DONUT_COLORS = ["#0F4C81", "#B0001A", "#15803D", "#B45309", "#7C3AED", "#0891B2", "#BE185D", "#6B7A8D"];

function formatEuroCompact(v: number): string {
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M €`;
  if (Math.abs(v) >= 1_000) return `${Math.round(v / 1_000)}k €`;
  return `${Math.round(v)} €`;
}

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

  if (isLoading || !diputacio) return <div className="max-w-4xl">Carregant…</div>;

  const xifres = XIFRES_DIPUTACIO[slug] ?? [];
  const darrerAny = agregats ? [...agregats.pressupostPerAny].reverse().find((p) => p.total > 0) : undefined;
  const pressupostPerHabitant = darrerAny && diputacio.poblacio
    ? Math.round(darrerAny.total / diputacio.poblacio)
    : null;

  return (
    <div className="max-w-4xl space-y-16">
      <div className="flex items-start justify-between gap-10 flex-wrap">
        <div>
          <h1 className="text-[20px] font-bold text-text-primary">{diputacio.nom}</h1>
          <p className="text-[12px] text-text-tertiary mt-3">
            {diputacio.poblacio && `${diputacio.poblacio.toLocaleString("ca-ES")} habitants`}
            {xifres.length > 0 && ` · ${xifres.map((x) => `${x.valor} ${x.label.toLowerCase()}`).join(" · ")}`}
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={handleSync} loading={sync.isPending} disabled={sync.isPending}>
          <RefreshCw size={13} />
          {sync.isPending ? "Iniciant…" : "Sincronitza ara"}
        </Button>
      </div>

      {diputacio.tipus === "DIPUTACIO" && (
        <Card className="!bg-slate-50 !border-slate-200">
          <p className="text-[12px] text-text-secondary leading-relaxed">{QUE_ES_UNA_DIPUTACIO.resum}</p>
        </Card>
      )}

      {/* ─── KPIs ────────────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-10">
        <KpiCard
          label="Pressupost"
          value={darrerAny ? formatEuroCompact(darrerAny.total) : "—"}
          deltaLabel={darrerAny ? `${darrerAny.anyExercici}${pressupostPerHabitant ? ` · ${pressupostPerHabitant} €/hab.` : ""}` : "Sense dades"}
          icon={Wallet}
          color="#0F4C81"
        />
        <KpiCard
          label="Contractes adjudicats"
          value={agregats?.licitacions.totalContractes ?? "—"}
          deltaLabel={agregats ? `${formatEuroCompact(agregats.licitacions.importTotal)} · ${agregats.licitacions.menors.n} menors` : undefined}
          icon={Gavel}
          color="#B0001A"
        />
        <KpiCard
          label="Retribució mitjana"
          value={agregats?.retribucions.mitjana ? formatEuroCompact(agregats.retribucions.mitjana) : "—"}
          deltaLabel={agregats?.retribucions.any ? `${agregats.retribucions.nCarrecs} càrrecs · ${agregats.retribucions.any}` : undefined}
          icon={BadgeEuro}
          color="#15803D"
        />
        <KpiCard
          label="Subvencions"
          value={agregats ? agregats.subvencions.n.toLocaleString("ca-ES") : "—"}
          deltaLabel={agregats ? `${formatEuroCompact(agregats.subvencions.import)} concedits` : undefined}
          icon={HandCoins}
          color="#7C3AED"
        />
      </div>
      {agregats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-10">
          <Link href={`/institucions/diputacions/${slug}/alertes`}>
            <KpiCard label="Alertes pendents" value={agregats.alertes.noves} deltaLabel={`${agregats.alertes.alta} alta · ${agregats.alertes.mitjana} mitjana`} icon={ShieldAlert} color="#B91C1C" />
          </Link>
          <KpiCard label="Una sola oferta" value={agregats.licitacions.unaOferta} deltaLabel="contractes sense competència" icon={Gavel} color="#B45309" />
          <KpiCard label="Convenis" value={agregats.convenis.n} deltaLabel={formatEuroCompact(agregats.convenis.aportacio)} icon={Handshake} color="#0891B2" />
          <KpiCard
            label="Deute viu"
            value={agregats.deute.length ? formatEuroCompact(agregats.deute[agregats.deute.length - 1].deuteViu) : "—"}
            deltaLabel={agregats.deute.length ? String(agregats.deute[agregats.deute.length - 1].any) : `${agregats.nCarrecsComposicio} càrrecs a la composició`}
            icon={Users}
            color="#4B5563"
          />
        </div>
      )}

      {/* ─── Gràfics ─────────────────────────────────────────────────────────── */}
      {agregats && (agregats.pressupostPerAny.length > 0 || agregats.licitacions.topProveidors.length > 0) && (
        <div className="grid sm:grid-cols-2 gap-12">
          {agregats.pressupostPerAny.length > 1 && (
            <Card>
              <p className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary mb-10">Pressupost per any</p>
              <LineChart
                data={agregats.pressupostPerAny.map((p) => ({ label: String(p.anyExercici), value: p.total }))}
                color="#0F4C81"
              />
            </Card>
          )}
          {agregats.pressupostPerConcepte.length > 0 && (
            <Card>
              <p className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary mb-10">
                Pressupost per partida ({darrerAny?.anyExercici})
              </p>
              <div className="flex items-center gap-16">
                <Donut
                  data={agregats.pressupostPerConcepte.map((c, i) => ({
                    label: c.concepte, value: c.import, color: DONUT_COLORS[i % DONUT_COLORS.length],
                  }))}
                  center={<span className="text-[11px] font-bold text-text-primary">{formatEuroCompact(darrerAny?.total ?? 0)}</span>}
                />
                <div className="flex-1 space-y-4 min-w-0">
                  {agregats.pressupostPerConcepte.slice(0, 5).map((c, i) => (
                    <div key={c.concepte} className="flex items-center gap-6 text-[11px] text-text-secondary">
                      <span className="w-8 h-8 rounded-full flex-shrink-0" style={{ background: DONUT_COLORS[i % DONUT_COLORS.length] }} />
                      <span className="truncate">{c.concepte}</span>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          )}
          {agregats.licitacions.topProveidors.length > 0 && (
            <Card className="sm:col-span-2">
              <div className="flex items-center justify-between mb-10">
                <p className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary">Principals proveïdors adjudicataris</p>
                {agregats.licitacions.concentracioTop3Pct > 0 && (
                  <p className="text-[11px] text-text-tertiary">
                    Top 3 = <b className="text-text-primary">{agregats.licitacions.concentracioTop3Pct}%</b> de l&apos;import total
                  </p>
                )}
              </div>
              <HBarList
                items={agregats.licitacions.topProveidors.map((p) => ({
                  label: p.nom, value: Math.round(p.import), sub: `${p.nContractes} contractes`,
                }))}
                color="#B0001A"
              />
            </Card>
          )}
        </div>
      )}

      {!!diputacio.syncLogs?.length && (
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary mb-8">Darreres sincronitzacions</p>
          <div className="space-y-4">
            {diputacio.syncLogs.slice(0, 6).map((log) => (
              <div key={log.id} className="flex items-center gap-8 text-[12px] text-text-secondary">
                {log.status === "OK" ? (
                  <CheckCircle2 size={13} className="text-green-600 flex-shrink-0" />
                ) : (
                  <XCircle size={13} className="text-red-500 flex-shrink-0" />
                )}
                <span className="font-medium">{log.dataset}</span>
                <span className="text-text-tertiary">
                  {log.itemsCreats} nous · {log.itemsActualitzats} actualitzats
                </span>
                <span className="text-text-tertiary ml-auto">
                  {new Date(log.startedAt).toLocaleString("ca-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
