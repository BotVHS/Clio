"use client";

/**
 * Pestanya "Resum" de la fitxa: alertes, implantació (amb override), dades del
 * territori i marc legal (mida del ple), objectius, radar, resultats i, als àmbits
 * agregats (comarca, vegueria, Catalunya, districte), xifres, distribució per estat,
 * minimapa i rànquings.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { BellRing, ChevronRight, Info, Landmark, MapPinned, Radar, Scale, Target, Vote } from "lucide-react";
import type { AtlesAlerta, AtlesFitxaAmbit } from "@/lib/atles-contracte";
import { AlertaItem } from "@/components/atles/alertes/AlertaItem";
import { useConfiguracio } from "./base/configuracio";
import { BarraProgres, EstatBuit, Panell, ProgresEtiquetat, Xifra } from "./base/ui";
import { TIPUS_OBJECTIU, comptador, data, decimal, nombre, pct } from "./base/format";
import { ImplantacioPanell } from "./Implantacio";
import { MiniMapa } from "@/components/atles/comu/MiniMapa";
import { Ranquings, minimapaDe, useFills } from "./TerritoriFills";
import type { PestanyaId } from "./FitxaAmbit";

const AGREGATS = new Set(["CATALUNYA", "VEGUERIA", "DEMARCACIO", "DISTRICTE"]);
const PARITAT: Record<"EXEMPTA" | "BANDA" | "CREMALLERA", string> = {
  EXEMPTA: "Exempta (municipi petit)",
  BANDA: "Banda: entre el 40 % i el 60 % de cada sexe",
  CREMALLERA: "Alternança dona/home (cremallera)",
};

export function ResumAmbit({ fitxa, recarrega, vesA }: { fitxa: AtlesFitxaAmbit; recarrega: () => void; vesA: (p: PestanyaId) => void }) {
  const a = fitxa.ambit;
  const agregat = AGREGATS.has(a.tipus) || a.id === "M08019" || (a.tipus === "ALTRE" && !!fitxa.agregat);
  const [alertes, setAlertes] = useState<AtlesAlerta[]>(fitxa.alertes);
  useEffect(() => setAlertes(fitxa.alertes), [fitxa.alertes]);
  const zona = minimapaDe(fitxa);
  const { dades: fills } = useFills(agregat ? a.id : null);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-16">
      <div className="lg:col-span-2 space-y-16 min-w-0">
        {alertes.length > 0 && (
          <Panell
            titol={`Alertes (${alertes.length})`}
            icona={BellRing}
            padding="p-0"
            accions={
              <Link href={`/atles/alertes?ambit=${encodeURIComponent(a.id)}`} className="inline-flex items-center gap-2 text-[12px] font-semibold text-brand hover:underline min-h-[32px]">
                Totes les alertes <ChevronRight size={12} aria-hidden="true" />
              </Link>
            }
          >
            <ul className="divide-y divide-border">
              {alertes.slice(0, agregat ? 6 : 10).map((al) => (
                <AlertaItem key={al.clau} alerta={al} mostraAmbit={agregat} potGestionar={fitxa.permisos.atles === "EDIT"} onCanvi={(n) => setAlertes((l) => l.map((x) => (x.clau === n.clau ? n : x)))} />
              ))}
            </ul>
          </Panell>
        )}

        {agregat && fitxa.agregat && <AgregatPanell fitxa={fitxa} />}

        {!a.fora && <ImplantacioPanell fitxa={fitxa} recarrega={recarrega} />}

        {agregat && fills && fills.files.length > 0 && (
          <div>
            <Ranquings files={fills.files} unitat={a.tipus === "DISTRICTE" ? "barris" : "municipis"} compacte />
            <button type="button" onClick={() => vesA("territori")} className="mt-8 inline-flex items-center gap-2 text-[12px] font-semibold text-brand hover:underline min-h-[32px]">
              Veure tots els {a.tipus === "DISTRICTE" ? "barris" : "municipis"} <ChevronRight size={12} aria-hidden="true" />
            </button>
          </div>
        )}

        {fitxa.resultats.length > 0 && (
          <Panell titol="Resultats electorals" icona={Vote} padding="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead className="bg-background text-[11px] uppercase tracking-[0.5px] text-text-secondary">
                  <tr>
                    <th scope="col" className="px-12 py-8 text-left font-semibold">Elecció</th>
                    <th scope="col" className="px-12 py-8 text-right font-semibold">Vots</th>
                    <th scope="col" className="px-12 py-8 text-right font-semibold">%</th>
                    <th scope="col" className="px-12 py-8 text-right font-semibold">Regidors</th>
                    <th scope="col" className="px-12 py-8 text-right font-semibold">Posició</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {fitxa.resultats.map((r) => (
                    <tr key={r.eleccio.id}>
                      <th scope="row" className="px-12 py-8 text-left font-medium text-text-primary">
                        {r.eleccio.nom}
                        <span className="block text-[11px] font-normal text-text-tertiary">{data(r.eleccio.data)}</span>
                      </th>
                      <td className="px-12 py-8 text-right tabular-nums">{nombre(r.vots)}</td>
                      <td className="px-12 py-8 text-right tabular-nums">{r.percentatge === null ? "—" : pct(r.percentatge, 1)}</td>
                      <td className="px-12 py-8 text-right tabular-nums">{r.regidors ?? "—"}</td>
                      <td className="px-12 py-8 text-right tabular-nums">{r.posicio ? `${r.posicio}a` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panell>
        )}
      </div>

      <aside className="space-y-16 min-w-0" aria-label="Dades de l'àmbit">
        {zona && (
          <Panell titol="Situació" icona={MapPinned}>
            <MiniMapa ambitId={zona.ambitId} ressalta={zona.ressalta} capa="estat" enllacMapa className="h-[200px]" etiqueta={a.tipus === "MUNICIPI" ? `${a.nom} dins la seva comarca, amb els municipis acolorits per estat d'implantació` : `Mapa de ${a.nom} per estat d'implantació`} />
          </Panell>
        )}

        <DadesTerritori fitxa={fitxa} />

        {fitxa.marcLegal && (
          <Panell titol="Marc legal (LOREG)" icona={Scale}>
            <dl className="grid grid-cols-2 gap-x-12 gap-y-10 text-[13px]">
              <Dada t="Regidors del ple" v={fitxa.marcLegal.ple} />
              <Dada t="Majoria absoluta" v={fitxa.marcLegal.majoria} />
              <Dada t="Titulars mínims" v={fitxa.marcLegal.titularsMinimLegal} />
              <Dada t="Suplents (màx. / recomanats)" v={`${fitxa.marcLegal.suplentsMax} / ${fitxa.marcLegal.suplentsRecomanats}`} />
              <div className="col-span-2">
                <dt className="text-[11px] text-text-tertiary">Paritat</dt>
                <dd className="font-medium text-text-primary">{PARITAT[fitxa.marcLegal.paritat]}</dd>
              </div>
              {fitxa.marcLegal.llistesObertes && (
                <div className="col-span-2 text-[12px] text-text-secondary">Règim de llistes obertes (fins a 250 habitants, art. 184): no hi ha suplents.</div>
              )}
            </dl>
          </Panell>
        )}

        <Panell
          titol="Objectius"
          icona={Target}
          accions={
            <button type="button" onClick={() => vesA("objectius")} className="text-[12px] font-semibold text-brand hover:underline min-h-[32px]">
              {fitxa.objectius.length ? "Gestiona" : "Afegeix"}
            </button>
          }
        >
          {fitxa.objectius.length === 0 ? (
            <p className="text-[12px] text-text-secondary">Encara no hi ha objectius fixats per a aquest àmbit.</p>
          ) : (
            <ul className="space-y-12">
              {fitxa.objectius.slice(0, 4).map((o) => (
                <li key={o.id}>
                  <ProgresEtiquetat
                    etiqueta={TIPUS_OBJECTIU[o.tipus]}
                    valor={o.progres.actual}
                    max={o.progres.objectiu || 1}
                    to={o.progres.assolit ? "ok" : o.progres.vencut ? "error" : "marca"}
                    nota={o.progres.assolit ? "Assolit" : o.dataLimit ? `Data límit: ${data(o.dataLimit)}${o.progres.vencut ? " · vençut" : ""}` : undefined}
                  />
                </li>
              ))}
            </ul>
          )}
        </Panell>

        {fitxa.radar && (
          <Panell titol="Radar d'oportunitat" icona={Radar}>
            <div className="flex items-baseline gap-6">
              <span className="text-[28px] font-bold tabular-nums text-text-primary">{fitxa.radar.puntuacio}</span>
              <span className="text-[12px] text-text-secondary">/ 100</span>
            </div>
            <ul className="mt-10 space-y-6">
              {(
                [
                  ["Població", fitxa.radar.factors.poblacio],
                  ["Vot de referència", fitxa.radar.factors.vot],
                  ["Municipis veïns forts", fitxa.radar.factors.veins],
                  ["Militància agregada", fitxa.radar.factors.militancia],
                  ["Presència", fitxa.radar.factors.presencia],
                ] as const
              ).map(([t, v]) => (
                <li key={t} className="grid grid-cols-[1fr_80px_36px] items-center gap-8 text-[12px]">
                  <span className="text-text-secondary">{t}</span>
                  <BarraProgres valor={v * 100} etiqueta={t} textValor={`${Math.round(v * 100)} sobre 100`} alcada="h-[6px]" />
                  <span className="text-right tabular-nums text-text-tertiary">{Math.round(v * 100)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-10 flex gap-6 text-[11px] text-text-tertiary leading-snug">
              <Info size={12} className="shrink-0 mt-1" aria-hidden="true" />
              Indicador territorial orientatiu. No perfila persones.
            </p>
          </Panell>
        )}

        {fitxa.regidors.length > 0 && (
          <Panell titol="Representació" icona={Landmark}>
            <p className="text-[13px] text-text-primary">
              <strong className="font-semibold">{fitxa.regidors.length}</strong> {fitxa.regidors.length === 1 ? "regidor/a" : "regidors"}
              {fitxa.regidors.some((r) => r.govern) ? " · al govern" : " · a l'oposició"}
            </p>
            <button type="button" onClick={() => vesA("regidors")} className="mt-6 text-[12px] font-semibold text-brand hover:underline min-h-[32px]">
              Veure els regidors
            </button>
          </Panell>
        )}

        {fitxa.alertes.length === 0 && !agregat && (
          <EstatBuit compacte icona={BellRing} titol="Cap alerta oberta" text="Aquest àmbit compleix totes les regles d'alerta actives." />
        )}
      </aside>
    </div>
  );
}

function Dada({ t, v }: { t: string; v: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-text-tertiary">{t}</dt>
      <dd className="font-medium text-text-primary tabular-nums truncate">{v}</dd>
    </div>
  );
}

function DadesTerritori({ fitxa }: { fitxa: AtlesFitxaAmbit }) {
  const t = fitxa.territori;
  const a = fitxa.ambit;
  return (
    <Panell titol="Territori" icona={Info}>
      <dl className="grid grid-cols-2 gap-x-12 gap-y-10 text-[13px]">
        <Dada t="Població" v={a.poblacio ? `${nombre(a.poblacio)} hab.` : "—"} />
        {t && <Dada t="Superfície" v={t.superficieKm2 ? `${decimal(t.superficieKm2)} km²` : "—"} />}
        {t && <Dada t="Densitat" v={t.densitat ? `${nombre(t.densitat)} hab./km²` : "—"} />}
        {t && <Dada t="Codi INE · Idescat" v={`${t.ine} · ${t.idescat}`} />}
        {t && (
          <div className="col-span-2">
            <dt className="text-[11px] text-text-tertiary">Comarca i vegueria</dt>
            <dd className="font-medium text-text-primary">
              <Link href={`/atles/ambit/D${t.demarcacio.codi}`} className="hover:text-brand hover:underline">
                {t.comarca.nom}
              </Link>
              {" · "}
              <Link href={`/atles/ambit/V${t.vegueria.codi}`} className="hover:text-brand hover:underline">
                {t.vegueria.nom}
              </Link>
            </dd>
          </div>
        )}
        {fitxa.agregat && <Dada t="Població coberta" v={pct(fitxa.agregat.pctPoblacioCoberta)} />}
      </dl>
    </Panell>
  );
}

function AgregatPanell({ fitxa }: { fitxa: AtlesFitxaAmbit }) {
  const g = fitxa.agregat!;
  const { dades: config } = useConfiguracio();
  const estats = (config?.estatsImplantacio ?? []).filter((e) => (g.perEstat[e.clau] ?? 0) > 0).sort((a, b) => a.ordre - b.ordre);
  const total = Object.values(g.perEstat).reduce((s, n) => s + n, 0) || g.unitats;
  const unitat = fitxa.ambit.tipus === "DISTRICTE" || fitxa.ambit.id === "M08019" ? "barris" : "municipis";
  return (
    <section aria-label="Xifres agregades" className="space-y-12">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-10">
        <Xifra etiqueta="Amb presència" valor={`${nombre(g.ambPresencia)} / ${nombre(g.unitats)}`} nota={`${pct((g.ambPresencia / Math.max(1, g.unitats)) * 100)} dels ${unitat}`} to="marca" />
        <Xifra etiqueta="Caps de llista" valor={nombre(g.ambCapDeLlista)} nota={`${pct(g.pctAmbCap)} · ${nombre(g.llistesCompletes)} llistes completes`} />
        <Xifra etiqueta="Agrupacions" valor={nombre(g.agrupacions)} nota={`${nombre(g.regidors)} regidors`} />
        <Xifra etiqueta="Alertes" valor={nombre(g.alertes)} nota={g.alertesCritiques ? `${nombre(g.alertesCritiques)} ${g.alertesCritiques === 1 ? "crítica" : "crítiques"}` : "Cap de crítica"} to={g.alertesCritiques ? "error" : "neutre"} />
        <Xifra etiqueta="Població coberta" valor={pct(g.pctPoblacioCoberta)} nota={`${nombre(g.poblacioCoberta)} de ${nombre(g.poblacio)} hab.`} />
        <Xifra etiqueta="Titulars confirmats" valor={`${nombre(g.titularsConfirmats)} / ${nombre(g.titularsNecessaris)}`} nota="Per a les candidatures en marxa" />
        <Xifra etiqueta="Militants joves" valor={comptador(g.militantsJoves)} nota={`Afiliats: ${comptador(g.afiliats)}`} />
        <Xifra etiqueta="Radar mitjà" valor={`${g.radarMitja}/100`} nota="Oportunitat territorial" />
      </div>
      {estats.length > 0 && (
        <div className="bg-surface border border-border rounded-card shadow-card p-14">
          <p className="text-[12px] font-semibold text-text-primary">Distribució per estat d&apos;implantació</p>
          <div className="mt-8 flex h-[14px] w-full overflow-hidden rounded-pill border border-border" role="img" aria-label={estats.map((e) => `${e.nom}: ${g.perEstat[e.clau]}`).join("; ")}>
            {estats.map((e) => (
              <div key={e.clau} title={`${e.nom}: ${g.perEstat[e.clau]}`} style={{ width: `${(g.perEstat[e.clau] / total) * 100}%`, backgroundColor: e.color }} />
            ))}
          </div>
          <ul className="mt-8 flex flex-wrap gap-x-12 gap-y-4 text-[11px] text-text-secondary">
            {estats.map((e) => (
              <li key={e.clau} className="inline-flex items-center gap-4">
                <span className="inline-block h-[10px] w-[10px] rounded-[2px] border border-black/10" style={{ backgroundColor: e.color }} aria-hidden="true" />
                {e.nom} <span className="tabular-nums font-semibold text-text-primary">{nombre(g.perEstat[e.clau])}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
