"use client";

/**
 * Progrés de l'exportació dins el modal ràpid: Stepper de 4 passos, barra amb
 * percentatge, fase en paraules i temps relatiu; en acabar, panell verd amb
 * «Descarrega» (i «Comparteix» a mòbil); si falla, panell vermell amb
 * «Torna-ho a provar».
 */

import Link from "next/link";
import { AlertTriangle, CheckCircle2, Download, Loader2, RotateCcw, Share2, SquarePen } from "lucide-react";
import { Stepper } from "@/components/parlament/ui/overlays";
import { BarraProgres } from "@/components/municipi/plens/ui";
import { ActionButton } from "@/components/municipi/tauler/ui";
import { PASSOS_EXPORT, faTemps, type EstatExportRapid } from "./utils";

export function ExportProgres({
  estat,
  ara,
  iniciatAt,
  creant,
  cuaHref,
  potCompartir,
  compartint,
  onDescarrega,
  onComparteix,
  onReintenta,
  reintentant,
  onObreEditor,
}: {
  estat: EstatExportRapid | null;
  ara: number;
  iniciatAt: number;
  /** Encara s'està creant el clip (POST en curs) */
  creant: boolean;
  cuaHref: string;
  potCompartir: boolean;
  compartint: boolean;
  onDescarrega: () => void;
  onComparteix: () => void;
  onReintenta: () => void;
  reintentant: boolean;
  onObreEditor: () => void;
}) {
  if (estat?.estat === "llest") {
    return (
      <div className="rounded-card border border-emerald-200 bg-emerald-50 p-12 space-y-10" role="status" aria-live="polite">
        <p className="flex items-start gap-8 text-[13px] font-semibold text-emerald-800">
          <CheckCircle2 size={16} className="shrink-0 mt-[1px]" aria-hidden />
          Llest! La descàrrega comença automàticament.
        </p>
        <div className="flex flex-wrap gap-8">
          <ActionButton variant="success" onClick={onDescarrega} className="flex-1 sm:flex-none [@media(pointer:coarse)]:h-[44px]">
            <Download size={14} aria-hidden /> Descarrega
          </ActionButton>
          {potCompartir && (
            <ActionButton variant="secondary" onClick={onComparteix} loading={compartint} className="flex-1 sm:flex-none [@media(pointer:coarse)]:h-[44px]">
              {!compartint && <Share2 size={14} aria-hidden />} Comparteix
            </ActionButton>
          )}
        </div>
        <Link href={cuaHref} className="inline-flex items-center min-h-[32px] text-[12px] font-medium text-emerald-800 underline underline-offset-2 hover:text-emerald-900">
          Veure a Altaveu
        </Link>
      </div>
    );
  }

  if (estat?.estat === "error") {
    return (
      <div className="rounded-card border border-red-200 bg-red-50 p-12 space-y-10" role="alert">
        <p className="flex items-start gap-8 text-[13px] font-semibold text-red-800">
          <AlertTriangle size={16} className="shrink-0 mt-[1px]" aria-hidden />
          {estat.fase}
        </p>
        {estat.error && <p className="text-[12px] text-red-800/90 leading-relaxed break-words">{estat.error}</p>}
        <div className="flex flex-wrap gap-8">
          <ActionButton variant="secondary" size="bar" onClick={onReintenta} loading={reintentant}>
            {!reintentant && <RotateCcw size={13} aria-hidden />} Torna-ho a provar
          </ActionButton>
          <ActionButton variant="ghost" size="bar" onClick={onObreEditor}>
            <SquarePen size={13} aria-hidden /> Obre a l&apos;editor
          </ActionButton>
        </div>
      </div>
    );
  }

  const pas = creant || !estat ? 0 : estat.pas;
  const pct = estat?.pct ?? 0;
  const fase = creant || !estat ? "Enviant a la cua d'Altaveu" : estat.fase;
  const indeterminat = creant || !estat || estat.indeterminat;

  return (
    <div className="rounded-card border border-border bg-background/60 p-12 space-y-10">
      <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary">Exportant</p>
      <div className="flex items-center gap-8" aria-live="polite">
        <Loader2 size={14} className="text-indigo-600 animate-spin motion-reduce:animate-none shrink-0" aria-hidden />
        <span className="flex-1 min-w-0 text-[13px] font-medium text-text-primary truncate">{fase}</span>
        {!indeterminat && <span className="text-[12px] font-semibold tabular-nums text-text-secondary">{pct} %</span>}
      </div>
      <BarraProgres
        value={pct}
        label={`Progrés de l'exportació: ${fase}`}
        barCls="bg-indigo-500"
        indeterminate={indeterminat}
      />
      <Stepper steps={[...PASSOS_EXPORT]} current={pas} />
      <p className="text-[11px] text-text-tertiary">Iniciat {faTemps(ara - iniciatAt)}</p>
    </div>
  );
}
