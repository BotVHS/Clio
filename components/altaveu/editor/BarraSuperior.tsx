"use client";

/**
 * Barra superior de l'editor (revisio-ui §3.1): ‹ Altaveu / títol (doble clic
 * per editar) · estat de desat discret · desfés/refés · progrés d'exportació ·
 * [Exporta]. El botó Exporta no canvia de forma mentre s'exporta.
 */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ChevronLeft, Keyboard, Redo2, Undo2, X } from "lucide-react";
import { useRutaAltaveu } from "../AltaveuApp";
import { useEditor } from "./EditorContext";
import { DRECERES } from "./useDreceres";
import { BotoIcona, BotoPrimari, FOCUS } from "./ui";
import { Dialeg, IndicadorExport } from "./Sortida";
import type { ExportResum } from "@/lib/altaveu/api";

export function EstatDesat({ compacte }: { compacte?: boolean }) {
  const { ed } = useEditor();
  const [mostraDesat, setMostraDesat] = useState(false);
  const anterior = useRef(ed.estatDesat);
  useEffect(() => {
    if (ed.estatDesat === "desat" && anterior.current !== "desat") {
      setMostraDesat(true);
      const t = window.setTimeout(() => setMostraDesat(false), 2000);
      anterior.current = ed.estatDesat;
      return () => window.clearTimeout(t);
    }
    anterior.current = ed.estatDesat;
  }, [ed.estatDesat]);
  const s = ed.estatDesat;
  let text: React.ReactNode = null;
  if (s === "desant" && !compacte) text = "Desant…";
  else if (s === "desat" && mostraDesat && !compacte) text = "Desat";
  else if (s === "offline") text = "Sense connexió";
  else if (s === "error")
    text = (
      <span className="inline-flex items-center gap-4 text-studio-text-2" title={ed.errorDesat ?? undefined}>
        <AlertTriangle size={12} className="text-danger" aria-hidden />
        {compacte ? "No desat" : (
          <>
            No desat ·{" "}
            <button type="button" onClick={() => ed.desaAra().catch(() => null)} className={`text-accent hover:underline ${FOCUS}`}>
              Torna-ho a provar
            </button>
          </>
        )}
      </span>
    );
  return (
    <span className="text-[11px] text-studio-text-3 whitespace-nowrap" aria-live="polite" role="status">
      {text}
    </span>
  );
}

export function DialegDreceres({ onTanca }: { onTanca: () => void }) {
  return (
    <Dialeg titol="Dreceres de teclat" onTanca={onTanca} ample="w-[440px]">
      <dl className="px-12 py-8 grid grid-cols-[132px_minmax(0,1fr)] gap-y-6 gap-x-12">
        {DRECERES.map((d) => (
          <div key={d.tecles} className="contents">
            <dt className="font-mono text-[11px] text-studio-text">{d.tecles}</dt>
            <dd className="text-[12px] text-studio-text-2">{d.accio}</dd>
          </div>
        ))}
      </dl>
    </Dialeg>
  );
}

export function BarraSuperior({ exportacions, onExporta, onAjuda }: { exportacions: ExportResum[]; onExporta: () => void; onAjuda: () => void }) {
  const { ed, editable, mobil } = useEditor();
  const ruta = useRutaAltaveu();
  const [editant, setEditant] = useState(false);
  const [text, setText] = useState(ed.titol);
  const confirma = () => {
    setEditant(false);
    const t = text.trim();
    if (t && t !== ed.titol) ed.setTitol(t);
  };
  const titol = editant ? (
    <input
      autoFocus
      aria-label="Títol del projecte"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={confirma}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") confirma();
        if (e.key === "Escape") setEditant(false);
      }}
      className="h-24 w-full max-w-[420px] px-6 text-[13px] font-medium bg-studio-0 text-studio-text border border-accent rounded-[4px] outline-none"
    />
  ) : (
    <h1
      className={`min-w-0 truncate ${mobil ? "text-[14px]" : "text-[13px]"} font-medium text-studio-text ${editable ? "cursor-text" : ""}`}
      onDoubleClick={() => {
        if (!editable) return;
        setText(ed.titol);
        setEditant(true);
      }}
      title={editable ? "Doble clic per canviar el títol" : undefined}
    >
      {ed.titol || "Sense títol"}
    </h1>
  );

  if (mobil)
    return (
      <header className="h-44 px-4 flex items-center gap-6 bg-studio-2 border-b border-studio-line shrink-0">
        <Link href={ruta("")} aria-label="Torna a Altaveu" className={`w-40 h-40 flex items-center justify-center rounded-[4px] text-studio-text-2 hover:text-studio-text ${FOCUS}`}>
          <X size={20} strokeWidth={1.75} aria-hidden />
        </Link>
        <div className="flex-1 min-w-0">{titol}</div>
        <EstatDesat compacte />
        <IndicadorExport llista={exportacions} onClick={onExporta} compacte />
        {editable && (
          <BotoPrimari onClick={onExporta} className="h-32">
            Exporta
          </BotoPrimari>
        )}
      </header>
    );

  return (
    <header className="h-40 px-8 flex items-center gap-8 bg-studio-2 border-b border-studio-line shrink-0">
      <Link href={ruta("")} title="Torna a Altaveu" aria-label="Torna a Altaveu" className={`w-24 h-24 flex items-center justify-center rounded-[4px] text-studio-text-2 hover:text-studio-text hover:bg-studio-4 ${FOCUS}`}>
        <ChevronLeft size={14} strokeWidth={1.75} aria-hidden />
      </Link>
      <span className="text-[13px] text-studio-text-3 shrink-0">Altaveu /</span>
      <div className="flex-1 min-w-0 flex items-center">{titol}</div>
      <EstatDesat />
      <div className="flex items-center gap-2">
        <BotoIcona icona={Undo2} label={ed.etiquetaDesfer ? `Desfés: ${ed.etiquetaDesfer}` : "Desfés"} drecera="Ctrl+Z" disabled={!ed.potDesfer} onClick={() => ed.desfes()} />
        <BotoIcona icona={Redo2} label={ed.etiquetaRefer ? `Refés: ${ed.etiquetaRefer}` : "Refés"} drecera="Ctrl+Maj+Z" disabled={!ed.potRefer} onClick={() => ed.refes()} />
        <BotoIcona icona={Keyboard} label="Dreceres de teclat" drecera="?" onClick={onAjuda} />
      </div>
      <IndicadorExport llista={exportacions} onClick={onExporta} />
      {editable && <BotoPrimari onClick={onExporta}>Exporta</BotoPrimari>}
    </header>
  );
}
