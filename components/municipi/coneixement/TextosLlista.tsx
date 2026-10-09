"use client";

/**
 * Textos de context: filtres (tipus, tema, etiqueta, cerca), pujada de
 * fitxers en cua (arrossegar i deixar anar, múltiples), text enganxat i
 * llista amb descàrrega, edició de dades i eliminació.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, ClipboardPaste, Download, FileText, Loader2, Pencil, Trash2, X } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, EmptyState, Field, IconButton, SearchInput, controlCls } from "@/components/municipi/tauler/ui";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { Confirmacio, dataCurta } from "@/components/municipi/preparacio/ui";
import { errorText } from "@/components/municipi/preparacio/usePreparacio";
import {
  TIPUS_TEXT_CONEIXEMENT,
  TIPUS_TEXT_CONEIXEMENT_LABEL,
  type TextConeixement,
  type TipusTextConeixement,
} from "@/lib/municipi-coneixement-api";
import { ZonaFitxers } from "./editors";
import { ErrorCarrega, Etiquetes, descarregaFitxer, metaText } from "./ui";
import { useCreaText, useEsborraText, useTextos, urlFitxerText, validaFitxer, type FiltresTextos } from "./useConeixement";
import { useParamsUrl } from "./useParamsUrl";
import { TextForm } from "./TextForm";

interface Pujada {
  clau: string;
  nom: string;
  estat: "cua" | "pujant" | "error";
  error?: string;
}

export function TextosLlista() {
  const { can } = useMunicipi();
  const potEditar = can("coneixement", "EDIT");
  const toast = useToast();
  const { params, set } = useParamsUrl();
  const filtres: FiltresTextos = useMemo(
    () => ({ q: params.get("q") ?? undefined, tipus: params.get("tipus") ?? undefined, tema: params.get("tema") ?? undefined, etiqueta: params.get("etiqueta") ?? undefined }),
    [params]
  );
  const [q, setQ] = useState(filtres.q ?? "");
  useEffect(() => setQ(filtres.q ?? ""), [filtres.q]);
  useEffect(() => {
    if ((filtres.q ?? "") === q) return;
    const t = window.setTimeout(() => set({ q: q.trim() || null }), 300);
    return () => window.clearTimeout(t);
  }, [q, filtres.q, set]);

  const consulta = useTextos(filtres);
  const dades = consulta.data;
  const senseFiltres = !filtres.q && !filtres.tipus && !filtres.tema && !filtres.etiqueta;

  // ── Pujada en cua ──
  const crea = useCreaText();
  const [tipusPujada, setTipusPujada] = useState<TipusTextConeixement>("ALTRE");
  const [temaPujada, setTemaPujada] = useState("");
  const [pujades, setPujades] = useState<Pujada[]>([]);
  const [enganxa, setEnganxa] = useState(false);
  const [editant, setEditant] = useState<TextConeixement | null>(null);

  const pujaFitxers = async (files: File[]) => {
    if (!files.length) return;
    const llista = files.map((f, i) => ({ f, clau: `${Date.now()}-${i}`, error: validaFitxer(f) }));
    setPujades((prev) => [
      ...prev,
      ...llista.map((x) => ({ clau: x.clau, nom: x.f.name, estat: x.error ? ("error" as const) : ("cua" as const), error: x.error ?? undefined })),
    ]);
    let ok = 0;
    for (const x of llista.filter((y) => !y.error)) {
      setPujades((prev) => prev.map((u) => (u.clau === x.clau ? { ...u, estat: "pujant" } : u)));
      try {
        await crea.mutateAsync({
          file: x.f,
          dades: { titol: x.f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim(), tipus: tipusPujada, tema: temaPujada.trim() || null },
        });
        ok++;
        setPujades((prev) => prev.filter((u) => u.clau !== x.clau));
      } catch (e) {
        setPujades((prev) => prev.map((u) => (u.clau === x.clau ? { ...u, estat: "error", error: errorText(e) } : u)));
      }
    }
    if (ok) toast.success(ok === 1 ? "Text afegit" : `${ok} textos afegits`);
  };

  const nPujant = pujades.filter((u) => u.estat !== "error").length;

  return (
    <div className="space-y-12">
      {potEditar && (
        <section aria-label="Afegeix textos" className="rounded-card border border-border bg-surface shadow-card p-14 space-y-10">
          <div className="flex flex-wrap items-end gap-10">
            <Field label="Tipus dels fitxers" className="flex-1 min-w-[180px]">
              <select value={tipusPujada} onChange={(e) => setTipusPujada(e.target.value as TipusTextConeixement)} className={controlCls}>
                {TIPUS_TEXT_CONEIXEMENT.map((t) => (
                  <option key={t} value={t}>
                    {TIPUS_TEXT_CONEIXEMENT_LABEL[t]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Tema (opcional)" className="flex-1 min-w-[160px]">
              <input value={temaPujada} onChange={(e) => setTemaPujada(e.target.value)} list="textos-temes" maxLength={80} className={controlCls} placeholder="P. ex. Habitatge" />
            </Field>
            <ActionButton variant="secondary" onClick={() => setEnganxa(true)} className="h-[38px] w-full sm:w-auto">
              <ClipboardPaste size={14} aria-hidden /> Enganxa un text
            </ActionButton>
          </div>
          <ZonaFitxers multiple onFitxers={(f) => void pujaFitxers(f)} ajuda="PDF, DOCX, TXT o MD · màxim 25 MB per fitxer · en pots deixar diversos alhora" compacte />
          {pujades.length > 0 && (
            <div aria-live="polite" className="space-y-4">
              {nPujant > 0 && (
                <p className="text-[12px] text-indigo-800 font-medium">
                  Pujant {nPujant} {nPujant === 1 ? "fitxer" : "fitxers"} i extraient-ne el text…
                </p>
              )}
              <ul className="space-y-4">
                {pujades.map((u) => (
                  <li
                    key={u.clau}
                    className={`flex items-center gap-8 rounded-small border px-10 py-6 text-[12px] ${
                      u.estat === "error" ? "border-red-200 bg-red-50 text-red-800" : "border-indigo-200 bg-indigo-50 text-indigo-800"
                    }`}
                  >
                    {u.estat === "error" ? (
                      <AlertCircle size={13} className="shrink-0" aria-hidden />
                    ) : (
                      <Loader2 size={13} className={`shrink-0 ${u.estat === "pujant" ? "animate-spin motion-reduce:animate-none" : "opacity-50"}`} aria-hidden />
                    )}
                    <span className="flex-1 min-w-0 truncate font-medium">{u.nom}</span>
                    <span className="shrink-0 hidden sm:inline">{u.estat === "error" ? u.error : u.estat === "pujant" ? "Pujant…" : "A la cua"}</span>
                    {u.estat === "error" && (
                      <IconButton label="Treu l'avís" size={28} onClick={() => setPujades((prev) => prev.filter((x) => x.clau !== u.clau))}>
                        <X size={12} />
                      </IconButton>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <div className="flex flex-wrap items-center gap-8">
        <SearchInput
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cerca dins dels textos…"
          aria-label="Cerca als textos"
          wrapperClassName="flex-1 min-w-[200px]"
          className="h-[36px]"
        />
        <label className="w-full sm:w-auto">
          <span className="sr-only">Tipus</span>
          <select value={filtres.tipus ?? ""} onChange={(e) => set({ tipus: e.target.value || null })} className={`${controlCls} h-[36px] text-[12px] sm:w-[220px]`}>
            <option value="">Tots els tipus</option>
            {TIPUS_TEXT_CONEIXEMENT.map((t) => (
              <option key={t} value={t}>
                {TIPUS_TEXT_CONEIXEMENT_LABEL[t]}
                {dades?.facetes.perTipus[t] ? ` (${dades.facetes.perTipus[t]})` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="w-full sm:w-auto">
          <span className="sr-only">Tema</span>
          <select value={filtres.tema ?? ""} onChange={(e) => set({ tema: e.target.value || null })} className={`${controlCls} h-[36px] text-[12px] sm:w-[180px]`}>
            <option value="">Tots els temes</option>
            {(dades?.facetes.temes ?? []).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
            {filtres.tema && !dades?.facetes.temes.includes(filtres.tema) && <option value={filtres.tema}>{filtres.tema}</option>}
          </select>
        </label>
      </div>
      {(dades?.facetes.etiquetes.length ?? 0) > 0 && (
        <div className="flex flex-wrap items-center gap-6">
          <span className="text-[11px] text-text-tertiary">Etiquetes:</span>
          {dades!.facetes.etiquetes.slice(0, 20).map((e) => {
            const on = filtres.etiqueta === e;
            return (
              <button
                key={e}
                type="button"
                aria-pressed={on}
                onClick={() => set({ etiqueta: on ? null : e })}
                className={`min-h-[28px] px-8 rounded-pill border text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                  on ? "bg-brand-light border-brand/30 text-brand font-semibold" : "bg-surface border-border text-text-secondary hover:text-text-primary"
                }`}
              >
                #{e}
              </button>
            );
          })}
        </div>
      )}
      <datalist id="textos-temes">
        {(dades?.facetes.temes ?? []).map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>

      {consulta.isLoading ? (
        <ul className="space-y-8" aria-busy="true" aria-label="Carregant els textos">
          {[0, 1, 2].map((i) => (
            <li key={i} className="rounded-card border border-border bg-surface shadow-card p-14 flex gap-10">
              <Skeleton className="w-[32px] h-[32px]" />
              <div className="flex-1 space-y-6">
                <Skeleton className="w-2/3 h-[16px]" />
                <Skeleton className="w-full h-[12px]" />
              </div>
            </li>
          ))}
        </ul>
      ) : consulta.isError ? (
        <ErrorCarrega text="No s'han pogut carregar els textos" error={consulta.error} onRetry={() => consulta.refetch()} />
      ) : !dades || dades.items.length === 0 ? (
        <div className="rounded-card border border-border bg-surface shadow-card">
          {senseFiltres ? (
            <EmptyState
              icon={<FileText size={20} />}
              title="Encara no hi ha cap text de context"
              text="Ordenances, pressupostos, informes, argumentaris del partit, notícies… Tot el que hi afegeixis ho podrà consultar la IA quan preparis una moció o el ple."
              action={
                potEditar ? (
                  <ActionButton variant="secondary" onClick={() => setEnganxa(true)}>
                    <ClipboardPaste size={14} aria-hidden /> Enganxa el primer text
                  </ActionButton>
                ) : (
                  <p className="text-[12px] text-text-tertiary">El teu rol només permet consultar la Base de Coneixement.</p>
                )
              }
            />
          ) : (
            <EmptyState
              compact
              icon={<FileText size={18} />}
              title="Cap text coincideix amb la cerca"
              action={
                <ActionButton variant="secondary" size="sm" onClick={() => set({ q: null, tipus: null, tema: null, etiqueta: null })}>
                  <X size={12} aria-hidden /> Treu els filtres
                </ActionButton>
              }
            />
          )}
        </div>
      ) : (
        <>
          <p className="text-[12px] text-text-secondary" aria-live="polite">
            {dades.items.length.toLocaleString("ca-ES")} {dades.items.length === 1 ? "text" : "textos"}
            {consulta.isFetching && <span className="text-text-tertiary"> · actualitzant…</span>}
          </p>
          <ul className={`rounded-card border border-border bg-surface shadow-card divide-y divide-border transition-opacity ${consulta.isFetching ? "opacity-70" : ""}`}>
            {dades.items.map((t) => (
              <FilaText key={t.id} t={t} potEditar={potEditar} onEdita={() => setEditant(t)} onEtiqueta={(e) => set({ etiqueta: e })} />
            ))}
          </ul>
        </>
      )}

      {potEditar && (
        <>
          <TextForm open={enganxa} onClose={() => setEnganxa(false)} temes={dades?.facetes.temes} etiquetes={dades?.facetes.etiquetes} />
          <TextForm open={!!editant} onClose={() => setEditant(null)} text={editant} temes={dades?.facetes.temes} etiquetes={dades?.facetes.etiquetes} />
        </>
      )}
    </div>
  );
}

function FilaText({ t, potEditar, onEdita, onEtiqueta }: { t: TextConeixement; potEditar: boolean; onEdita: () => void; onEtiqueta: (e: string) => void }) {
  const { basePath, apiBase } = useMunicipi();
  const toast = useToast();
  const esborra = useEsborraText();
  const [confirma, setConfirma] = useState(false);
  const meta = [TIPUS_TEXT_CONEIXEMENT_LABEL[t.tipus], t.tema, t.data ? dataCurta(t.data) : null, metaText(t.caracters, t.pagines), t.teFitxer ? null : "text enganxat"].filter(Boolean);
  return (
    <li className="px-14 py-12 flex flex-col sm:flex-row sm:items-start gap-8">
      <div className="flex items-start gap-10 flex-1 min-w-0">
        <span className="w-[32px] h-[32px] rounded-small bg-background border border-border flex items-center justify-center shrink-0" aria-hidden>
          <FileText size={14} className="text-text-tertiary" />
        </span>
        <div className="min-w-0 flex-1">
          <Link
            href={`${basePath}/coneixement/textos/${encodeURIComponent(t.id)}`}
            className="text-[14px] font-semibold text-text-primary hover:text-brand break-words focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-[4px]"
          >
            {t.titol}
          </Link>
          <p className="text-[11px] text-text-tertiary mt-1">{meta.join(" · ")}</p>
          {t.extracte && <p className="mt-4 text-[12px] text-text-secondary leading-relaxed line-clamp-2">{t.extracte}</p>}
          {t.caracters === 0 && (
            <p className="mt-2 inline-flex items-center gap-4 text-[11px] text-amber-800">
              <AlertCircle size={11} aria-hidden /> No s&apos;ha pogut extreure el text: la IA no el podrà llegir.
            </p>
          )}
          {t.etiquetes.length > 0 && (
            <div className="mt-6">
              <Etiquetes items={t.etiquetes} onClick={onEtiqueta} />
            </div>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2 pl-[42px] sm:pl-0 shrink-0">
        {t.teFitxer && (
          <IconButton
            label={`Descarrega «${t.titol}»`}
            size={32}
            onClick={() => descarregaFitxer(urlFitxerText(apiBase, t.id), t.nomFitxer ?? `${t.titol}`).catch((e: unknown) => toast.error(errorText(e)))}
          >
            <Download size={14} />
          </IconButton>
        )}
        {potEditar && (
          <>
            <IconButton label={`Edita les dades de «${t.titol}»`} size={32} onClick={onEdita}>
              <Pencil size={14} />
            </IconButton>
            <IconButton label={`Elimina «${t.titol}»`} tone="danger" size={32} onClick={() => setConfirma(true)}>
              <Trash2 size={14} />
            </IconButton>
          </>
        )}
      </div>
      <Confirmacio
        open={confirma}
        onClose={() => setConfirma(false)}
        titol="Eliminar el text?"
        text={<>S&apos;eliminarà «{t.titol}» de la Base de Coneixement i deixarà de ser context de les mocions que el facin servir. No es pot desfer.</>}
        accio="Elimina"
        loading={esborra.isPending}
        onConfirm={() =>
          esborra.mutate(t.id, {
            onSuccess: () => {
              setConfirma(false);
              toast.success("Text eliminat");
            },
            onError: (e) => toast.error(errorText(e)),
          })
        }
      />
    </li>
  );
}
