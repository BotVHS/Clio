"use client";

/**
 * Evolució temporal. Tot s'ordena i s'etiqueta pel PERÍODE del ple (mes/any al
 * qual correspon), amb agregació per ple, mes, trimestre o any; mapa de calor
 * mes × any i comparació interanual (mateixos mesos).
 */

import { useMemo, useState } from "react";
import {
  CLAU_NO_ID,
  FILTRE_PER_DEFECTE,
  GRUP_NO_ID,
  MIN_PLENS_COMPARACIO,
  agregarPerTemps,
  anysDisponibles,
  comparativaInteranual,
  evolucioRegidor,
  formatDurada,
  formatHores,
  formatNum,
  formatPct,
  hrefMoment,
  mapaCalorMensual,
  type BlocTemporal,
  type ComparativaInteranual,
  type NivellAgregacio,
} from "@/lib/municipi-plens-stats";
import { MESOS } from "@/lib/municipi-plens";
import { BarresComparades, ColumnesApilades, Linia, Llegenda, MapaCalor, Panell, PuntColor, Segmentat, TaulaOrdenable, type ColumnaTaula } from "./charts";
import { etiquetaPle, etiquetaTrajectoria, infoGrup, llegendaGrups, minuts, nomCurtGrup, segmentsGrups, type SeccioProps } from "./comu";

const NIVELLS: { id: NivellAgregacio; label: string }[] = [
  { id: "ple", label: "Ple" },
  { id: "mes", label: "Mes" },
  { id: "trimestre", label: "Trimestre" },
  { id: "any", label: "Any" },
];

const NOM_NIVELL: Record<NivellAgregacio, string> = { ple: "ple", mes: "mes", trimestre: "trimestre", any: "any" };

