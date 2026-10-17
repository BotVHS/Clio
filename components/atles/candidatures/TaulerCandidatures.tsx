"use client";

/**
 * Tauler de candidatures d'una elecció (/atles/candidatures): per estat del flux de
 * designació (kanban a escriptori, llista a mòbil) o en taula, amb necessitats de persones.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BadgeCheck, Columns3, Crown, ListOrdered, Search, Table2 } from "lucide-react";
import { normalitza } from "@/lib/atles-noms";
import { ATLES_API, type AtlesCandidaturaResum, type AtlesCandidaturesLlista } from "@/lib/atles-contracte";
import { ambParams, useAtlesDades } from "@/components/atles/fitxa/base/api";
import { eleccioActiva, useConfiguracio, useEleccions } from "@/components/atles/fitxa/base/configuracio";
import { BarraProgres, CLASSE_CAMP, CapcaleraPagina, Carregant, EstatBadge, EstatBuit, EstatError, Pill, Segmentat, Xifra } from "@/components/atles/fitxa/base/ui";
import { nombre } from "@/components/atles/fitxa/base/format";

type Vista = "kanban" | "taula";

export function TaulerCandidatures() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const { dades: eleccions, error: errEl, recarrega: recEl } = useEleccions();
  const { dades: config } = useConfiguracio();
  const eleccioId = sp.get("eleccio") ?? (eleccions ? eleccioActiva(eleccions)?.id ?? null : null);
  const { dades, error, carregant, recarrega } = useAtlesDades<AtlesCandidaturesLlista>(eleccioId ? ambParams(ATLES_API.candidatures, { eleccio: eleccioId }) : null);
  const [vista, setVista] = useState<Vista>("kanban");
  const [q, setQ] = useState("");
  const [estat, setEstat] = useState("");
  useEffect(() => setEstat(""), [eleccioId]);

  const estats = useMemo(() => (config?.estatsCandidatura ?? []).filter((e) => e.actiu).sort((a, b) => a.ordre - b.ordre), [config]);
  const filtrades = useMemo(() => {
    const nq = normalitza(q);
    return (dades?.candidatures ?? []).filter((c) => (!nq || normalitza(`${c.ambit.nom} ${c.capDeLlista?.nom ?? ""}`).includes(nq)) && (!estat || c.estat.clau === estat));
  }, [dades, q, estat]);
  const columnes = useMemo(() => {
    const amb = estats.filter((e) => (dades?.perEstat[e.clau] ?? 0) > 0 || ["ESBORRANY", "PROPOSADA_JUNTA_LOCAL", "APROVADA_COMITE_GOVERN", "PRESENTADA_JEZ"].includes(e.clau));
    return amb.map((e) => ({ estat: e, files: filtrades.filter((c) => c.estat.clau === e.clau).sort((a, b) => (b.poblacio ?? 0) - (a.poblacio ?? 0)) }));
  }, [estats, filtrades, dades]);

  const n = dades?.necessitats;
  const total = dades?.candidatures.length ?? 0;

  return (
    <div className="max-w-[1400px] w-full mx-auto space-y-16 pb-40">
      <CapcaleraPagina
        titol="Candidatures"
        icona={ListOrdered}
        descripcio="Seguiment de les llistes municipals i del flux de designació: junta local, Comitè de Govern, impugnació i Junta Electoral de Zona."
        accions={
          eleccions && eleccions.length > 1 ? (
            <select
              aria-label="Elecció"
              value={eleccioId ?? ""}
              onChange={(e) => router.replace(`${pathname}?eleccio=${e.target.value}`, { scroll: false })}
              className={`${CLASSE_CAMP} w-[220px]`}
            >
              {eleccions.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nom}
                  {e.activa ? " (activa)" : ""}
                </option>
              ))}
            </select>
          ) : undefined
        }
      />

      {errEl ? (
        <EstatError error={errEl} onReintenta={recEl} />
      ) : eleccions && !eleccioId ? (
        <EstatBuit icona={ListOrdered} titol="No hi ha cap elecció activa" accio={<Link href="/atles/eleccions" className="text-[13px] font-semibold text-brand hover:underline">Ves a Eleccions</Link>} />
      ) : carregant && !dades ? (
        <Carregant text="Carregant les candidatures…" files={8} />
      ) : error && !dades ? (
        <EstatError error={error} onReintenta={recarrega} titol="No s'han pogut carregar les candidatures" />
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-10">
            <Xifra etiqueta="Candidatures" valor={nombre(total)} to="marca" />
            <Xifra etiqueta="Amb cap de llista" valor={nombre(dades?.candidatures.filter((c) => c.capDeLlista).length ?? 0)} nota={`${nombre(dades?.candidatures.filter((c) => c.capConfirmat).length ?? 0)} confirmats`} />
            <Xifra etiqueta="Llistes completes" valor={nombre(dades?.candidatures.filter((c) => c.completa).length ?? 0)} />
            <Xifra etiqueta="Titulars que falten" valor={nombre(n?.deficitTitulars ?? 0)} nota={n ? `${nombre(n.titularsConfirmats)} de ${nombre(n.titularsNecessaris)} confirmats` : undefined} to={n?.deficitTitulars ? "avis" : "ok"} />
          </div>

          {total === 0 ? (
            <EstatBuit
              icona={ListOrdered}
              titol="Encara no hi ha candidatures"
              text="Crea-les des de la fitxa de cada municipi (pestanya Candidatura). El tauler d'alertes mostra els municipis prioritaris sense cap de llista."
              accio={<Link href="/atles/alertes?vista=alertes" className="text-[13px] font-semibold text-brand hover:underline">Veure les alertes</Link>}
            />
          ) : (
            <>
              <div className="flex flex-col md:flex-row gap-8 md:items-center">
                <div className="relative flex-1">
                  <Search size={14} className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" aria-hidden="true" />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca per municipi o cap de llista…" aria-label="Cerca candidatures" className={`${CLASSE_CAMP} pl-32`} />
                </div>
                <select value={estat} onChange={(e) => setEstat(e.target.value)} aria-label="Filtra per estat" className={`${CLASSE_CAMP} md:w-[260px]`}>
                  <option value="">Tots els estats</option>
                  {estats.map((e) => (
                    <option key={e.clau} value={e.clau}>
                      {e.nom} ({dades?.perEstat[e.clau] ?? 0})
                    </option>
                  ))}
                </select>
                <div className="hidden md:block">
                  <Segmentat<Vista>
                    etiqueta="Vista"
                    valor={vista}
                    onChange={setVista}
                    opcions={[
                      { id: "kanban", label: "Per estat", icona: Columns3 },
                      { id: "taula", label: "Taula", icona: Table2 },
                    ]}
                  />
                </div>
              </div>

              {/* Mòbil sempre llista; escriptori kanban o taula */}
              <ul className="space-y-8 md:hidden">
                {filtrades.map((c) => (
                  <li key={c.id}>
                    <Targeta c={c} ambEstat />
                  </li>
                ))}
              </ul>
              {vista === "kanban" ? (
                <div className="hidden md:flex gap-12 overflow-x-auto pb-8">
                  {columnes.map(({ estat: e, files }) => (
                    <section key={e.clau} aria-label={`${e.nom}: ${files.length}`} className="w-[260px] min-[1280px]:w-auto min-[1280px]:min-w-[260px] min-[1280px]:flex-1 shrink-0 rounded-card bg-slate-200/50 border border-border p-8">
                      <header className="flex items-center justify-between gap-6 px-4 pb-8">
                        <EstatBadge petit nom={e.nom} color={e.color} multilinia />
                        <span className="shrink-0 text-[12px] font-semibold tabular-nums text-text-secondary">{files.length}</span>
                      </header>
                      {files.length === 0 ? (
                        <p className="px-4 py-12 text-center text-[12px] text-text-tertiary">Cap candidatura</p>
                      ) : (
                        <ul className="space-y-6">
                          {files.map((c) => (
                            <li key={c.id}>
                              <Targeta c={c} />
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  ))}
                </div>
              ) : (
                <div className="hidden md:block overflow-x-auto rounded-card border border-border bg-surface shadow-card">
                  <table className="w-full text-[13px]">
                    <thead className="bg-background text-[11px] uppercase tracking-[0.5px] text-text-secondary">
                      <tr>
                        <th scope="col" className="px-12 py-8 text-left font-semibold">Municipi</th>
                        <th scope="col" className="px-12 py-8 text-left font-semibold">Estat</th>
                        <th scope="col" className="px-12 py-8 text-left font-semibold">Cap de llista</th>
                        <th scope="col" className="px-12 py-8 text-left font-semibold">Llista</th>
                        <th scope="col" className="px-12 py-8 text-left font-semibold">Paritat</th>
                        <th scope="col" className="px-12 py-8 text-right font-semibold">Alertes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filtrades.map((c) => (
                        <tr key={c.id} className="hover:bg-background">
                          <th scope="row" className="px-12 py-8 text-left font-medium">
                            <Link href={`/atles/ambit/${encodeURIComponent(c.ambit.id)}?pestanya=candidatura`} className="text-text-primary hover:text-brand hover:underline">
                              {c.ambit.nom}
                            </Link>
                            {c.poblacio && <span className="block text-[11px] font-normal text-text-tertiary">{nombre(c.poblacio)} hab.</span>}
                          </th>
                          <td className="px-12 py-8"><EstatBadge petit nom={c.estat.nom} color={c.estat.color} /></td>
                          <td className="px-12 py-8 text-text-secondary">{c.capDeLlista ? `${c.capDeLlista.nom ?? "Designat"}${c.capConfirmat ? " ✓" : ""}` : "—"}</td>
                          <td className="px-12 py-8 min-w-[140px]">
                            <div className="flex items-center gap-6">
                              <BarraProgres valor={c.titulars} max={c.ple} etiqueta={`Llista de ${c.ambit.nom}`} textValor={`${c.titulars} de ${c.ple}`} alcada="h-[6px]" to={c.completa ? "ok" : "marca"} />
                              <span className="text-[11px] tabular-nums text-text-tertiary whitespace-nowrap">{c.titulars}/{c.ple}{c.suplents ? ` +${c.suplents}` : ""}</span>
                            </div>
                          </td>
                          <td className="px-12 py-8">{c.paritatOk ? <Pill to="ok">Correcta</Pill> : <Pill to="error">Revisar</Pill>}</td>
                          <td className="px-12 py-8 text-right tabular-nums">{c.alertes || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

function Targeta({ c, ambEstat }: { c: AtlesCandidaturaResum; ambEstat?: boolean }) {
  return (
    <Link href={`/atles/ambit/${encodeURIComponent(c.ambit.id)}?pestanya=candidatura`} className="block rounded-small border border-border bg-surface px-10 py-8 shadow-card hover:shadow-card-hover hover:border-text-tertiary transition-all motion-reduce:transition-none">
      <div className="flex items-start justify-between gap-6">
        <p className="text-[13px] font-semibold text-text-primary leading-snug">{c.ambit.nom}</p>
        {ambEstat ? <EstatBadge petit nom={c.estat.nom} color={c.estat.color} /> : c.alertes > 0 && <Pill to="avis">{c.alertes}</Pill>}
      </div>
      <p className="mt-4 flex items-center gap-4 text-[12px] text-text-secondary">
        <Crown size={12} className="text-text-tertiary shrink-0" aria-hidden="true" />
        <span className="truncate">{c.capDeLlista ? c.capDeLlista.nom ?? "Designat" : "Sense cap de llista"}</span>
        {c.capConfirmat && <BadgeCheck size={12} className="text-emerald-700 shrink-0" aria-label="Confirmat" />}
      </p>
      <div className="mt-6 flex items-center gap-6">
        <BarraProgres valor={c.titulars} max={c.ple} etiqueta={`Llista de ${c.ambit.nom}`} textValor={`${c.titulars} de ${c.ple} titulars`} alcada="h-[5px]" to={c.completa ? "ok" : "marca"} />
        <span className="text-[11px] tabular-nums text-text-tertiary whitespace-nowrap">
          {c.titulars}/{c.ple}
        </span>
      </div>
      {!c.paritatOk && c.titulars > 0 && <p className="mt-4 text-[11px] text-red-700">Paritat per revisar</p>}
    </Link>
  );
}
