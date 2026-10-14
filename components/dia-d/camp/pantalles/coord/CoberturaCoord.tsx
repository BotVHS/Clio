"use client";

/**
 * Cobertura de les meses de l'àmbit del coordinador: KPI, filtres i col·legis (pitjor
 * cobertura primer) amb cada mesa, els seus interventors i hora de check-in, incidències
 * obertes i estat de l'acta.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, Circle, RefreshCw, Search, Siren, UserX } from "lucide-react";
import { DIAD_ETIQUETES, DIAD_RUTES, DIAD_SONDEIG, type CoberturaCoordResposta, type EstatCobertura } from "@/lib/diad-contracte";
import { api, ErrorApi, missatgeError } from "../../api";
import { useRellotge } from "../../comuns";
import { fa, hora, nombre } from "../../format";
import { desaDada, llegeixDada } from "../../magatzem";
import { normalitzaText } from "@/lib/diad-core";
import { Avis, BarraProgres, BotoCamp, CapcaleraPantalla, Esquelet, EstatBuit, EstatError, Pill, type ToPill } from "../../ui";

type Filtre = "totes" | "SENSE_INTERVENTOR" | "ASSIGNADA" | "incidencies" | "prioritaries";

const ESTAT: Record<EstatCobertura, { to: ToPill; icona: typeof Circle }> = {
  COBERTA: { to: "ok", icona: CheckCircle2 },
  ASSIGNADA: { to: "avis", icona: AlertTriangle },
  ABSENT: { to: "error", icona: UserX },
  SENSE_INTERVENTOR: { to: "error", icona: UserX },
};

export function CoberturaCoord() {
  const ara = useRellotge(30_000);
  const [dades, setDades] = useState<CoberturaCoordResposta | null>(null);
  const [error, setError] = useState<ErrorApi | null>(null);
  const [filtre, setFiltre] = useState<Filtre>("totes");
  const [q, setQ] = useState("");

  const carrega = useCallback(async () => {
    try {
      const r = await api<CoberturaCoordResposta>(DIAD_RUTES.public.coordCobertura);
      setDades(r);
      setError(null);
      void desaDada("coord-cobertura", r);
    } catch (e) {
      setError(e instanceof ErrorApi ? e : new ErrorApi("Error", 0, "XARXA"));
    }
  }, []);

  useEffect(() => {
    void llegeixDada<CoberturaCoordResposta>("coord-cobertura").then((c) => c && setDades((d) => d ?? c));
    void carrega();
    const t = setInterval(() => document.visibilityState === "visible" && void carrega(), DIAD_SONDEIG.camp);
    return () => clearInterval(t);
  }, [carrega]);

  const colegis = useMemo(() => {
    if (!dades) return [];
    const t = normalitzaText(q);
    return dades.colegis
      .map((c) => ({
        ...c,
        meses: c.meses.filter((m) =>
          filtre === "totes" ? true : filtre === "incidencies" ? m.incidenciesObertes > 0 : filtre === "prioritaries" ? m.prioritaria : filtre === "SENSE_INTERVENTOR" ? m.estat === "SENSE_INTERVENTOR" || m.estat === "ABSENT" : m.estat === filtre
        ),
      }))
      .filter((c) => c.meses.length && (!t || normalitzaText(`${c.nom} ${c.municipiIne} ${c.meses.map((m) => m.codi).join(" ")}`).includes(t)));
  }, [dades, filtre, q]);

  if (error?.status === 403) return <EstatBuit icona={UserX} titol="No tens cap àmbit de coordinació" />;

  const k = dades?.kpis;
  const pct = k && k.meses ? (k.cobertes / k.meses) * 100 : 0;

  return (
    <>
      <CapcaleraPantalla
        titol="Cobertura"
        subtitol={dades ? `${dades.ambits.map((a) => a.etiqueta).join(" · ")} · actualitzat ${fa(dades.generatAt, ara)}` : undefined}
        enrere="/coord"
        accions={
          <button type="button" onClick={() => void carrega()} aria-label="Actualitza la cobertura" className="flex h-[44px] w-[44px] items-center justify-center rounded-small border-2 border-border">
            <RefreshCw size={18} aria-hidden="true" />
          </button>
        }
      />
      {error && dades && (
        <div className="mb-12">
          <Avis to="avis" titol="No s'ha pogut actualitzar">
            {missatgeError(error)} Mostrem l&apos;última còpia.
          </Avis>
        </div>
      )}
      {!dades && !error && <Esquelet className="h-[140px]" />}
      {!dades && error && <EstatError text={missatgeError(error)} onReintenta={() => void carrega()} />}

      {k && (
        <div className="mb-16 rounded-card border border-border bg-surface p-14 shadow-card">
          <div className="flex items-baseline justify-between gap-8">
            <p className="text-[14px] font-semibold text-text-primary">Meses cobertes (amb check-in)</p>
            <p className="text-[20px] font-bold tabular-nums">
              {nombre(k.cobertes)} / {nombre(k.meses)}
            </p>
          </div>
          <BarraProgres valor={pct} etiqueta={`${k.cobertes} de ${k.meses} meses cobertes`} to={pct >= 90 ? "ok" : pct >= 60 ? "avis" : "error"} className="mt-8" />
          <div className="mt-12 grid grid-cols-3 gap-8 text-center">
            <div>
              <p className="text-[18px] font-bold tabular-nums">{nombre(k.ambInterventor)}</p>
              <p className="text-[12px] text-text-secondary">Amb interventor</p>
            </div>
            <div>
              <p className={`text-[18px] font-bold tabular-nums ${k.senseInterventor ? "text-red-700" : ""}`}>{nombre(k.senseInterventor)}</p>
              <p className="text-[12px] text-text-secondary">Sense interventor</p>
            </div>
            <div>
              <p className={`text-[18px] font-bold tabular-nums ${k.prioritariesSenseInterventor ? "text-red-700" : ""}`}>{nombre(k.prioritariesSenseInterventor)}</p>
              <p className="text-[12px] text-text-secondary">Prioritàries sense</p>
            </div>
          </div>
          {dades.mesesSenseColegi > 0 && <p className="mt-8 text-[12px] text-amber-800">{dades.mesesSenseColegi} meses sense col·legi assignat no es mostren a la llista.</p>}
        </div>
      )}

      {dades && (
        <>
          <div className="relative mb-8">
            <Search size={18} className="pointer-events-none absolute left-12 top-1/2 -translate-y-1/2 text-text-secondary" aria-hidden="true" />
            <label htmlFor="cerca-cob" className="sr-only">
              Cerca un col·legi o una mesa
            </label>
            <input id="cerca-cob" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Col·legi, municipi o mesa" className="h-[48px] w-full rounded-small border-2 border-text-secondary/40 bg-surface pl-40 pr-12 text-[16px] focus:border-brand focus:outline-none" />
          </div>
          <div role="group" aria-label="Filtre" className="-mx-16 mb-12 flex gap-8 overflow-x-auto px-16 pb-2 hide-scrollbar">
            {(
              [
                ["totes", "Totes"],
                ["SENSE_INTERVENTOR", "Sense ningú"],
                ["ASSIGNADA", "Sense check-in"],
                ["incidencies", "Amb incidències"],
                ["prioritaries", "Prioritàries"],
              ] as const
            ).map(([v, t]) => (
              <button key={v} type="button" aria-pressed={filtre === v} onClick={() => setFiltre(v)} className={`min-h-[44px] shrink-0 rounded-pill border-2 px-14 text-[14px] font-semibold ${filtre === v ? "border-brand bg-brand text-white" : "border-border bg-surface"}`}>
                {t}
              </button>
            ))}
          </div>

          {colegis.length === 0 ? (
            <EstatBuit icona={CheckCircle2} titol={dades.colegis.length ? "Cap mesa coincideix amb el filtre" : "Encara no hi ha col·legis carregats al teu àmbit"}>
              {filtre !== "totes" && (
                <BotoCamp mida="lg" variant="secundari" onClick={() => setFiltre("totes")}>
                  Mostra-les totes
                </BotoCamp>
              )}
            </EstatBuit>
          ) : (
            <ul className="flex flex-col gap-10">
              {colegis.map((c) => {
                const forats = c.meses.filter((m) => m.estat === "SENSE_INTERVENTOR" || m.estat === "ABSENT").length;
                return (
                  <li key={c.id}>
                    <details className="group rounded-card border border-border bg-surface shadow-card" open={forats > 0 && colegis.length <= 8}>
                      <summary className="flex min-h-[64px] cursor-pointer list-none items-center gap-10 px-14 py-10">
                        <div className="min-w-0 flex-1">
                          <p className="text-[15px] font-semibold text-text-primary">{c.nom}</p>
                          <p className="text-[12px] text-text-secondary">
                            {c.meses.length} {c.meses.length === 1 ? "mesa" : "meses"}
                            {forats ? ` · ${forats} sense cobrir` : " · totes amb interventor"}
                          </p>
                        </div>
                        <div className="flex flex-wrap justify-end gap-3" aria-hidden="true">
                          {c.meses.slice(0, 12).map((m) => (
                            <span key={m.id} className={`h-[14px] w-[14px] rounded-[3px] ${m.estat === "COBERTA" ? "bg-emerald-500" : m.estat === "ASSIGNADA" ? "bg-amber-400" : "bg-red-600"}`} />
                          ))}
                        </div>
                        <ChevronDown size={18} className="shrink-0 text-text-secondary transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
                      </summary>
                      <ul className="border-t border-border">
                        {c.meses.map((m) => {
                          const e = ESTAT[m.estat];
                          return (
                            <li key={m.id} className="border-b border-border px-14 py-10 last:border-b-0">
                              <div className="flex flex-wrap items-center gap-6">
                                <span className="font-mono text-[14px] font-semibold text-text-primary">{m.codi.split("-").slice(2).join("-")}</span>
                                <Pill to={e.to} icona={e.icona}>
                                  {DIAD_ETIQUETES.estatCobertura[m.estat]}
                                </Pill>
                                {m.prioritaria && <Pill to="marca">Prioritària</Pill>}
                                {m.incidenciesObertes > 0 && (
                                  <Pill to="error" icona={Siren}>
                                    {m.incidenciesObertes} {m.incidenciesObertes === 1 ? "incidència" : "incidències"}
                                  </Pill>
                                )}
                                {m.actaEstat && <Pill to={m.actaEstat === "VALIDADA" ? "ok" : m.actaEstat === "AMB_DISCREPANCIES" ? "error" : "curs"}>Acta: {DIAD_ETIQUETES.estatActa[m.actaEstat]}</Pill>}
                              </div>
                              {m.interventors.length > 0 ? (
                                <ul className="mt-6 text-[13px] text-text-primary">
                                  {m.interventors.map((i) => (
                                    <li key={i.nom}>
                                      {i.nom} · {i.checkinAt ? `check-in a les ${hora(i.checkinAt)}` : <span className="text-amber-800">sense check-in</span>}
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                <p className="mt-6 text-[13px] font-medium text-red-700">Cap interventor assignat</p>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </details>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </>
  );
}
