"use client";

import Link from "next/link";
import { AlertTriangle, ArrowLeft, Check, CloudOff, Download, Keyboard, Loader2, Pencil, Redo2, Undo2, X } from "lucide-react";
import { exportActiu } from "@/lib/altaveu";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { formatDataPle } from "@/components/municipi/plens/ui";
import { ESTUDI } from "../estudi";
import { estatClip } from "../estats";
import { CanvisSenseExportar, ClipEstatBadge } from "../ClipEstatBadge";
import { useEditor } from "./EditorContext";
import { SelectorFormat } from "./Transport";
import { formatPle } from "./util";

function EstatDesat() {
  const { ed } = useEditor();
  const s = ed.estatDesat;
  return (
    <span className="inline-flex items-center gap-4 text-[11px] text-slate-400 whitespace-nowrap" aria-live="polite" title={ed.errorDesat ?? undefined}>
      {s === "desat" ? (
        <>
          <Check size={12} aria-hidden /> Desat
        </>
      ) : s === "desant" || s === "pendent" ? (
        <>
          <Loader2 size={12} className="animate-spin motion-reduce:animate-none" aria-hidden /> Desant…
        </>
      ) : s === "offline" ? (
        <span className="inline-flex items-center gap-4 text-amber-200">
          <CloudOff size={12} aria-hidden /> <span className="hidden xl:inline">Sense connexió: es desarà en tornar</span>
          <span className="xl:hidden">Sense connexió</span>
        </span>
      ) : s === "conflicte" ? (
        <span className="inline-flex items-center gap-4 text-amber-200">
          <AlertTriangle size={12} aria-hidden /> Conflicte
        </span>
      ) : (
        <button type="button" onClick={() => ed.desaAra().catch(() => null)} className="inline-flex items-center gap-4 text-red-300 hover:text-red-200">
          <AlertTriangle size={12} aria-hidden /> No s&apos;ha desat · Torna-ho a provar
        </button>
      )}
    </span>
  );
}

/** Mòbil: només la icona (amb etiqueta accessible). */
function EstatDesatIcona() {
  const { ed } = useEditor();
  const s = ed.estatDesat;
  const label = s === "desat" ? "Desat" : s === "desant" || s === "pendent" ? "Desant…" : s === "offline" ? "Sense connexió: es desarà en tornar" : s === "conflicte" ? "Conflicte d'edició" : "No s'ha pogut desar";
  return (
    <span role="status" aria-label={label} title={label} className={`w-[20px] flex justify-center ${s === "desat" ? "text-slate-500" : s === "offline" || s === "conflicte" ? "text-amber-200" : s === "error" ? "text-red-300" : "text-slate-400"}`}>
      {s === "desat" ? <Check size={14} aria-hidden /> : s === "desant" || s === "pendent" ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden /> : s === "offline" ? <CloudOff size={14} aria-hidden /> : <AlertTriangle size={14} aria-hidden />}
    </span>
  );
}

function DesferRefer({ gran = false }: { gran?: boolean }) {
  const { ed, avisa } = useEditor();
  const mida = gran ? "w-[40px] h-[40px]" : "w-[32px] h-[32px]";
  return (
    <>
      <button
        type="button"
        disabled={!ed.potDesfer}
        onClick={() => {
          const et = ed.desfes();
          if (et) avisa(`S'ha desfet: ${et}`);
        }}
        aria-label={ed.etiquetaDesfer ? `Desfés: ${ed.etiquetaDesfer} (Ctrl+Z)` : "Desfés (Ctrl+Z)"}
        title={ed.etiquetaDesfer ? `Desfés: ${ed.etiquetaDesfer} (Ctrl+Z)` : "Desfés (Ctrl+Z)"}
        className={`${ESTUDI.icona} ${mida}`}
      >
        <Undo2 size={gran ? 18 : 15} aria-hidden />
      </button>
      <button
        type="button"
        disabled={!ed.potRefer}
        onClick={() => {
          const et = ed.refes();
          if (et) avisa(`S'ha refet: ${et}`);
        }}
        aria-label={ed.etiquetaRefer ? `Refés: ${ed.etiquetaRefer} (Ctrl+Maj+Z)` : "Refés (Ctrl+Maj+Z)"}
        title={ed.etiquetaRefer ? `Refés: ${ed.etiquetaRefer} (Ctrl+Maj+Z)` : "Refés (Ctrl+Maj+Z)"}
        className={`${ESTUDI.icona} ${mida}`}
      >
        <Redo2 size={gran ? 18 : 15} aria-hidden />
      </button>
    </>
  );
}

