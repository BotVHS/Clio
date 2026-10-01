"use client";

import { useState } from "react";
import { CLAU_NO_ID, COLOR_NO_ADSCRIT, formatDurada, formatEscons, formatNum, formatPct, hrefMoment, pct, type GrupStats } from "@/lib/municipi-plens-stats";
import { BarresH, Barra100, ColumnesApilades, Llegenda, Panell, PuntColor, Segmentat, TaulaOrdenable, type ColumnaTaula } from "./charts";
import { etiquetaPle, etiquetaPleCurta, llegendaGrups, segmentsGrups, type SeccioProps } from "./comu";
import { Mini } from "./SeccioResum";

export function SeccioGrups({ st, basePath }: SeccioProps) {
  const ctx = st.ctx;
  const llindar = st.filtre.llindarIntervencio;
  /** Grups reals + no adscrits: les categories que ocupen escons */
  const reals = st.grups.filter((g) => g.info.ambEscons);
  const totalReals = reals.reduce((a, x) => a + x.segons, 0);
  const sensComposicio = st.qualitat.plensSenseComposicio;
  const [vistaPle, setVistaPle] = useState<"pct" | "abs">("pct");

  const etiqueta = (g: GrupStats) => g.info.sigles || g.info.nom;

  const columnes: ColumnaTaula<GrupStats>[] = [
    {
      key: "nom",
      label: "Grup",
      render: (g) => (
        <span className="inline-flex items-center gap-6">
          <PuntColor color={g.info.color} />
          <span className="font-medium text-text-primary">{g.info.nom}</span>
          {g.info.govern && <span className="text-[9px] font-semibold text-emerald-700">GOV</span>}
        </span>
      ),
      sortValue: (g) => g.info.nom,
    },
    { key: "temps", label: "Temps", align: "right", render: (g) => formatDurada(g.segons), sortValue: (g) => g.segons },
    { key: "pct", label: "% temps", align: "right", render: (g) => formatPct(g.pctTemps, 1), sortValue: (g) => g.pctTemps },
    {
      key: "escons",
      label: "Escons",
      title: "Escons mitjans als plens triats (composició del dia de cada ple) i % ponderat per durada",
      align: "right",
      render: (g) => (g.info.ambEscons ? `${formatEscons(g.escons)} (${formatPct(g.pctEscons ?? 0)})` : "—"),
      sortValue: (g) => g.escons,
    },
    {
      key: "repr",
      label: "Dif. pp",
      title: "% temps entre grups − % escons",
      align: "right",
      render: (g) =>
        g.representacio === null ? "—" : (
          <span className={g.representacio > 0 ? "text-emerald-700" : g.representacio < 0 ? "text-rose-700" : ""}>
            {g.representacio > 0 ? "+" : ""}
            {formatNum(g.representacio, 1)}
          </span>
        ),
      sortValue: (g) => g.representacio,
    },
    { key: "torns", label: "Torns", align: "right", render: (g) => formatNum(g.torns), sortValue: (g) => g.torns },
    { key: "interv", label: "Interv.", title: `Torns ≥ ${llindar} s`, align: "right", render: (g) => formatNum(g.intervencions), sortValue: (g) => g.intervencions },
    { key: "paraules", label: "Paraules", align: "right", render: (g) => formatNum(g.paraules), sortValue: (g) => g.paraules },
    { key: "mitja", label: "Torn mitjà", align: "right", render: (g) => (g.torns ? formatDurada(g.mitjanaTorn) : "—"), sortValue: (g) => g.mitjanaTorn },
    { key: "esco", label: "Temps/escó", title: "Temps del grup / escons mitjans", align: "right", render: (g) => (g.segonsPerEsco !== null ? formatDurada(g.segonsPerEsco) : "—"), sortValue: (g) => g.segonsPerEsco },
    {
      key: "amb",
      label: "Han parlat",
      title: "Regidors que hi han parlat / regidors que n'han format part en algun ple triat",
      align: "right",
      render: (g) => `${g.regidorsAmbParaula}/${g.membres}`,
      sortValue: (g) => (g.membres ? g.regidorsAmbParaula / g.membres : null),
    },
  ];

  const maxRep = Math.max(1, ...reals.map((g) => Math.abs(g.representacio ?? 0)));
  const go = st.governOposicio;
  const p = st.presidencia;

  return (
    <div className="space-y-16">
      <Panell
        titol="Quin grup ocupa més temps de paraula?"
        subtitol={`Temps total per grup (el del regidor el dia de cada ple) · la marca vertical indica el que li tocaria pel seu % d'escons · ${formatDurada(st.kpis.segonsConsiderats)} considerats`}
        nota="Els regidors que canvien de grup compten per al grup de cada moment; «No adscrits» agrupa qui ha deixat el seu grup però conserva l'acta."
        csv={{
          nom: "estadistiques-grups.csv",
          capcalera: ["Grup", "Govern", "Temps (s)", "% temps", "% temps entre grups", "Escons mitjans", "% escons (ponderat per durada)", "Diferència (pp)", "Torns", "Intervencions", "Interjeccions", "Paraules", "Torn mitjà (s)", "Membres al període", "Temps per escó (s)", "Regidors que han parlat"],
          files: st.grups.map((g) => [g.info.nom, g.info.govern === null ? "" : g.info.govern ? "Sí" : "No", g.segons, g.pctTemps, g.pctTempsGrups, g.escons, g.pctEscons, g.representacio, g.torns, g.intervencions, g.interjeccions, g.paraules, g.mitjanaTorn, g.membres, g.segonsPerEsco, g.regidorsAmbParaula]),
        }}
        taula={<TaulaOrdenable columnes={columnes} files={st.grups} rowKey={(g) => g.info.clau} ordreInicial={{ key: "temps", dir: "desc" }} ariaLabel="Mètriques per grup" />}
      >
        <BarresH
          ariaLabel="Temps de paraula per grup"
          items={[...st.grups]
            .sort((a, b) => b.segons - a.segons)
            .map((g) => ({
              key: g.info.clau,
              label: g.info.nom,
              labelText: g.info.nom,
              sublabel: `${formatPct(g.pctTemps, 1)} · ${formatNum(g.torns)} torns${g.info.ambEscons ? ` · ${formatEscons(g.escons)} escons` : ""}`,
              value: g.segons,
              valorText: formatDurada(g.segons),
              color: g.info.color,
              referencia: g.info.ambEscons && g.pctEscons !== null ? (g.pctEscons / 100) * totalReals : undefined,
            }))}
        />
      </Panell>

      <div className="grid md:grid-cols-2 gap-16">
        <Panell
          titol="Sobre o infrarepresentats respecte als escons?"
          subtitol="Punts percentuals: % de temps entre grups (i no adscrits) − % d'escons. Escons = composició del consistori el dia de cada ple, ponderada per la durada del ple."
          nota={`Una diferència positiva vol dir que el grup parla més del que li correspondria pel seu pes al ple.${sensComposicio ? ` ${sensComposicio} plens sense cap escó conegut no compten per als escons.` : ""}`}
        >
          {reals.length === 0 || reals.every((g) => g.representacio === null) ? (
            <p className="text-[12px] text-text-tertiary py-12">Cal definir regidors amb grup per poder comparar.</p>
          ) : (
            <ul className="space-y-8" aria-label="Diferència entre temps i escons per grup">
              {reals.map((g) => {
                const v = g.representacio ?? 0;
                const w = (Math.abs(v) / maxRep) * 50;
                return (
                  <li key={g.info.clau} className="grid grid-cols-[72px_1fr_56px] items-center gap-8" role="img" aria-label={`${g.info.nom}: ${v > 0 ? "+" : ""}${formatNum(v, 1)} punts`}>
                    <span className="text-[12px] font-medium text-text-primary truncate">{etiqueta(g)}</span>
                    <div className="relative h-[14px] bg-slate-100/70 rounded-[4px]">
                      <div className="absolute inset-y-[-3px] left-1/2 w-[1px] bg-slate-400" aria-hidden />
                      <div
                        className="absolute inset-y-0"
                        style={{
                          backgroundColor: g.info.color,
                          width: `${w}%`,
                          left: v >= 0 ? "50%" : `${50 - w}%`,
                          borderRadius: v >= 0 ? "0 4px 4px 0" : "4px 0 0 4px",
                        }}
                      />
                    </div>
                    <span className="text-[11px] tabular-nums text-text-secondary text-right">
                      {v > 0 ? "+" : ""}
                      {formatNum(v, 1)} pp
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Panell>

        <Panell titol="Qui parla més per cada escó?" subtitol="Temps del grup dividit pels seus escons mitjans al període (normalitza la mida dels grups, també si ha canviat)">
          <BarresH
            ariaLabel="Temps per escó de cada grup"
            items={st.grups
              .filter((g) => g.segonsPerEsco !== null)
              .sort((a, b) => (b.segonsPerEsco ?? 0) - (a.segonsPerEsco ?? 0))
              .map((g) => ({
                key: g.info.clau,
                label: etiqueta(g),
                labelText: g.info.nom,
                sublabel: `${formatEscons(g.escons)} escons · ${g.membres} regidors al període`,
                value: g.segonsPerEsco ?? 0,
                valorText: formatDurada(g.segonsPerEsco ?? 0),
                color: g.info.color,
              }))}
            amplada={100}
          />
        </Panell>
      </div>

      <Panell
        titol="Intervencions o interjeccions?"
        subtitol={`Composició dels torns de cada grup · intervenció = torn ≥ ${llindar} s`}
        nota="Un grup amb moltes interjeccions intervé sovint però breument (rèpliques, moderació)."
      >
        <ul className="space-y-10">
          {st.grups.filter((g) => g.torns > 0).map((g) => (
            <li key={g.info.clau} className="grid grid-cols-1 sm:grid-cols-[120px_1fr_120px] gap-x-10 gap-y-2 items-center">
              <span className="inline-flex items-center gap-6 text-[12px] font-medium text-text-primary"><PuntColor color={g.info.color} />{etiqueta(g)}</span>
              <Barra100
                height={16}
                etiquetes={false}
                ariaLabel={`${g.info.nom}: intervencions i interjeccions`}
                format={(pc, v) => `${formatNum(v)} (${Math.round(pc)} %)`}
                segments={[
                  { key: "i", label: "Intervencions", value: g.intervencions, color: g.info.color },
                  { key: "j", label: "Interjeccions", value: g.interjeccions, color: g.info.color, ratllat: true },
                ]}
              />
              <span className="text-[11px] tabular-nums text-text-secondary sm:text-right">{formatNum(g.intervencions)} interv. · {formatNum(g.interjeccions)} curts</span>
            </li>
          ))}
        </ul>
        <Llegenda className="mt-10" items={[{ key: "i", label: "Intervencions (massís)", color: "#64748b" }, { key: "j", label: "Interjeccions (ratllat)", color: "#64748b", ratllat: true }]} />
      </Panell>

      <div className="grid md:grid-cols-2 gap-16">
        <Panell
          titol="Govern vs oposició"
          subtitol={`Temps, torns i escons mitjans de cada bloc (sense no identificats ni altres)${go.noAdscrits.segons + go.noAdscrits.escons > 0 ? " · els no adscrits van a part" : ""}`}
        >
          {go.govern.escons + go.oposicio.escons + go.govern.segons + go.oposicio.segons === 0 ? (
            <p className="text-[12px] text-text-tertiary py-12">Marca quins grups són de govern a la pestanya de grups municipals.</p>
          ) : (
            <div className="space-y-10">
              {(
                [
                  ["Temps", go.govern.segons, go.oposicio.segons, go.noAdscrits.segons, formatDurada],
                  ["Torns", go.govern.torns, go.oposicio.torns, go.noAdscrits.torns, (v: number) => formatNum(v)],
                  ["Intervencions", go.govern.intervencions, go.oposicio.intervencions, go.noAdscrits.intervencions, (v: number) => formatNum(v)],
                  ["Escons", go.govern.escons, go.oposicio.escons, go.noAdscrits.escons, formatEscons],
                ] as const
              ).map(([label, a, b, c, fmt]) => (
                <div key={label}>
                  <div className="flex flex-wrap justify-between gap-x-8 text-[11px] mb-3">
                    <span className="text-text-secondary">{label}</span>
                    <span className="tabular-nums text-text-secondary">
                      Govern {fmt(a)} ({formatPct(pct(a, a + b + c))}) · Oposició {fmt(b)}
                      {c > 0 ? ` · No adscrits ${fmt(c)}` : ""}
                    </span>
                  </div>
                  <Barra100
                    height={14}
                    ariaLabel={`${label}: govern, oposició i no adscrits`}
                    segments={[
                      { key: "g", label: "Govern", value: a, color: "#15803d" },
                      { key: "o", label: "Oposició", value: b, color: "#c2410c" },
                      { key: "n", label: "No adscrits", value: c, color: COLOR_NO_ADSCRIT },
                    ]}
                  />
                </div>
              ))}
              <Llegenda
                items={[
                  { key: "g", label: "Govern", color: "#15803d" },
                  { key: "o", label: "Oposició", color: "#c2410c" },
                  ...(go.noAdscrits.segons + go.noAdscrits.escons > 0 ? [{ key: "n", label: "No adscrits", color: COLOR_NO_ADSCRIT }] : []),
                ]}
              />
            </div>
          )}
        </Panell>

        <Panell titol="Alcaldia i presidència del ple" subtitol="Regidors amb rol Alcaldia en el conjunt filtrat">
          {p ? (
            <div className="grid grid-cols-2 gap-10">
              <Mini label="Temps" valor={formatDurada(p.segons)} detall={`${formatPct(p.pctTemps)} del temps`} />
              <Mini label="Torns" valor={formatNum(p.torns)} detall={`${formatPct(p.pctTorns)} de tots els torns`} />
              <Mini label="Torn mitjà" valor={formatDurada(p.mitjanaTorn)} detall={`${formatNum(p.tornsPerPle, 1)} torns per ple`} />
              <Mini label="Presidència / resta" valor={p.ratioResta !== null ? `${formatNum(p.ratioResta, 2)}×` : "—"} detall={`${formatPct(p.pctModeracio)} dels torns són moderació`} />
            </div>
          ) : (
            <p className="text-[12px] text-text-tertiary py-12">Cap regidor amb rol Alcaldia en aquest filtre.</p>
          )}
        </Panell>
      </div>

      <Panell
        titol="Com es reparteix el temps a cada ple?"
        subtitol={`Temps de paraula per grup a cada ple (ordre per període) · ${st.plens.length} plens · per mes, trimestre o any, vegeu Evolució`}
        accions={<Segmentat opcions={[{ id: "pct", label: "%" }, { id: "abs", label: "Minuts" }]} valor={vistaPle} onChange={setVistaPle} ariaLabel="Escala" />}
        taula={<TaulaPerPleGrup st={st} />}
      >
        <ColumnesApilades
          ariaLabel="Repartiment del temps per grup a cada ple"
          normalitzar={vistaPle === "pct"}
          format={formatDurada}
          columnes={st.plens.map((pl) => ({
            key: pl.ple.id,
            label: etiquetaPleCurta(pl),
            sublabel: etiquetaPle(pl),
            href: hrefMoment(basePath, pl.ple.id),
            segments: segmentsGrups(ctx, pl.perGrup),
          }))}
        />
        <Llegenda className="mt-10" items={llegendaGrups(st)} />
      </Panell>
    </div>
  );
}

function TaulaPerPleGrup({ st }: Pick<SeccioProps, "st">) {
  const grups = st.grups;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[11px]">
        <thead>
          <tr className="border-b border-border">
            <th scope="col" className="text-left py-4 pr-8 font-semibold text-text-secondary">Període</th>
            {grups.map((g) => (
              <th key={g.info.clau} scope="col" className="text-right py-4 px-4 font-semibold text-text-secondary whitespace-nowrap">{g.info.sigles || g.info.nom}</th>
            ))}
            {st.noIdentificat.segons > 0 && <th scope="col" className="text-right py-4 px-4 font-semibold text-text-secondary">No id.</th>}
          </tr>
        </thead>
        <tbody>
          {st.plens.map((p) => (
            <tr key={p.ple.id} className="border-b border-border/70">
              <th scope="row" className="text-left py-4 pr-8 font-normal text-text-primary whitespace-nowrap">{etiquetaPleCurta(p)}</th>
              {grups.map((g) => (
                <td key={g.info.clau} className="text-right tabular-nums py-4 px-4">{formatPct(pct(p.perGrup[g.info.clau] ?? 0, p.segonsConsiderats))}</td>
              ))}
              {st.noIdentificat.segons > 0 && <td className="text-right tabular-nums py-4 px-4 text-text-tertiary">{formatPct(pct(p.perGrup[CLAU_NO_ID] ?? 0, p.segonsConsiderats))}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
