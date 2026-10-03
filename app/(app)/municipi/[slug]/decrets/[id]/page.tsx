"use client";

/**
 * Fitxa d'un decret d'alcaldia per fiscalitzar-lo: capçalera fixada, estat de
 * l'anàlisi IA, veredicte ràpid, alertes, creuament amb els plens, diners,
 * preguntes i accions, terminis, impacte, seguiment al tauler, Analista del
 * partit i text íntegre. A escriptori, columna lateral amb la fitxa i l'índex.
 */

import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertTriangle, FileQuestion, ListTree, RotateCcw, Sparkles, Tag } from "lucide-react";
import { useMunicipiDecret } from "@/lib/hooks";
import { llegirAnalisi } from "@/lib/municipi-decrets-ia";
import type { AnalisiDecret } from "@/lib/municipi-analista";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { DecretTasques } from "@/components/municipi/DecretTasques";
import { ActionButton, EmptyState } from "@/components/municipi/tauler/ui";
import { Skeleton } from "@/components/ui/Skeleton";
import { AnalisiIADecret, seccionsIA } from "@/components/municipi/decrets/AnalisiIADecret";
import { CapcaleraDecret } from "@/components/municipi/decrets/detall/Capcalera";
import { EstatIA, useAnalisiIA } from "@/components/municipi/decrets/detall/EstatIA";
import { FetsClau, type DadesFitxa } from "@/components/municipi/decrets/detall/Resum";
import { TextIntegre } from "@/components/municipi/decrets/detall/TextIntegre";
import { AnalistaPartit } from "@/components/municipi/decrets/detall/AnalistaPartit";
import { ETIQUETA_CLS, SECCIONS } from "@/components/municipi/decrets/detall/comu";

/** A la impressió s'amaguen la navegació de l'app i els controls. */
const CSS_IMPRESSIO = `@media print {
  header.fixed, header.sticky, nav.fixed, aside.fixed { display: none !important; }
  body { background: #fff !important; }
}`;

export default function MunicipiDecretPage() {
  const { can } = useMunicipi();
  if (!can("decrets")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet veure els decrets d&apos;aquest municipi.</p>;
  }
  return <DecretDetall />;
}

