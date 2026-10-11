"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronsLeft, ChevronsRight, Grid2x2, Maximize, Pause, Play, Repeat, SkipBack, SkipForward } from "lucide-react";
import { FORMATS, FORMAT_LIST, duradaSortida, pleASortida, tallDe, type FormatClip } from "@/lib/altaveu";
import { ESTUDI } from "../estudi";
import { IconaFormat } from "../comuns";
import { useEditor } from "./EditorContext";
import { useTempsDerivat } from "./usePlayer";
import { formatTC } from "./util";

/** Temps de sortida «0:12,4 / 0:48,4» (o «fora del tall»). */
export function TempsActual({ className = "" }: { className?: string }) {
  const { player, e } = useEditor();
  const s = useTempsDerivat(player, (t) => {
    const x = pleASortida(e.trams, t);
    return x == null ? null : Math.floor(x * 10) / 10;
  });
  const fora = useTempsDerivat(player, (t) => {
    const { inici, fi } = tallDe(e.trams);
    return t < inici ? Math.round((t - inici) * 10) / 10 : t > fi ? Math.round((t - fi) * 10) / 10 : 0;
  });
  return (
    <span className={`tabular-nums text-[12px] font-semibold whitespace-nowrap ${className}`} aria-live="off">
      {s != null ? formatTC(s) : <span className="text-amber-200" title="El capçal és fora del tall">{fora < 0 ? `${formatTC(fora)}` : `+${formatTC(fora)}`}</span>}
      <span className="text-slate-500 font-medium"> / {formatTC(duradaSortida(e.trams))}</span>
    </span>
  );
}

function BotoT({ label, onClick, children, actiu, className = "" }: { label: string; onClick: () => void; children: React.ReactNode; actiu?: boolean; className?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={actiu}
      onClick={onClick}
      className={`${ESTUDI.icona} w-[32px] h-[32px] ${actiu ? "!text-sky-300 bg-white/10" : ""} ${className}`}
    >
      {children}
    </button>
  );
}

export function BotoPlay({ gran = false }: { gran?: boolean }) {
  const { player } = useEditor();
  return (
    <button
      type="button"
      onClick={player.toggle}
      aria-label={player.playing ? "Atura (Espai)" : "Reprodueix (Espai)"}
      title={player.playing ? "Atura (Espai)" : "Reprodueix (Espai)"}
      className={`inline-flex items-center justify-center rounded-full bg-white text-slate-950 hover:bg-slate-200 shrink-0 ${ESTUDI.focus} ${gran ? "w-[44px] h-[44px]" : "w-[36px] h-[36px]"}`}
    >
      {player.playing ? <Pause size={gran ? 20 : 16} fill="currentColor" aria-hidden /> : <Play size={gran ? 20 : 16} fill="currentColor" className="ml-2" aria-hidden />}
    </button>
  );
}

/** Barra de transport (escriptori). */
export function Transport({ onPantallaCompleta }: { onPantallaCompleta: () => void }) {
  const { player, e, guies, setGuies } = useEditor();
  const { inici, fi } = tallDe(e.trams);
  return (
    <div className="h-44 shrink-0 flex items-center gap-4 px-12 border-t border-slate-800 bg-slate-900">
      <TempsActual className="w-[128px]" />
      <div className="flex-1 flex items-center justify-center gap-4">
        <BotoT label="Ves a l'entrada (Maj+I)" onClick={() => player.seek(inici)}>
          <SkipBack size={14} aria-hidden />
        </BotoT>
        <BotoT label="Enrere 1 s (Maj+←)" onClick={() => player.seekRel(-1)}>
          <ChevronsLeft size={16} aria-hidden />
        </BotoT>
        <BotoPlay />
        <BotoT label="Endavant 1 s (Maj+→)" onClick={() => player.seekRel(1)}>
          <ChevronsRight size={16} aria-hidden />
        </BotoT>
        <BotoT label="Ves a la sortida (Maj+O)" onClick={() => player.seek(Math.max(inici, fi - 0.05))}>
          <SkipForward size={14} aria-hidden />
        </BotoT>
      </div>
      <div className="w-[128px] flex items-center justify-end gap-2">
        <BotoT label="Bucle del tall" actiu={player.loop} onClick={() => player.setLoop(!player.loop)}>
          <Repeat size={14} aria-hidden />
        </BotoT>
        <Velocitat />
        <BotoT label="Guies de zona segura (G)" actiu={guies} onClick={() => setGuies(!guies)}>
          <Grid2x2 size={14} aria-hidden />
        </BotoT>
        <BotoT label="Pantalla completa" onClick={onPantallaCompleta}>
          <Maximize size={14} aria-hidden />
        </BotoT>
      </div>
    </div>
  );
}

