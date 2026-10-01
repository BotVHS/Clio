"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { REGIDOR_ROL_LABEL } from "@/lib/municipi-grups";
import { formatDurada, formatNum, formatPct, hrefMoment, type RegidorStats } from "@/lib/municipi-plens-stats";
import { formatTemps } from "@/lib/municipi-plens";
import { formatData } from "../ui";
import { BarresH, Panell, PuntColor, Segmentat, TaulaOrdenable, type ColumnaTaula, type ItemBarra } from "./charts";
import { etiquetaTrajectoria, infoGrup, nomCurtGrup, nomRegidor, type SeccioProps } from "./comu";
import { PanellCanvisConsistori } from "./SeccioConsistori";
import { formatPeriode } from "@/lib/municipi-plens";

const traj = (st: SeccioProps["st"], r: RegidorStats) => etiquetaTrajectoria(st.ctx, r.trajectoria.length ? r.trajectoria : [r.clauGrup]);

/** "des del 3 de febr. 2024", "fins al 31 de març 2026", "" */
function textMandat(r: RegidorStats): string {
  const { dataAlta, dataBaixa } = r.regidor;
  if (dataAlta && dataBaixa) return `${formatData(dataAlta)} – ${formatData(dataBaixa)}`;
  if (dataBaixa) return `fins al ${formatData(dataBaixa)}`;
  if (dataAlta) return `des del ${formatData(dataAlta)}`;
  return "";
}

type Metrica = "temps" | "torns" | "intervencions" | "paraules" | "ritme" | "assistencia" | "mitjana";

const METRIQUES: { id: Metrica; label: string; sub: string; valor: (r: RegidorStats) => number | null; fmt: (v: number) => string }[] = [
  { id: "temps", label: "Temps", sub: "Temps total de paraula", valor: (r) => r.segons, fmt: formatDurada },
  { id: "torns", label: "Torns", sub: "Nombre de torns (blocs continus de paraula)", valor: (r) => r.torns, fmt: (v) => formatNum(v) },
  { id: "intervencions", label: "Intervencions", sub: "Torns llargs (≥ llindar d'intervenció)", valor: (r) => r.intervencions, fmt: (v) => formatNum(v) },
  { id: "paraules", label: "Paraules", sub: "Paraules transcrites", valor: (r) => r.paraules, fmt: (v) => formatNum(v) },
  { id: "ritme", label: "Ritme", sub: "Paraules per minut (només amb ≥ 1 min de mostra)", valor: (r) => r.ritme, fmt: (v) => `${formatNum(v)} p/min` },
  { id: "assistencia", label: "Assistència activa", sub: "% dels plens seleccionats del seu mandat en què ha parlat almenys un cop", valor: (r) => (r.plensMandat ? r.assistenciaActiva : null), fmt: (v) => formatPct(v) },
  { id: "mitjana", label: "Torn mitjà", sub: "Durada mitjana del torn (≥ 5 torns)", valor: (r) => (r.mostraPetita ? null : r.mitjanaTorn), fmt: formatDurada },
];

