"use client";

/**
 * Franja de KPI de l'Atles (abast de l'usuari). Compacta perquè el mapa quedi visible
 * sense desplaçar-se a 1440×900: títol curt d'una línia (el complet, al nom accessible),
 * valor i una línia de context. Mòbil: carrusel horitzontal amb scroll-snap. Escriptori:
 * graella. El comptador fins a les municipals és a la capçalera (MapaAtles).
 */

import Link from "next/link";
import type { AtlesKpi } from "@/lib/atles-contracte";
import { Skeleton } from "@/components/ui/Skeleton";
import { BarraProgres } from "../comu/ui";
import { comptador, nombre, percentatge, plural } from "../comu/format";

interface Targeta {
  clau: string;
  /** Títol curt (una línia) */
  titol: string;
  /** Títol complet, si el curt no ho diu tot */
  complet?: string;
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
      titol: "Presència",
      complet: "Municipis amb presència",
      valor: `${nombre(k.ambPresencia)}`,
      sub: `de ${nombre(k.municipis)} municipis · ${percentatge(pctPresencia)}`,
      barra: { valor: k.ambPresencia, max: k.municipis, text: `${k.ambPresencia} de ${k.municipis} municipis` },
    },
    {
      clau: "poblacio",
      titol: "Població",
      complet: "Població coberta",
      valor: percentatge(k.pctPoblacioCoberta),
      sub: `coberta · ${nombre(k.poblacioCoberta)} hab.`,
      barra: { valor: k.pctPoblacioCoberta, max: 100, text: `${Math.round(k.pctPoblacioCoberta)} % de la població` },
    },
    { clau: "caps", titol: "Caps de llista", valor: nombre(k.ambCapDeLlista), sub: `${nombre(k.capsConfirmats)} confirmats · ${percentatge(k.pctPoblacioAmbCap)} pobl.` },
    {
      clau: "candidats",
      titol: "Candidats",
      complet: "Candidats confirmats",
      valor: nombre(k.candidatsConfirmats),
      sub: `confirmats de ${nombre(k.candidatsNecessaris)} · ${plural(k.llistesCompletes, "llista completa", "llistes completes")}`,
      barra: { valor: k.candidatsConfirmats, max: Math.max(1, k.candidatsNecessaris), text: `${k.candidatsConfirmats} de ${k.candidatsNecessaris} candidats` },
    },
    {
      clau: "agrupacions",
      titol: "Agrupacions",
      complet: "Agrupacions constituïdes",
      valor: nombre(k.agrupacionsConstituides),
      sub: `${k.agrupacionsConstituides === 1 ? "constituïda" : "constituïdes"} · ${k.organsAmbVacants ? `${plural(k.organsAmbVacants, "òrgan", "òrgans")} amb vacants` : "cap òrgan amb vacants"}`,
    },
    { clau: "regidors", titol: "Regidors", valor: nombre(k.regidors), sub: k.alcaldies ? `${nombre(k.alcaldies)} ${k.alcaldies === 1 ? "alcaldia" : "alcaldies"}` : "Cap alcaldia" },
    { clau: "joves", titol: "Militants joves", valor: comptador(k.militantsJoves), sub: `Afiliats: ${comptador(k.afiliats)}` },
    {
      clau: "alertes",
      titol: "Alertes",
      complet: "Alertes obertes",
      valor: nombre(k.alertes.CRITICA + k.alertes.AVIS + k.alertes.INFO),
      sub: `${nombre(k.alertes.CRITICA)} crítiques · ${nombre(k.alertes.AVIS)} avisos`,
      href: "/atles/alertes",
      to: k.alertes.CRITICA > 0 ? "critic" : k.alertes.AVIS > 0 ? "avis" : undefined,
    },
  ];
}

export function KpiAtles({ kpi, carregant }: { kpi: AtlesKpi | null; carregant: boolean }) {
  return (
    <section aria-label="Indicadors" className="flex flex-col min-w-0">
      <div className="-mx-16 px-16 lg:mx-0 lg:px-0 overflow-x-auto hide-scrollbar snap-x snap-mandatory lg:snap-none">
        <ul className="flex lg:grid lg:grid-cols-4 xl:grid-cols-8 gap-8 min-w-max lg:min-w-0">
          {carregant && !kpi
            ? Array.from({ length: 8 }, (_, i) => (
                <li key={i} className="w-[148px] lg:w-auto snap-start rounded-card border border-border bg-surface px-12 py-8 shadow-card">
                  <Skeleton className="h-[10px] w-[80px] mt-2 motion-reduce:animate-none" />
                  <Skeleton className="h-[18px] w-[48px] mt-6 motion-reduce:animate-none" />
                  <Skeleton className="h-[9px] w-[100px] mt-8 motion-reduce:animate-none" />
                </li>
              ))
            : kpi
              ? targetes(kpi).map((t) => {
                  const cos = (
                    <>
                      <p className="text-[10px] font-bold uppercase tracking-[0.8px] text-text-secondary leading-[14px] truncate" title={t.complet}>
                        {t.complet ? (
                          <>
                            <span aria-hidden="true">{t.titol}</span>
                            <span className="sr-only">{t.complet}</span>
                          </>
                        ) : (
                          t.titol
                        )}
                      </p>
                      <p className={`mt-2 text-[18px] font-bold tabular-nums leading-[22px] ${t.to === "critic" ? "text-red-700" : t.to === "avis" ? "text-amber-700" : "text-text-primary"}`}>{t.valor}</p>
                      {t.sub && <p className="text-[11px] text-text-secondary leading-[14px] line-clamp-2">{t.sub}</p>}
                      {t.barra && <BarraProgres valor={t.barra.valor} max={t.barra.max} etiqueta={t.complet ?? t.titol} textValor={t.barra.text} className="mt-6" alcada="h-[3px]" />}
                    </>
                  );
                  // relative: els .sr-only (absolute) han de quedar dins el carrusel, si no eixamplen la pàgina a mòbil
                  const cls = "relative block w-[148px] lg:w-auto h-full snap-start rounded-card border border-border bg-surface px-12 py-8 shadow-card";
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
