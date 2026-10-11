"use client";

/**
 * Escenari fosc del modal ràpid: reproductor de YouTube (sense controls) amb
 * una capa d'interacció a sobre que dibuixa la guia de retall del format
 * (exterior enfosquit, finestra arrossegable horitzontalment amb imantació al
 * centre) o, en vista «Resultat», el vídeo escalat i desplaçat dins un marc
 * amb la proporció del format.
 *
 * El reproductor no es desmunta mai en canviar de vista (es recarregaria).
 */

import { forwardRef, useCallback, useEffect, useRef, useState } from "react";
import { Loader2, MoveHorizontal, Play, VideoOff } from "lucide-react";
import { FORMATS, geometriaRetall, type FormatClip } from "@/lib/altaveu";
import { YoutubePlayer, type YoutubePlayerHandle } from "@/components/municipi/plens/YoutubePlayer";
import { limita, vibra } from "./utils";

/** Mida de referència de la font (els vídeos dels plens són 16:9). */
const SW = 1920;
const SH = 1080;

export function geometriaGuia(format: FormatClip, recorregut: number): { left: number; width: number } {
  if (format === "16:9") return { left: 0, width: 1 };
  const r = geometriaRetall(SW, SH, format, { cx: 0.5, cy: 0.5, zoom: 1 });
  const width = r.w / SW;
  return { left: limita(recorregut, 0, 1) * (1 - width), width };
}

export type EstatVideo = "carregant" | "llest" | "error";

interface Props {
  youtubeId: string;
  titol: string;
  start: number;
  format: FormatClip;
  recorregut: number;
  onRecorregut: (f: number) => void;
  resultat: boolean;
  congelat: boolean;
  reproduint: boolean;
  onTogglePlay: () => void;
  onTime: (t: number) => void;
  onPlayingChange: (p: boolean) => void;
  estatVideo: EstatVideo;
  onEstatVideo: (e: EstatVideo) => void;
  /** Capes de previsualització (subtítols, ganxo) dins d'un quadre de w × h px */
  capes: (w: number, h: number) => React.ReactNode;
  /** El navegador no ha deixat reproduir per API (iOS): cal un toc directe a l'iframe */
  demanaToc?: boolean;
  className?: string;
}

