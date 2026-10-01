"use client";

/**
 * «Canvis al consistori»: relleus (qui substitueix qui), canvis de grup i pas a
 * no adscrit, i com ha canviat l'activitat d'un regidor abans i després del
 * seu canvi de grup. Les dades surten de l'historial (lib/municipi-grups.ts).
 */

import { useMemo, useState } from "react";
import { ArrowRight, Repeat, UserMinus } from "lucide-react";
import { MIN_PLENS_COMPARACIO, abansDespres, canvisConsistori, formatDurada, formatPct, type RegidorStats, type TramAbansDespres } from "@/lib/municipi-plens-stats";
import { formatData } from "../ui";
import { Panell, PuntColor } from "./charts";
import { infoGrup, nomCurtGrup, type SeccioProps } from "./comu";

export function PanellCanvisConsistori({ st }: Pick<SeccioProps, "st">) {
  const ctx = st.ctx;
  const canvis = useMemo(() => canvisConsistori(ctx), [ctx]);
  const [iCanvi, setICanvi] = useState(0);
  const perId = useMemo(() => new Map(st.regidors.map((r) => [r.regidor.id, r])), [st.regidors]);
  const canvi = canvis.canvisGrup[Math.min(iCanvi, canvis.canvisGrup.length - 1)];
  const ad = useMemo(() => (canvi ? abansDespres(st, canvi.regidor.id, canvi.data) : null), [st, canvi]);

  const n = canvis.relleus.length + canvis.canvisGrup.length + canvis.baixesSenseSubstitut.length;
  if (n === 0) return null;

  const resum = (r: RegidorStats | undefined) =>
    r ? `${formatDurada(r.segonsPerPle)}/ple · ha parlat en ${r.plensAmbParaulaMandat} de ${r.plensMandat} plens` : "cap ple seleccionat al seu mandat";

  return (
    <Panell
      titol="Què ha canviat al consistori?"
      subtitol={`${canvis.relleus.length} relleus · ${canvis.canvisGrup.length} canvis de grup${canvis.baixesSenseSubstitut.length ? ` · ${canvis.baixesSenseSubstitut.length} baixes sense substitut registrat` : ""} · totes les dates, l'activitat es calcula sobre els plens filtrats`}
      nota="Les estadístiques per grup fan servir el grup de cada regidor el dia de cada ple, i l'assistència només compta els plens del seu mandat."
    >
      <div className="grid lg:grid-cols-2 gap-16">
        <div className="min-w-0 space-y-12">
          {canvis.relleus.length > 0 && (
            <section aria-label="Relleus">
              <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary mb-6">Relleus</p>
              <ul className="divide-y divide-border">
                {canvis.relleus.map((r) => (
                  <li key={r.entrant.id} className="py-6 text-[12px]">
                    <p className="flex flex-wrap items-center gap-6">
                      <span className="text-[11px] tabular-nums text-text-tertiary w-[86px] shrink-0">{r.data ? formatData(r.data) : "Sense data"}</span>
                      <PuntColor color={infoGrup(ctx, r.clauGrup).color} />
                      <span className="text-text-secondary">{r.sortint?.nom ?? "Regidor/a desconegut"}</span>
                      <ArrowRight size={12} className="text-text-tertiary" aria-label="substituït per" />
                      <span className="font-medium text-text-primary">{r.entrant.nom}</span>
                      <span className="text-[10px] text-text-tertiary">{nomCurtGrup(ctx, r.clauGrup)}</span>
                    </p>
                    <p className="ml-[92px] text-[10px] text-text-tertiary">
                      {r.motiu ? `${r.motiu} · ` : ""}
                      Sortint: {resum(r.sortint ? perId.get(r.sortint.id) : undefined)} · Entrant: {resum(perId.get(r.entrant.id))}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {canvis.canvisGrup.length > 0 && (
            <section aria-label="Canvis de grup">
              <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary mb-6">Canvis de grup</p>
              <ul className="divide-y divide-border">
                {canvis.canvisGrup.map((c, i) => (
                  <li key={`${c.regidor.id}-${c.data}`} className="py-6 text-[12px]">
                    <button
                      type="button"
                      onClick={() => setICanvi(i)}
                      aria-pressed={canvi === c}
                      className={`w-full flex flex-wrap items-center gap-6 text-left rounded-small -mx-6 px-6 py-2 ${canvi === c ? "bg-brand-light" : "hover:bg-slate-50"}`}
                    >
                      <Repeat size={12} className="text-text-tertiary shrink-0" aria-hidden />
                      <span className="text-[11px] tabular-nums text-text-tertiary w-[80px] shrink-0">{formatData(c.data)}</span>
                      <span className="font-medium text-text-primary">{c.regidor.nom}</span>
                      <span className="inline-flex items-center gap-4 text-text-secondary">
                        <PuntColor color={infoGrup(ctx, c.de).color} />
                        {nomCurtGrup(ctx, c.de)}
                        <ArrowRight size={11} aria-label="a" />
                        <PuntColor color={infoGrup(ctx, c.a).color} />
                        {nomCurtGrup(ctx, c.a)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {canvis.baixesSenseSubstitut.length > 0 && (
            <section aria-label="Baixes sense substitut">
              <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary mb-6">Baixes sense substitut registrat</p>
              <ul className="divide-y divide-border">
                {canvis.baixesSenseSubstitut.map((b) => (
                  <li key={b.regidor.id} className="flex flex-wrap items-center gap-6 py-6 text-[12px]">
                    <UserMinus size={12} className="text-text-tertiary" aria-hidden />
                    <span className="text-[11px] tabular-nums text-text-tertiary w-[80px]">{formatData(b.data)}</span>
                    <span className="text-text-primary">{b.regidor.nom}</span>
                    {b.motiu && <span className="text-[10px] text-text-tertiary">{b.motiu}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {canvi && ad && (
          <section aria-label="Abans i després del canvi de grup" className="min-w-0 rounded-small bg-background px-12 py-10">
            <p className="text-[13px] font-semibold text-text-primary">
              Ha canviat l&apos;activitat de {canvi.regidor.nom} en passar a {nomCurtGrup(ctx, canvi.a)}?
            </p>
            <p className="text-[11px] text-text-secondary mt-2">
              Plens filtrats del seu mandat abans i després del {formatData(canvi.data)} · {ad.abans.plens + ad.despres.plens} plens amb data
            </p>
            <TaulaAbansDespres abans={ad.abans} despres={ad.despres} etiquetaAbans={nomCurtGrup(ctx, canvi.de)} etiquetaDespres={nomCurtGrup(ctx, canvi.a)} />
            {(ad.abans.mostraPetita || ad.despres.mostraPetita) && (
              <p className="mt-6 text-[10px] text-amber-700">Mostra petita (menys de {MIN_PLENS_COMPARACIO} plens en algun dels dos trams): interpreta-ho amb prudència.</p>
            )}
          </section>
        )}
      </div>
    </Panell>
  );
}

function TaulaAbansDespres({ abans, despres, etiquetaAbans, etiquetaDespres }: { abans: TramAbansDespres; despres: TramAbansDespres; etiquetaAbans: string; etiquetaDespres: string }) {
  const files: [string, string, string][] = [
    ["Plens del mandat", String(abans.plens), String(despres.plens)],
    ["Plens en què parla", `${abans.plensAmbParaula} (${formatPct(abans.assistencia)})`, `${despres.plensAmbParaula} (${formatPct(despres.assistencia)})`],
    ["Temps per ple", abans.plens ? formatDurada(abans.segonsPerPle) : "—", despres.plens ? formatDurada(despres.segonsPerPle) : "—"],
    ["Quota mitjana del ple", abans.plens ? formatPct(abans.pctMitja, 1) : "—", despres.plens ? formatPct(despres.pctMitja, 1) : "—"],
    ["Temps total", formatDurada(abans.segons), formatDurada(despres.segons)],
    ["Torns", String(abans.torns), String(despres.torns)],
  ];
  return (
    <table className="w-full mt-10 text-[12px]">
      <thead>
        <tr className="border-b border-border text-[10px] uppercase tracking-[0.5px] text-text-secondary">
          <th scope="col" className="text-left py-4 font-semibold">Mètrica</th>
          <th scope="col" className="text-right py-4 font-semibold">Abans · {etiquetaAbans}</th>
          <th scope="col" className="text-right py-4 font-semibold">Després · {etiquetaDespres}</th>
        </tr>
      </thead>
      <tbody>
        {files.map(([m, a, d]) => (
          <tr key={m} className="border-b border-border/70 last:border-0">
            <th scope="row" className="text-left py-4 font-normal text-text-secondary">{m}</th>
            <td className="text-right tabular-nums py-4 text-text-primary">{a}</td>
            <td className="text-right tabular-nums py-4 text-text-primary">{d}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
