"use client";

/**
 * Capçalera de les conclusions: tornada a la preparació, títol del ple, data,
 * accions (generar/regenerar, PDF, dossier JSON) i selector de versió.
 */

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Bot, CalendarDays, Check, FileDown, FileJson, History, MoreHorizontal, PlugZap, RotateCcw, Sparkles } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, IconButton, Popover, controlCls } from "@/components/municipi/tauler/ui";
import { useToast } from "@/components/ui/Toast";
import { ETIQUETA, dataHora, dataLlarga, diesFinsPle, textDiesPle } from "@/components/municipi/preparacio/ui";
import type { ConclusionsDetall } from "@/lib/municipi-conclusions-api";
import { urlDossierConclusions, urlPdfConclusions } from "./useConclusions";

export function CapcaleraConclusions({
  d,
  potEditar,
  versioId,
  onVersio,
  enCurs,
  onGenera,
  generantPeticio,
  nMaterial,
}: {
  d: ConclusionsDetall;
  potEditar: boolean;
  versioId: string | null;
  onVersio: (id: string | null) => void;
  enCurs: boolean;
  onGenera: () => void;
  generantPeticio: boolean;
  nMaterial: number;
}) {
  const { basePath, apiBase } = useMunicipi();
  const dies = diesFinsPle(d.dataPle);
  const teConclusions = d.versions.length > 0;
  const motiuDesactivat = !d.model
    ? "Cal configurar un model d'IA (o fer-ho amb una IA externa per MCP)"
    : enCurs
      ? "Les conclusions s'estan generant"
      : nMaterial === 0
        ? "Adjunta primer el material del ple (acta, transcripció, ple de Clio o notes)"
        : undefined;

  return (
    <header className="space-y-12">
      <Link
        href={`${basePath}/preparacio/${encodeURIComponent(d.preparacioId)}`}
        className="inline-flex items-center gap-6 min-h-[32px] text-[12px] font-medium text-text-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-small"
      >
        <ArrowLeft size={14} aria-hidden /> Torna a la preparació del ple
      </Link>

      <div className="rounded-card border border-border bg-surface shadow-card p-14 sm:p-16 space-y-12">
        <div className="flex flex-col lg:flex-row lg:items-start gap-12">
          <div className="flex-1 min-w-0 space-y-6">
            <p className={`${ETIQUETA} !text-brand`}>Conclusions del ple</p>
            <h2 className="text-[20px] font-bold text-text-primary leading-tight break-words">{d.titol}</h2>
            <div className="flex flex-wrap items-center gap-x-12 gap-y-6 text-[12px] text-text-secondary">
              <span className="inline-flex items-center gap-6">
                <CalendarDays size={14} className="text-text-tertiary" aria-hidden />
                {d.dataPle ? <span className="first-letter:uppercase">{dataLlarga(d.dataPle)}</span> : "Sense data del ple"}
              </span>
              {dies != null && (
                <span className={dies > 0 ? "font-semibold text-amber-800" : "text-text-tertiary"}>{dies > 0 ? `Se celebra ${textDiesPle(dies)}` : `Celebrat ${textDiesPle(dies)}`}</span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-8 lg:shrink-0">
            {potEditar && (
              <span title={motiuDesactivat} className="inline-flex flex-1 sm:flex-none">
                <ActionButton onClick={onGenera} loading={generantPeticio} disabled={!!motiuDesactivat} className="w-full">
                  {!generantPeticio && (teConclusions ? <RotateCcw size={14} aria-hidden /> : <Sparkles size={14} aria-hidden />)}
                  {enCurs ? "Generant…" : teConclusions ? "Regenera" : "Genera les conclusions"}
                </ActionButton>
              </span>
            )}
            <BotoPdf d={d} versioId={versioId} />
            <Popover
              align="right"
              width={260}
              trigger={(open, toggle) => (
                <IconButton label="Més accions" size={34} onClick={toggle} aria-expanded={open} aria-haspopup="menu" className="border border-border bg-surface">
                  <MoreHorizontal size={16} />
                </IconButton>
              )}
            >
              {(close) => (
                <div role="menu">
                  <a
                    role="menuitem"
                    href={urlDossierConclusions(apiBase, d.preparacioId)}
                    download={`dossier-conclusions-${d.preparacioId}.json`}
                    onClick={close}
                    className="w-full flex items-center gap-8 px-8 py-6 min-h-[32px] rounded-small text-left text-[13px] text-text-primary hover:bg-background"
                  >
                    <FileJson size={14} className="text-text-tertiary" aria-hidden /> Descarrega el dossier (JSON)
                  </a>
                </div>
              )}
            </Popover>
          </div>
        </div>

        {dies != null && dies > 0 && (
          <p className="flex gap-6 text-[12px] text-amber-900 bg-amber-50 border border-amber-200 rounded-small px-10 py-6">
            <AlertCircle size={13} className="shrink-0 mt-2" aria-hidden />
            Aquest ple encara no s&apos;ha celebrat. Les conclusions tenen sentit un cop fet: aleshores hi podràs adjuntar l&apos;acta, la transcripció o el vídeo.
          </p>
        )}

        {teConclusions && <SelectorVersio d={d} versioId={versioId} onVersio={onVersio} />}
      </div>
    </header>
  );
}

function SelectorVersio({ d, versioId, onVersio }: { d: ConclusionsDetall; versioId: string | null; onVersio: (id: string | null) => void }) {
  const actual = d.conclusions ? d.versions.find((v) => v.id === d.conclusions!.id) : d.versions[0];
  const esDarrera = !versioId || versioId === d.versions[0]?.id;
  return (
    <div className="flex flex-wrap items-center gap-8 pt-10 border-t border-border">
      <History size={14} className="text-text-tertiary" aria-hidden />
      <label className="inline-flex items-center gap-6 min-w-0">
        <span className="text-[12px] text-text-secondary whitespace-nowrap">Versió</span>
        <select
          value={actual?.id ?? ""}
          onChange={(e) => onVersio(e.target.value === d.versions[0]?.id ? null : e.target.value)}
          className={`${controlCls} h-[32px] w-auto max-w-[260px] text-[12px] pr-28`}
        >
          {d.versions.map((v, i) => (
            <option key={v.id} value={v.id}>
              {dataHora(v.createdAt)} · {v.origen === "MCP" ? "MCP" : "Clio"}
              {i === 0 ? " (darrera)" : ""}
            </option>
          ))}
        </select>
      </label>
      {actual && (
        <span
          className={`inline-flex items-center gap-4 text-[11px] font-semibold px-8 py-[2px] rounded-pill border ${
            actual.origen === "MCP" ? "bg-violet-50 text-violet-700 border-violet-200" : "bg-sky-50 text-sky-700 border-sky-200"
          }`}
        >
          {actual.origen === "MCP" ? <PlugZap size={11} aria-hidden /> : <Bot size={11} aria-hidden />}
          {actual.origen === "MCP" ? "IA externa" : "Clio"}
        </span>
      )}
      {actual?.model && <span className="text-[11px] text-text-tertiary truncate max-w-[200px]">{actual.model.split("/").pop()}</span>}
      {!esDarrera ? (
        <button type="button" onClick={() => onVersio(null)} className="text-[12px] font-semibold text-brand hover:underline min-h-[28px] rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
          Torna a la darrera
        </button>
      ) : (
        d.versions.length > 1 && (
          <span className="inline-flex items-center gap-3 text-[11px] text-emerald-700">
            <Check size={11} aria-hidden /> La més recent
          </span>
        )
      )}
    </div>
  );
}

/** Descarrega el PDF de la versió que es mostra (es genera al servidor). */
function BotoPdf({ d, versioId }: { d: ConclusionsDetall; versioId: string | null }) {
  const { apiBase } = useMunicipi();
  const toast = useToast();
  const [generant, setGenerant] = useState(false);
  const te = d.versions.length > 0;

  async function descarrega() {
    setGenerant(true);
    try {
      const res = await fetch(urlPdfConclusions(apiBase, d.preparacioId, versioId ?? d.conclusions?.id ?? null));
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || `Error ${res.status}`);
      const blob = await res.blob();
      const nom = /filename\*=UTF-8''([^;]+)/.exec(res.headers.get("content-disposition") ?? "")?.[1];
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = nom ? decodeURIComponent(nom) : "conclusions-ple.pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No s'ha pogut generar el PDF");
    } finally {
      setGenerant(false);
    }
  }

  return (
    <span title={te ? undefined : "Genera primer les conclusions per poder-les descarregar en PDF"} className="inline-flex">
      <ActionButton
        variant="secondary"
        onClick={descarrega}
        loading={generant}
        disabled={!te}
        aria-label={generant ? "Generant el PDF" : "Descarrega les conclusions en PDF"}
      >
        {!generant && <FileDown size={14} aria-hidden />}
        <span className="hidden sm:inline">{generant ? "Generant el PDF…" : "Descarrega PDF"}</span>
        <span className="sm:hidden">PDF</span>
      </ActionButton>
    </span>
  );
}