function Velocitat() {
  const { player } = useEditor();
  const [obert, setObert] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!obert) return;
    const f = (ev: PointerEvent) => !ref.current?.contains(ev.target as Node) && setObert(false);
    document.addEventListener("pointerdown", f);
    return () => document.removeEventListener("pointerdown", f);
  }, [obert]);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setObert((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={obert}
        title="Velocitat de previsualització"
        className={`${ESTUDI.icona} h-[32px] px-6 text-[11px] font-semibold tabular-nums`}
      >
        {String(player.rate).replace(".", ",")}×
      </button>
      {obert && (
        <div role="menu" className={`absolute bottom-full right-0 mb-6 z-30 w-[132px] rounded-small bg-slate-800 border border-slate-700 p-4 ${ESTUDI.ombra}`}>
          <p className="px-6 py-4 text-[10px] text-slate-400">Només previsualització</p>
          {[0.5, 1, 1.5, 2].map((r) => (
            <button
              key={r}
              type="button"
              role="menuitemradio"
              aria-checked={player.rate === r}
              onClick={() => {
                player.setRate(r);
                setObert(false);
              }}
              className={`w-full h-[30px] px-6 rounded-[6px] text-left text-[12px] tabular-nums ${player.rate === r ? "bg-white/10 text-white" : "text-slate-300 hover:bg-white/5"}`}
            >
              {String(r).replace(".", ",")}×
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Transport compacte de mòbil (48 px): temps, ∓1 s, play i selector de format. */
export function TransportMobil({ onFormat }: { onFormat: () => void }) {
  const { player, format } = useEditor();
  return (
    <div className="h-48 shrink-0 flex items-center gap-4 px-8 border-t border-slate-800 bg-slate-900">
      <TempsActual className="flex-1 min-w-0" />
      <button type="button" aria-label="Enrere 1 s" onClick={() => player.seekRel(-1)} className={`${ESTUDI.icona} w-[44px] h-[44px]`}>
        <ChevronsLeft size={20} aria-hidden />
      </button>
      <BotoPlay gran />
      <button type="button" aria-label="Endavant 1 s" onClick={() => player.seekRel(1)} className={`${ESTUDI.icona} w-[44px] h-[44px]`}>
        <ChevronsRight size={20} aria-hidden />
      </button>
      <span className="flex-1 flex justify-end">
        <button
          type="button"
          onClick={onFormat}
          aria-label={`Format: ${FORMATS[format].label}. Canvia el format`}
          className={`inline-flex items-center gap-6 h-[36px] px-10 rounded-small bg-slate-800 border border-slate-700 text-[12px] font-semibold text-slate-100 ${ESTUDI.focus}`}
        >
          <IconaFormat format={format} />
          {format}
        </button>
      </span>
    </div>
  );
}

/** Selector de format (4 variants) per a la barra superior d'escriptori. */
export function SelectorFormat({ gran = false }: { gran?: boolean }) {
  const { format, ed, formatsExport, potEditar } = useEditor();
  const tria = (f: FormatClip) => potEditar && ed.canvia(`Format ${f}`, (x) => ({ ...x, formatActiu: f }));
  return (
    <div role="radiogroup" aria-label="Format que s'edita" className={`flex gap-2 p-2 rounded-small bg-slate-800 border border-slate-700 ${gran ? "w-full" : ""}`}>
      {FORMAT_LIST.map((f) => {
        const on = f === format;
        return (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => tria(f)}
            title={`${FORMATS[f].label} · ${FORMATS[f].us}`}
            className={`relative flex-1 inline-flex items-center justify-center gap-5 rounded-[6px] text-[12px] font-semibold tabular-nums whitespace-nowrap transition-colors ${ESTUDI.focus} ${
              gran ? "h-[44px] px-8 flex-col gap-2" : "h-[26px] px-8"
            } ${on ? "bg-slate-950 text-white ring-1 ring-white/10" : "text-slate-400 hover:text-white"}`}
          >
            <IconaFormat format={f} />
            {f}
            {formatsExport.includes(f) && <span className="absolute top-2 right-2 w-[5px] h-[5px] rounded-full bg-sky-400" aria-label="(s'exportarà)" />}
          </button>
        );
      })}
    </div>
  );
}
