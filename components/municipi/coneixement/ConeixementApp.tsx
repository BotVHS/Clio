"use client";

/**
 * Base de Coneixement del municipi: capçalera amb resum (comptadors, resultats,
 * temes freqüents i darrers elements) i dues seccions, Mocions (arxiu) i
 * Textos, triades amb `?seccio=`. Els filtres viuen a l'URL perquè en tornar
 * d'un detall es conservin.
 */

import Link from "next/link";
import { BookOpen, FileText, Gavel } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { HeroCard } from "@/components/municipi/tauler/ui";
import { Skeleton } from "@/components/ui/Skeleton";
import { ETIQUETA, Segmentat, tempsRelatiu } from "@/components/municipi/preparacio/ui";
import { RESULTATS_MOCIO, RESULTAT_MOCIO_LABEL, TIPUS_TEXT_CONEIXEMENT_LABEL, type ResumConeixement } from "@/lib/municipi-coneixement-api";
import { CLASSES_COLOR } from "@/lib/municipi-preparacio";
import { useResumConeixement } from "./useConeixement";
import { COLOR_RESULTAT, ResultatXip } from "./ui";
import { MocionsArxiu } from "./MocionsArxiu";
import { TextosLlista } from "./TextosLlista";
import { useParamsUrl } from "./useParamsUrl";

type Seccio = "mocions" | "textos";

export function ConeixementApp() {
  const { nom } = useMunicipi();
  const { params, set } = useParamsUrl();
  const seccio: Seccio = params.get("seccio") === "textos" ? "textos" : "mocions";
  const resum = useResumConeixement();
  const r = resum.data;

  return (
    <div className="max-w-6xl space-y-16">
      <HeroCard
        icon={<BookOpen size={20} />}
        titleAs="h2"
        eyebrow="Base de Coneixement"
        title="El material de referència del grup"
        subtitle={<>{nom} · Arxiu de mocions i textos de context que fan servir el preparador de mocions, el xat i la IA</>}
        right={
          r ? (
            <dl className="flex gap-16 text-white">
              <div className="text-right">
                <dd className="text-[22px] font-bold tabular-nums leading-none">{r.mocions.toLocaleString("ca-ES")}</dd>
                <dt className="text-[11px] text-white/70 mt-3">{r.mocions === 1 ? "moció" : "mocions"}</dt>
              </div>
              <div className="text-right">
                <dd className="text-[22px] font-bold tabular-nums leading-none">{r.textos.toLocaleString("ca-ES")}</dd>
                <dt className="text-[11px] text-white/70 mt-3">{r.textos === 1 ? "text" : "textos"}</dt>
              </div>
            </dl>
          ) : undefined
        }
      />

      {resum.isLoading ? (
        <div className="grid gap-12 md:grid-cols-2" aria-busy="true" aria-label="Carregant el resum">
          <Skeleton className="h-[120px] rounded-card" />
          <Skeleton className="h-[120px] rounded-card" />
        </div>
      ) : r && r.mocions + r.textos > 0 ? (
        <Resum r={r} onTema={(tema) => set({ tema, seccio })} />
      ) : null}

      <Segmentat<Seccio>
        label="Seccions de la Base de Coneixement"
        valor={seccio}
        onChange={(s) => set({ seccio: s === "mocions" ? null : s, q: null, tema: null, tipus: null, etiqueta: null, resultat: null, origen: null, presentant: null, grupId: null, desde: null, fins: null })}
        opcions={[
          { id: "mocions", label: "Arxiu de mocions", icon: Gavel, n: r?.mocions || undefined },
          { id: "textos", label: "Textos de context", icon: FileText, n: r?.textos || undefined },
        ]}
      />

      <div role="tabpanel" aria-label={seccio === "mocions" ? "Arxiu de mocions" : "Textos de context"}>
        {seccio === "mocions" ? <MocionsArxiu /> : <TextosLlista />}
      </div>
    </div>
  );
}

