"use client";

/**
 * Pestanya «Compromisos» de la transversal: balanç calculat per Clio (per
 * estat i per grup, vençuts i propers venciments) i les verificacions que va
 * aplicar aquesta versió. El detall es gestiona a la secció Compromisos.
 */

import { AlertTriangle, ArrowRight, CalendarClock } from "lucide-react";
import { ESTAT_COMPROMIS, ESTAT_COMPROMIS_LABEL, type EstatCompromis, type MultiResponse } from "@/lib/municipi-plens-ia";
import { ActionButton } from "@/components/municipi/tauler/ui";
import { EstatCompromisBadge, GrupRef, PleRef, dataCurta, numCompromis } from "../comu";
import { BarraApilada, Bloc, Buit, Llegenda } from "./grafics";
import { pctText } from "./etiquetes";

const COLOR_ESTAT: Record<EstatCompromis, string> = {
  PENDENT_VERIFICACIO: "#fbbf24",
  EN_CURS: "#0ea5e9",
  COMPLERT: "#10b981",
  PARCIAL: "#14b8a6",
  INCOMPLERT: "#ef4444",
  DESCARTAT: "#94a3b8",
};

export function TabCompromisos({ d, onObreCompromis }: { d: MultiResponse; onObreCompromis: (id: string | null) => void }) {
  const c = d.calcul.balancCompromisos;
  const a = d.vigent!;
  const segments = (pe: Record<EstatCompromis, number>) => ESTAT_COMPROMIS.map((e) => ({ clau: e, label: ESTAT_COMPROMIS_LABEL[e], valor: pe[e], color: COLOR_ESTAT[e] }));

  if (!c.total) {
    return (
      <Bloc titol="Compromisos">
        <Buit text="Encara no hi ha compromisos registrats. Es creen en acceptar l'anàlisi d'un ple." />
      </Bloc>
    );
  }

  return (
    <div className="space-y-12">
      <Bloc
        titol="Balanç dels compromisos"
        subtitol="Calculat per Clio ara mateix. Compliment = (complerts + ½ parcials) / compromisos avaluats."
        accions={
          <ActionButton size="sm" variant="secondary" onClick={() => onObreCompromis(null)}>
            Obre els compromisos <ArrowRight size={13} aria-hidden />
          </ActionButton>
        }
      >
        <dl className="grid grid-cols-2 md:grid-cols-4 gap-8 mb-12">
          {[
            ["Compromisos", String(c.total)],
            ["Compliment", pctText(c.pctCompliment)],
            ["Resolts", pctText(c.pctResolts)],
            ["Vençuts", String(c.vencuts.length)],
          ].map(([l, v]) => (
            <div key={l} className="rounded-small bg-background px-10 py-8">
              <dt className="text-[11px] text-text-secondary">{l}</dt>
              <dd className="mt-2 text-[18px] font-bold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        <BarraApilada label="Compromisos per estat" segments={segments(c.perEstat)} alt={14} />
        <div className="mt-8">
          <Llegenda items={ESTAT_COMPROMIS.filter((e) => c.perEstat[e] > 0).map((e) => ({ label: `${ESTAT_COMPROMIS_LABEL[e]} (${c.perEstat[e]})`, color: COLOR_ESTAT[e] }))} />
        </div>
        {c.perGrup.length > 0 && (
          <ul className="mt-14 space-y-8">
            {c.perGrup.map((g) => (
              <li key={g.grupId ?? "sense"} className="grid grid-cols-[110px_minmax(0,1fr)_96px] items-center gap-8">
                {g.grupId ? <GrupRef id={g.grupId} /> : <span className="text-[12px] text-text-tertiary">Sense grup</span>}
                <BarraApilada label={`Compromisos del grup`} segments={segments(g.perEstat)} alt={10} />
                <span className="text-[11px] tabular-nums text-text-secondary text-right whitespace-nowrap">
                  {g.total} · {pctText(g.pctCompliment)}
                  {g.vencuts ? <span className="text-red-700"> · {g.vencuts} venç.</span> : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Bloc>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-12 items-start">
        <Bloc titol="Vençuts" subtitol="Oberts amb la data prevista passada.">
          {c.vencuts.length ? (
            <ul className="divide-y divide-border">
              {c.vencuts.slice(0, 20).map((k) => (
                <li key={k.id} className="py-8">
                  <button type="button" onClick={() => onObreCompromis(k.id)} className="w-full text-left space-y-3 rounded-small hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
                    <span className="flex flex-wrap items-center gap-6">
                      <span className="text-[11px] font-bold tabular-nums text-text-secondary">{numCompromis(k.numero)}</span>
                      <span className="inline-flex items-center gap-4 text-[11px] font-semibold text-red-700">
                        <AlertTriangle size={11} aria-hidden /> {k.diesRetard === 1 ? "1 dia de retard" : `${k.diesRetard} dies de retard`}
                      </span>
                      <EstatCompromisBadge estat={k.estat} className="ml-auto" />
                    </span>
                    <span className="block text-[12px] text-text-primary line-clamp-2">{k.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Buit text="Cap compromís vençut." />
          )}
        </Bloc>
        <Bloc titol="Vencen aviat" subtitol="Propers 60 dies.">
          {c.propers.length ? (
            <ul className="divide-y divide-border">
              {c.propers.slice(0, 20).map((k) => (
                <li key={k.id} className="py-8">
                  <button type="button" onClick={() => onObreCompromis(k.id)} className="w-full text-left space-y-3 rounded-small hover:bg-background">
                    <span className="flex flex-wrap items-center gap-6">
                      <span className="text-[11px] font-bold tabular-nums text-text-secondary">{numCompromis(k.numero)}</span>
                      <span className="inline-flex items-center gap-4 text-[11px] text-amber-800">
                        <CalendarClock size={11} aria-hidden /> {dataCurta(k.dataPrevista)} · {k.diesFalten === 0 ? "avui" : `falten ${k.diesFalten} dies`}
                      </span>
                    </span>
                    <span className="block text-[12px] text-text-primary line-clamp-2">{k.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Buit text="Cap venciment proper." />
          )}
        </Bloc>
      </div>

      <Bloc titol="Verificacions d'aquesta versió" subtitol="S'han aplicat a la secció Compromisos en acceptar la transversal (les decisions manuals posteriors tenen prioritat).">
        {a.verificacionsCompromisos.length ? (
          <ul className="space-y-8">
            {a.verificacionsCompromisos.map((v, i) => (
              <li key={i} className="rounded-small border border-border px-10 py-8 space-y-4">
                <div className="flex flex-wrap items-center gap-6">
                  <button type="button" onClick={() => onObreCompromis(v.compromisId)} className="text-[12px] font-semibold text-brand hover:underline">
                    Obre el compromís
                  </button>
                  <EstatCompromisBadge estat={v.estat} className="ml-auto" />
                </div>
                <p className="text-[12px] text-text-secondary break-words">{v.nota}</p>
                {v.pleId && <PleRef id={v.pleId} />}
              </li>
            ))}
          </ul>
        ) : (
          <Buit text="Aquesta versió no ha verificat cap compromís." />
        )}
      </Bloc>
    </div>
  );
}