export const EscenariRetall = forwardRef<YoutubePlayerHandle, Props>(function EscenariRetall(
  { youtubeId, titol, start, format, recorregut, onRecorregut, resultat, congelat, reproduint, onTogglePlay, onTime, onPlayingChange, estatVideo, onEstatVideo, capes, demanaToc = false, className = "" },
  ref,
) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [mida, setMida] = useState({ w: 0, h: 0 });
  const [arrossegant, setArrossegant] = useState(false);
  const [imantat, setImantat] = useState(false);
  const drag = useRef<{ x: number; f: number; moved: boolean; at: number; id: number; imantat: boolean } | null>(null);
  const retall = format !== "16:9";
  const vistaResultat = resultat && retall;
  const g = geometriaGuia(format, recorregut);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setMida({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Si el reproductor no respon en 15 s (bloquejat, sense xarxa), ho diem
  useEffect(() => {
    if (estatVideo !== "carregant") return;
    const t = window.setTimeout(() => onEstatVideo("error"), 15_000);
    return () => window.clearTimeout(t);
  }, [estatVideo, onEstatVideo]);

  // Amplada del vídeo sencer en vista resultat
  const innerW = vistaResultat ? mida.h * (16 / 9) : mida.w;
  /** Píxels de recorregut lliure de la finestra (o del vídeo, en vista resultat) */
  const recorregutPx = Math.max(1, innerW * (1 - g.width));

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (congelat || e.button !== 0) return;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      drag.current = { x: e.clientX, f: recorregut, moved: false, at: performance.now(), id: e.pointerId, imantat: false };
    },
    [congelat, recorregut],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId || !retall) return;
      const dx = e.clientX - d.x;
      if (!d.moved && Math.abs(dx) < 4) return;
      if (!d.moved) {
        d.moved = true;
        setArrossegant(true);
      }
      // En vista resultat s'arrossega el vídeo per sota del marc: sentit invers
      let f = limita(d.f + (vistaResultat ? -dx : dx) / recorregutPx, 0, 1);
      const snap = Math.abs(f - 0.5) * recorregutPx < 8;
      if (snap) f = 0.5;
      if (snap !== d.imantat) {
        d.imantat = snap;
        setImantat(snap);
        if (snap) vibra(8);
      }
      onRecorregut(f);
    },
    [retall, vistaResultat, recorregutPx, onRecorregut],
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      drag.current = null;
      setArrossegant(false);
      setImantat(false);
      if (!d.moved && performance.now() - d.at < 400) onTogglePlay();
    },
    [onTogglePlay],
  );

  function onKeyDown(e: React.KeyboardEvent) {
    if (!retall || congelat) return;
    const pas = e.shiftKey ? 0.1 : 0.02;
    let f: number | null = null;
    if (e.key === "ArrowLeft") f = recorregut - pas;
    else if (e.key === "ArrowRight") f = recorregut + pas;
    else if (e.key === "Home") f = 0;
    else if (e.key === "End") f = 1;
    if (f == null) return;
    e.preventDefault();
    e.stopPropagation();
    onRecorregut(limita(Math.round(f * 100) / 100, 0, 1));
  }

  const transicio = arrossegant ? "" : "transition-[left,width,transform] duration-200 motion-reduce:transition-none";
  const sliderProps = retall
    ? {
        role: "slider",
        tabIndex: congelat ? -1 : 0,
        "aria-label": `Posició horitzontal de l'enquadrament ${FORMATS[format].curt}`,
        "aria-valuemin": 0,
        "aria-valuemax": 100,
        "aria-valuenow": Math.round(recorregut * 100),
        "aria-valuetext": recorregut === 0.5 ? "Centrat" : `${Math.round(recorregut * 100)} % des de l'esquerra`,
        "aria-disabled": congelat || undefined,
        onKeyDown,
      }
    : {};

  return (
    <div
      ref={stageRef}
      className={`relative overflow-hidden bg-slate-950 rounded-card ${vistaResultat ? "mx-auto h-[46dvh] max-h-[560px] max-w-full" : "w-full aspect-video"} ${congelat ? "opacity-60" : ""} ${className}`}
      style={vistaResultat ? { aspectRatio: `${FORMATS[format].w} / ${FORMATS[format].h}` } : undefined}
    >
      {/* Vídeo sencer (escalat i desplaçat en vista resultat) */}
      <div
        className={`absolute top-0 left-0 ${vistaResultat ? "h-full" : "inset-0"} ${transicio}`}
        style={vistaResultat ? { width: innerW, transform: `translateX(${-g.left * innerW}px)` } : undefined}
      >
        <YoutubePlayer
          ref={ref}
          youtubeId={youtubeId}
          title={titol}
          controls={false}
          start={start}
          onTime={onTime}
          onPlayingChange={onPlayingChange}
          onReady={() => onEstatVideo("llest")}
          onError={() => onEstatVideo("error")}
          className="!bg-slate-950"
        />
      </div>

      {/* Capa d'interacció: intercepta clics i arrossegaments (l'iframe no rep punter) */}
      <div
        className={`absolute inset-0 z-10 touch-none select-none ${congelat || demanaToc ? "pointer-events-none" : retall ? (arrossegant ? "cursor-grabbing" : "cursor-grab") : "cursor-pointer"}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        aria-hidden={!retall || undefined}
        {...(vistaResultat ? sliderProps : {})}
      >
        {retall && !vistaResultat && (
          <>
            <div className={`absolute inset-y-0 left-0 bg-slate-950/70 ${transicio}`} style={{ width: `${g.left * 100}%` }} aria-hidden />
            <div className={`absolute inset-y-0 right-0 bg-slate-950/70 ${transicio}`} style={{ width: `${(1 - g.left - g.width) * 100}%` }} aria-hidden />
            <div
              {...sliderProps}
              className={`absolute inset-y-0 ring-2 ring-inset ring-white shadow-[0_0_0_1px_rgba(0,0,0,0.4)] outline-none focus-visible:ring-sky-400 ${transicio}`}
              style={{ left: `${g.left * 100}%`, width: `${g.width * 100}%` }}
            >
              <span className="absolute inset-y-0 left-1/3 border-l border-white/25" aria-hidden />
              <span className="absolute inset-y-0 left-2/3 border-l border-white/25" aria-hidden />
              <span className="absolute inset-x-0 top-1/3 border-t border-white/25" aria-hidden />
              <span className="absolute inset-x-0 top-2/3 border-t border-white/25" aria-hidden />
              {capes(g.width * mida.w, mida.h)}
              <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[32px] h-[32px] rounded-full bg-white/90 text-slate-950 shadow flex items-center justify-center" aria-hidden>
                <MoveHorizontal size={16} />
              </span>
            </div>
          </>
        )}
        {(vistaResultat || !retall) && capes(mida.w, mida.h)}
        {imantat && arrossegant && !vistaResultat && <span className="absolute inset-y-0 left-1/2 w-px bg-sky-400" aria-hidden />}
        {vistaResultat && (
          <span className="absolute left-8 top-8 h-[22px] px-8 inline-flex items-center rounded-pill bg-black/60 text-white text-[11px] font-semibold" aria-hidden>
            Resultat · {FORMATS[format].curt}
          </span>
        )}
      </div>

      {/* Indicador de pausa (només quan el vídeo és a punt i aturat) */}
      {estatVideo === "llest" && !reproduint && !arrossegant && !congelat && (
        <span className="absolute right-8 bottom-8 z-20 w-[28px] h-[28px] rounded-full bg-black/55 text-white flex items-center justify-center pointer-events-none" aria-hidden>
          <Play size={14} className="ml-[1px]" />
        </span>
      )}

      {demanaToc && (
        <span className="absolute left-1/2 top-8 z-20 -translate-x-1/2 h-[28px] px-10 inline-flex items-center rounded-pill bg-black/70 text-white text-[12px] font-semibold whitespace-nowrap pointer-events-none" role="status">
          Toca el vídeo per començar
        </span>
      )}
      {estatVideo === "carregant" && (
        <div className="absolute inset-0 z-20 bg-slate-800 animate-pulse motion-reduce:animate-none flex items-center justify-center pointer-events-none" aria-hidden>
          <Loader2 size={20} className="text-slate-400 animate-spin motion-reduce:animate-none" />
        </div>
      )}
      {estatVideo === "error" && (
        <div className="absolute inset-0 z-20 bg-slate-900 flex flex-col items-center justify-center gap-6 px-16 text-center" role="status">
          <VideoOff size={20} className="text-slate-400" aria-hidden />
          <p className="text-[12px] text-slate-300">No es pot previsualitzar el vídeo aquí.</p>
          <p className="text-[11px] text-slate-400">Pots ajustar el tall amb la transcripció i exportar igualment.</p>
        </div>
      )}
    </div>
  );
});