function DecretDetall() {
  const params = useParams();
  const id = params.id as string;
  const { slug, basePath, can } = useMunicipi();
  const { data: decret, isLoading, isError, error, refetch, isFetching } = useMunicipiDecret(slug, id);
  const ia = useAnalisiIA(id, decret?.iaEstat ?? null);

  if (isLoading) return <DetallSkeleton />;

  if (!decret) {
    const noTrobat = !isError || (error instanceof Error && /no trobat/i.test(error.message));
    return (
      <div className="max-w-6xl">
        <EmptyState
          className={`rounded-card border ${noTrobat ? "border-dashed border-border bg-surface" : "border-red-200 bg-red-50/40"}`}
          icon={noTrobat ? <FileQuestion size={20} /> : <AlertTriangle size={20} className="text-red-600" />}
          title={noTrobat ? "No s'ha trobat aquest decret" : "No s'ha pogut carregar el decret"}
          text={noTrobat ? "Potser s'ha eliminat o l'enllaç no és correcte." : error instanceof Error ? error.message : undefined}
          action={
            <div className="flex flex-wrap justify-center gap-8">
              {!noTrobat && (
                <ActionButton variant="secondary" onClick={() => refetch()} loading={isFetching}>
                  {!isFetching && <RotateCcw size={13} aria-hidden />} Torna-ho a provar
                </ActionButton>
              )}
              <Link href={`${basePath}/decrets?vista=llista`} className="inline-flex items-center h-[34px] px-14 rounded-small bg-brand text-white text-[13px] font-semibold hover:bg-brand-hover">
                Torna als decrets
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  const a = llegirAnalisi(decret.ia);
  const teText = !!decret.contingut && decret.contingut.trim().length >= 50;
  const analisiPartit = decret.analisi as unknown as AnalisiDecret | null;
  const veuAnalista = can("decrets.analisi", "EDIT") || !!analisiPartit;
  const potReanalitzar = ia.potAnalitzar && teText && !ia.enCurs;
  const dadesFitxa: DadesFitxa = {
    numero: decret.numero,
    data: decret.data,
    ajuntament: decret.ajuntament,
    alcalde: decret.alcalde,
    fitxerNom: decret.fitxerNom,
    createdAt: decret.createdAt,
    autor: decret.autor?.name ?? null,
    estructura: decret.estructura as DadesFitxa["estructura"],
    iaModel: decret.iaModel,
    iaAt: decret.iaAt,
  };
  const temes = decret.temesPrincipals?.length ? decret.temesPrincipals : a?.temes ?? [];
  const etiquetes = decret.tags?.length ? decret.tags : a?.etiquetes ?? [];
  const index = [
    ...(a ? seccionsIA(a) : []),
    ...(can("tauler") ? [{ id: SECCIONS.tauler, label: "Seguiment al tauler" }] : []),
    ...(veuAnalista ? [{ id: SECCIONS.analista, label: "Analista del partit" }] : []),
    ...(decret.contingut ? [{ id: SECCIONS.text, label: "Text íntegre" }] : []),
  ] as { id: string; label: string; n?: number; to?: "red" }[];
  const decretRef = { id: decret.id, titol: decret.titol, numero: decret.numero, data: decret.data };

  return (
    <div className="space-y-16">
      <style>{CSS_IMPRESSIO}</style>
      <CapcaleraDecret
        id={decret.id}
        titol={decret.titol}
        numero={decret.numero}
        data={decret.data}
        ajuntament={decret.ajuntament}
        signant={a?.signant ?? decret.alcalde}
        a={a}
        reanalitza={potReanalitzar ? () => void ia.analitza() : null}
        reanalitzant={ia.enviant}
        veins={decret.veins}
      />

      <div className="max-w-6xl grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_288px] gap-16 lg:gap-20 items-start">
        <div className="space-y-14 min-w-0">
          <EstatIA
            iaEstat={decret.iaEstat}
            iaError={decret.iaError}
            teAnalisi={!!a}
            teText={teText}
            desde={decret.updatedAt ? String(decret.updatedAt) : null}
            analitza={() => void ia.analitza()}
            enviant={ia.enviant}
            potAnalitzar={ia.potAnalitzar}
          />

          {a ? (
            <AnalisiIADecret a={a} decret={decretRef} despresVeredicte={<FetsClau d={dadesFitxa} a={a} className="lg:hidden" />} />
          ) : (
            <>
              {decret.resum && (
                <section aria-labelledby="resum-titol" className="rounded-card border border-border bg-surface shadow-card px-14 sm:px-16 py-14">
                  <h3 id="resum-titol" className={`${ETIQUETA_CLS} flex items-center gap-6 mb-8`}>
                    <Sparkles size={12} aria-hidden /> Resum
                  </h3>
                  <p className="text-[14px] text-text-primary leading-relaxed">{decret.resum}</p>
                </section>
              )}
              <FetsClau d={dadesFitxa} a={null} className="lg:hidden" />
            </>
          )}

          <div id={SECCIONS.tauler} className="scroll-mt-[120px]">
            <DecretTasques decretId={decret.id} decretTitol={decret.titol} />
          </div>

          {veuAnalista && <AnalistaPartit decretId={decret.id} isProcessed={!!decret.processedAt} initialAnalisi={analisiPartit} />}

          {decret.contingut && <TextIntegre text={decret.contingut} titol={decret.titol} />}

          {(temes.length > 0 || etiquetes.length > 0) && <Temes temes={temes} etiquetes={etiquetes} className="lg:hidden" />}
        </div>

        <aside aria-label="Fitxa i índex del decret" className={`hidden lg:block space-y-14 sticky self-start max-h-[calc(100vh-140px)] overflow-y-auto overscroll-contain pb-4 top-[124px]`}>
          <FetsClau d={dadesFitxa} a={a} />
          {index.length > 2 && (
            <nav aria-labelledby="index-titol" className="rounded-card border border-border bg-surface shadow-card px-8 py-10 print:hidden">
              <h3 id="index-titol" className={`${ETIQUETA_CLS} flex items-center gap-6 px-6 mb-6`}>
                <ListTree size={12} aria-hidden /> En aquesta pàgina
              </h3>
              <ul>
                {index.map((s) => (
                  <li key={s.id}>
                    <a href={`#${s.id}`} className="flex items-center gap-8 min-h-[32px] px-6 rounded-small text-[13px] text-text-secondary hover:text-text-primary hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
                      <span className="flex-1 min-w-0 truncate">{s.label}</span>
                      {s.n != null && s.n > 0 && (
                        <span className={`text-[11px] font-bold tabular-nums px-6 rounded-pill ${s.to === "red" ? "bg-red-50 text-red-700" : "bg-slate-100 text-text-secondary"}`}>{s.n}</span>
                      )}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}
          {(temes.length > 0 || etiquetes.length > 0) && <Temes temes={temes} etiquetes={etiquetes} />}
        </aside>
      </div>
    </div>
  );
}

function Temes({ temes, etiquetes, className = "" }: { temes: string[]; etiquetes: string[]; className?: string }) {
  return (
    <section aria-labelledby={`temes-titol${className ? "-m" : ""}`} className={`rounded-card border border-border bg-surface shadow-card px-14 py-12 space-y-10 ${className}`}>
      <h3 id={`temes-titol${className ? "-m" : ""}`} className={`${ETIQUETA_CLS} flex items-center gap-6`}>
        <Tag size={12} aria-hidden /> Temes i etiquetes
      </h3>
      {temes.length > 0 && (
        <ul className="flex flex-wrap gap-6" aria-label="Temes">
          {temes.map((t) => (
            <li key={t} className="text-[12px] font-medium px-8 py-[2px] rounded-pill bg-brand-light text-brand first-letter:uppercase">
              {t}
            </li>
          ))}
        </ul>
      )}
      {etiquetes.length > 0 && (
        <ul className="flex flex-wrap gap-6" aria-label="Etiquetes">
          {etiquetes.map((t) => (
            <li key={t} className="text-[11px] px-8 py-[2px] rounded-pill border border-border bg-background text-text-secondary">
              {t}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DetallSkeleton() {
  return (
    <div className="space-y-16" aria-busy="true" aria-label="Carregant el decret">
      <Skeleton className="h-[36px] w-full max-w-6xl" />
      <div className="max-w-6xl space-y-10">
        <Skeleton className="h-[20px] w-[220px]" />
        <Skeleton className="h-[28px] w-full max-w-[640px]" />
        <Skeleton className="h-[14px] w-[300px]" />
      </div>
      <div className="max-w-6xl grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_288px] gap-16 lg:gap-20">
        <div className="space-y-14">
          <Skeleton className="h-[200px] rounded-card" />
          <Skeleton className="h-[140px] rounded-card" />
          <Skeleton className="h-[160px] rounded-card" />
        </div>
        <div className="hidden lg:block space-y-14">
          <Skeleton className="h-[320px] rounded-card" />
          <Skeleton className="h-[180px] rounded-card" />
        </div>
      </div>
    </div>
  );
}
