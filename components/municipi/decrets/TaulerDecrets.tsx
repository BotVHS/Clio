"use client";

/**
 * Tauler dels decrets: KPIs, decrets per categoria, evolució mensual, principals
 * beneficiaris (amb avís de fraccionament), alertes, decrets més rellevants,
 * fets per tipus i tendències (últims 3 mesos vs. els 3 anteriors).
 */

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, BarChart3, Building2, Flame, Siren, TrendingUp, Sparkles } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { EmptyState, ActionButton } from "@/components/municipi/tauler/ui";
import { useDecretsEstadistiques } from "@/lib/hooks";
import type { FiltresDecretsLlista } from "@/lib/types";
import { categoriaInfo } from "@/lib/municipi-decrets-ia";
import { labelMes, type Tendencia } from "@/lib/municipi-decrets-stats";
import {
  BarresHoritzontals,
  CategoriaBadge,
  ColumnesMensuals,
  eurosCurts,
  formatDia,
  GravetatBadge,
  KpiTile,
  RellevanciaPips,
  SeccioCard,
  Sparkline,
} from "./ui";

type Periode = "tot" | "12m" | "any" | "anyPassat";

function rangPeriode(p: Periode): { desde?: string; fins?: string } {
  const ara = new Date();
  const y = ara.getFullYear();
  if (p === "12m") {
    const d = new Date(ara);
    d.setMonth(d.getMonth() - 12);
    return { desde: d.toISOString().slice(0, 10) };
  }
  if (p === "any") return { desde: `${y}-01-01`, fins: `${y}-12-31` };
  if (p === "anyPassat") return { desde: `${y - 1}-01-01`, fins: `${y - 1}-12-31` };
  return {};
}

const DIMENSIO_LABEL: Record<Tendencia["dimensio"], string> = { categoria: "Categoria", tema: "Tema", fet: "Fet" };