function Resum({ r, onTema }: { r: ResumConeixement; onTema: (t: string) => void }) {
  const { basePath } = useMunicipi();
  const resultats = RESULTATS_MOCIO.filter((k) => (r.mocionsPerResultat[k] ?? 0) > 0);
  const totalRes = resultats.reduce((s, k) => s + (r.mocionsPerResultat[k] ?? 0), 0) || 1;
  const darrers = [
    ...r.darreresMocions.map((m) => ({ id: m.id, titol: m.titol, data: m.createdAt, tipus: "mocio" as const, meta: m.presentant, resultat: m.resultat })),
    ...r.darrersTextos.map((t) => ({ id: t.id, titol: t.titol, data: t.createdAt, tipus: "text" as const, meta: TIPUS_TEXT_CONEIXEMENT_LABEL[t.tipus], resultat: null })),
  ]
    .sort((a, b) => b.data.localeCompare(a.data))
    .slice(0, 5);

  return (
    <section aria-label="Resum de la Base de Coneixement" className="grid gap-12 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="rounded-card border border-border bg-surface shadow-card p-14 space-y-14 min-w-0">
        {resultats.length > 0 && (
          <div>
            <p className={`${ETIQUETA} mb-8`}>Resultat de les mocions arxivades</p>
            <div className="flex h-[8px] rounded-full overflow-hidden bg-slate-100 gap-[1px]" role="img" aria-label={resultats.map((k) => `${RESULTAT_MOCIO_LABEL[k]}: ${r.mocionsPerResultat[k]}`).join(", ")}>
              {resultats.map((k) => (
                <span key={k} className={`h-full ${CLASSES_COLOR[COLOR_RESULTAT[k]].dot}`} style={{ width: `${((r.mocionsPerResultat[k] ?? 0) / totalRes) * 100}%` }} />
              ))}
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-12 gap-y-4" aria-hidden>
              {resultats.map((k) => (
                <li key={k} className="inline-flex items-center gap-5 text-[11px] text-text-secondary">
                  <span className={`w-[8px] h-[8px] rounded-full ${CLASSES_COLOR[COLOR_RESULTAT[k]].dot}`} />
                  {RESULTAT_MOCIO_LABEL[k]} <span className="font-semibold tabular-nums text-text-primary">{r.mocionsPerResultat[k]}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {r.temes.length > 0 && (
          <div>
            <p className={`${ETIQUETA} mb-6`}>Temes més freqüents</p>
            <ul className="flex flex-wrap gap-6">
              {r.temes.slice(0, 12).map((t) => (
                <li key={t.tema}>
                  <button
                    type="button"
                    onClick={() => onTema(t.tema)}
                    className="inline-flex items-center gap-5 min-h-[28px] px-10 rounded-pill border border-border bg-background text-[12px] text-text-primary hover:border-brand/40 hover:bg-brand-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                    title={`Filtra per «${t.tema}»`}
                  >
                    {t.tema}
                    <span className="text-[10px] font-bold tabular-nums text-text-tertiary">{t.n}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div className="rounded-card border border-border bg-surface shadow-card p-14 min-w-0">
        <p className={`${ETIQUETA} mb-6`}>Darrers afegits</p>
        <ul className="divide-y divide-border">
          {darrers.map((d) => (
            <li key={`${d.tipus}-${d.id}`}>
              <Link
                href={`${basePath}/coneixement/${d.tipus === "mocio" ? "mocions" : "textos"}/${encodeURIComponent(d.id)}`}
                className="flex items-center gap-8 min-h-[40px] py-6 -mx-6 px-6 rounded-small hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
              >
                {d.tipus === "mocio" ? <Gavel size={13} className="text-text-tertiary shrink-0" aria-hidden /> : <FileText size={13} className="text-text-tertiary shrink-0" aria-hidden />}
                <span className="flex-1 min-w-0">
                  <span className="block text-[13px] font-medium text-text-primary truncate">{d.titol}</span>
                  <span className="block text-[11px] text-text-tertiary truncate">
                    {d.meta} · {tempsRelatiu(d.data)}
                  </span>
                </span>
                {d.resultat && <ResultatXip resultat={d.resultat} size="xs" />}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
