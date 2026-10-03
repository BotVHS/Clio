"use client";

/**
 * Pestanya «Verificació de fets»: afirmacions dels plens contrastades amb
 * fonts. Veredictes per grup (barra apilada) i targetes filtrables, cadascuna
 * amb l'enllaç al moment del vídeo.
 */

import { useMemo, useState } from "react";
import type { MultiResponse, Veredicte } from "@/lib/municipi-plens-ia";
import { controlCls } from "@/components/municipi/tauler/ui";
import { dataDePle, grupDeRegidor, nomGrup, useRefs } from "../comu";
import { BarraApilada, Bloc, Buit, Llegenda } from "./grafics";
import { FetCard } from "./targetes";
import { VEREDICTES, VEREDICTE_COLOR, VEREDICTE_LABEL } from "./etiquetes";

export function TabFets({ d }: { d: MultiResponse }) {
  const a = d.vigent!;
  const refs = useRefs();
  const [veredicte, setVeredicte] = useState<Veredicte | "">("");
  const [grup, setGrup] = useState("");
  const [tema, setTema] = useState("");

  const ambGrup = useMemo(
    () =>
      a.verificacions.map((v) => {
        const r = v.autorRegidorId ? refs.index.regidorPerId.get(v.autorRegidorId) : undefined;
        const g = v.grupId ?? grupDeRegidor(refs, r, dataDePle(refs.plens?.get(v.ref.pleId)))?.id ?? "";
        return { v, g };
      }),
    [a.verificacions, refs],
  );

  const perGrup = useMemo(() => {
    const m = new Map<string, Record<Veredicte, number>>();
    for (const { v, g } of ambGrup) {
      const e = m.get(g) ?? { FALS: 0, ENGANYOS: 0, PARCIAL: 0, CERT: 0, INVERIFICABLE: 0 };
      e[v.veredicte]++;
      m.set(g, e);
    }
    return Array.from(m.entries()).sort((x, y) => y[1].FALS + y[1].ENGANYOS - (x[1].FALS + x[1].ENGANYOS));
  }, [ambGrup]);

  const temes = useMemo(() => Array.from(new Set(a.verificacions.map((v) => v.tema).filter((t): t is string => !!t))).sort(), [a.verificacions]);
  const filtrades = ambGrup
    .filter(({ v, g }) => (!veredicte || v.veredicte === veredicte) && (!grup || g === grup) && (!tema || v.tema === tema))
    .sort((x, y) => VEREDICTES.indexOf(x.v.veredicte) - VEREDICTES.indexOf(y.v.veredicte) || y.v.confianca - x.v.confianca);

  if (!a.verificacions.length) {
    return (
      <Bloc titol="Verificació de fets">
        <Buit text="Aquesta versió no inclou cap afirmació verificada. Demana-ho a la IA en la pròxima actualització." />
      </Bloc>
    );
  }

  return (
    <div className="space-y-12">
      <Bloc titol="Veredictes per grup" subtitol="Fals o enganyós només amb una font citada; per defecte, inverificable.">
        <Llegenda items={VEREDICTES.map((v) => ({ label: VEREDICTE_LABEL[v], color: VEREDICTE_COLOR[v] }))} />
        <ul className="mt-10 space-y-8">
          {perGrup.map(([g, c]) => {
            const total = Object.values(c).reduce((x, y) => x + y, 0);
            return (
              <li key={g || "sense"} className="grid grid-cols-[96px_minmax(0,1fr)_32px] sm:grid-cols-[140px_minmax(0,1fr)_40px] items-center gap-8">
                <button
                  type="button"
                  onClick={() => setGrup((x) => (x === g ? "" : g))}
                  aria-pressed={grup === g}
                  className={`text-left text-[12px] truncate min-h-[28px] ${grup === g ? "font-semibold text-brand" : "text-text-primary hover:text-brand"}`}
                >
                  {g ? nomGrup(refs, g) : "Sense grup"}
                </button>
                <BarraApilada label={g ? nomGrup(refs, g) : "Sense grup"} segments={VEREDICTES.map((v) => ({ clau: v, label: VEREDICTE_LABEL[v], valor: c[v], color: VEREDICTE_COLOR[v] }))} />
                <span className="text-[12px] tabular-nums text-text-secondary text-right">{total}</span>
              </li>
            );
          })}
        </ul>
      </Bloc>

      <div className="flex flex-wrap items-center gap-6" role="group" aria-label="Filtra per veredicte">
        {VEREDICTES.map((v) => {
          const n = a.verificacions.filter((x) => x.veredicte === v).length;
          if (!n) return null;
          return (
            <button
              key={v}
              type="button"
              aria-pressed={veredicte === v}
              onClick={() => setVeredicte((x) => (x === v ? "" : v))}
              className={`inline-flex items-center gap-6 h-[32px] px-10 rounded-pill border text-[12px] whitespace-nowrap ${
                veredicte === v ? "bg-text-primary text-white border-text-primary font-semibold" : "bg-surface border-border text-text-secondary hover:text-text-primary"
              }`}
            >
              <span className="w-[8px] h-[8px] rounded-full" style={{ backgroundColor: VEREDICTE_COLOR[v] }} aria-hidden />
              {VEREDICTE_LABEL[v]} <span className="tabular-nums font-semibold">{n}</span>
            </button>
          );
        })}
        {temes.length > 0 && (
          <select value={tema} onChange={(e) => setTema(e.target.value)} aria-label="Filtra per tema" className={`${controlCls} !h-[32px] !w-auto max-w-[200px] pr-28`}>
            <option value="">Tots els temes</option>
            {temes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        )}
        {(veredicte || grup || tema) && (
          <button
            type="button"
            onClick={() => {
              setVeredicte("");
              setGrup("");
              setTema("");
            }}
            className="h-[32px] px-8 text-[12px] font-medium text-text-secondary underline underline-offset-2"
          >
            Treu els filtres
          </button>
        )}
        <span className="ml-auto text-[12px] tabular-nums text-text-tertiary" aria-live="polite">
          {filtrades.length} de {a.verificacions.length}
        </span>
      </div>

      {filtrades.length ? (
        <ul className="grid grid-cols-1 lg:grid-cols-2 gap-10">
          {filtrades.map(({ v }, i) => (
            <li key={i}>
              <FetCard v={v} />
            </li>
          ))}
        </ul>
      ) : (
        <Buit text="Cap afirmació amb aquests filtres." />
      )}
    </div>
  );
}
