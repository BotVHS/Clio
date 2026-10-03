"use client";

/**
 * Pestanya «Estratègia» (per al nostre grup): matriu d'oportunitats
 * (impacte × urgència), vulnerabilitats, argumentari, cites clau
 * (copiables), contradiccions explotables i prediccions de vot.
 */

import { useMemo, useState } from "react";
import { Info } from "lucide-react";
import type { MultiResponse } from "@/lib/municipi-plens-ia";
import { GrupRef, RegidorRef } from "../comu";
import { Bloc, Buit, MatriuImpacte } from "./grafics";
import { ArgumentariBloc, CitaClauCard, ContradiccioCard, OportunitatCard, PrediccioItem, VulnerabilitatCard } from "./targetes";
import { PRIORITAT_ORDRE } from "./etiquetes";

const COLOR_PRIORITAT = { ALT: "#dc2626", MITJA: "#d97706", BAIX: "#64748b" } as const;

export function TabEstrategia({ d }: { d: MultiResponse }) {
  const a = d.vigent!;
  const [nomesExplotables, setNomesExplotables] = useState(false);
  const oportunitats = useMemo(
    () => [...a.oportunitats].sort((x, y) => PRIORITAT_ORDRE[x.prioritat] - PRIORITAT_ORDRE[y.prioritat] || y.impacte * y.urgencia - x.impacte * x.urgencia),
    [a.oportunitats],
  );
  const vulnerabilitats = useMemo(() => [...a.vulnerabilitats].sort((x, y) => y.probabilitatAtac - x.probabilitatAtac), [a.vulnerabilitats]);
  const contradiccions = useMemo(
    () => [...a.contradiccionsTransversals].filter((c) => !nomesExplotables || c.explotable).sort((x, y) => y.gravetat - x.gravetat),
    [a.contradiccionsTransversals, nomesExplotables],
  );
  const cites = useMemo(() => [...a.citesClau].sort((x, y) => y.impacte - x.impacte), [a.citesClau]);

  return (
    <div className="space-y-12">
      {d.grupPropiId || d.regidorsPropisIds?.length ? (
        <p className="flex flex-wrap items-center gap-6 text-[12px] text-text-secondary">
          Orientat a nosaltres: {d.grupPropiId && <GrupRef id={d.grupPropiId} />}
          {!d.grupPropiId && d.regidorsPropisIds.map((id) => <RegidorRef key={id} id={id} size={20} />)}
        </p>
      ) : (
        <p className="flex items-start gap-6 rounded-small border border-amber-200 bg-amber-50 px-10 py-8 text-[12px] text-amber-900">
          <Info size={13} className="mt-[2px] shrink-0" aria-hidden />
          Marca quin és el nostre grup (Grups municipals → edita el grup → «És el nostre grup») o, si som no adscrits o independents, els nostres regidors (edita el regidor → «És dels nostres»), perquè la IA hi orienti les oportunitats i les vulnerabilitats.
        </p>
      )}

      <Bloc titol="Oportunitats" subtitol="Numerades per prioritat. A dalt a la dreta, les més urgents i amb més impacte.">
        {oportunitats.length ? (
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] gap-14 items-start">
            <MatriuImpacte items={oportunitats} x={(o) => o.urgencia} y={(o) => o.impacte} label={(o) => o.titol} color={(o) => COLOR_PRIORITAT[o.prioritat]} />
            <ol className="space-y-8">
              {oportunitats.map((o, i) => (
                <li key={i}>
                  <OportunitatCard o={o} n={i + 1} />
                </li>
              ))}
            </ol>
          </div>
        ) : (
          <Buit text="Sense oportunitats en aquesta versió." />
        )}
      </Bloc>

      <Bloc titol="Vulnerabilitats" subtitol="Per on ens poden atacar i com respondre-hi.">
        {vulnerabilitats.length ? (
          <ul className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {vulnerabilitats.map((v, i) => (
              <li key={i}>
                <VulnerabilitatCard v={v} />
              </li>
            ))}
          </ul>
        ) : (
          <Buit text="Sense vulnerabilitats detectades." />
        )}
      </Bloc>

      {a.argumentari.length > 0 && (
        <Bloc titol="Argumentari">
          <ul className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {a.argumentari.map((x, i) => (
              <li key={i}>
                <ArgumentariBloc a={x} />
              </li>
            ))}
          </ul>
        </Bloc>
      )}

      <Bloc
        titol="Contradiccions"
        accions={
          a.contradiccionsTransversals.some((c) => c.explotable) ? (
            <label className="inline-flex items-center gap-6 text-[12px] text-text-secondary cursor-pointer">
              <input type="checkbox" checked={nomesExplotables} onChange={(e) => setNomesExplotables(e.target.checked)} className="w-[16px] h-[16px] accent-[#0f4c81]" />
              Només explotables
            </label>
          ) : undefined
        }
      >
        {contradiccions.length ? (
          <ul className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {contradiccions.map((c, i) => (
              <li key={i}>
                <ContradiccioCard c={c} />
              </li>
            ))}
          </ul>
        ) : (
          <Buit text="Sense contradiccions." />
        )}
      </Bloc>

      {cites.length > 0 && (
        <Bloc titol="Cites clau" subtitol="Literals i amb el moment del vídeo, a punt per copiar.">
          <ul className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {cites.map((c, i) => (
              <li key={i}>
                <CitaClauCard c={c} />
              </li>
            ))}
          </ul>
        </Bloc>
      )}

      {a.prediccions.length > 0 && (
        <Bloc titol="Prediccions de vot" subtitol="Probabilitat estimada per la IA segons el comportament anterior.">
          <ul>
            {[...a.prediccions].sort((x, y) => y.probabilitat - x.probabilitat).map((p, i) => (
              <PrediccioItem key={i} p={p} />
            ))}
          </ul>
        </Bloc>
      )}
    </div>
  );
}
