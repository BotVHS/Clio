"use client";

/**
 * Fitxa d'una moció de l'arxiu: dades, acords, votació, esmenes, debat i
 * seguiment, text complet i descàrrega de l'original. Des d'aquí es pot fer
 * servir com a base d'una moció nova (preparador) o editar-la (?editar=1).
 */

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CalendarDays,
  CopyPlus,
  Download,
  ExternalLink,
  FileSearch,
  Gavel,
  ListChecks,
  MessagesSquare,
  Pencil,
  Trash2,
  Vote,
} from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, EmptyState } from "@/components/municipi/tauler/ui";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { Bloc, Confirmacio, ETIQUETA, dataCurta, tempsRelatiu } from "@/components/municipi/preparacio/ui";
import { PreparacioApiError, errorText } from "@/components/municipi/preparacio/usePreparacio";
import { COMPLIMENT_MOCIO_LABEL, TIPUS_ESMENA_LABEL, TIPUS_MOCIO_LABEL, type MocioArxiuDetall as Detall } from "@/lib/municipi-coneixement-api";
import { ordinal } from "@/lib/municipi-mocions-api";
import { useCreaMocio } from "@/components/municipi/mocions/useMocions";
import { ComplimentXip, Etiquetes, OrigenXip, ResultatXip, TaulaVotacio, descarregaFitxer, urlSegura } from "./ui";
import { useEsborraMocioArxiu, useMocioArxiu, useMocionsArxiu, urlFitxerMocio } from "./useConeixement";
import { useParamsUrl } from "./useParamsUrl";
import { MocioArxiuForm } from "./MocioArxiuForm";
import { VisorText } from "./TextDetall";

export function MocioArxiuDetall({ id }: { id: string }) {
  const { basePath, can } = useMunicipi();
  const potEditar = can("coneixement", "EDIT");
  const { params, set } = useParamsUrl();
  const q = useMocioArxiu(id);
  const m = q.data;
  const tornar = `${basePath}/coneixement`;

  if (q.isLoading) {
    return (
      <div className="max-w-6xl space-y-12" aria-busy="true" aria-label="Carregant la moció">
        <Skeleton className="h-[20px] w-[160px]" />
        <Skeleton className="h-[130px] rounded-card" />
        <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_320px]">
          <Skeleton className="h-[320px] rounded-card" />
          <Skeleton className="h-[220px] rounded-card" />
        </div>
      </div>
    );
  }
  if (q.isError || !m) {
    const noTrobat = q.error instanceof PreparacioApiError && q.error.status === 404;
    return (
      <div className="max-w-3xl rounded-card border border-border bg-surface shadow-card">
        <EmptyState
          icon={noTrobat ? <FileSearch size={20} /> : <AlertCircle size={20} />}
          title={noTrobat ? "No s'ha trobat la moció" : "No s'ha pogut carregar la moció"}
          text={noTrobat ? "Potser s'ha eliminat o l'enllaç no és correcte." : errorText(q.error)}
          action={
            <div className="flex flex-wrap justify-center gap-8">
              <Link href={tornar} className="inline-flex items-center h-[34px] px-14 rounded-small border border-border bg-surface text-[13px] font-semibold text-text-primary hover:bg-slate-50">
                Torna a l&apos;arxiu
              </Link>
              {!noTrobat && <ActionButton onClick={() => q.refetch()}>Torna-ho a provar</ActionButton>}
            </div>
          }
        />
      </div>
    );
  }

  if (potEditar && params.get("editar") === "1") {
    return <MocioArxiuForm mocio={m} onDesat={() => set({ editar: null })} onCancel={() => set({ editar: null })} />;
  }
  return <Fitxa m={m} potEditar={potEditar} onEdita={() => set({ editar: "1" })} tornar={tornar} />;
}

