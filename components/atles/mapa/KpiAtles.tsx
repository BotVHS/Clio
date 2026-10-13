"use client";

/**
 * Franja de KPI de l'Atles (abast de l'usuari) amb el comptador fins a les municipals.
 * Mòbil: carrusel horitzontal amb scroll-snap. Escriptori: graella.
 */

import Link from "next/link";
import type { AtlesKpi } from "@/lib/atles-contracte";
import { Skeleton } from "@/components/ui/Skeleton";
import { BarraProgres } from "../comu/ui";
import { CompteEnrere } from "../comu/CompteEnrere";
import { comptador, nombre, percentatge, plural } from "../comu/format";

interface Targeta {
  clau: string;
  titol: string;
  valor: string;
  sub?: string;
  barra?: { valor: number; max: number; text: string };
  href?: string;
  to?: "avis" | "critic";
}

function targetes(k: AtlesKpi): Targeta[] {
  const pctPresencia = k.municipis ? (k.ambPresencia / k.municipis) * 100 : 0;
  return [
    {
      clau: "presencia",
      titol: "Municipis amb presència",
      valor: `${nombre(k.ambPresencia)}`,
      sub: `de ${nombre(k.municipis)} · ${percentatge(pctPresencia)}`,
      barra: { valor: k.ambPresencia, max: k.municipis, text: `${k.ambPresencia} de ${k.municipis} municipis` },
    },
    {
      clau: "poblacio",
      titol: "Població coberta",
      valor: percentatge(k.pctPoblacioCoberta),
      sub: `${nombre(k.poblacioCoberta)} hab.`,
      barra: { valor: k.pctPoblacioCoberta, max: 100, text: `${Math.round(k.pctPoblacioCoberta)} % de la població` },
    },
    { clau: "caps", titol: "Caps de llista", valor: nombre(k.ambCapDeLlista), sub: `${nombre(k.capsConfirmats)} confirmats · ${percentatge(k.pctPoblacioAmbCap)} pobl.` },
    {
      clau: "candidats",
      titol: "Candidats confirmats",
      valor: nombre(k.candidatsConfirmats),
      sub: `de ${nombre(k.candidatsNecessaris)} necessaris · ${nombre(k.llistesCompletes)} llistes completes`,
      barra: { valor: k.candidatsConfirmats, max: Math.max(1, k.candidatsNecessaris), text: `${k.candidatsConfirmats} de ${k.candidatsNecessaris} candidats` },
    },
    { clau: "agrupacions", titol: "Agrupacions constituïdes", valor: nombre(k.agrupacionsConstituides), sub: k.organsAmbVacants ? `${plural(k.organsAmbVacants, "òrgan", "òrgans")} amb vacants` : "Cap òrgan amb vacants" },
    { clau: "regidors", titol: "Regidors", valor: nombre(k.regidors), sub: k.alcaldies ? `${nombre(k.alcaldies)} ${k.alcaldies === 1 ? "alcaldia" : "alcaldies"}` : "Cap alcaldia" },
    { clau: "joves", titol: "Militants joves", valor: comptador(k.militantsJoves), sub: `Afiliats: ${comptador(k.afiliats)}` },
    {
      clau: "alertes",
      titol: "Alertes obertes",
      valor: nombre(k.alertes.CRITICA + k.alertes.AVIS + k.alertes.INFO),
      sub: `${nombre(k.alertes.CRITICA)} crítiques · ${nombre(k.alertes.AVIS)} avisos`,
      href: "/atles/alertes",
      to: k.alertes.CRITICA > 0 ? "critic" : k.alertes.AVIS > 0 ? "avis" : undefined,
    },
  ];
}

export function KpiAtles({ kpi, carregant }: { kpi: AtlesKpi | null; carregant: boolean }) {
  return (
    <section aria-label="Indicadors" className="flex flex-col gap-10">
      <CompteEnrere eleccio={kpi?.eleccio} />
      <div className="-mx-16 px-16 lg:mx-0 lg:px-0 overflow-x-auto hide-scrollbar snap-x snap-mandatory lg:snap-none">
        <ul className="flex lg:grid lg:grid-cols-4 xl:grid-cols-8 gap-8 min-w-max lg:min-w-0">
          {carregant && !kpi
            ? Array.from({ length: 8 }, (_, i) => (
                <li key={i} className="w-[156px] lg:w-auto snap-start rounded-card border border-border bg-surface px-12 py-10 shadow-card">
                  <Skeleton className="h-[10px] w-[90px] motion-reduce:animate-none" />
                  <Skeleton className="h-[20px] w-[56px] mt-8 motion-reduce:animate-none" />
                  <Skeleton className="h-[9px] w-[110px] mt-8 motion-reduce:animate-none" />
                </li>
              ))
            : kpi
              ? targetes(kpi).map((t) => {
                  const cos = (
                    <>
                      <p className="text-[10px] font-bold uppercase tracking-[1.2px] text-text-secondary leading-tight line-clamp-2 min-h-[24px]">{t.titol}</p>
                      <p className={`mt-4 text-[20px] font-bold tabular-nums leading-none ${t.to === "critic" ? "text-red-700" : t.to === "avis" ? "text-amber-700" : "text-text-primary"}`}>{t.valor}</p>
                      {t.sub && <p className="mt-4 text-[11px] text-text-secondary leading-snug line-clamp-2">{t.sub}</p>}
                      {t.barra && <BarraProgres valor={t.barra.valor} max={t.barra.max} etiqueta={t.titol} textValor={t.barra.text} className="mt-6" alcada="h-[4px]" />}
                    </>
                  );
                  const cls = "block w-[156px] lg:w-auto h-full snap-start rounded-card border border-border bg-surface px-12 py-10 shadow-card";
                  return (
                    <li key={t.clau}>
                      {t.href ? (
                        <Link href={t.href} className={`${cls} hover:shadow-card-hover hover:border-brand/30 transition-shadow focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand`}>
                          {cos}
                        </Link>
                      ) : (
                        <div className={cls}>{cos}</div>
                      )}
                    </li>
                  );
                })
              : null}
        </ul>
      </div>
    </section>
  );
}
