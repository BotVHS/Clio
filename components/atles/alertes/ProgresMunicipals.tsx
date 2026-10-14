"use client";

/**
 * Camí cap a les municipals: compte enrere, progrés global (presència, caps de llista,
 * llistes completes, candidats), ritme necessari fins a la presentació de candidatures,
 * calendari electoral amb fites i necessitats de persones per completar les llistes.
 */

import { useState } from "react";
import Link from "next/link";
import { CalendarDays, CheckCircle2, CircleDot, Flag, Hourglass, Users } from "lucide-react";
import { ATLES_API, type AtlesCalendariResposta, type AtlesFita, type AtlesKpi, type AtlesNecessitats } from "@/lib/atles-contracte";
import { ambParams, useAtlesDades } from "@/components/atles/fitxa/base/api";
import { Avis, Carregant, EstatError, Panell, Pill, ProgresEtiquetat, Segmentat, Xifra } from "@/components/atles/fitxa/base/ui";
import { comptador, data, dataLlarga, dies, nombre, pct } from "@/components/atles/fitxa/base/format";

export function ProgresMunicipals({ ambitId }: { ambitId: string | null }) {
  const kpi = useAtlesDades<AtlesKpi>(ambParams(ATLES_API.kpi, { ambit: ambitId }));
  const cal = useAtlesDades<AtlesCalendariResposta>(ATLES_API.calendari);
  const [abast, setAbast] = useState<"candidatures" | "tots">("candidatures");
  const nec = useAtlesDades<AtlesNecessitats>(ambParams(ATLES_API.necessitats, { ambit: ambitId, tots: abast === "tots" }));
  // Denominador estable per a caps de llista i llistes: municipis amb candidatura
  const necCand = useAtlesDades<AtlesNecessitats>(ambParams(ATLES_API.necessitats, { ambit: ambitId }));
  const ambCandidatura = necCand.dades?.municipis ?? 0;

  if (kpi.carregant && !kpi.dades) return <Carregant text="Carregant el progrés…" files={6} />;
  if (kpi.error && !kpi.dades) return <EstatError error={kpi.error} onReintenta={kpi.recarrega} titol="No s'ha pogut carregar el progrés" />;
  const k = kpi.dades!;
  const e = k.eleccio;
  const fites = cal.dades?.fites ?? [];
  const presentacio = fites.find((f) => f.clau === "PRESENTACIO_CANDIDATURES") ?? fites.find((f) => f.destacada && f.estat === "PENDENT") ?? null;
  const setmanes = presentacio ? Math.max(1, Math.ceil(presentacio.diesFins / 7)) : null;
  const n = nec.dades;
  const ritme = n && setmanes ? Math.ceil(n.deficitTitulars / setmanes) : null;

  return (
    <div className="space-y-16">
      {/* Compte enrere */}
      <section aria-labelledby="titol-cami" className="rounded-card border border-border bg-surface shadow-card p-16 sm:p-20">
        <div className="flex flex-col gap-12 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0">
            <h2 id="titol-cami" className="text-[18px] font-bold text-text-primary">
              {e ? `Camí cap a les ${e.nom}` : "Camí cap a les municipals"}
            </h2>
            <p className="mt-2 text-[13px] text-text-secondary">
              {e ? (
                <>
                  Eleccions el {dataLlarga(e.data)}
                  {cal.dades?.convocatoriaEstimada && " (data estimada)"}
                  {cal.dades && <> · Convocatòria {cal.dades.convocatoriaEstimada ? "prevista" : ""} el {data(cal.dades.convocatoria)}</>}
                </>
              ) : (
                "No hi ha cap elecció activa. Activa-la a «Eleccions»."
              )}
            </p>
          </div>
          {e && (
            <div className="flex items-center gap-16">
              <div className="text-right">
                <p className="text-[34px] font-bold leading-none tabular-nums text-brand">{nombre(e.diesFins)}</p>
                <p className="text-[12px] text-text-secondary">dies per a les eleccions</p>
              </div>
              {e.seguentFita && (
                <div className="hidden sm:block border-l border-border pl-16 max-w-[260px]">
                  <p className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-tertiary">Pròxima fita</p>
                  <p className="mt-2 text-[13px] font-semibold text-text-primary leading-snug">{e.seguentFita.nom}</p>
                  <p className="text-[12px] text-text-secondary">
                    {data(e.seguentFita.data)} · {dies(e.seguentFita.diesFins)}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Progrés global */}
      <Panell titol="Progrés global" icona={Flag} sub={ambitId ? "Dins de l'àmbit filtrat" : "Tot l'abast territorial"}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-24 gap-y-16">
          <ProgresEtiquetat etiqueta="Municipis amb presència" valor={k.ambPresencia} max={k.municipis} />
          <ProgresEtiquetat etiqueta="Caps de llista designats" valor={k.ambCapDeLlista} max={ambCandidatura} senseReferencia="cap candidatura en marxa" nota={`${nombre(k.capsConfirmats)} confirmats · ${pct(k.pctPoblacioAmbCap)} de la població`} />
          <ProgresEtiquetat etiqueta="Llistes completes" valor={k.llistesCompletes} max={ambCandidatura} senseReferencia="cap candidatura en marxa" to={k.llistesCompletes ? "ok" : "marca"} />
          <ProgresEtiquetat
            etiqueta="Candidats confirmats (titulars)"
            valor={k.candidatsConfirmats}
            max={k.candidatsNecessaris}
            senseReferencia="cap llista en preparació"
            nota={ritme !== null && ritme > 0 && presentacio ? `Ritme necessari: ${nombre(ritme)} ${ritme === 1 ? "persona" : "persones"} per setmana fins al ${data(presentacio.data)}` : undefined}
          />
          <ProgresEtiquetat etiqueta="Població coberta (estat suficient)" valor={Math.round(k.pctPoblacioCoberta)} max={100} nota={`${nombre(k.poblacioCoberta)} de ${nombre(k.poblacio)} habitants`} />
          <ProgresEtiquetat etiqueta="Objectius assolits" valor={k.objectius.assolits} max={k.objectius.total} senseReferencia="cap objectiu fixat" to={k.objectius.vencuts ? "avis" : "ok"} nota={k.objectius.vencuts ? `${k.objectius.vencuts} objectius vençuts` : undefined} />
        </div>
        <div className="mt-16 grid grid-cols-2 md:grid-cols-4 gap-10">
          <Xifra etiqueta="Agrupacions constituïdes" valor={nombre(k.agrupacionsConstituides)} />
          <Xifra etiqueta="Òrgans amb vacants" valor={nombre(k.organsAmbVacants)} to={k.organsAmbVacants ? "avis" : "neutre"} />
          <Xifra etiqueta="Regidors" valor={nombre(k.regidors)} nota={k.alcaldies ? `${k.alcaldies} alcaldies` : undefined} />
          <Xifra etiqueta="Militants joves" valor={comptador(k.militantsJoves)} nota={`Afiliats: ${comptador(k.afiliats)}`} />
        </div>
      </Panell>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-16">
        {/* Necessitats de persones */}
        <Panell
          titol="Persones que falten per a les llistes"
          icona={Users}
          className="lg:col-span-2 lg:self-start"
          accions={
            <Segmentat<"candidatures" | "tots">
              etiqueta="Municipis considerats"
              valor={abast}
              onChange={setAbast}
              opcions={[
                { id: "candidatures", label: "Amb candidatura" },
                { id: "tots", label: "Tots" },
              ]}
            />
          }
        >
          {nec.error && !n ? (
            <EstatError compacte error={nec.error} onReintenta={nec.recarrega} />
          ) : !n ? (
            <Carregant files={3} />
          ) : n.municipis === 0 ? (
            <p className="text-[12px] text-text-secondary">
              Encara no hi ha cap candidatura en marxa. Canvia a «Tots» per veure quantes persones caldrien per presentar-se a tot arreu.
            </p>
          ) : (
            <div className="space-y-14">
              <div className="flex items-baseline gap-8">
                <span className="text-[30px] font-bold tabular-nums text-text-primary">{nombre(n.deficitTitulars)}</span>
                <span className="text-[13px] text-text-secondary">titulars per trobar a {nombre(n.municipis)} municipis</span>
              </div>
              <ProgresEtiquetat etiqueta="Titulars confirmats" valor={n.titularsConfirmats} max={n.titularsNecessaris} />
              <ProgresEtiquetat etiqueta="Llista segura (titulars + suplents recomanats)" valor={n.titularsConfirmats + n.suplentsConfirmats} max={n.recomanats} nota={`Falten ${nombre(n.deficitRecomanat)} persones per tenir llistes amb suplents.`} />
              {ritme !== null && ritme > 0 && setmanes && (
                <Avis to="curs" icona={Hourglass}>
                  Al ritme actual cal sumar <strong>{nombre(ritme)} {ritme === 1 ? "titular" : "titulars"} per setmana</strong> durant {setmanes} setmanes fins a la presentació de candidatures.
                </Avis>
              )}
            </div>
          )}
        </Panell>

        {/* Calendari */}
        <Panell titol="Calendari electoral" icona={CalendarDays} className="lg:col-span-3 lg:self-start" padding="p-0">
          {cal.error && !cal.dades ? (
            <div className="p-12">
              <EstatError compacte error={cal.error} onReintenta={cal.recarrega} />
            </div>
          ) : !cal.dades ? (
            <div className="p-12">
              <Carregant files={5} />
            </div>
          ) : (
            <>
              <ol className="divide-y divide-border">
                {fites.map((f) => (
                  <FitaFila key={f.clau} f={f} seguent={cal.dades?.seguent?.clau === f.clau} />
                ))}
              </ol>
              <p className="px-14 py-10 text-[11px] text-text-tertiary border-t border-border">
                Terminis calculats a partir de la data de convocatòria{cal.dades.convocatoriaEstimada ? " estimada (dia 54 abans de les eleccions)" : ""}. Es poden ajustar a{" "}
                <Link href="/atles/eleccions" className="font-semibold text-brand hover:underline">
                  Eleccions
                </Link>
                .
              </p>
            </>
          )}
        </Panell>
      </div>
    </div>
  );
}

function FitaFila({ f, seguent }: { f: AtlesFita; seguent: boolean }) {
  const Icona = f.estat === "PASSADA" ? CheckCircle2 : CircleDot;
  return (
    <li className={`flex items-start gap-10 px-14 py-10 ${seguent ? "bg-brand-light/60" : ""}`} aria-current={seguent ? "step" : undefined}>
      <Icona size={15} className={`shrink-0 mt-2 ${f.estat === "PASSADA" ? "text-emerald-700" : f.estat === "EN_CURS" ? "text-amber-700" : seguent ? "text-brand" : "text-text-tertiary"}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className={`text-[13px] ${f.destacada ? "font-semibold" : "font-medium"} text-text-primary leading-snug`}>
          {f.nom}
          {f.interna && <span className="ml-6 align-middle"><Pill to="marca">Intern</Pill></span>}
          {seguent && <span className="ml-6 align-middle"><Pill to="curs">Pròxima</Pill></span>}
        </p>
        {f.refLegal && <p className="mt-2 text-[11px] text-text-tertiary">{f.refLegal}</p>}
      </div>
      <div className="shrink-0 text-right">
        <p className="text-[12px] font-semibold tabular-nums text-text-primary">
          {data(f.data)}
          {f.dataFi && ` – ${data(f.dataFi)}`}
        </p>
        <p className="text-[11px] text-text-secondary">{f.estat === "PASSADA" ? "Feta" : f.estat === "EN_CURS" ? "En curs" : dies(f.diesFins)}</p>
      </div>
      <span className="sr-only">{f.estat === "PASSADA" ? "Fita passada" : f.estat === "EN_CURS" ? "Fita en curs" : "Fita pendent"}</span>
    </li>
  );
}
