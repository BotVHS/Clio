"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, UserX } from "lucide-react";
import { formatDurada, formatNum, formatPct, hrefMoment, type PleStats } from "@/lib/municipi-plens-stats";
import { clauPeriode, formatPeriode, periodeDiferentDeData } from "@/lib/municipi-plens";
import { formatData } from "../ui";
import { BarraProgres } from "../ui";
import { Kpi, Panell, PuntColor, TaulaOrdenable, type ColumnaTaula } from "./charts";
import { infoGrup, nomCurtGrup, nomRegidor, type SeccioProps } from "./comu";

export function SeccioDades({ st, basePath }: SeccioProps) {
  const ctx = st.ctx;
  const q = st.qualitat;
  const pendents = q.plensAmbPendents;
  const periodePerPle = new Map(st.plens.map((p) => [p.ple.id, p.periode]));

  const columnes: ColumnaTaula<PleStats>[] = [
    {
      key: "periode",
      label: "Període",
      title: "Mes/any al qual correspon el ple",
      render: (p) => (p.periode ? <span className="whitespace-nowrap">{formatPeriode(p.periode)}</span> : <span className="text-amber-700">Sense període</span>),
      // Ordre cronològic: període i, dins del mateix, data de celebració
      sortValue: (p) => (p.periode ? `${clauPeriode(p.periode)}|${p.data ?? ""}` : ""),
    },
    {
      key: "data",
      label: "Celebrat",
      render: (p) =>
        p.data ? (
          <span className={`whitespace-nowrap ${periodeDiferentDeData(p.ple) ? "text-amber-700" : "text-text-secondary"}`} title={periodeDiferentDeData(p.ple) ? "Celebrat en un mes diferent del que correspon" : undefined}>
            {formatData(p.data)}
          </span>
        ) : (
          <span className="text-text-tertiary">—</span>
        ),
      sortValue: (p) => p.data ?? "",
    },
    {
      key: "titol",
      label: "Ple",
      render: (p) => <CelaPle p={p} basePath={basePath} />,
      sortValue: (p) => p.ple.titol ?? "",
    },
    { key: "durada", label: "Durada", align: "right", render: (p) => formatDurada(p.durada), sortValue: (p) => p.durada },
    { key: "torns", label: "Torns", align: "right", render: (p) => formatNum(p.torns), sortValue: (p) => p.torns },
    { key: "parlants", label: "Parlants", title: "Regidors + parlants sense identificar", align: "right", render: (p) => formatNum(p.parlants), sortValue: (p) => p.parlants },
    { key: "regidors", label: "Regidors", align: "right", render: (p) => formatNum(p.regidorsAmbParaula), sortValue: (p) => p.regidorsAmbParaula },
    {
      key: "ident",
      label: "% identificat",
      align: "right",
      render: (p) => <span className={p.pctIdentificat < 70 ? "text-amber-700 font-semibold" : ""}>{p.segonsParlats ? formatPct(p.pctIdentificat) : "—"}</span>,
      sortValue: (p) => p.pctIdentificat,
    },
    {
      key: "dom",
      label: "Grup dominant",
      render: (p) =>
        p.grupDominant ? (
          <span className="inline-flex items-center gap-5 whitespace-nowrap">
            <PuntColor color={infoGrup(ctx, p.grupDominant.clau).color} />
            {nomCurtGrup(ctx, p.grupDominant.clau)} <span className="text-text-tertiary tabular-nums">{formatPct(p.grupDominant.pct)}</span>
          </span>
        ) : (
          <span className="text-text-tertiary">—</span>
        ),
      sortValue: (p) => p.grupDominant?.pct ?? null,
    },
    { key: "primer", label: "Obre", render: (p) => <span className="whitespace-nowrap text-text-secondary">{p.primer ? nomRegidor(ctx, p.primer) : "—"}</span>, sortValue: (p) => (p.primer ? nomRegidor(ctx, p.primer) : null) },
  ];

  return (
    <div className="space-y-16">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-10">
        <Kpi label="Temps no identificat" valor={formatPct(q.pctNoIdentificat)} detall={formatDurada(q.segonsNoIdentificat)} avis={q.pctNoIdentificat >= 20} />
        <Kpi label="Torns no identificats" valor={formatNum(q.tornsNoIdentificat)} detall={q.tornsRegidorDesconegut ? `${q.tornsRegidorDesconegut} de regidors eliminats` : "sense regidor atribuït"} />
        <Kpi label="Plens per revisar" valor={formatNum(pendents.filter((p) => p.parlantsSenseAssignar > 0).length)} detall="amb parlants sense assignar" />
        <Kpi
          label="Plens sense període"
          valor={formatNum(q.plensSensePeriode + q.sensePeriodeExclosos)}
          detall={q.sensePeriodeExclosos ? `${q.sensePeriodeExclosos} queden fora del rang de períodes` : "no entren als filtres ni a l'agregació per mes"}
          avis={q.plensSensePeriode + q.sensePeriodeExclosos > 0}
        />
      </div>

      <Panell
        titol="Quins plens tenen parlants per identificar?"
        subtitol={`Ordenats pel temps no identificat · ${pendents.length} plens · assigna els parlants des del visor del ple`}
      >
        {pendents.length === 0 ? (
          <p className="text-[12px] text-emerald-700 py-8">Tots els parlants dels plens seleccionats estan identificats.</p>
        ) : (
          <ul className="divide-y divide-border">
            {pendents.map((p) => (
              <li key={p.ple.id}>
                <Link href={hrefMoment(basePath, p.ple.id)} className="flex items-center gap-12 py-8 -mx-8 px-8 rounded-small hover:bg-slate-50 group">
                  <UserX size={14} className="text-amber-600 shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12px] font-medium text-text-primary truncate">{p.ple.titol || "Ple sense títol"}</span>
                    <span className="block text-[10px] text-text-tertiary">
                      {formatPeriode(periodePerPle.get(p.ple.id) ?? null)} · {p.parlantsSenseAssignar} parlants sense assignar · {formatDurada(p.segonsNoIdentificat)} no identificat
                    </span>
                  </span>
                  <span className="hidden sm:block w-[120px]">
                    <BarraProgres value={100 - p.pctNoIdentificat} label={`${formatPct(100 - p.pctNoIdentificat)} identificat`} barCls="bg-emerald-500" />
                  </span>
                  <span className="text-[11px] tabular-nums text-text-secondary w-[44px] text-right">{formatPct(100 - p.pctNoIdentificat)}</span>
                  <ChevronRight size={14} className="text-text-tertiary group-hover:text-brand" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panell>

      <Panell
        titol="Detall per ple"
        subtitol={`${st.plens.length} plens · període = mes al qual correspon · grup dominant = grup amb més temps de paraula al ple (sense no identificat) · obre la fila per veure la descripció`}
        csv={{
          nom: "estadistiques-plens.csv",
          capcalera: ["Període", "Data de celebració", "Ple", "Descripció", "Durada (s)", "Temps parlat (s)", "Torns", "Parlants", "Regidors amb paraula", "% identificat", "Parlants sense assignar", "Grup dominant", "% grup dominant", "Obre", "Tanca"],
          files: st.plens.map((p) => [
            p.periode ? clauPeriode(p.periode) : "", p.data ?? "", p.ple.titol ?? "", p.ple.descripcio ?? "", p.durada, p.segonsParlats, p.torns, p.parlants, p.regidorsAmbParaula, p.pctIdentificat, p.ple.parlantsSenseAssignar,
            p.grupDominant ? infoGrup(ctx, p.grupDominant.clau).nom : "", p.grupDominant?.pct ?? null, p.primer ? nomRegidor(ctx, p.primer) : "", p.ultim ? nomRegidor(ctx, p.ultim) : "",
          ]),
        }}
      >
        <TaulaOrdenable columnes={columnes} files={st.plens} rowKey={(p) => p.ple.id} ordreInicial={{ key: "periode", dir: "desc" }} ariaLabel="Estadístiques per ple" maxFiles={25} />
      </Panell>
    </div>
  );
}

/** Títol del ple amb la descripció desplegable (no depèn del hover). */
function CelaPle({ p, basePath }: { p: PleStats; basePath: string }) {
  const [obert, setObert] = useState(false);
  const desc = p.ple.descripcio?.trim();
  return (
    <div className="min-w-0 max-w-[280px]">
      <div className="flex items-start gap-4">
        <Link href={hrefMoment(basePath, p.ple.id)} className="text-brand hover:underline truncate block min-w-0" title={desc || undefined}>
          {p.ple.titol || "Ple sense títol"}
        </Link>
        {desc && (
          <button
            type="button"
            onClick={() => setObert((v) => !v)}
            aria-expanded={obert}
            aria-label={obert ? "Amaga la descripció" : "Mostra la descripció"}
            className="shrink-0 mt-[1px] text-text-tertiary hover:text-text-primary"
          >
            <ChevronDown size={13} className={`transition-transform ${obert ? "rotate-180" : ""}`} aria-hidden />
          </button>
        )}
      </div>
      {desc && obert && <p className="mt-2 text-[11px] text-text-secondary whitespace-pre-line leading-relaxed">{desc}</p>}
    </div>
  );
}