export function SeccioEvolucio({ st, dataset, filtre, basePath }: SeccioProps) {
  const ctx = st.ctx;
  const [nivell, setNivell] = useState<NivellAgregacio>("ple");
  const [escala, setEscala] = useState<"abs" | "pct">("abs");
  const agr = useMemo(() => agregarPerTemps(st.plens, nivell), [st.plens, nivell]);
  const blocs = agr.blocs;
  const plens = useMemo(() => blocs.filter((b) => !b.buit), [blocs]);

  const ambParaula = st.regidors.filter((r) => r.torns > 0);
  const [regidorId, setRegidorId] = useState<string>(ambParaula[0]?.regidor.id ?? "");
  const regSel = st.regidors.find((r) => r.regidor.id === regidorId) ?? ambParaula[0];
  const evol = useMemo(() => (regSel ? evolucioRegidor(blocs, regSel.regidor.id) : []), [blocs, regSel]);
  const [metricaReg, setMetricaReg] = useState<"segons" | "torns" | "pct" | "perPle">("segons");

  const href = (b: BlocTemporal) => (nivell === "ple" ? hrefMoment(basePath, b.key) : undefined);
  const sub = (b: BlocTemporal) => (nivell === "ple" && b.plens[0] ? etiquetaPle(b.plens[0]) : `${b.detall} · ${b.plens.length} ${b.plens.length === 1 ? "ple" : "plens"}`);
  const unitat = NOM_NIVELL[nivell];
  const notaSensePeriode =
    nivell !== "ple" && agr.sensePeriode > 0 ? `${agr.sensePeriode} plens sense període no surten en l'agregació per ${unitat}.` : undefined;

  const selectorNivell = <Segmentat opcions={NIVELLS} valor={nivell} onChange={setNivell} ariaLabel="Agrega per" />;

  if (st.plens.length < 2) {
    return (
      <div className="space-y-16">
        <p className="text-[13px] text-text-secondary bg-surface border border-border rounded-card p-16">Cal com a mínim 2 plens al filtre per veure l&apos;evolució temporal.</p>
        <Interanual st={st} dataset={dataset} filtre={filtre} />
      </div>
    );
  }

  const fmtReg =
    metricaReg === "torns" ? (v: number) => formatNum(v) : metricaReg === "pct" ? (v: number) => formatPct(v) : formatDurada;

  return (
    <div className="space-y-16">
      <div className="flex flex-wrap items-center gap-8 text-[12px] text-text-secondary">
        <span className="font-semibold uppercase tracking-[0.6px] text-[11px]">Agrega per</span>
        {selectorNivell}
        <span className="text-[11px] text-text-tertiary">Etiquetes pel període al qual correspon cada ple, no per la data de celebració.</span>
      </div>

      <Panell
        titol="Ha canviat el pes de cada grup amb el temps?"
        subtitol={`Temps de paraula per grup i per ${unitat}, en ordre cronològic · ${st.plens.length} plens${nivell !== "ple" ? ` en ${plens.length} ${unitat === "mes" ? "mesos" : unitat === "trimestre" ? "trimestres" : "anys"} amb ple` : ""}`}
        nota={[
          "Grup = el del regidor el dia de cada ple (els canvis de grup i els no adscrits es reflecteixen al moment).",
          nivell !== "ple" ? "Els marcadors buits són períodes sense cap ple." : "",
          notaSensePeriode ?? "",
        ]
          .filter(Boolean)
          .join(" ")}
        accions={<Segmentat opcions={[{ id: "abs", label: "Minuts" }, { id: "pct", label: "%" }]} valor={escala} onChange={setEscala} ariaLabel="Escala" />}
        taula={<TaulaBlocsGrups blocs={plens} st={st} />}
      >
        <ColumnesApilades
          ariaLabel={`Evolució del temps per grup, per ${unitat}`}
          normalitzar={escala === "pct"}
          format={formatDurada}
          alcada={200}
          columnes={blocs.map((b) => ({
            key: b.key,
            label: b.label,
            sublabel: sub(b),
            href: href(b),
            segments: segmentsGrups(ctx, b.perGrup),
            buit: b.buit,
            motiuBuit: "Cap ple amb aquest període",
          }))}
        />
        <Llegenda className="mt-10" items={llegendaGrups(st)} />
      </Panell>

      <div className="grid md:grid-cols-2 gap-16">
        <Panell
          titol="Els plens són més llargs o més curts?"
          subtitol={nivell === "ple" ? `Durada de cada ple · mitjana ${formatDurada(st.kpis.mitjanaDuradaPle)}` : `Durada mitjana per ple, per ${unitat} · mitjana global ${formatDurada(st.kpis.mitjanaDuradaPle)}`}
        >
          <ColumnesApilades
            ariaLabel="Durada dels plens"
            format={formatDurada}
            alcada={140}
            columnes={blocs.map((b) => ({
              key: b.key,
              label: b.label,
              sublabel: sub(b),
              href: href(b),
              segments: [{ key: "d", label: "Durada", value: b.plens.length ? b.durada / b.plens.length : 0, color: "#0f4c81" }],
              buit: b.buit,
              motiuBuit: "Cap ple amb aquest període",
            }))}
          />
        </Panell>
        <Panell titol="Quants torns té cada ple?" subtitol={`Torns considerats per ple${nivell !== "ple" ? `, mitjana per ${unitat}` : ""} (més torns = debat més fragmentat)`}>
          <Linia
            ariaLabel="Torns per ple"
            format={(v) => formatNum(v, nivell === "ple" ? 0 : 1)}
            punts={plens.map((b) => ({ key: b.key, label: b.label, value: b.tornsConsiderats / b.plens.length }))}
          />
        </Panell>
        <Panell titol="Millora la identificació dels parlants?" subtitol={`% del temps de paraula atribuït a un regidor, per ${unitat}`}>
          <Linia
            ariaLabel="Percentatge identificat"
            format={(v) => formatPct(v)}
            color="#15803d"
            punts={plens.map((b) => ({ key: b.key, label: b.label, value: b.pctIdentificat }))}
          />
        </Panell>
        <Panell titol="Quants regidors parlen?" subtitol={`Regidors diferents amb almenys un torn identificat, per ${unitat}`}>
          <Linia
            ariaLabel="Regidors amb paraula"
            format={(v) => formatNum(v)}
            color="#7c3aed"
            punts={plens.map((b) => ({ key: b.key, label: b.label, value: b.regidorsAmbParaula }))}
          />
        </Panell>
      </div>

      <MapaMensual st={st} />

      <Interanual st={st} dataset={dataset} filtre={filtre} />

      <Panell
        titol={regSel ? `Evolució de ${regSel.regidor.nom}` : "Evolució d'un regidor"}
        subtitol={
          regSel
            ? `${etiquetaTrajectoria(ctx, regSel.trajectoria.length ? regSel.trajectoria : [regSel.clauGrup])} · ha parlat en ${regSel.plensAmbParaulaMandat} de ${regSel.plensMandat} plens del seu mandat · total ${formatDurada(regSel.segons)}`
            : "Tria un regidor"
        }
        nota="Els marcadors buits són períodes en què no tenia l'acta (o sense ple): no són un zero. «Temps per ple» divideix pels plens del seu mandat."
        accions={
          <Segmentat
            opcions={[
              { id: "segons", label: "Temps" },
              { id: "perPle", label: "Temps/ple" },
              { id: "torns", label: "Torns" },
              { id: "pct", label: "% del temps" },
            ]}
            valor={metricaReg}
            onChange={setMetricaReg}
            ariaLabel="Mètrica"
          />
        }
      >
        {ambParaula.length === 0 ? (
          <p className="text-[12px] text-text-tertiary py-12">Encara no hi ha regidors amb torns identificats.</p>
        ) : (
          <>
            <label className="flex items-center gap-8 text-[12px] text-text-secondary mb-12">
              Regidor/a
              <select
                value={regSel?.regidor.id ?? ""}
                onChange={(e) => setRegidorId(e.target.value)}
                className="h-[30px] rounded-small border border-border bg-surface px-8 text-[12px] text-text-primary max-w-[280px]"
              >
                {ambParaula.map((r) => (
                  <option key={r.regidor.id} value={r.regidor.id}>
                    {r.regidor.nom} ({etiquetaTrajectoria(ctx, r.trajectoria.length ? r.trajectoria : [r.clauGrup])})
                  </option>
                ))}
              </select>
            </label>
            <ColumnesApilades
              ariaLabel={`Evolució de ${regSel?.regidor.nom ?? ""}`}
              format={fmtReg}
              alcada={150}
              columnes={evol.map((e, i) => {
                const b = blocs[i];
                const v = metricaReg === "segons" ? e.segons : metricaReg === "torns" ? e.torns : metricaReg === "pct" ? e.pct : e.segonsPerPle;
                // Color del grup del regidor en aquell bloc (el del darrer ple del bloc dins del mandat)
                const clau = [...b.plens].reverse().map((p) => p.mandat[regSel!.regidor.id]).find(Boolean) ?? regSel!.clauGrup;
                return {
                  key: e.key,
                  label: e.label,
                  sublabel: `${sub(b)}${e.plensMandat ? ` · ${nomCurtGrup(ctx, clau)}` : ""}`,
                  href: href(b),
                  segments: [{ key: "v", label: regSel?.regidor.nom ?? "", value: v, color: infoGrup(ctx, clau).color }],
                  buit: b.buit || (e.plensMandat === 0 && e.torns === 0),
                  motiuBuit: b.buit ? "Cap ple amb aquest període" : "No tenia l'acta en aquest període",
                };
              })}
            />
          </>
        )}
      </Panell>
    </div>
  );
}