export function SeccioRegidors({ st, basePath }: SeccioProps) {
  const ctx = st.ctx;
  const [metrica, setMetrica] = useState<Metrica>("temps");
  const m = METRIQUES.find((x) => x.id === metrica)!;
  const llindar = st.filtre.llindarIntervencio;

  const ranking: ItemBarra[] = useMemo(
    () =>
      st.regidors
        .map((r) => ({ r, v: m.valor(r) }))
        .filter((x): x is { r: RegidorStats; v: number } => x.v !== null && x.v > 0)
        .sort((a, b) => b.v - a.v)
        .map(({ r, v }) => ({
          key: r.regidor.id,
          label: r.regidor.nom,
          labelText: r.regidor.nom,
          sublabel: `${traj(st, r)} · ${REGIDOR_ROL_LABEL[r.regidor.rol]}${metrica === "assistencia" ? ` · ${r.plensAmbParaulaMandat}/${r.plensMandat} plens` : ""}`,
          value: v,
          valorText: m.fmt(v),
          color: infoGrup(ctx, r.clauGrup).color,
        })),
    [st, m, ctx, metrica]
  );
  const exclosos = st.regidors.length - ranking.length;
  const maiParlen = st.regidors.filter((r) => r.torns === 0);

  const columnes: ColumnaTaula<RegidorStats>[] = [
    {
      key: "nom",
      label: "Regidor/a",
      render: (r) => (
        <span className="inline-flex items-center gap-6 min-w-0">
          <PuntColor color={infoGrup(ctx, r.clauGrup).color} />
          <span className="truncate max-w-[180px] text-text-primary font-medium">{r.regidor.nom}</span>
          {r.regidor.dataBaixa ? (
            <span className="text-[9px] text-text-tertiary" title={r.regidor.motiuBaixa ?? undefined}>(baixa)</span>
          ) : !r.regidor.actiu ? (
            <span className="text-[9px] text-text-tertiary">(inactiu)</span>
          ) : null}
        </span>
      ),
      sortValue: (r) => r.regidor.nom,
    },
    {
      key: "grup",
      label: "Grup",
      title: "Grups pels quals ha parlat o ha estat als plens triats, en ordre cronològic",
      render: (r) => (
        <span className="block min-w-0">
          <span className="block text-text-secondary whitespace-nowrap">{traj(st, r)}</span>
          {r.perGrup.length > 1 && (
            <span className="block text-[10px] text-text-tertiary whitespace-nowrap">
              {r.perGrup.map((g) => `${nomCurtGrup(ctx, g.clau)} ${formatDurada(g.segons)}`).join(" · ")}
            </span>
          )}
        </span>
      ),
      sortValue: (r) => traj(st, r),
    },
    { key: "temps", label: "Temps", align: "right", render: (r) => formatDurada(r.segons), sortValue: (r) => r.segons },
    { key: "pct", label: "% temps", align: "right", render: (r) => formatPct(r.pctTemps, 1), sortValue: (r) => r.pctTemps },
    { key: "torns", label: "Torns", align: "right", render: (r) => formatNum(r.torns), sortValue: (r) => r.torns },
    { key: "interv", label: "Interv.", title: `Torns ≥ ${llindar} s`, align: "right", render: (r) => formatNum(r.intervencions), sortValue: (r) => r.intervencions },
    { key: "paraules", label: "Paraules", align: "right", render: (r) => formatNum(r.paraules), sortValue: (r) => r.paraules },
    { key: "ritme", label: "P/min", title: "Paraules per minut", align: "right", render: (r) => (r.ritme !== null ? formatNum(r.ritme) : <span className="text-text-tertiary">—</span>), sortValue: (r) => r.ritme },
    {
      key: "mitja",
      label: "Torn mitjà",
      align: "right",
      render: (r) => (r.torns ? <span className={r.mostraPetita ? "text-text-tertiary" : ""} title={r.mostraPetita ? "Mostra petita (< 5 torns)" : undefined}>{formatDurada(r.mitjanaTorn)}{r.mostraPetita ? "*" : ""}</span> : "—"),
      sortValue: (r) => (r.torns ? r.mitjanaTorn : null),
    },
    {
      key: "max",
      label: "Torn màx.",
      align: "right",
      render: (r) =>
        r.maxTornPle ? (
          <Link href={hrefMoment(basePath, r.maxTornPle, r.maxTornInici)} className="text-brand hover:underline" title="Obre el ple en aquest moment">
            {formatDurada(r.maxTorn)}
          </Link>
        ) : (
          "—"
        ),
      sortValue: (r) => r.maxTorn,
    },
    {
      key: "plens",
      label: "Plens",
      title: "Plens del seu mandat en què ha parlat / plens seleccionats del seu mandat",
      align: "right",
      render: (r) => (
        <span title={[textMandat(r), r.mandatDesconegut ? "Inactiu sense data de baixa: es compten tots els plens del filtre" : ""].filter(Boolean).join(" · ") || undefined}>
          {r.plensAmbParaulaMandat}/{r.plensMandat}
          {r.mandatDesconegut ? "†" : ""} <span className="text-text-tertiary">({r.plensMandat ? formatPct(r.assistenciaActiva) : "—"})</span>
        </span>
      ),
      sortValue: (r) => (r.plensMandat ? r.assistenciaActiva : null),
    },
    { key: "perple", label: "Temps/ple", title: "Temps / plens del seu mandat", align: "right", render: (r) => (r.plensMandat ? formatDurada(r.segonsPerPle) : "—"), sortValue: (r) => r.segonsPerPle },
  ];

  const csv = {
    nom: "estadistiques-regidors.csv",
    capcalera: ["Regidor", "Grup (darrer)", "Trajectòria", "Temps per grup", "Rol", "Alta", "Baixa", "Temps (s)", "% temps", "Torns", `Intervencions (>=${llindar}s)`, "Interjeccions", "Paraules", "Paraules/min", "Torn mitjà (s)", "Torn mediana (s)", "Torn màxim (s)", "Plens del mandat", "Plens del mandat amb paraula", "% assistència activa", "Temps per ple del mandat (s)", "Primer a parlar", "Últim a parlar"],
    files: st.regidors.map((r) => [
      r.regidor.nom, infoGrup(ctx, r.clauGrup).nom, r.trajectoria.map((c) => infoGrup(ctx, c).nom).join(" > "),
      r.perGrup.map((g) => `${infoGrup(ctx, g.clau).nom}: ${Math.round(g.segons)} s`).join(" | "),
      REGIDOR_ROL_LABEL[r.regidor.rol], r.regidor.dataAlta?.slice(0, 10) ?? "", r.regidor.dataBaixa?.slice(0, 10) ?? "",
      r.segons, r.pctTemps, r.torns, r.intervencions, r.interjeccions, r.paraules, r.ritme, r.mitjanaTorn, r.medianaTorn, r.maxTorn,
      r.plensMandat, r.plensAmbParaulaMandat, r.plensMandat ? r.assistenciaActiva : null, r.plensMandat ? r.segonsPerPle : null, r.vegadesPrimer, r.vegadesUltim,
    ]),
  };

  const top = st.topTorns.filter((t) => t.regidorId);

  return (
    <div className="space-y-16">
      <Panell
        titol={`Rànquing de regidors per ${m.label.toLowerCase()}`}
        subtitol={`${m.sub} · ${st.kpis.plens} plens${exclosos > 0 ? ` · ${exclosos} regidors sense valor (no han parlat o mostra insuficient)` : ""}`}
        accions={null}
      >
        <div className="mb-12 overflow-x-auto hide-scrollbar">
          <Segmentat opcions={METRIQUES.map((x) => ({ id: x.id, label: x.label }))} valor={metrica} onChange={setMetrica} ariaLabel="Mètrica del rànquing" />
        </div>
        <div className="max-h-[520px] overflow-y-auto pr-4">
          <BarresH items={ranking} ariaLabel={`Rànquing per ${m.label}`} max={metrica === "assistencia" ? 100 : undefined} amplada={170} />
        </div>
      </Panell>

      <PanellCanvisConsistori st={st} />

      {maiParlen.length > 0 && (
        <Panell
          titol={`${maiParlen.length} regidors no han parlat en cap ple seleccionat`}
          subtitol="Regidors amb l'acta en algun ple filtrat i sense cap torn atribuït (pot ser que tinguin torns sense identificar)"
        >
          <ul className="flex flex-wrap gap-6">
            {maiParlen.map((r) => (
              <li key={r.regidor.id} className="inline-flex items-center gap-5 h-[26px] px-8 rounded-pill border border-border bg-background text-[11px] text-text-primary">
                <PuntColor color={infoGrup(ctx, r.clauGrup).color} />
                {r.regidor.nom}
                <span className="text-text-tertiary">
                  {traj(st, r)} · {r.plensMandat} {r.plensMandat === 1 ? "ple" : "plens"}
                </span>
              </li>
            ))}
          </ul>
        </Panell>
      )}

      <Panell
        titol="Totes les mètriques per regidor"
        subtitol={`Fes clic als encapçalaments per ordenar · intervenció = torn ≥ ${llindar} s · * mostra petita (< 5 torns) · Plens = plens del seu mandat en què parla / plens del seu mandat · † mandat sense data de baixa`}
        csv={csv}
      >
        <TaulaOrdenable columnes={columnes} files={st.regidors} rowKey={(r) => r.regidor.id} ordreInicial={{ key: "temps", dir: "desc" }} ariaLabel="Mètriques per regidor" />
      </Panell>

      <Panell
        titol="Les intervencions més llargues"
        subtitol={`Els ${top.length} torns identificats més llargs del període · clica per anar al moment exacte del vídeo`}
        csv={{
          nom: "intervencions-mes-llargues.csv",
          capcalera: ["Regidor", "Grup (aquell dia)", "Ple", "Període", "Data de celebració", "Inici (s)", "Durada (s)", "Paraules"],
          files: top.map((t) => [nomRegidor(ctx, t.regidorId), infoGrup(ctx, t.clauGrup).nom, t.pleTitol ?? "", formatPeriode(t.periode), t.data ?? "", t.inici, t.durada, t.paraules]),
        }}
      >
        <ol className="divide-y divide-border">
          {top.slice(0, 15).map((t, i) => (
            <li key={`${t.pleId}-${t.inici}`}>
              <Link href={hrefMoment(basePath, t.pleId, t.inici)} className="flex items-center gap-10 py-8 hover:bg-slate-50 -mx-8 px-8 rounded-small group">
                <span className="w-[20px] text-[11px] tabular-nums text-text-tertiary text-right">{i + 1}</span>
                <PuntColor color={infoGrup(ctx, t.clauGrup).color} size={10} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[12px] font-medium text-text-primary truncate">{nomRegidor(ctx, t.regidorId)} <span className="font-normal text-text-tertiary">· {nomCurtGrup(ctx, t.clauGrup)}</span></span>
                  <span className="block text-[10px] text-text-tertiary truncate">
                    {formatPeriode(t.periode)} · {t.pleTitol ?? "Ple"} · a {formatTemps(t.inici)} · {formatNum(t.paraules)} paraules
                  </span>
                </span>
                <span className="text-[12px] font-semibold tabular-nums text-text-primary">{formatDurada(t.durada)}</span>
                <ExternalLink size={12} className="text-text-tertiary group-hover:text-brand" aria-hidden />
              </Link>
            </li>
          ))}
          {top.length === 0 && <li className="py-8 text-[12px] text-text-tertiary">Encara no hi ha torns identificats.</li>}
        </ol>
      </Panell>
    </div>
  );
}
