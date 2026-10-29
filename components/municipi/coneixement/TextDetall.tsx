"use client";

/**
 * Detall d'un text de la Base de Coneixement: dades, visor del text complet
 * (amb cerca i ressaltat), descàrrega, edició i eliminació, i les mocions en
 * preparació que el fan servir.
 */

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Download, ExternalLink, FileSearch, FileText, FileUp, Gavel, Pencil, Trash2 } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, EmptyState, SearchInput } from "@/components/municipi/tauler/ui";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { BotoCopia } from "@/components/municipi/decrets/detall/comu";
import { Confirmacio, ETIQUETA, dataCurta, midaFitxer, tempsRelatiu } from "@/components/municipi/preparacio/ui";
import { PreparacioApiError, errorText } from "@/components/municipi/preparacio/usePreparacio";
import { TIPUS_TEXT_CONEIXEMENT_LABEL } from "@/lib/municipi-coneixement-api";
import { Etiquetes, descarregaFitxer, metaText, urlSegura } from "./ui";
import { useEsborraText, useText, urlFitxerText } from "./useConeixement";
import { TextForm } from "./TextForm";
import { AdjuntaOriginal } from "./AdjuntaOriginal";

export function TextDetall({ id }: { id: string }) {
  const { basePath, apiBase, can } = useMunicipi();
  const potEditar = can("coneixement", "EDIT");
  const router = useRouter();
  const toast = useToast();
  const q = useText(id);
  const esborra = useEsborraText();
  const [edita, setEdita] = useState(false);
  const [confirma, setConfirma] = useState(false);
  const [adjunta, setAdjunta] = useState(false);
  const [cerca, setCerca] = useState("");
  const [descarregant, setDescarregant] = useState(false);
  const t = q.data;
  const tornar = `${basePath}/coneixement?seccio=textos`;

  if (q.isLoading) {
    return (
      <div className="max-w-5xl space-y-12" aria-busy="true" aria-label="Carregant el text">
        <Skeleton className="h-[20px] w-[160px]" />
        <Skeleton className="h-[110px] rounded-card" />
        <Skeleton className="h-[360px] rounded-card" />
      </div>
    );
  }
  if (q.isError || !t) {
    const noTrobat = q.error instanceof PreparacioApiError && q.error.status === 404;
    return (
      <div className="max-w-3xl rounded-card border border-border bg-surface shadow-card">
        <EmptyState
          icon={noTrobat ? <FileSearch size={20} /> : <AlertCircle size={20} />}
          title={noTrobat ? "No s'ha trobat el text" : "No s'ha pogut carregar el text"}
          text={noTrobat ? "Potser s'ha eliminat o l'enllaç no és correcte." : errorText(q.error)}
          action={
            <div className="flex flex-wrap justify-center gap-8">
              <Link href={tornar} className="inline-flex items-center h-[34px] px-14 rounded-small border border-border bg-surface text-[13px] font-semibold text-text-primary hover:bg-slate-50">
                Torna a la llista
              </Link>
              {!noTrobat && <ActionButton onClick={() => q.refetch()}>Torna-ho a provar</ActionButton>}
            </div>
          }
        />
      </div>
    );
  }

  const font = urlSegura(t.font);
  const meta = [
    t.data ? `Document del ${dataCurta(t.data)}` : null,
    metaText(t.caracters, t.pagines),
    t.teFitxer ? [t.nomFitxer, midaFitxer(t.mida)].filter(Boolean).join(", ") : "Text enganxat",
    `Afegit ${tempsRelatiu(t.createdAt)}${t.autorNom ? ` per ${t.autorNom}` : ""}${t.origen === "MCP" ? " (per MCP)" : ""}`,
  ].filter(Boolean);

  return (
    <div className="max-w-5xl space-y-12">
      <Link href={tornar} className="inline-flex items-center gap-6 min-h-[32px] text-[12px] font-medium text-text-secondary hover:text-text-primary rounded-small focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
        <ArrowLeft size={14} aria-hidden /> Textos de la Base de Coneixement
      </Link>

      <header className="rounded-card border border-border bg-surface shadow-card p-14 sm:p-16 space-y-10">
        <div className="flex flex-col md:flex-row md:items-start gap-12">
          <div className="flex-1 min-w-0">
            <p className={ETIQUETA}>{TIPUS_TEXT_CONEIXEMENT_LABEL[t.tipus]}{t.tema ? ` · ${t.tema}` : ""}</p>
            <h2 className="mt-3 text-[20px] font-bold text-text-primary leading-tight break-words">{t.titol}</h2>
            <p className="mt-4 text-[12px] text-text-secondary">{meta.join(" · ")}</p>
            {t.descripcio && <p className="mt-6 text-[13px] text-text-primary leading-relaxed">{t.descripcio}</p>}
            {(t.font || t.etiquetes.length > 0) && (
              <div className="mt-8 flex flex-wrap items-center gap-8">
                {t.font &&
                  (font ? (
                    <a href={font} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-4 text-[12px] font-medium text-brand hover:underline break-all">
                      <ExternalLink size={12} aria-hidden /> Font
                    </a>
                  ) : (
                    <span className="text-[12px] text-text-secondary">Font: {t.font}</span>
                  ))}
                <Etiquetes items={t.etiquetes} max={20} />
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-8 md:shrink-0">
            {t.teFitxer && (
              <ActionButton
                variant="secondary"
                loading={descarregant}
                onClick={async () => {
                  setDescarregant(true);
                  try {
                    await descarregaFitxer(urlFitxerText(apiBase, t.id), t.nomFitxer ?? t.titol);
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
            {potEditar && (
              <>
                <ActionButton variant="secondary" onClick={() => setAdjunta(true)}>
                  <FileUp size={14} aria-hidden /> {t.teFitxer ? "Substitueix l'original" : "Adjunta original"}
                </ActionButton>
                <ActionButton variant="secondary" onClick={() => setEdita(true)}>
                  <Pencil size={14} aria-hidden /> Edita
                </ActionButton>
                <ActionButton variant="ghost" onClick={() => setConfirma(true)} className="text-rose-700 hover:text-rose-800 hover:bg-rose-50">
                  <Trash2 size={14} aria-hidden /> Elimina
                </ActionButton>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_260px] items-start">
        <VisorText text={t.text} cerca={cerca} onCerca={setCerca} />
        <aside className="rounded-card border border-border bg-surface shadow-card p-14 space-y-6 lg:sticky lg:top-16">
          <p className={ETIQUETA}>Fet servir a</p>
          {t.usatEnMocions.length === 0 ? (
            <p className="text-[12px] text-text-tertiary">Encara no és context de cap moció en preparació.</p>
          ) : (
            <ul className="space-y-2">
              {t.usatEnMocions.map((m) => (
                <li key={m.id}>
                  <Link
                    href={`${basePath}/preparacio/mocions/${encodeURIComponent(m.id)}`}
                    className="flex items-start gap-6 min-h-[32px] py-4 text-[12px] font-medium text-brand hover:underline"
                  >
                    <Gavel size={12} className="mt-2 shrink-0" aria-hidden /> {m.titol}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>

      {potEditar && <TextForm open={edita} onClose={() => setEdita(false)} text={t} />}
      {potEditar && <AdjuntaOriginal open={adjunta} onClose={() => setAdjunta(false)} textId={t.id} teFitxer={t.teFitxer} teText={t.caracters > 0} />}
      <Confirmacio
        open={confirma}
        onClose={() => setConfirma(false)}
        titol="Eliminar el text?"
        text={
          <>
            S&apos;eliminarà «{t.titol}»
            {t.usatEnMocions.length ? ` i deixarà de ser context de ${t.usatEnMocions.length} ${t.usatEnMocions.length === 1 ? "moció" : "mocions"}` : ""}. No es pot desfer.
          </>
        }
        accio="Elimina"
        loading={esborra.isPending}
        onConfirm={() =>
          esborra.mutate(t.id, {
            onSuccess: () => {
              toast.success("Text eliminat");
              router.push(tornar);
            },
            onError: (e) => toast.error(errorText(e)),
          })
        }
      />
    </div>
  );
}

/** Visor de text llarg amb cerca: ressalta les coincidències i en mostra el nombre. */
export function VisorText({ text, cerca, onCerca, titol = "Text complet" }: { text: string; cerca: string; onCerca: (v: string) => void; titol?: string }) {
  const terme = cerca.trim();
  const { parts, n } = useMemo(() => {
    if (terme.length < 2) return { parts: [text], n: 0 };
    const re = new RegExp(`(${terme.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi");
    const p = text.split(re);
    return { parts: p, n: Math.floor(p.length / 2) };
  }, [text, terme]);
  return (
    <section aria-label={titol} className="rounded-card border border-border bg-surface shadow-card min-w-0">
      <div className="flex flex-wrap items-center gap-8 px-14 py-10 border-b border-border">
        <FileText size={14} className="text-text-tertiary" aria-hidden />
        <h3 className="text-[14px] font-semibold text-text-primary flex-1">{titol}</h3>
        <SearchInput value={cerca} onChange={(e) => onCerca(e.target.value)} placeholder="Cerca dins el text" aria-label="Cerca dins el text" wrapperClassName="w-full sm:w-[220px]" />
        {terme.length >= 2 && (
          <span className="text-[11px] text-text-secondary tabular-nums" aria-live="polite">
            {n} {n === 1 ? "coincidència" : "coincidències"}
          </span>
        )}
        <BotoCopia text={text} label="Copia el text" />
      </div>
      {text.trim() ? (
        <div className="px-14 sm:px-20 py-14 max-h-[70vh] overflow-y-auto text-[13px] leading-relaxed text-text-primary whitespace-pre-wrap break-words">
          {parts.map((p, i) => (i % 2 === 1 ? <mark key={i} className="bg-amber-200/70 text-text-primary rounded-[2px]">{p}</mark> : <span key={i}>{p}</span>))}
        </div>
      ) : (
        <p className="px-14 py-14 text-[12px] text-text-tertiary">No hi ha text extret.</p>
      )}
    </section>
  );
}