function TaulaBlocsGrups({ blocs, st }: { blocs: BlocTemporal[]; st: SeccioProps["st"] }) {
  const grups = st.grups.filter((g) => g.segons > 0);
  const ambNoId = st.noIdentificat.segons > 0;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[11px]">
        <thead>
          <tr className="border-b border-border">
            <th scope="col" className="text-left py-4 pr-8 font-semibold text-text-secondary">Període</th>
            <th scope="col" className="text-right py-4 px-4 font-semibold text-text-secondary">Plens</th>
            {grups.map((g) => (
              <th key={g.info.clau} scope="col" className="text-right py-4 px-4 font-semibold text-text-secondary whitespace-nowrap">{g.info.sigles || g.info.nom}</th>
            ))}
            {ambNoId && <th scope="col" className="text-right py-4 px-4 font-semibold text-text-secondary">{GRUP_NO_ID.nom}</th>}
          </tr>
        </thead>
        <tbody>
          {blocs.map((b) => (
            <tr key={b.key} className="border-b border-border/70">
              <th scope="row" className="text-left py-4 pr-8 font-normal text-text-primary whitespace-nowrap">{b.label}</th>
              <td className="text-right tabular-nums py-4 px-4">{b.plens.length}</td>
              {grups.map((g) => (
                <td key={g.info.clau} className="text-right tabular-nums py-4 px-4">{minuts(b.perGrup[g.info.clau] ?? 0)}</td>
              ))}
              {ambNoId && <td className="text-right tabular-nums py-4 px-4 text-text-tertiary">{minuts(b.perGrup[CLAU_NO_ID] ?? 0)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Mapa de calor mes × any ─────────────────────────────────────────────────

function MapaMensual({ st }: Pick<SeccioProps, "st">) {
  const [metrica, setMetrica] = useState<"plens" | "hores" | "paraula">("plens");
  const m = useMemo(() => mapaCalorMensual(st.plens), [st.plens]);
  if (m.anys.length === 0) return null;
  const valors = m.celes.map((fila) => fila.map((c) => (metrica === "plens" ? c.plens : metrica === "hores" ? c.segonsPle : c.segonsConsiderats)));
  const fmt = (v: number) => (metrica === "plens" ? formatNum(v) : metrica === "hores" ? `${formatHores(v)}h` : minuts(v));
  const anysDesc = [...m.anys].reverse();
  const valorsDesc = [...valors].reverse();
  return (
    <Panell
      titol="Quins mesos hi ha ple, i quant duren?"
      subtitol={`Mes al qual correspon cada ple × any · ${st.plens.length - m.sensePeriode} plens amb període${m.sensePeriode ? ` (${m.sensePeriode} sense període, fora del mapa)` : ""}`}
      nota="El punt (·) vol dir cap ple amb aquell període. Un ple d'agost celebrat al juliol surt a l'agost."
      accions={
        <Segmentat
          opcions={[
            { id: "plens", label: "Plens" },
            { id: "hores", label: "Hores de ple" },
            { id: "paraula", label: "Temps de paraula" },
          ]}
          valor={metrica}
          onChange={setMetrica}
          ariaLabel="Valor del mapa"
        />
      }
    >
      <MapaCalor
        ariaLabel={`Mapa de calor per mes i any: ${metrica === "plens" ? "nombre de plens" : metrica === "hores" ? "hores de ple" : "temps de paraula considerat"}`}
        files={anysDesc.map((a) => ({ key: String(a), label: String(a) }))}
        columnes={MESOS.map((nom, i) => ({ key: String(i + 1), label: `${nom.slice(0, 3)}.` }))}
        valors={valorsDesc}
        format={(v) => fmt(v)}
      />
    </Panell>
  );
}

// ─── Comparació interanual ───────────────────────────────────────────────────

type FilaRegInter = ComparativaInteranual["regidors"][number];

function Interanual({ st, dataset, filtre }: Pick<SeccioProps, "st" | "dataset" | "filtre">) {
  const ctx = st.ctx;
  const anys = useMemo(() => anysDisponibles(dataset.plens), [dataset.plens]);
  const perDefecte = anys.find((a) => anys.includes(a - 1)) ?? anys[0];
  const [any, setAny] = useState<number | undefined>(perDefecte);
  const [vista, setVista] = useState<"grups" | "regidors">("grups");
  // Només els filtres de torns afecten la comparació (no el rang de períodes ni la selecció de plens)
  const { grups, incloureAltres, incloureNoIdentificat, llindarIntervencio } = filtre;
  const filtreTorns = useMemo(
    () => ({ ...FILTRE_PER_DEFECTE, grups, incloureAltres, incloureNoIdentificat, llindarIntervencio }),
    [grups, incloureAltres, incloureNoIdentificat, llindarIntervencio]
  );
  const cmp = useMemo(() => (any !== undefined ? comparativaInteranual(dataset, filtreTorns, any, ctx) : null), [dataset, filtreTorns, any, ctx]);
  if (anys.length === 0 || any === undefined) return null;

  const mesos = cmp ? (cmp.mesFi === 1 ? "gener" : `gener–${MESOS[cmp.mesFi - 1]}`) : "";
  const sel = (
    <label className="inline-flex items-center gap-6 text-[11px] text-text-secondary">
      Any
      <select value={any} onChange={(e) => setAny(Number(e.target.value))} className="h-[26px] rounded-small border border-border bg-surface px-6 text-[12px] text-text-primary">
        {anys.map((a) => (
          <option key={a} value={a}>{a}</option>
        ))}
      </select>
    </label>
  );

  const columnesReg: ColumnaTaula<FilaRegInter>[] = [
    {
      key: "nom",
      label: "Regidor/a",
      render: (r) => (
        <span className="inline-flex items-center gap-6 min-w-0">
          <PuntColor color={infoGrup(ctx, r.clauActual ?? r.clauAnterior ?? "").color} />
          <span className="truncate max-w-[180px] font-medium text-text-primary">{r.regidor.nom}</span>
        </span>
      ),
      sortValue: (r) => r.regidor.nom,
    },
    {
      key: "grup",
      label: "Grup",
      render: (r) => (
        <span className="text-text-secondary whitespace-nowrap">
          {r.clauAnterior && r.clauActual && r.clauAnterior !== r.clauActual
            ? `${nomCurtGrup(ctx, r.clauAnterior)} → ${nomCurtGrup(ctx, r.clauActual)}`
            : nomCurtGrup(ctx, r.clauActual ?? r.clauAnterior ?? "")}
        </span>
      ),
    },
    {
      key: "act",
      label: `Temps/ple ${cmp?.any ?? ""}`,
      title: "Temps de paraula dividit pels plens del seu mandat en aquests mesos",
      align: "right",
      render: (r) => (r.actual.plens ? formatDurada(r.actual.segonsPerPle) : <span className="text-text-tertiary">no hi era</span>),
      sortValue: (r) => (r.actual.plens ? r.actual.segonsPerPle : null),
    },
    {
      key: "ant",
      label: `Temps/ple ${cmp?.anyAnterior ?? ""}`,
      align: "right",
      render: (r) => (r.anterior.plens ? formatDurada(r.anterior.segonsPerPle) : <span className="text-text-tertiary">no hi era</span>),
      sortValue: (r) => (r.anterior.plens ? r.anterior.segonsPerPle : null),
    },
    {
      key: "dif",
      label: "Diferència",
      align: "right",
      render: (r) => {
        if (!r.actual.plens || !r.anterior.plens) return <span className="text-text-tertiary">—</span>;
        const d = r.actual.segonsPerPle - r.anterior.segonsPerPle;
        return (
          <span className={`${d > 0 ? "text-emerald-700" : d < 0 ? "text-rose-700" : ""} ${r.mostraPetita ? "opacity-60" : ""}`} title={r.mostraPetita ? `Mostra petita (< ${MIN_PLENS_COMPARACIO} plens en algun dels dos anys)` : undefined}>
            {d > 0 ? "+" : d < 0 ? "−" : ""}
            {formatDurada(Math.abs(d))}
            {r.mostraPetita ? "*" : ""}
          </span>
        );
      },
      sortValue: (r) => (r.actual.plens && r.anterior.plens ? r.actual.segonsPerPle - r.anterior.segonsPerPle : null),
    },
    { key: "plens", label: "Plens", title: "Plens del mandat: actual / anterior", align: "right", render: (r) => `${r.actual.plens} / ${r.anterior.plens}` },
  ];

  return (
    <Panell
      titol={cmp ? `${cmp.any} respecte a ${cmp.anyAnterior}: qui parla més i qui menys?` : "Comparació amb l'any anterior"}
      subtitol={
        cmp
          ? `Mateixos mesos (${mesos}) · ${cmp.plensActual} plens el ${cmp.any} (${formatHores(cmp.segonsPlensActual)} h) vs ${cmp.plensAnterior} el ${cmp.anyAnterior} (${formatHores(cmp.segonsPlensAnterior)} h) · ignora el filtre de període, respecta grups i opcions`
          : "Tria un any amb plens"
      }
      nota={
        vista === "grups"
          ? "Es compara la quota (% del temps de paraula de cada període), que no depèn de quants plens hi hagi hagut cada any."
          : `Temps per ple del seu mandat: compara regidors encara que un any hi hagi hagut més plens. * = menys de ${MIN_PLENS_COMPARACIO} plens en algun dels dos anys.`
      }
      accions={
        <>
          {sel}
          <Segmentat
            opcions={[
              { id: "grups", label: "Grups" },
              { id: "regidors", label: "Regidors" },
            ]}
            valor={vista}
            onChange={setVista}
            ariaLabel="Comparació per"
          />
        </>
      }
      csv={
        cmp
          ? {
              nom: `comparacio-${cmp.any}-${cmp.anyAnterior}.csv`,
              capcalera: ["Tipus", "Nom", `Segons ${cmp.any}`, `% ${cmp.any}`, `Plens ${cmp.any}`, `Segons ${cmp.anyAnterior}`, `% ${cmp.anyAnterior}`, `Plens ${cmp.anyAnterior}`],
              files: [
                ...cmp.grups.map((g) => ["Grup", infoGrup(ctx, g.clau).nom, g.actual.segons, g.actual.pct, g.actual.plens, g.anterior.segons, g.anterior.pct, g.anterior.plens]),
                ...cmp.regidors.map((r) => ["Regidor", r.regidor.nom, r.actual.segons, r.actual.pct, r.actual.plens, r.anterior.segons, r.anterior.pct, r.anterior.plens]),
              ],
            }
          : undefined
      }
    >
      {!cmp ? (
        <p className="text-[12px] text-text-tertiary py-12">Aquest any no té plens amb període.</p>
      ) : cmp.plensAnterior === 0 ? (
        <p className="text-[12px] text-text-tertiary py-12">
          El {cmp.anyAnterior} no té cap ple entre {mesos}: no hi ha amb què comparar. Tria un altre any.
        </p>
      ) : vista === "grups" ? (
        <BarresComparades
          ariaLabel={`Quota del temps de paraula per grup, ${cmp.any} i ${cmp.anyAnterior}`}
          etiquetaA={String(cmp.any)}
          etiquetaB={String(cmp.anyAnterior)}
          files={cmp.grups.map((g) => {
            const info = infoGrup(ctx, g.clau);
            return {
              key: g.clau,
              label: info.nom,
              labelText: info.nom,
              sublabel: `${formatDurada(g.actual.segons)} vs ${formatDurada(g.anterior.segons)}`,
              color: info.color,
              a: g.actual.pct,
              b: g.anterior.pct,
              aText: formatPct(g.actual.pct, 1),
              bText: formatPct(g.anterior.pct, 1),
              dif: `${g.difPp > 0 ? "+" : g.difPp < 0 ? "−" : ""}${formatNum(Math.abs(g.difPp), 1)} pp`,
              difSigne: g.difPp,
            };
          })}
        />
      ) : (
        <TaulaOrdenable columnes={columnesReg} files={cmp.regidors} rowKey={(r) => r.regidor.id} ordreInicial={{ key: "act", dir: "desc" }} ariaLabel="Comparació interanual per regidor" maxFiles={15} />
      )}
    </Panell>
  );
}