export function TaulerDecrets({ onFiltra, onImporta }: { onFiltra: (f: FiltresDecretsLlista) => void; onImporta?: () => void }) {
  const { slug, basePath } = useMunicipi();
  const [periode, setPeriode] = useState<Periode>("tot");
  const rang = useMemo(() => rangPeriode(periode), [periode]);
  const { data: s, isLoading, isError } = useDecretsEstadistiques(slug, rang);
  const [valorMes, setValorMes] = useState<"n" | "euros">("n");

  const periodeSel = (
    <label className="flex items-center gap-6 text-[12px] text-text-secondary">
      <span className="sr-only sm:not-sr-only">Període</span>
      <select
        value={periode}
        onChange={(e) => setPeriode(e.target.value as Periode)}
        className="h-[32px] rounded-small border border-border bg-surface px-8 text-[12px] text-text-primary"
      >
        <option value="tot">Tot el període</option>
        <option value="12m">Últims 12 mesos</option>
        <option value="any">Aquest any</option>
        <option value="anyPassat">L&apos;any passat</option>
      </select>
    </label>
  );

  if (isLoading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-10" aria-busy="true">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-[82px] rounded-card border border-border bg-surface animate-pulse" />)}
        <div className="col-span-2 lg:col-span-4 h-[260px] rounded-card border border-border bg-surface animate-pulse" />
      </div>
    );
  }
  if (isError || !s) {
    return <p role="alert" className="text-[13px] text-red-700">No s&apos;han pogut carregar les estadístiques.</p>;
  }

  if (!s.total) {
    return (
      <div className="space-y-12">
        <div className="flex justify-end">{periodeSel}</div>
        <EmptyState
          className="border border-dashed border-border rounded-card bg-surface"
          icon={<BarChart3 size={20} />}
          title={periode === "tot" ? "Encara no hi ha decrets" : "Cap decret en aquest període"}
          text="Importa els decrets d'alcaldia (PDF, DOCX o TXT) i el model d'IA en farà l'anàlisi: categories, imports, beneficiaris, alertes i tendències."
          action={onImporta && periode === "tot" ? <ActionButton size="sm" onClick={onImporta}>Importa decrets</ActionButton> : undefined}
        />
      </div>
    );
  }

  const pctAnalitzats = Math.round((s.analitzats / s.total) * 100);

  return (
    <div className="space-y-14">
      <div className="flex flex-wrap items-center gap-8">
        <p className="text-[12px] text-text-secondary flex-1 min-w-[200px]">
          {s.periode.desde && s.periode.fins ? <>Del {formatDia(s.periode.desde)} al {formatDia(s.periode.fins)}</> : null}
          {s.retallat && <span className="text-amber-700"> · només els 20.000 decrets més recents</span>}
        </p>
        {periodeSel}
      </div>

      {s.analitzats < s.total && (
        <div className="flex flex-wrap items-center gap-10 rounded-card border border-amber-200 bg-amber-50 px-14 py-10 text-[12px] text-amber-900">
          <Sparkles size={14} className="text-amber-600 shrink-0" aria-hidden />
          <span className="flex-1 min-w-[200px]">
            {s.total - s.analitzats} de {s.total} decrets encara no tenen l&apos;anàlisi IA: les xifres del tauler només inclouen els analitzats.
          </span>
          {onImporta && (
            <ActionButton size="sm" variant="secondary" onClick={onImporta}>
              Analitza&apos;ls
            </ActionButton>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-10">
        <KpiTile label="Decrets" valor={s.total.toLocaleString("ca-ES")} detall={`${pctAnalitzats}% analitzats amb IA`} />
        <KpiTile label="Import total" valor={eurosCurts(s.importTotal)} detall={`${s.contractesMenors} contractes menors`} />
        <KpiTile label="Alertes" valor={s.numAlertes.toLocaleString("ca-ES")} detall={`en ${s.decretsAmbAlertes} decrets`} tone={s.numAlertes ? "alerta" : "default"} />
        <KpiTile label="Rellevants (≥4)" valor={s.rellevants.filter((r) => r.rellevancia >= 4).length} detall="decrets d'alt interès polític" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
        <SeccioCard titol="Decrets per categoria" icon={<BarChart3 size={13} />}>
          <BarresHoritzontals
            max={14}
            files={s.perCategoria.map((c) => ({
              clau: c.clau,
              label: c.label,
              valor: c.n,
              detall: c.euros ? eurosCurts(c.euros) : undefined,
              color: categoriaInfo(c.clau).color,
              onClick: () => onFiltra({ categories: [c.clau] }),
            }))}
          />
        </SeccioCard>

        <SeccioCard
          titol="Evolució mensual"
          icon={<TrendingUp size={13} />}
          dreta={
            <div className="inline-flex rounded-small border border-border overflow-hidden text-[11px]" role="group" aria-label="Valor de les columnes">
              {(["n", "euros"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={valorMes === v}
                  onClick={() => setValorMes(v)}
                  className={`px-8 h-[24px] ${valorMes === v ? "bg-slate-700 text-white font-semibold" : "bg-surface text-text-secondary hover:bg-background"}`}
                >
                  {v === "n" ? "Decrets" : "Import"}
                </button>
              ))}
            </div>
          }
        >
          <ColumnesMensuals serie={s.perMes} valor={valorMes} />
        </SeccioCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
        <SeccioCard titol="Tendències" icon={<Flame size={13} />}>
          {s.tendencies.length && s.finestres ? (
            <>
              <p className="text-[11px] text-text-tertiary mb-10">
                {labelMes(s.finestres.recent[0])}–{labelMes(s.finestres.recent[1])} respecte a {labelMes(s.finestres.anterior[0])}–{labelMes(s.finestres.anterior[1])}
              </p>
              <ul className="divide-y divide-border">
                {s.tendencies.slice(0, 8).map((t) => {
                  const puja = t.delta > 0;
                  const Icon = puja ? ArrowUpRight : ArrowDownRight;
                  return (
                    <li key={`${t.dimensio}:${t.clau}`} className="flex items-center gap-10 py-6">
                      <Icon size={14} className={puja ? "text-red-600" : "text-emerald-600"} aria-hidden />
                      <div className="flex-1 min-w-0">
                        <p className="text-[12px] font-medium text-text-primary truncate">{t.label}</p>
                        <p className="text-[10px] text-text-tertiary uppercase tracking-wide">{DIMENSIO_LABEL[t.dimensio]}</p>
                      </div>
                      <span className="text-[12px] tabular-nums text-text-secondary">
                        {t.anterior} → <span className="font-semibold text-text-primary">{t.recent}</span>
                      </span>
                      <span className={`text-[11px] font-semibold tabular-nums w-[52px] text-right ${puja ? "text-red-700" : "text-emerald-700"}`}>
                        {t.creixement == null ? "nou" : `${t.creixement > 0 ? "+" : ""}${Math.round(t.creixement * 100)}%`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <p className="text-[12px] text-text-tertiary">Calen més decrets analitzats en els últims sis mesos per detectar tendències.</p>
          )}
        </SeccioCard>

        <SeccioCard titol="Fets per tipus" icon={<Siren size={13} />}>
          {s.fetsPerTipus.length ? (
            <ul className="space-y-8">
              {s.fetsPerTipus.slice(0, 8).map((f) => (
                <li key={f.tipus} className="flex items-center gap-10">
                  <span className="flex-1 min-w-0 text-[12px] font-medium text-text-primary truncate first-letter:uppercase">{f.tipus}</span>
                  <Sparkline punts={sparkPunts(f.perMes, s.perMes.map((m) => m.mes))} />
                  <span className="text-[12px] font-semibold tabular-nums w-[36px] text-right">{f.n}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[12px] text-text-tertiary">Cap decret analitzat descriu fets concrets (furts, incivisme, accidents...).</p>
          )}
        </SeccioCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
        <SeccioCard titol="Principals beneficiaris" icon={<Building2 size={13} />}>
          {s.topBeneficiaris.length ? (
            <div className="overflow-x-auto -mx-4">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="text-[10px] uppercase tracking-wide text-text-tertiary text-left">
                    <th className="font-semibold px-4 pb-6">Beneficiari</th>
                    <th className="font-semibold px-4 pb-6 text-right">Decrets</th>
                    <th className="font-semibold px-4 pb-6 text-right">Menors</th>
                    <th className="font-semibold px-4 pb-6 text-right">Import</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {s.topBeneficiaris.slice(0, 10).map((b) => (
                    <tr key={b.clau}>
                      <td className="px-4 py-6 min-w-[140px]">
                        <span className="font-medium text-text-primary">{b.nom}</span>
                        {b.nif && <span className="block text-[10px] text-text-tertiary font-mono">{b.nif}</span>}
                        {b.riscFraccionament && (
                          <span className="inline-flex items-center gap-3 mt-2 text-[10px] font-semibold px-6 rounded-pill border border-red-200 bg-red-50 text-red-700">
                            <AlertTriangle size={9} aria-hidden /> Risc de fraccionament
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-6 text-right tabular-nums">{b.n}</td>
                      <td className="px-4 py-6 text-right tabular-nums">{b.contractesMenors}</td>
                      <td className="px-4 py-6 text-right tabular-nums whitespace-nowrap">{eurosCurts(b.euros)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-[12px] text-text-tertiary">Sense beneficiaris (persones jurídiques) identificats.</p>
          )}
        </SeccioCard>

        <SeccioCard
          titol="Alertes"
          icon={<AlertTriangle size={13} />}
          dreta={
            s.numAlertes > 0 ? (
              <button type="button" onClick={() => onFiltra({ alerta: true })} className="text-[11px] font-semibold text-brand hover:underline">
                Veure decrets
              </button>
            ) : undefined
          }
        >
          {s.alertes.length ? (
            <ul className="space-y-8 max-h-[340px] overflow-y-auto pr-4">
              {s.alertes.slice(0, 20).map((a, i) => (
                <li key={`${a.decretId}-${i}`}>
                  <Link href={`${basePath}/decrets/${a.decretId}`} className="block rounded-[8px] border border-border px-10 py-8 hover:border-slate-300 hover:bg-background transition-colors">
                    <div className="flex items-center gap-6 flex-wrap">
                      <GravetatBadge gravetat={a.gravetat} />
                      <span className="text-[11px] font-semibold text-text-primary">{a.label}</span>
                      <span className="text-[11px] text-text-tertiary ml-auto tabular-nums">{formatDia(a.data)}</span>
                    </div>
                    <p className="text-[12px] text-text-secondary mt-4 line-clamp-2">{a.descripcio}</p>
                    <p className="text-[11px] text-text-tertiary mt-2 truncate">{a.numero ? `${a.numero} · ` : ""}{a.titol}</p>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[12px] text-text-tertiary">Cap alerta detectada.</p>
          )}
        </SeccioCard>
      </div>

      <SeccioCard titol="Decrets més rellevants" icon={<Flame size={13} />}>
        {s.rellevants.length ? (
          <ul className="divide-y divide-border">
            {s.rellevants.map((r) => (
              <li key={r.id}>
                <Link href={`${basePath}/decrets/${r.id}`} className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-10 py-8 group">
                  <div className="flex items-center gap-8 shrink-0">
                    <RellevanciaPips valor={r.rellevancia} />
                    <CategoriaBadge categoria={r.categoria} size="sm" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-medium text-text-primary group-hover:text-brand truncate">{r.titol}</p>
                    {r.motiu && <p className="text-[11px] text-text-tertiary truncate">{r.motiu}</p>}
                  </div>
                  <span className="text-[11px] text-text-secondary tabular-nums whitespace-nowrap">
                    {r.importTotal != null ? `${eurosCurts(r.importTotal)} · ` : ""}{formatDia(r.data)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[12px] text-text-tertiary">Encara no hi ha decrets analitzats amb rellevància 3 o superior.</p>
        )}
      </SeccioCard>
    </div>
  );
}

/** Punts d'una mini-sèrie alineats amb els últims 12 mesos de la sèrie general. */
function sparkPunts(perMes: { mes: string; n: number }[], mesos: string[]): number[] {
  const m = new Map(perMes.map((x) => [x.mes, x.n]));
  return mesos.slice(-12).map((mes) => m.get(mes) ?? 0);
}
