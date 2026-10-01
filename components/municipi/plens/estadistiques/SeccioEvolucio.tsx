"use client";

import { useMemo, useState } from "react";
import { evolucioRegidor, formatDurada, formatNum, formatPct, hrefMoment } from "@/lib/municipi-plens-stats";
import { ColumnesApilades, Linia, Llegenda, Panell, Segmentat } from "./charts";
import { etiquetaPle, etiquetaPleCurta, infoGrup, llegendaGrups, nomCurtGrup, segmentsGrups, type SeccioProps } from "./comu";

export function SeccioEvolucio({ st, basePath }: SeccioProps) {
  const ctx = st.ctx;
  const [escala, setEscala] = useState<"abs" | "pct">("abs");
  const ambParaula = st.regidors.filter((r) => r.torns > 0);
  const [regidorId, setRegidorId] = useState<string>(ambParaula[0]?.regidor.id ?? "");
  const regSel = st.regidors.find((r) => r.regidor.id === regidorId) ?? ambParaula[0];
  const evol = useMemo(() => (regSel ? evolucioRegidor(st, regSel.regidor.id) : []), [st, regSel]);
  const [metricaReg, setMetricaReg] = useState<"segons" | "torns" | "pct">("segons");

  if (st.plens.length < 2) {
    return <p className="text-[13px] text-text-secondary bg-surface border border-border rounded-card p-16">Cal com a mínim 2 plens al filtre per veure l&apos;evolució temporal.</p>;
  }

  const plensData = st.plens;
  const fmtReg = metricaReg === "segons" ? formatDurada : metricaReg === "torns" ? (v: number) => formatNum(v) : (v: number) => formatPct(v);

  return (
    <div className="space-y-16">
      <Panell
        titol="Ha canviat el pes de cada grup amb el temps?"
        subtitol={`Temps de paraula per grup a cada ple, en ordre cronològic · ${plensData.length} plens`}
        accions={<Segmentat opcions={[{ id: "abs", label: "Minuts" }, { id: "pct", label: "%" }]} valor={escala} onChange={setEscala} ariaLabel="Escala" />}
      >
        <ColumnesApilades
          ariaLabel="Evolució del temps per grup"
          normalitzar={escala === "pct"}
          format={formatDurada}
          alcada={200}
          columnes={plensData.map((p) => ({
            key: p.ple.id,
            label: etiquetaPleCurta(p),
            sublabel: etiquetaPle(p),
            href: hrefMoment(basePath, p.ple.id),
            segments: segmentsGrups(ctx, p.perGrup),
          }))}
        />
        <Llegenda className="mt-10" items={llegendaGrups(st)} />
      </Panell>

      <div className="grid md:grid-cols-2 gap-16">
        <Panell titol="Els plens són més llargs o més curts?" subtitol={`Durada de cada ple · mitjana ${formatDurada(st.kpis.mitjanaDuradaPle)}`}>
          <ColumnesApilades
            ariaLabel="Durada dels plens"
            format={formatDurada}
            alcada={140}
            columnes={plensData.map((p) => ({
              key: p.ple.id,
              label: etiquetaPleCurta(p),
              sublabel: etiquetaPle(p),
              href: hrefMoment(basePath, p.ple.id),
              segments: [{ key: "d", label: "Durada", value: p.durada, color: "#0f4c81" }],
            }))}
          />
        </Panell>
        <Panell titol="Quants torns té cada ple?" subtitol="Nombre de torns considerats per ple (més torns = debat més fragmentat)">
          <Linia
            ariaLabel="Torns per ple"
            format={(v) => formatNum(v)}
            punts={plensData.map((p) => ({ key: p.ple.id, label: etiquetaPleCurta(p), value: p.tornsConsiderats }))}
          />
        </Panell>
        <Panell titol="Millora la identificació dels parlants?" subtitol="% del temps de paraula de cada ple atribuït a un regidor">
          <Linia
            ariaLabel="Percentatge identificat per ple"
            format={(v) => formatPct(v)}
            color="#15803d"
            punts={plensData.map((p) => ({ key: p.ple.id, label: etiquetaPleCurta(p), value: p.pctIdentificat }))}
          />
        </Panell>
        <Panell titol="Quants regidors parlen a cada ple?" subtitol="Regidors diferents amb almenys un torn identificat">
          <Linia
            ariaLabel="Regidors amb paraula per ple"
            format={(v) => formatNum(v)}
            color="#7c3aed"
            punts={plensData.map((p) => ({ key: p.ple.id, label: etiquetaPleCurta(p), value: p.regidorsAmbParaula }))}
          />
        </Panell>
      </div>

      <Panell
        titol={regSel ? `Evolució de ${regSel.regidor.nom}` : "Evolució d'un regidor"}
        subtitol={regSel ? `${nomCurtGrup(ctx, regSel.clauGrup)} · ha parlat en ${regSel.plensAmbParaula} de ${st.kpis.plens} plens · total ${formatDurada(regSel.segons)}` : "Tria un regidor"}
        accions={
          <Segmentat
            opcions={[{ id: "segons", label: "Temps" }, { id: "torns", label: "Torns" }, { id: "pct", label: "% del ple" }]}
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
                className="h-[30px] rounded-small border border-border bg-surface px-8 text-[12px] text-text-primary max-w-[260px]"
              >
                {ambParaula.map((r) => (
                  <option key={r.regidor.id} value={r.regidor.id}>{r.regidor.nom} ({nomCurtGrup(ctx, r.clauGrup)})</option>
                ))}
              </select>
            </label>
            <ColumnesApilades
              ariaLabel={`Evolució de ${regSel?.regidor.nom ?? ""}`}
              format={fmtReg}
              alcada={150}
              columnes={evol.map((e, i) => ({
                key: e.pleId,
                label: etiquetaPleCurta(plensData[i]),
                sublabel: etiquetaPle(plensData[i]),
                href: hrefMoment(basePath, e.pleId),
                segments: [{ key: "v", label: regSel?.regidor.nom ?? "", value: metricaReg === "segons" ? e.segons : metricaReg === "torns" ? e.torns : e.pct, color: regSel ? infoGrup(ctx, regSel.clauGrup).color : "#0f4c81" }],
              }))}
            />
          </>
        )}
      </Panell>
    </div>
  );
}