function Fitxa({ m, potEditar, onEdita, tornar }: { m: Detall; potEditar: boolean; onEdita: () => void; tornar: string }) {
  const { basePath, apiBase, can } = useMunicipi();
  const router = useRouter();
  const toast = useToast();
  const grups = useMocionsArxiu({}).data?.grups ?? [];
  const esborra = useEsborraMocioArxiu();
  const creaMocio = useCreaMocio();
  const [confirma, setConfirma] = useState(false);
  const [cerca, setCerca] = useState("");
  const [descarregant, setDescarregant] = useState(false);
  const potPreparar = can("preparacio", "EDIT");
  const enllac = urlSegura(m.enllac);
  const grup = m.grupId ? grups.find((g) => g.id === m.grupId) : undefined;

  const ferServirDeBase = () =>
    creaMocio.mutate(
      { titol: m.titol, tipus: m.tipus === "INSTITUCIONAL" || m.tipus === "DECLARACIO" ? m.tipus : "ORDINARIA", tema: m.tema, desDeMocioArxiuId: m.id, contextMocioIds: [m.id] },
      {
        onSuccess: (nova) => {
          toast.success("Moció nova creada a partir d'aquesta");
          router.push(`${basePath}/preparacio/mocions/${encodeURIComponent(nova.id)}`);
        },
        onError: (e) => toast.error(errorText(e)),
      }
    );

  return (
    <div className="max-w-6xl space-y-12">
      <Link href={tornar} className="inline-flex items-center gap-6 min-h-[32px] text-[12px] font-medium text-text-secondary hover:text-text-primary rounded-small focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
        <ArrowLeft size={14} aria-hidden /> Arxiu de mocions
      </Link>

      <header className="rounded-card border border-border bg-surface shadow-card p-14 sm:p-16 space-y-10">
        <div className="flex flex-wrap items-center gap-5">
          <ResultatXip resultat={m.resultat} size="md" />
          <OrigenXip origen={m.origen} municipi={m.municipiOrigen} />
          <span className="text-[10px] font-semibold text-text-secondary px-6 py-[1px] rounded-pill border border-border bg-background">{TIPUS_MOCIO_LABEL[m.tipus]}</span>
          <ComplimentXip compliment={m.compliment} />
        </div>
        <h2 className="text-[20px] font-bold text-text-primary leading-tight break-words">{m.titol}</h2>
        <p className="flex flex-wrap items-center gap-x-10 gap-y-4 text-[12px] text-text-secondary">
          <span className="inline-flex items-center gap-5 font-semibold text-text-primary">
            <span className="w-[9px] h-[9px] rounded-[2px]" style={{ backgroundColor: grup?.color ?? "#94a3b8" }} aria-hidden />
            {m.presentant}
          </span>
          {m.adherits.length > 0 && <span>amb {m.adherits.join(", ")}</span>}
          {m.signants && <span>· signada per {m.signants}</span>}
          {m.dataPresentacio && (
            <span className="inline-flex items-center gap-4">
              <CalendarDays size={12} className="text-text-tertiary" aria-hidden /> Presentada el {dataCurta(m.dataPresentacio)}
            </span>
          )}
          {m.dataPle && <span>· Ple del {dataCurta(m.dataPle)}</span>}
          {m.tema && <span>· {m.tema}</span>}
        </p>
        {m.etiquetes.length > 0 && <Etiquetes items={m.etiquetes} max={20} />}
        <div className="flex flex-wrap items-center gap-8 pt-10 border-t border-border">
          {potPreparar && (
            <ActionButton onClick={ferServirDeBase} loading={creaMocio.isPending} title="Crea una moció nova al preparador amb aquest text com a punt de partida">
              {!creaMocio.isPending && <CopyPlus size={14} aria-hidden />} Fer-la servir de base per a una moció nova
            </ActionButton>
          )}
          {m.teFitxer && (
            <ActionButton
              variant="secondary"
              loading={descarregant}
              onClick={async () => {
                setDescarregant(true);
                try {
                  await descarregaFitxer(urlFitxerMocio(apiBase, m.id), m.nomFitxer ?? m.titol);
                } catch (e) {
                  toast.error(errorText(e));
                } finally {
                  setDescarregant(false);
                }
              }}
            >
              {!descarregant && <Download size={14} aria-hidden />} Original
            </ActionButton>
          )}
          {enllac && (
            <a
              href={enllac}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-6 h-[34px] px-14 rounded-small border border-border bg-surface text-[13px] font-semibold text-text-primary shadow-sm hover:bg-slate-50"
            >
              <ExternalLink size={14} aria-hidden /> Enllaç
            </a>
          )}
          <span className="flex-1" />
          {potEditar && (
            <>
              <ActionButton variant="secondary" onClick={onEdita}>
                <Pencil size={14} aria-hidden /> Edita
              </ActionButton>
              <ActionButton variant="ghost" onClick={() => setConfirma(true)} className="text-rose-700 hover:text-rose-800 hover:bg-rose-50">
                <Trash2 size={14} aria-hidden /> Elimina
              </ActionButton>
            </>
          )}
        </div>
      </header>

      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_320px] items-start">
        <div className="space-y-12 min-w-0">
          {m.resum && (
            <section aria-label="Resum" className="rounded-card border border-border bg-surface shadow-card p-14">
              <p className={`${ETIQUETA} mb-4`}>Resum</p>
              <p className="text-[13px] text-text-primary leading-relaxed whitespace-pre-wrap">{m.resum}</p>
            </section>
          )}
          <Seccio id="arxiu-acords" titol="Acords" icon={<ListChecks size={14} />} n={m.acords.length}>
            {m.acords.length === 0 ? (
              <p className="text-[12px] text-text-tertiary">No s&apos;han extret els acords. {potEditar ? "Edita la fitxa per afegir-los." : ""}</p>
            ) : (
              <ol className="space-y-8">
                {m.acords.map((a, i) => (
                  <li key={i} className="text-[13px] leading-relaxed text-text-primary">
                    <strong className="font-bold">{ordinal(i)}.–</strong> {a}
                  </li>
                ))}
              </ol>
            )}
          </Seccio>
          {(m.resumDebat || Object.keys(m.posicionsGrups).length > 0) && (
            <Seccio id="arxiu-debat" titol="Debat al ple" icon={<MessagesSquare size={14} />}>
              <div className="space-y-12">
                {m.resumDebat && <p className="text-[13px] leading-relaxed text-text-primary whitespace-pre-wrap">{m.resumDebat}</p>}
                {Object.keys(m.posicionsGrups).length > 0 && (
                  <Bloc titol="Posició de cada grup">
                    <dl className="space-y-8">
                      {Object.entries(m.posicionsGrups).map(([g, t]) => (
                        <div key={g}>
                          <dt className="text-[12px] font-semibold text-text-primary">{g}</dt>
                          <dd className="text-[13px] text-text-secondary leading-relaxed">{t}</dd>
                        </div>
                      ))}
                    </dl>
                  </Bloc>
                )}
              </div>
            </Seccio>
          )}
          <VisorText text={m.text} cerca={cerca} onCerca={setCerca} titol="Text de la moció" />
        </div>

        <aside className="space-y-12 min-w-0">
          <Seccio id="arxiu-votacio" titol="Votació" icon={<Vote size={14} />}>
            <TaulaVotacio votacio={m.votacio} grups={grups} />
            {m.votacioPerPunts && <p className="mt-6 text-[11px] text-text-tertiary">Es va votar per punts (detall al resum del debat).</p>}
          </Seccio>
          {m.esmenes.length > 0 && (
            <Seccio id="arxiu-esmenes" titol="Esmenes" icon={<Pencil size={14} />} n={m.esmenes.length}>
              <ul className="space-y-10">
                {m.esmenes.map((e, i) => (
                  <li key={i} className="text-[12px]">
                    <p className="flex flex-wrap items-center gap-5">
                      <strong className="text-text-primary">{e.grup || "Grup no indicat"}</strong>
                      <span className="text-text-tertiary">· {TIPUS_ESMENA_LABEL[e.tipus]}</span>
                      {e.punt != null && <span className="text-text-tertiary">· punt {e.punt}</span>}
                      {e.acceptada != null && (
                        <span className={`px-6 rounded-pill border text-[10px] font-semibold ${e.acceptada ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-rose-50 text-rose-700 border-rose-200"}`}>
                          {e.acceptada ? "Acceptada" : "No acceptada"}
                        </span>
                      )}
                    </p>
                    <p className="mt-2 text-text-secondary leading-relaxed">{e.text}</p>
                  </li>
                ))}
              </ul>
            </Seccio>
          )}
          {(m.compliment !== "NO_APLICA" || m.seguiment) && (
            <section aria-label="Seguiment" className="rounded-card border border-border bg-surface shadow-card p-14 space-y-4">
              <p className={ETIQUETA}>Seguiment</p>
              <p className="text-[13px] font-semibold text-text-primary">{COMPLIMENT_MOCIO_LABEL[m.compliment]}</p>
              {m.seguiment && <p className="text-[12px] text-text-secondary leading-relaxed whitespace-pre-wrap">{m.seguiment}</p>}
            </section>
          )}
          {m.notes && (
            <section aria-label="Notes" className="rounded-card border border-amber-200 bg-amber-50/60 p-14 space-y-4">
              <p className={ETIQUETA}>Notes internes</p>
              <p className="text-[12px] text-text-primary leading-relaxed whitespace-pre-wrap">{m.notes}</p>
            </section>
          )}
          <section aria-label="Fet servir a" className="rounded-card border border-border bg-surface shadow-card p-14 space-y-6">
            <p className={ETIQUETA}>Context de mocions en preparació</p>
            {m.mocioPreparadaId && (
              <Link href={`${basePath}/preparacio/mocions/${encodeURIComponent(m.mocioPreparadaId)}`} className="flex items-center gap-6 min-h-[32px] text-[12px] font-medium text-brand hover:underline">
                <Gavel size={12} aria-hidden /> Prové del preparador de mocions
              </Link>
            )}
            {m.usatEnMocions.length === 0 ? (
              <p className="text-[12px] text-text-tertiary">Encara no és context de cap moció.</p>
            ) : (
              <ul>
                {m.usatEnMocions.map((u) => (
                  <li key={u.id}>
                    <Link href={`${basePath}/preparacio/mocions/${encodeURIComponent(u.id)}`} className="flex items-start gap-6 min-h-[32px] py-4 text-[12px] font-medium text-brand hover:underline">
                      <Gavel size={12} className="mt-2 shrink-0" aria-hidden /> {u.titol}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <p className="pt-6 border-t border-border text-[11px] text-text-tertiary">
              Afegida {tempsRelatiu(m.createdAt)}
              {m.autorNom ? ` per ${m.autorNom}` : ""}
              {m.origenRegistre === "MCP" ? " (per MCP)" : ""}
            </p>
          </section>
        </aside>
      </div>

      <Confirmacio
        open={confirma}
        onClose={() => setConfirma(false)}
        titol="Eliminar la moció de l'arxiu?"
        text={<>S&apos;eliminarà «{m.titol}» de la Base de Coneixement{m.teFitxer ? ", amb el fitxer original" : ""}. No es pot desfer.</>}
        accio="Elimina"
        loading={esborra.isPending}
        onConfirm={() =>
          esborra.mutate(m.id, {
            onSuccess: () => {
              toast.success("Moció eliminada de l'arxiu");
              router.push(tornar);
            },
            onError: (e) => toast.error(errorText(e)),
          })
        }
      />
    </div>
  );
}
