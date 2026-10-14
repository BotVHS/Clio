"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Activity, AlertTriangle, ArrowRight, CalendarClock, CheckCircle2, Circle, CircleDot, Flag } from "lucide-react";
import { DIAD_RUTES, type AssignacionsResposta, type Candidatura, type CoordinacionsResposta, type FitaCalendari } from "@/lib/diad-contracte";
import { diadFetch } from "../api";
import { claus, useDiaD, useEleccio } from "../DiaDContext";
import { diesFins, fmtDataCurta, fmtPct, textDiesFins } from "../format";
import { Avis, BarraProgres, EsqueletLlista, EstatError, Panell, StatusPill } from "../ui";
import { passosPreparacio, progresGlobal, queFalta, type EstatPas } from "./passos";

const ICONA_PAS: Record<EstatPas, typeof CheckCircle2> = { fet: CheckCircle2, parcial: CircleDot, pendent: Circle };
const COLOR_PAS: Record<EstatPas, string> = { fet: "text-emerald-600", parcial: "text-amber-600", pendent: "text-text-tertiary" };
const TEXT_PAS: Record<EstatPas, string> = { fet: "Fet", parcial: "En curs", pendent: "Pendent" };

export function PanellPreparacio() {
  const { eleccioId, can } = useDiaD();
  const qe = useEleccio();
  const k = claus(eleccioId);
  const qc = useQuery({ queryKey: k.candidatures, queryFn: () => diadFetch<{ items: Candidatura[] }>(DIAD_RUTES.candidatures(eleccioId)) });
  const qa = useQuery({
    queryKey: k.assignacions({ resum: true }),
    queryFn: () => diadFetch<AssignacionsResposta>(`${DIAD_RUTES.assignacions(eleccioId)}?rol=COORDINADOR`),
    enabled: can("diad.persones"),
  });
  const qco = useQuery({ queryKey: k.coordinacions({}), queryFn: () => diadFetch<CoordinacionsResposta>(DIAD_RUTES.coordinacions(eleccioId)), enabled: can("diad.coordinacio") });

  if (qe.isLoading) return <EsqueletLlista files={4} alcada="h-[96px]" etiqueta="Carregant la preparació…" />;
  if (qe.isError || !qe.data) return <EstatError error={qe.error} onRetry={() => qe.refetch()} />;
  const e = qe.data;
  const dies = diesFins(e.data);
  const passos = passosPreparacio({
    ...e.comptadors,
    candidaturaPropia: qc.data ? qc.data.items.some((c) => c.propia) : null,
    mesesAmbInterventor: qa.data ? qa.data.resum.mesesAmbInterventor : null,
    municipisAmbMeses: qco.data?.cobertura.municipisAmbMeses ?? null,
    municipisAmbCoordinador: qco.data?.cobertura.municipisAmbCoordinador ?? null,
    terminiInterventorsTancat: e.terminiInterventorsTancat,
  });
  const global = progresGlobal(passos);
  const falta = queFalta(passos);
  const directe = e.estat === "ACTIVA" || e.estat === "ESCRUTINI";
  const base = `/dia-d/${eleccioId}`;

  return (
    <div className="space-y-16">
      {directe && can("diad.warroom") && (
        <Avis
          to="ok"
          icona={Activity}
          accio={
            <Link href={`${base}/war-room`} className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small bg-brand text-white text-[12px] font-semibold hover:bg-brand-hover">
              Obre el war room <ArrowRight size={13} aria-hidden="true" />
            </Link>
          }
        >
          <strong>El Dia D és en directe.</strong> El seguiment de la jornada es fa des del war room.
        </Avis>
      )}
      {e.terminiInterventorsTancat && e.estat === "PREPARACIO" && (
        <Avis to="avis" icona={AlertTriangle}>
          Ha passat el termini de nomenament d&apos;interventors (3 dies abans, art. 78.1 LOREG). Ja només es poden afegir apoderats; els canvis d&apos;interventors requereixen permís de configuració i queden auditats.
        </Avis>
      )}

      <div className="grid gap-16 lg:grid-cols-3">
        <Panell className="lg:col-span-2" titol="Preparació global" icona={Flag} sub={`${textDiesFins(dies)} · ${fmtDataCurta(e.data)}`}>
          <div className="flex items-end justify-between gap-12 mb-8">
            <p className="text-[28px] font-bold tabular-nums text-text-primary leading-none">{fmtPct(global, 0)}</p>
            <p className="text-[12px] text-text-secondary text-right">{passos.filter((p) => p.estat === "fet").length} de {passos.length} apartats complets</p>
          </div>
          <BarraProgres valor={global} etiqueta="Preparació global" to={global >= 90 ? "ok" : global >= 50 ? "avis" : "marca"} alcada="h-[10px]" />
          <ul className="mt-16 grid gap-8 sm:grid-cols-2">
            {passos.map((p) => {
              const Icona = ICONA_PAS[p.estat];
              return (
                <li key={p.id}>
                  <Link href={p.seg ? `${base}/${p.seg}` : base} className="group flex items-start gap-10 rounded-small border border-border p-12 hover:border-text-tertiary hover:bg-background transition-colors h-full">
                    <Icona size={18} className={`${COLOR_PAS[p.estat]} shrink-0 mt-[1px]`} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-8">
                        <span className="text-[13px] font-semibold text-text-primary">{p.titol}</span>
                        <span className="sr-only">{TEXT_PAS[p.estat]}</span>
                        <span className="text-[11px] tabular-nums text-text-secondary" aria-hidden="true">
                          {p.progres} %
                        </span>
                      </span>
                      <span className="block text-[12px] text-text-secondary mt-2">{p.detall}</span>
                      <BarraProgres valor={p.progres} etiqueta={`Progrés: ${p.titol}`} to={p.estat === "fet" ? "ok" : p.estat === "parcial" ? "avis" : "neutre"} alcada="h-[4px]" className="mt-8" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Panell>

        <Panell titol="Què falta" icona={AlertTriangle}>
          {falta.length === 0 ? (
            <p className="flex items-center gap-8 text-[13px] text-emerald-800">
              <CheckCircle2 size={16} aria-hidden="true" /> Tot preparat. Fes un simulacre d&apos;escalada abans del dia.
            </p>
          ) : (
            <ol className="space-y-2">
              {falta.map((p, i) => (
                <li key={p.id} className="flex items-center gap-8">
                  <span className="w-[20px] h-[20px] rounded-pill bg-background border border-border text-[11px] font-bold text-text-secondary flex items-center justify-center shrink-0 tabular-nums">{i + 1}</span>
                  <Link href={`${base}/${p.seg}`} className="inline-flex min-h-[32px] items-center text-[13px] text-brand font-medium hover:underline">
                    {p.accio}
                  </Link>
                </li>
              ))}
            </ol>
          )}
          {can("diad.coordinacio", "EDIT") && (
            <div className="mt-16 pt-12 border-t border-border">
              <Link href={`${base}/coordinacio#simulacre`} className="inline-flex min-h-[32px] items-center gap-6 text-[13px] font-medium text-brand hover:underline">
                Fes un simulacre d&apos;escalada <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          )}
        </Panell>
      </div>

      <Calendari fites={e.calendari} />
    </div>
  );
}

function Calendari({ fites }: { fites: FitaCalendari[] }) {
  const ordenades = [...fites].sort((a, b) => a.data.localeCompare(b.data) || (a.hora ?? "").localeCompare(b.hora ?? ""));
  const properaIdx = ordenades.findIndex((f) => diesFins(f.data) >= 0);
  return (
    <Panell titol="Calendari legal" icona={CalendarClock} sub="Terminis calculats a partir de la data de la votació (LOREG)">
      {ordenades.length === 0 ? (
        <p className="text-[13px] text-text-secondary">No hi ha fites per a aquest tipus d&apos;elecció.</p>
      ) : (
        <ol className="relative space-y-0">
          {ordenades.map((f, i) => {
            const d = diesFins(f.data);
            const passada = d < 0;
            const propera = i === properaIdx;
            return (
              <li key={f.id} className={`relative grid grid-cols-[88px_1fr] sm:grid-cols-[120px_1fr] gap-12 py-10 border-b border-border last:border-b-0 ${passada ? "opacity-60" : ""}`}>
                <div className="text-[12px] tabular-nums">
                  <p className={`font-semibold ${propera ? "text-brand" : "text-text-primary"}`}>{fmtDataCurta(f.data)}</p>
                  <p className="text-text-secondary">{f.hora ?? (f.offsetDies === 0 ? "Dia D" : `T${f.offsetDies > 0 ? "+" : ""}${f.offsetDies}`)}</p>
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-6">
                    <p className="text-[13px] font-semibold text-text-primary">{f.titol}</p>
                    {f.critica && !passada && (
                      <StatusPill to="avis" petita>
                        Crítica
                      </StatusPill>
                    )}
                    {propera && (
                      <StatusPill to="marca" petita senseIcona>
                        Propera · {textDiesFins(d).toLowerCase()}
                      </StatusPill>
                    )}
                  </div>
                  <p className="text-[12px] text-text-secondary mt-2">{f.accio}</p>
                  <p className="text-[11px] text-text-secondary mt-2">{f.base}</p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Panell>
  );
}
