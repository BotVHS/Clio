"use client";

import { useMemo, useState } from "react";
import { CLAU_NO_ID, FRANGES_POSICIO, formatDurada, formatNum, formatPct, matriuRepliques, pct } from "@/lib/municipi-plens-stats";
import { BarresH, ColumnesApilades, Llegenda, MapaCalor, Panell, PuntColor, Segmentat } from "./charts";
import { infoGrup, llegendaGrups, nomCurtGrup, nomRegidor, type SeccioProps } from "./comu";

export function SeccioDinamiques({ st, dataset, filtre }: SeccioProps) {
  const ctx = st.ctx;
  const [ometre, setOmetre] = useState(true);
  const [minDurada, setMinDurada] = useState(5);
  const [mode, setMode] = useState<"n" | "pct">("pct");
  const mat = useMemo(() => matriuRepliques(dataset, filtre, { ometrePresidencia: ometre, minDurada }, ctx), [dataset, filtre, ometre, minDurada, ctx]);

  const actives = mat.claus.map((_, i) => mat.comptes[i].some((v) => v > 0) || mat.comptes.some((f) => f[i] > 0));
  const idxActius = mat.claus.map((_, i) => i).filter((i) => actives[i]);
  const filesMat = idxActius.map((i) => {
    const g = infoGrup(ctx, mat.claus[i]);
    return { key: g.clau, label: g.sigles || g.nom, color: g.color };
  });
  const valorsMat = idxActius.map((i) => {
    const fila = idxActius.map((j) => mat.comptes[i][j]);
    if (mode === "n") return fila;
    const tot = mat.comptes[i].reduce((a, b) => a + b, 0);
    return fila.map((v) => pct(v, tot));
  });

  // Posició relativa: files = grups, columnes = franges; % del temps del grup
  const grupsPos = st.grups.filter((g) => (st.posicio[g.info.clau] ?? []).some((v) => v > 0));
  const franges = Array.from({ length: FRANGES_POSICIO }, (_, i) => ({ key: String(i), label: `${(i * 100) / FRANGES_POSICIO}%` }));
  const valorsPos = grupsPos.map((g) => {
    const v = st.posicio[g.info.clau];
    const tot = v.reduce((a, b) => a + b, 0);
    return v.map((x) => pct(x, tot));
  });

  const primers = st.regidors.filter((r) => r.vegadesPrimer > 0).sort((a, b) => b.vegadesPrimer - a.vegadesPrimer).slice(0, 8);
  const ultims = st.regidors.filter((r) => r.vegadesUltim > 0).sort((a, b) => b.vegadesUltim - a.vegadesUltim).slice(0, 8);
  const llindar = st.filtre.llindarIntervencio;
  const iLlindar = st.histograma.findIndex((b) => b.min >= llindar);

  return (
    <div className="space-y-16">
      <Panell
        titol="Qui respon a qui?"
        subtitol={`Matriu de rèpliques: fila = grup que parla, columna = grup que parla just després · ${formatNum(mat.total)} transicions entre regidors diferents`}
        nota={`Es descarten els torns no identificats i els de menys de ${minDurada} s.${ometre ? " La presidència s'omet: es connecta qui parla abans i després de l'alcaldia." : ""}${mode === "pct" ? " Percentatges sobre el total de cada fila." : ""}`}
        accions={<Segmentat opcions={[{ id: "pct", label: "% fila" }, { id: "n", label: "Nombre" }]} valor={mode} onChange={setMode} ariaLabel="Unitats de la matriu" />}
      >
        <div className="flex flex-wrap items-center gap-x-16 gap-y-6 mb-12 text-[12px] text-text-primary">
          <label className="inline-flex items-center gap-6 cursor-pointer">
            <input type="checkbox" className="accent-[#0f4c81]" checked={ometre} onChange={(e) => setOmetre(e.target.checked)} />
            Omet la presidència (moderació)
          </label>
          <label className="inline-flex items-center gap-6">
            Ignora torns de menys de
            <select value={minDurada} onChange={(e) => setMinDurada(Number(e.target.value))} className="h-[28px] rounded-small border border-border bg-surface px-6 text-[12px]">
              {[0, 5, 10, 20].map((v) => (
                <option key={v} value={v}>{v} s</option>
              ))}
            </select>
          </label>
        </div>
        {mat.total === 0 ? (
          <p className="text-[12px] text-text-tertiary py-12">No hi ha prou torns identificats consecutius per calcular rèpliques.</p>
        ) : (
          <div className="grid lg:grid-cols-[auto_1fr] gap-20">
            <MapaCalor
              ariaLabel="Matriu de rèpliques entre grups"
              files={filesMat}
              columnes={filesMat}
              valors={valorsMat}
              etiquetaFiles="Parla"
              etiquetaColumnes="Respon"
              normalitzarPerFila={mode === "pct"}
              format={(v) => (mode === "pct" ? `${Math.round(v)}%` : formatNum(v))}
            />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary mb-6">Diàlegs més freqüents</p>
              <ol className="divide-y divide-border">
                {mat.parelles.slice(0, 8).map((p) => (
                  <li key={`${p.de}-${p.a}`} className="flex items-center gap-6 py-5 text-[12px]">
                    <PuntColor color={infoGrup(ctx, ctx.clauDeRegidor.get(p.de) ?? "").color} />
                    <span className="truncate text-text-primary">{nomRegidor(ctx, p.de)}</span>
                    <span className="text-text-tertiary" aria-label="i">↔</span>
                    <PuntColor color={infoGrup(ctx, ctx.clauDeRegidor.get(p.a) ?? "").color} />
                    <span className="truncate text-text-primary">{nomRegidor(ctx, p.a)}</span>
                    <span className="ml-auto tabular-nums text-text-secondary">{p.n}×</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </Panell>

      <Panell
        titol="Com són de llargs els torns?"
        subtitol={`Distribució de durades · ${formatNum(st.kpis.torns)} torns · els colors indiquen el grup`}
        nota={iLlindar >= 0 ? `A partir de la franja «${st.histograma[iLlindar].label}» es compten com a intervencions (llindar ${llindar} s).` : undefined}
        taula={
          <table className="w-full text-[12px]">
            <thead>
              <tr className="border-b border-border text-[10px] uppercase text-text-secondary">
                <th scope="col" className="text-left py-4">Durada</th>
                <th scope="col" className="text-right py-4">Torns</th>
                <th scope="col" className="text-right py-4">% torns</th>
                <th scope="col" className="text-right py-4">Temps</th>
              </tr>
            </thead>
            <tbody>
              {st.histograma.map((b) => (
                <tr key={b.label} className="border-b border-border/70">
                  <th scope="row" className="text-left py-4 font-normal">{b.label}</th>
                  <td className="text-right tabular-nums">{formatNum(b.torns)}</td>
                  <td className="text-right tabular-nums">{formatPct(pct(b.torns, st.kpis.torns))}</td>
                  <td className="text-right tabular-nums">{formatDurada(b.segons)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        }
      >
        <ColumnesApilades
          ariaLabel="Histograma de durades dels torns"
          format={(v) => formatNum(v)}
          alcada={160}
          ampladaMin={44}
          columnes={st.histograma.map((b) => ({
            key: b.label,
            label: b.label,
            segments: Object.entries(b.perGrup).map(([clau, n]) => {
              const g = infoGrup(ctx, clau);
              return { key: clau, label: g.sigles || g.nom, value: n, color: g.color, ratllat: clau === CLAU_NO_ID };
            }),
          }))}
        />
        <Llegenda className="mt-10" items={llegendaGrups(st)} />
      </Panell>

      <Panell
        titol="En quina part del ple parla cada grup?"
        subtitol="% del temps de cada grup segons la posició dins del ple (0% = inici, 100% = final)"
        nota="Per exemple, molt temps a l'últim 20% sol correspondre a precs i preguntes o mocions finals."
      >
        {grupsPos.length === 0 ? (
          <p className="text-[12px] text-text-tertiary py-12">Sense dades.</p>
        ) : (
          <MapaCalor
            ariaLabel="Distribució del temps de cada grup al llarg del ple"
            files={grupsPos.map((g) => ({ key: g.info.clau, label: g.info.sigles || g.info.nom, color: g.info.color }))}
            columnes={franges}
            valors={valorsPos}
            normalitzarPerFila
            format={(v) => `${Math.round(v)}%`}
          />
        )}
      </Panell>

      <div className="grid md:grid-cols-2 gap-16">
        <Panell titol="Qui obre el ple?" subtitol={`Primer torn identificat de cada ple · ${st.kpis.plens} plens`}>
          <BarresH
            ariaLabel="Regidors que parlen primer"
            amplada={130}
            items={primers.map((r) => ({
              key: r.regidor.id,
              label: r.regidor.nom,
              labelText: r.regidor.nom,
              sublabel: nomCurtGrup(ctx, r.clauGrup),
              value: r.vegadesPrimer,
              valorText: `${r.vegadesPrimer} plens`,
              color: infoGrup(ctx, r.clauGrup).color,
            }))}
          />
        </Panell>
        <Panell titol="Qui té l'última paraula?" subtitol={`Últim torn identificat de cada ple · ${st.kpis.plens} plens`}>
          <BarresH
            ariaLabel="Regidors que parlen els últims"
            amplada={130}
            items={ultims.map((r) => ({
              key: r.regidor.id,
              label: r.regidor.nom,
              labelText: r.regidor.nom,
              sublabel: nomCurtGrup(ctx, r.clauGrup),
              value: r.vegadesUltim,
              valorText: `${r.vegadesUltim} plens`,
              color: infoGrup(ctx, r.clauGrup).color,
            }))}
          />
        </Panell>
      </div>
    </div>
  );
}
