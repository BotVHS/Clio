"use client";

/**
 * Fitxa unificada d'un àmbit de l'Atles (/atles/ambit/[id]): municipi, comarca o
 * demarcació, vegueria, Catalunya, districte o barri de Barcelona i àmbits propis.
 * Les pestanyes s'adapten al tipus; la pestanya activa va a la URL (?pestanya=).
 */

import { useCallback, useMemo } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  ChevronRight,
  ExternalLink,
  FileDown,
  History,
  Landmark,
  LayoutDashboard,
  ListOrdered,
  Map as MapIcon,
  MapPinned,
  Network,
  Target,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";
import { ATLES_API, type AtlesFitxaAmbit } from "@/lib/atles-contracte";
import { AtlesApiError } from "@/components/atles/comu/api";
import { useFitxaAmbit } from "@/components/atles/comu/consultes";
import { Avis, EsqueletPanell, EstatError, Pill } from "./base/ui";
import { TIPUS_AMBIT, nombre, relatiu } from "./base/format";
import { EstatImplantacioBadge, PrioritatBadge } from "@/components/atles/comu/insignies";
import { ResumAmbit } from "./ResumAmbit";
import { TerritoriFills } from "./TerritoriFills";
import { RegidorsAmbit } from "./RegidorsAmbit";
import { MilitanciaAmbit } from "./MilitanciaAmbit";
import { PersonesAmbit } from "./PersonesAmbit";
import { ObjectiusAmbit } from "./ObjectiusAmbit";
import { ActivitatAmbit } from "./ActivitatAmbit";
import { HistorialAmbit } from "./HistorialAmbit";
import { OrgansAmbit } from "@/components/atles/organs/OrgansAmbit";
import { CandidaturaAmbit } from "@/components/atles/candidatures/CandidaturaAmbit";

export type PestanyaId = "resum" | "territori" | "organs" | "candidatura" | "regidors" | "militancia" | "persones" | "objectius" | "activitat" | "historial";

interface DefPestanya {
  id: PestanyaId;
  label: string;
  icona: LucideIcon;
  compte?: number;
}

const AGREGATS = new Set(["CATALUNYA", "VEGUERIA", "DEMARCACIO"]);

/** Pestanyes segons el tipus d'àmbit i els permisos. */
export function pestanyesDe(f: AtlesFitxaAmbit): DefPestanya[] {
  const t = f.ambit.tipus;
  const p = f.permisos;
  const ambFills = AGREGATS.has(t) || t === "DISTRICTE" || f.ambit.id === "M08019" || (t === "ALTRE" && !!f.agregat);
  const labelFills = t === "DISTRICTE" ? "Barris" : f.ambit.id === "M08019" ? "Districtes i barris" : t === "CATALUNYA" ? "Territori" : "Municipis";
  const llista: Array<DefPestanya | false> = [
    { id: "resum", label: "Resum", icona: LayoutDashboard, compte: f.alertes.length || undefined },
    ambFills && { id: "territori", label: labelFills, icona: MapPinned },
    p.organs !== "NONE" && { id: "organs", label: "Òrgans", icona: Network, compte: f.organs.length || undefined },
    t === "MUNICIPI" && p.candidatures !== "NONE" && { id: "candidatura", label: "Candidatura", icona: ListOrdered },
    (t === "MUNICIPI" || AGREGATS.has(t)) && { id: "regidors", label: "Regidors", icona: Landmark, compte: f.regidors.length || undefined },
    { id: "militancia", label: "Militància", icona: Users },
    p.persones !== "NONE" && { id: "persones", label: "Persones", icona: UserRound },
    { id: "objectius", label: "Objectius", icona: Target, compte: f.objectius.length || undefined },
    { id: "activitat", label: "Activitat i notes", icona: Activity },
    { id: "historial", label: "Historial", icona: History },
  ];
  return llista.filter((x): x is DefPestanya => !!x);
}

