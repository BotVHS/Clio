"use client";

/**
 * Radar d'oportunitat: rànquing de municipis per una puntuació territorial agregada
 * (població, vot de referència, veïns forts, militància agregada, presència). Orientatiu:
 * no perfila persones.
 */

import { useState } from "react";
import Link from "next/link";
import { Info, Map as MapIcon, Radar } from "lucide-react";
import { ATLES_API, type AtlesRadarResposta } from "@/lib/atles-contracte";
import { ambParams, useAtlesDades } from "@/components/atles/fitxa/base/api";
import { BarraProgres, Carregant, EstatBadge, EstatBuit, EstatError, Interruptor, Panell } from "@/components/atles/fitxa/base/ui";
import { nombre } from "@/components/atles/fitxa/base/format";

const FACTORS = [
  ["poblacio", "Població"],
  ["vot", "Vot"],
  ["veins", "Veïns"],
  ["militancia", "Militància"],
  ["presencia", "Presència"],
] as const;

export function RadarOportunitat({ ambitId }: { ambitId: string | null }) {
  const [senseP, setSenseP] = useState(true);
  const [limit, setLimit] = useState(30);
  const { dades, error, carregant, recarrega } = useAtlesDades<AtlesRadarResposta>(ambParams(ATLES_API.radar, { ambit: ambitId, limit, nomesSensePresencia: senseP }));

  return (
    <Panell
      titol="Radar d'oportunitat"
      icona={Radar}
      padding="p-0"
      sub="On té més sentit créixer abans de les municipals."
      accions={<Interruptor actiu={senseP} onChange={setSenseP} etiqueta="Només municipis sense presència" descripcio="" />}
    >
      {dades && (
        <p className="flex gap-6 px-14 py-10 text-[12px] text-text-secondary border-b border-border">
          <Info size={13} className="shrink-0 mt-[1px] text-text-tertiary" aria-hidden="true" />
          <span>
            {dades.nota} Pesos: {FACTORS.map(([k, t]) => `${t.toLowerCase()} ${Math.round(dades.pesos[k] * 100)} %`).join(", ")}; radi de veïnatge {dades.radiKm} km.
          </span>
        </p>
      )}
      {carregant && !dades ? (
        <div className="p-12">
          <Carregant files={6} />
        </div>
      ) : error && !dades ? (
        <div className="p-12">
          <EstatError error={error} onReintenta={recarrega} />
        </div>
      ) : !dades?.files.length ? (
        <div className="p-16">
          <EstatBuit compacte icona={Radar} titol="No hi ha municipis per puntuar amb aquests filtres" />
        </div>
      ) : (
        <>
          <ol className="divide-y divide-border">
            {dades.files.map((f, i) => (
              <li key={f.ambitId} className="grid grid-cols-[28px_1fr] md:grid-cols-[28px_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.6fr)_auto] items-center gap-x-10 gap-y-4 px-14 py-10">
                <span className="text-[12px] tabular-nums text-text-tertiary text-right">{i + 1}</span>
                <div className="min-w-0">
                  <Link href={`/atles/ambit/${encodeURIComponent(f.ambitId)}`} className="text-[13px] font-semibold text-text-primary hover:text-brand hover:underline">
                    {f.nom}
                  </Link>
                  <p className="text-[11px] text-text-tertiary truncate">
                    {[f.comarcaNom, f.poblacio ? `${nombre(f.poblacio)} hab.` : null, f.veinsForts ? `${f.veinsForts} veïns forts` : null].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <div className="col-start-2 md:col-start-auto">{f.estat ? <EstatBadge petit nom={f.estat.nom} color={f.estat.color} /> : null}</div>
                <div className="col-start-2 md:col-start-auto flex items-center gap-8">
                  <BarraProgres valor={f.puntuacio} etiqueta={`Puntuació de ${f.nom}`} textValor={`${f.puntuacio} sobre 100`} />
                  <span className="w-[28px] text-right text-[13px] font-bold tabular-nums text-text-primary">{f.puntuacio}</span>
                  <details className="relative">
                    <summary className="cursor-pointer list-none text-[11px] text-text-tertiary hover:text-text-primary px-4 min-h-[28px] flex items-center" aria-label={`Factors de ${f.nom}`}>
                      <Info size={13} aria-hidden="true" />
                    </summary>
                    <div className="absolute right-0 z-20 mt-4 w-[200px] rounded-small border border-border bg-surface p-10 shadow-card-md">
                      {FACTORS.map(([k, t]) => (
                        <p key={k} className="flex justify-between text-[11px]">
                          <span className="text-text-secondary">{t}</span>
                          <span className="tabular-nums">{Math.round(f.factors[k] * 100)}</span>
                        </p>
                      ))}
                    </div>
                  </details>
                </div>
                <Link href={`/atles?sel=${encodeURIComponent(f.ambitId)}`} aria-label={`Veure ${f.nom} al mapa`} className="hidden md:inline-flex h-[32px] w-[32px] items-center justify-center rounded-small text-text-tertiary hover:text-brand hover:bg-background">
                  <MapIcon size={14} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ol>
          {dades.files.length >= limit && (
            <div className="p-12 border-t border-border text-center">
              <button type="button" className="text-[12px] font-semibold text-brand hover:underline min-h-[32px]" onClick={() => setLimit((l) => l + 30)}>
                Mostra&apos;n més
              </button>
            </div>
          )}
        </>
      )}
    </Panell>
  );
}