function BotoExporta({ mobil }: { mobil: boolean }) {
  const { clip, setEina, potEditar } = useEditor();
  const renders = clip.exportacions.filter((x) => exportActiu(x.estat));
  if (renders.length) {
    const v = Math.round(renders.reduce((s, x) => s + (x.estat === "PENDENT" ? 0 : x.progres), 0) / renders.length);
    return (
      <button
        type="button"
        onClick={() => setEina("exporta")}
        className={`relative inline-flex items-center gap-6 ${mobil ? "h-[36px] px-10" : "h-[32px] px-12"} rounded-small bg-indigo-500/10 border border-indigo-400/30 text-indigo-200 text-[12px] font-semibold tabular-nums overflow-hidden ${ESTUDI.focus}`}
        aria-label={`Renderitzant ${v} %. Obre el panell d'exportació`}
      >
        <Loader2 size={13} className="animate-spin motion-reduce:animate-none" aria-hidden />
        {mobil ? `${v} %` : `Renderitzant ${v} %`}
        <span className="absolute left-0 bottom-0 h-[3px] bg-indigo-400 transition-all duration-700 motion-reduce:transition-none" style={{ width: `${v}%` }} aria-hidden />
      </button>
    );
  }
  if (!potEditar) return null;
  return (
    <button type="button" onClick={() => setEina("exporta")} className={`${ESTUDI.botoPrimari} ${mobil ? "h-[36px] px-12" : "h-[32px] px-14"} text-[13px]`} title="Exporta (Ctrl+E)">
      <Download size={14} aria-hidden /> Exporta
    </button>
  );
}

export function EditorTopBar({ onSurt, onDreceres }: { onSurt: () => void; onDreceres: () => void }) {
  const { clip, ed, mobil, potEditar } = useEditor();
  const { basePath } = useMunicipi();
  const ec = estatClip(clip);
  const pleData = clip.ple.dataPle ? formatDataPle(clip.ple.dataPle, { month: "long", year: "numeric" }) : null;

  if (mobil) {
    return (
      <header className="h-48 shrink-0 px-8 flex items-center gap-4 bg-slate-900 border-b border-slate-800">
        <button type="button" onClick={onSurt} aria-label="Tanca l'editor" className={`${ESTUDI.icona} w-[40px] h-[40px]`}>
          <X size={20} aria-hidden />
        </button>
        <input
          value={ed.titol}
          readOnly={!potEditar}
          onChange={(ev) => ed.setTitol(ev.target.value)}
          onKeyDown={(ev) => ev.stopPropagation()}
          placeholder="Sense títol"
          aria-label="Títol del clip"
          className="flex-1 min-w-0 bg-transparent text-[13px] font-semibold text-slate-100 truncate rounded-[6px] px-6 h-[36px] outline-none focus:bg-slate-800 focus:ring-2 focus:ring-sky-400 placeholder:text-slate-500"
        />
        <EstatDesatIcona />
        <DesferRefer gran />
        <BotoExporta mobil />
      </header>
    );
  }

  return (
    <header className="h-48 shrink-0 flex items-center gap-8 px-12 border-b border-slate-800 bg-slate-900">
      <button type="button" onClick={onSurt} className={`${ESTUDI.botoFantasma} h-[32px] px-8 text-[12px]`} aria-label="Torna a la cua">
        <ArrowLeft size={15} aria-hidden /> Cua
      </button>
      <span className="w-px h-[20px] bg-slate-800" aria-hidden />
      <div className="min-w-0 flex items-center gap-8 flex-1">
        <span className="relative group min-w-0 max-w-[360px] flex-1">
          <input
            value={ed.titol}
            readOnly={!potEditar}
            onChange={(ev) => ed.setTitol(ev.target.value)}
            onKeyDown={(ev) => {
              ev.stopPropagation();
              if (ev.key === "Enter" || ev.key === "Escape") (ev.target as HTMLInputElement).blur();
            }}
            placeholder="Sense títol"
            aria-label="Títol del clip"
            className="w-full bg-transparent text-[14px] font-semibold text-slate-100 truncate rounded-[6px] pl-6 pr-22 h-[30px] outline-none hover:bg-white/5 focus:bg-slate-800 focus:ring-2 focus:ring-sky-400 placeholder:text-slate-500"
          />
          <Pencil size={12} className="absolute right-6 top-1/2 -translate-y-1/2 text-slate-500 opacity-0 group-hover:opacity-100 pointer-events-none" aria-hidden />
        </span>
        <Link href={`${basePath}/plens/${clip.ple.id}?t=${Math.floor(clip.tallInici)}`} className="hidden xl:inline text-[11px] text-slate-400 hover:text-sky-300 truncate shrink-0 max-w-[220px]" title="Obre el ple en aquest moment">
          {clip.ple.titol || (pleData ? `Ple de ${pleData}` : "Ple")} · {formatPle(clip.tallInici)}
        </Link>
        {(ec.estat === "EXPORTAT" || ec.desactualitzat) && (ec.desactualitzat ? <CanvisSenseExportar fosc className="shrink-0" /> : <ClipEstatBadge estat="EXPORTAT" fosc className="shrink-0" />)}
        <EstatDesat />
      </div>
      <DesferRefer />
      <SelectorFormat />
      <button type="button" onClick={onDreceres} aria-label="Dreceres de teclat (?)" title="Dreceres de teclat (?)" className={`${ESTUDI.icona} w-[32px] h-[32px]`}>
        <Keyboard size={15} aria-hidden />
      </button>
      <BotoExporta mobil={false} />
    </header>
  );
}