export function FitxaAmbit({ id }: { id: string }) {
  // Hook comú (TanStack Query): el diàleg d'estat i les mutacions de l'Atles invaliden
  // la mateixa clau, i la fitxa es refresca sola.
  const q = useFitxaAmbit(id);
  const fitxa = q.data ?? null;
  const error = q.error;
  const carregant = q.isLoading;
  const { refetch } = q;
  const recarrega = useCallback(() => {
    void refetch();
  }, [refetch]);
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();

  const pestanyes = useMemo(() => (fitxa ? pestanyesDe(fitxa) : []), [fitxa]);
  const demanada = sp.get("pestanya") as PestanyaId | null;
  const activa: PestanyaId = pestanyes.find((p) => p.id === demanada)?.id ?? "resum";

  const vesA = useCallback(
    (p: PestanyaId) => {
      const q = new URLSearchParams(sp.toString());
      if (p === "resum") q.delete("pestanya");
      else q.set("pestanya", p);
      const s = q.toString();
      router.replace(`${pathname}${s ? `?${s}` : ""}`, { scroll: false });
    },
    [router, pathname, sp]
  );

  if (!fitxa && carregant) return <FitxaEsquelet />;
  if (!fitxa) {
    const noTrobat = error instanceof AtlesApiError && error.status === 404;
    return (
      <div className="max-w-[1200px] w-full min-w-0 mx-auto space-y-16">
        <Link href="/atles" className="inline-flex items-center gap-4 text-[12px] font-medium text-brand hover:underline">
          ← Torna a l&apos;Atles
        </Link>
        {noTrobat ? (
          <Avis to="neutre" titol="No hem trobat aquest àmbit">
            Comprova l&apos;enllaç o cerca el municipi des del mapa.
          </Avis>
        ) : (
          <EstatError error={error} onReintenta={recarrega} titol="No s'ha pogut carregar la fitxa" />
        )}
      </div>
    );
  }

  const a = fitxa.ambit;
  const imp = fitxa.implantacio;
  const metadades = [
    TIPUS_AMBIT[a.tipus],
    fitxa.territori?.comarca.nom,
    fitxa.territori ? `Vegueria ${fitxa.territori.vegueria.nom}` : null,
    a.poblacio ? `${nombre(a.poblacio)} hab.` : null,
    fitxa.agregat ? `${nombre(fitxa.agregat.unitats)} ${a.tipus === "DISTRICTE" || a.id === "M08019" ? "barris" : "municipis"}` : null,
  ].filter(Boolean);

  return (
    <div className="max-w-[1200px] w-full min-w-0 mx-auto space-y-16 pb-40">
      {/* Capçalera */}
      <header className="space-y-10">
        <nav aria-label="Camí de navegació" className="overflow-x-auto">
          <ol className="flex items-center gap-4 text-[12px] text-text-secondary whitespace-nowrap">
            <li>
              <Link href="/atles" className="font-medium text-brand hover:underline">
                Atles
              </Link>
            </li>
            {fitxa.cami
              // Barcelona: la demarcació «Barcelona ciutat» repeteix el municipi
              .filter((c) => c.tipus !== "CATALUNYA" && !(c.id === "DBCN" && fitxa.cami.some((x) => x.id === "M08019")))
              .map((c) => (
                <li key={c.id} className="flex items-center gap-4">
                  <ChevronRight size={12} className="text-text-tertiary" aria-hidden="true" />
                  <Link href={`/atles/ambit/${encodeURIComponent(c.id)}`} className="hover:text-text-primary hover:underline">
                    {c.nom}
                  </Link>
                </li>
              ))}
            <li className="flex items-center gap-4" aria-current="page">
              <ChevronRight size={12} className="text-text-tertiary" aria-hidden="true" />
              <span className="font-semibold text-text-primary">{a.nom}</span>
            </li>
          </ol>
        </nav>

        <div className="flex flex-col gap-12 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <h1 className="text-[22px] sm:text-[26px] font-bold tracking-tight text-text-primary leading-tight">{a.nom}</h1>
            <p className="mt-4 text-[13px] text-text-secondary">
              {a.municipiIne && <span className="font-mono text-[12px] text-text-tertiary mr-6">{a.municipiIne}</span>}
              {metadades.join(" · ")}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-6">
              {(imp?.estat || !a.fora) && <EstatImplantacioBadge estat={imp?.estat} manual={imp?.manual} />}
              {imp?.manual && <Pill to="avis">Fixat a mà</Pill>}
              <PrioritatBadge prioritat={imp?.prioritat} />
              {imp?.actualitzat && <span className="text-[12px] text-text-tertiary">Actualitzat {relatiu(imp.actualitzat)}</span>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-8 shrink-0">
            {fitxa.espaiMunicipal && (
              <Link
                href={`/municipi/${fitxa.espaiMunicipal.slug}`}
                className="inline-flex items-center gap-6 min-h-[36px] px-12 rounded-small border border-border bg-surface text-[13px] font-medium text-text-primary shadow-card hover:bg-background"
              >
                <ExternalLink size={13} aria-hidden="true" />
                Espai municipal
              </Link>
            )}
            {fitxa.permisos.exportar && !a.fora && (
              <a
                href={`${ATLES_API.informe}?ambit=${encodeURIComponent(a.id)}`}
                className="inline-flex items-center gap-6 min-h-[36px] px-12 rounded-small border border-border bg-surface text-[13px] font-medium text-text-primary shadow-card hover:bg-background"
              >
                <FileDown size={13} aria-hidden="true" />
                Informe PDF
              </a>
            )}
            <Link
              href={`/atles?sel=${encodeURIComponent(a.id)}`}
              className="inline-flex items-center gap-6 min-h-[36px] px-12 rounded-small bg-brand text-white text-[13px] font-medium shadow-sm hover:bg-brand-hover"
            >
              <MapIcon size={13} aria-hidden="true" />
              Veure al mapa
            </Link>
          </div>
        </div>
      </header>

      {a.fora && (
        <Avis to="curs" titol="Vista agregada">
          Aquest àmbit és més ampli que el teu abast territorial: només veus les xifres agregades dels territoris que tens assignats.
        </Avis>
      )}
      {q.isRefetchError && fitxa && (
        <EstatError compacte error={error} onReintenta={recarrega} titol="No s'han pogut actualitzar les dades" />
      )}

      {/* Pestanyes */}
      {!a.fora && (
        <div className="-mx-16 px-16 sm:mx-0 sm:px-0 pb-6 border-b border-border">
          <div role="tablist" aria-label="Seccions de la fitxa" className="flex items-center gap-2 overflow-x-auto hide-scrollbar">
            {pestanyes.map(({ id: pid, label, icona: Icona, compte }) => {
              const on = pid === activa;
              return (
                <button
                  key={pid}
                  id={`pestanya-${pid}`}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  aria-controls={`panell-${pid}`}
                  onClick={() => vesA(pid)}
                  onKeyDown={(e) => {
                    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                    e.preventDefault();
                    const i = pestanyes.findIndex((x) => x.id === pid);
                    const seg = pestanyes[(i + (e.key === "ArrowRight" ? 1 : pestanyes.length - 1)) % pestanyes.length];
                    vesA(seg.id);
                    requestAnimationFrame(() => document.getElementById(`pestanya-${seg.id}`)?.focus());
                  }}
                  tabIndex={on ? 0 : -1}
                  className={`relative inline-flex items-center gap-6 min-h-[36px] px-12 rounded-small text-[13px] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                    on ? "bg-surface text-brand font-semibold shadow-card" : "font-medium text-text-secondary hover:text-text-primary hover:bg-surface/70"
                  }`}
                >
                  <Icona size={14} aria-hidden="true" className={on ? "text-brand" : "text-text-tertiary"} />
                  {label}
                  {compte !== undefined && <span className="rounded-pill bg-background border border-border px-6 text-[10px] font-bold tabular-nums text-text-secondary">{compte}</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div role={a.fora ? undefined : "tabpanel"} id={`panell-${activa}`} aria-labelledby={a.fora ? undefined : `pestanya-${activa}`}>
        {(a.fora || activa === "resum") && <ResumAmbit fitxa={fitxa} recarrega={recarrega} vesA={vesA} />}
        {!a.fora && activa === "territori" && <TerritoriFills fitxa={fitxa} />}
        {!a.fora && activa === "organs" && <OrgansAmbit fitxa={fitxa} recarrega={recarrega} />}
        {!a.fora && activa === "candidatura" && <CandidaturaAmbit fitxa={fitxa} recarrega={recarrega} />}
        {!a.fora && activa === "regidors" && <RegidorsAmbit fitxa={fitxa} recarrega={recarrega} />}
        {!a.fora && activa === "militancia" && <MilitanciaAmbit fitxa={fitxa} />}
        {!a.fora && activa === "persones" && <PersonesAmbit fitxa={fitxa} />}
        {!a.fora && activa === "objectius" && <ObjectiusAmbit fitxa={fitxa} recarrega={recarrega} />}
        {!a.fora && activa === "activitat" && <ActivitatAmbit fitxa={fitxa} recarrega={recarrega} />}
        {!a.fora && activa === "historial" && <HistorialAmbit fitxa={fitxa} />}
      </div>
    </div>
  );
}

function FitxaEsquelet() {
  return (
    <div className="max-w-[1200px] w-full min-w-0 mx-auto space-y-16" role="status" aria-live="polite">
      <span className="sr-only">Carregant la fitxa…</span>
      <div className="space-y-8" aria-hidden="true">
        <Skeleton className="w-[180px] h-[12px]" />
        <Skeleton className="w-[260px] h-[28px]" />
        <Skeleton className="w-[320px] h-[14px]" />
        <div className="flex gap-6">
          <Skeleton className="w-[110px] h-[22px] rounded-pill" />
          <Skeleton className="w-[90px] h-[22px] rounded-pill" />
        </div>
      </div>
      <div className="flex gap-6" aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="w-[96px] h-[34px]" />
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-16">
        <EsqueletPanell files={4} className="lg:col-span-2" />
        <EsqueletPanell files={4} />
      </div>
    </div>
  );
}
