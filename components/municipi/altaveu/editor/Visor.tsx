"use client";

/**
 * Visor de l'editor: <video> del proxy amb l'enquadrament real (retall via
 * transform segons geometriaRetall, o vídeo sencer encaixat/difuminat) i les
 * capes (subtítols, rètols, textos, barra). Gestos: toc = play/pausa, doble toc
 * als costats = ∓2 s (mòbil); amb l'eina Format, arrossegar = moure
 * l'enquadrament, pinça/roda = zoom, doble clic = centrar; arrossegar una capa la
 * mou (imantada al centre).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Archive, Loader2, Move, MoveHorizontal, Pause, Play, RotateCcw } from "lucide-react";
import {
  FORMATS,
  enquadreDe,
  geometriaEncaixat,
  geometriaRetall,
  posicioGanxoDefecte,
  posicioRetolDefecte,
  PLANTILLES_SUBTITOLS,
  type EdicioClip,
  type Enquadre,
  type FormatClip,
} from "@/lib/altaveu";
import { miniaturaUrl } from "@/components/municipi/plens/ui";
import { useAltaveuMutacions } from "../useAltaveu";
import { estatClip } from "../estats";
import { ESTUDI } from "../estudi";
import { useEditor } from "./EditorContext";
import { useTemps } from "./usePlayer";
import { Capes } from "./capes";
import { clamp, vibra } from "./util";

export function setEnquadre(e: EdicioClip, f: FormatClip, canvi: Partial<Enquadre>): EdicioClip {
  return { ...e, enquadres: { ...e.enquadres, [f]: { ...enquadreDe(e, f), ...canvi } } };
}

type Gest =
  | { tipus: "tap"; x0: number; y0: number; t0: number; mogut: boolean }
  | { tipus: "pan"; x0: number; y0: number; cx0: number; cy0: number; mogut: boolean; imantat: boolean }
  | { tipus: "pinca"; d0: number; z0: number }
  | { tipus: "capa"; capa: "subtitols" | "retol" | "text"; id: string | null; x0: number; y0: number; px0: number; py0: number; mogut: boolean; imantat: boolean };

export function Visor() {
  const c = useEditor();
  const { clip, e, format, player, eina, vistaFont, guies, mobil, potEditar, ed, seleccio, setSeleccio, setEina, proxyUrl } = c;
  const t = useTemps(player);
  const wrapRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLVideoElement>(null);
  const [mida, setMida] = useState({ w: 0, h: 0 });
  const [indicador, setIndicador] = useState<{ tipus: "play" | "pausa" | "enrere" | "endavant"; n: number } | null>(null);
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const gest = useRef<Gest | null>(null);
  const ultimToc = useRef<{ t: number; x: number } | null>(null);
  const tocPendent = useRef<number | null>(null);
  const { accio } = useAltaveuMutacions();

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([en]) => setMida({ w: en.contentRect.width, h: en.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const sw = clip.font?.amplada || 1920;
  const sh = clip.font?.alcada || 1080;
  const F = FORMATS[format];
  const enq = enquadreDe(e, format);
  const enquadrant = eina === "format" && potEditar;
  const modeFont = vistaFont && enquadrant && enq.mode === "retall";
  const aspect = modeFont ? sw / sh : F.w / F.h;
  const pad = mobil ? 8 : 16;
  const avW = Math.max(0, mida.w - 2 * pad);
  const avH = Math.max(0, mida.h - 2 * pad);
  let fw = avW;
  let fh = aspect ? fw / aspect : 0;
  if (fh > avH) {
    fh = avH;
    fw = fh * aspect;
  }
  const k = fw / F.w;
  const r = geometriaRetall(sw, sh, format, enq);
  const R = geometriaEncaixat(sw, sh, format);

  let videoStyle: React.CSSProperties;
  if (modeFont) videoStyle = { left: 0, top: 0, width: fw, height: fh };
  else if (enq.mode === "retall") {
    const s = fw / r.w;
    videoStyle = { left: 0, top: 0, width: sw * s, height: sh * s, transform: `translate(${-r.x * s}px, ${-r.y * s}px)` };
  } else videoStyle = { left: R.x * k, top: R.y * k, width: R.w * k, height: R.h * k };

  // Vídeo de fons difuminat sincronitzat amb el principal
  useEffect(() => {
    if (enq.mode !== "difuminat" || modeFont) return;
    const sync = () => {
      const bg = bgRef.current;
      const v = player.getVideo();
      if (!bg || !v) return;
      if (Math.abs(bg.currentTime - v.currentTime) > 0.3) bg.currentTime = v.currentTime;
      if (player.playing && bg.paused) bg.play().catch(() => null);
      if (!player.playing && !bg.paused) bg.pause();
    };
    sync();
    return player.subscribe(sync);
  }, [enq.mode, modeFont, player]);

  // Volum de previsualització
  useEffect(() => player.setVolumDb(e.audio.volum), [e.audio.volum, player, proxyUrl]);

  const limitsCentre = useCallback(
    (zoom: number) => {
      const rr = geometriaRetall(sw, sh, format, { cx: 0.5, cy: 0.5, zoom });
      const hx = rr.w / 2 / sw;
      const hy = rr.h / 2 / sh;
      return { x0: hx, x1: 1 - hx, y0: hy, y1: 1 - hy };
    },
    [sw, sh, format],
  );

  const centra = useCallback(() => {
    ed.canvia("Centra l'enquadrament", (x) => setEnquadre(x, format, { cx: 0.5, cy: 0.5 }));
    vibra(8);
  }, [ed, format]);

  const mostraIndicador = (tipus: "play" | "pausa" | "enrere" | "endavant") => setIndicador((p) => ({ tipus, n: (p?.n ?? 0) + 1 }));
  useEffect(() => {
    if (!indicador) return;
    const id = window.setTimeout(() => setIndicador(null), 450);
    return () => window.clearTimeout(id);
  }, [indicador]);

  const toc = (x: number) => {
    if (!mobil) {
      mostraIndicador(player.playing ? "pausa" : "play");
      player.toggle();
      return;
    }
    const ara = performance.now();
    const rect = frameRef.current?.getBoundingClientRect();
    const costat = rect ? (x - rect.left) / rect.width : 0.5;
    if (ultimToc.current && ara - ultimToc.current.t < 280 && (costat < 0.35 || costat > 0.65)) {
      if (tocPendent.current) window.clearTimeout(tocPendent.current);
      tocPendent.current = null;
      ultimToc.current = null;
      player.seekRel(costat < 0.5 ? -2 : 2);
      mostraIndicador(costat < 0.5 ? "enrere" : "endavant");
      return;
    }
    ultimToc.current = { t: ara, x };
    if (tocPendent.current) window.clearTimeout(tocPendent.current);
    tocPendent.current = window.setTimeout(() => {
      tocPendent.current = null;
      mostraIndicador(player.playing ? "pausa" : "play");
      player.toggle();
    }, 230);
  };

  const onPointerDown = (ev: React.PointerEvent) => {
    if (ev.button !== 0 && ev.pointerType === "mouse") return;
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    ptrs.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (ptrs.current.size === 2 && enquadrant && enq.mode === "retall") {
      const [a, b] = Array.from(ptrs.current.values());
      gest.current = { tipus: "pinca", d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, z0: enq.zoom };
      return;
    }
    if (ptrs.current.size > 1) return;
    if (enquadrant && enq.mode === "retall") gest.current = { tipus: "pan", x0: ev.clientX, y0: ev.clientY, cx0: enq.cx, cy0: enq.cy, mogut: false, imantat: false };
    else gest.current = { tipus: "tap", x0: ev.clientX, y0: ev.clientY, t0: performance.now(), mogut: false };
  };

  const onCapaPointerDown = (capa: "subtitols" | "retol" | "text", id: string | null, ev: React.PointerEvent) => {
    if (!potEditar || (ev.button !== 0 && ev.pointerType === "mouse")) return;
    ev.stopPropagation();
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    let p = { x: 0.5, y: 0.5 };
    if (capa === "subtitols") p = { x: 0.5, y: e.subtitols.posicioY[format] ?? PLANTILLES_SUBTITOLS[e.subtitols.plantilla].posicioY };
    else if (capa === "retol") p = e.retols.find((x) => x.id === id)?.posicio[format] ?? posicioRetolDefecte(format);
    else p = e.textos.find((x) => x.id === id)?.posicio[format] ?? posicioGanxoDefecte(format);
    gest.current = { tipus: "capa", capa, id, x0: ev.clientX, y0: ev.clientY, px0: p.x, py0: p.y, mogut: false, imantat: false };
  };

  const onPointerMove = (ev: React.PointerEvent) => {
    if (!ptrs.current.has(ev.pointerId) && gest.current?.tipus !== "capa") return;
    ptrs.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    const g = gest.current;
    if (!g) return;
    if (g.tipus === "pinca") {
      const [a, b] = Array.from(ptrs.current.values());
      if (!a || !b) return;
      const z = clamp((g.z0 * Math.hypot(a.x - b.x, a.y - b.y)) / g.d0, 1, 3);
      ed.canvia("Zoom de l'enquadrament", (x) => setEnquadre(x, format, { zoom: Math.round(z * 100) / 100 }), "enquadre-zoom");
      return;
    }
    const dx = ev.clientX - g.x0;
    const dy = ev.clientY - g.y0;
    if (Math.abs(dx) + Math.abs(dy) > 4) g.mogut = true;
    if (!g.mogut) return;
    if (g.tipus === "pan") {
      const s = fw / r.w;
      const dcx = modeFont ? dx / fw : -dx / (s * sw);
      const dcy = modeFont ? dy / fh : -dy / (s * sh);
      const L = limitsCentre(enq.zoom);
      let cx = L.x1 > L.x0 ? clamp(g.cx0 + dcx, L.x0, L.x1) : 0.5;
      const cy = L.y1 > L.y0 ? clamp(g.cy0 + dcy, L.y0, L.y1) : 0.5;
      const llindar = 8 / (modeFont ? fw : s * sw);
      if (Math.abs(cx - 0.5) < llindar && !ev.altKey) {
        cx = 0.5;
        if (!g.imantat) vibra(8);
        g.imantat = true;
      } else g.imantat = false;
      ed.canvia("Mou l'enquadrament", (x) => setEnquadre(x, format, { cx: Math.round(cx * 1000) / 1000, cy: Math.round(cy * 1000) / 1000 }), "enquadre-pos");
    } else if (g.tipus === "capa") {
      let nx = clamp(g.px0 + dx / fw, 0, 1);
      const ny = clamp(g.py0 + dy / fh, 0.02, 0.98);
      if (g.capa !== "retol" && Math.abs(nx - 0.5) < 8 / fw && !ev.altKey) {
        nx = 0.5;
        if (!g.imantat) vibra(8);
        g.imantat = true;
      } else g.imantat = false;
      const pos = { x: Math.round(nx * 1000) / 1000, y: Math.round(ny * 1000) / 1000 };
      if (g.capa === "subtitols") ed.canvia("Mou els subtítols", (x) => ({ ...x, subtitols: { ...x.subtitols, posicioY: { ...x.subtitols.posicioY, [format]: pos.y } } }), "capa-sub");
      else if (g.capa === "retol")
        ed.canvia("Mou el rètol", (x) => ({ ...x, retols: x.retols.map((r2) => (r2.id === g.id ? { ...r2, posicio: { ...r2.posicio, [format]: pos } } : r2)) }), `capa-${g.id}`);
      else ed.canvia("Mou el text", (x) => ({ ...x, textos: x.textos.map((t2) => (t2.id === g.id ? { ...t2, posicio: { ...t2.posicio, [format]: pos } } : t2)) }), `capa-${g.id}`);
    }
  };

  const onPointerUp = (ev: React.PointerEvent) => {
    const g = gest.current;
    ptrs.current.delete(ev.pointerId);
    if (g?.tipus === "tap" && !g.mogut && performance.now() - g.t0 < 400) toc(ev.clientX);
    // Enquadrant: doble toc (o doble clic) = centra
    if (g?.tipus === "pan" && !g.mogut) {
      const ara = performance.now();
      if (ultimToc.current && ara - ultimToc.current.t < 300) {
        ultimToc.current = null;
        centra();
      } else ultimToc.current = { t: ara, x: ev.clientX };
    }
    if (g?.tipus === "capa" && !g.mogut) {
      if (g.capa === "subtitols") {
        setSeleccio({ tipus: "subtitols" });
        setEina("subtitols");
      } else if (g.capa === "retol" && g.id) {
        setSeleccio({ tipus: "retol", id: g.id });
        setEina("retols");
      } else if (g.id) {
        setSeleccio({ tipus: "text", id: g.id });
        setEina("textos");
      }
    }
    if (ptrs.current.size === 0) {
      gest.current = null;
      ed.tancaGrup();
    } else if (g?.tipus === "pinca") gest.current = null;
  };

  const teFrame = fw > 0 && fh > 0;
  // Roda = zoom de l'enquadrament (cal un listener no passiu per evitar el scroll)
  useEffect(() => {
    const el = frameRef.current;
    if (!el || !enquadrant || enq.mode !== "retall") return;
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const z = clamp(enq.zoom * Math.exp(-ev.deltaY * 0.0025), 1, 3);
      ed.canvia("Zoom de l'enquadrament", (x) => setEnquadre(x, format, { zoom: Math.round(z * 100) / 100 }), "enquadre-zoom");
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [enquadrant, enq.mode, enq.zoom, ed, format, teFrame]);

  const ec = estatClip(clip);
  const preparant = !clip.font && (ec.actiu || clip.estat === "PENDENT");
  const baixaRes = enq.mode === "retall" && r.w < F.w * 0.5;
  const safe = F.safe;
  const poster = clip.posterUrl || (clip.ple.youtubeId ? miniaturaUrl(clip.ple.youtubeId) : null);

  return (
    <div ref={wrapRef} className="relative w-full h-full min-h-0 flex items-center justify-center overflow-hidden bg-slate-950" style={{ padding: pad }}>
      {teFrame && (
        <div
          ref={frameRef}
          className={`relative overflow-hidden select-none ${ESTUDI.ombra} ring-1 ring-white/10 ${enquadrant && enq.mode === "retall" ? "cursor-grab active:cursor-grabbing touch-none" : mobil ? "touch-manipulation" : "cursor-pointer"}`}
          style={{ width: fw, height: fh, background: enq.mode === "encaixat" && !modeFont ? enq.fons ?? "#000000" : "#000000" }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          aria-label={enquadrant ? "Visor: arrossega per enquadrar, roda o pinça per fer zoom, doble clic per centrar" : "Visor: toca per reproduir o aturar"}
          role="application"
        >
          {!clip.font && poster && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={poster} alt="" className="absolute inset-0 w-full h-full object-cover opacity-40 blur-[1px]" />
          )}
          {proxyUrl && enq.mode === "difuminat" && !modeFont && (
            <video
              ref={bgRef}
              src={proxyUrl}
              muted
              playsInline
              preload="auto"
              aria-hidden
              className="absolute inset-0 w-full h-full object-cover scale-110 pointer-events-none"
              style={{ filter: "blur(24px) brightness(0.6)" }}
            />
          )}
          {proxyUrl && (
            <video
              key={proxyUrl}
              ref={player.videoRef}
              src={proxyUrl}
              playsInline
              preload="auto"
              className="absolute max-w-none pointer-events-none will-change-transform"
              style={videoStyle}
            />
          )}

          {modeFont ? (
            <FinestraRetall rx={r.x / sw} ry={r.y / sh} rw={r.w / sw} rh={r.h / sh} zoom={enq.zoom} />
          ) : (
            <Capes edicio={e} format={format} k={k} t={t} seleccio={seleccio} onCapaPointerDown={potEditar && !enquadrant ? onCapaPointerDown : undefined} />
          )}

          {guies && !modeFont && (
            <div
              aria-hidden
              className="absolute border border-dashed border-white/40 pointer-events-none"
              style={{ left: `${safe.esquerra * 100}%`, right: `${safe.dreta * 100}%`, top: `${safe.dalt * 100}%`, bottom: `${safe.baix * 100}%` }}
            >
              <span className="absolute -top-[14px] left-0 text-[9px] text-white/60 whitespace-nowrap">Zona segura · {F.us}</span>
            </div>
          )}

          {enquadrant && !modeFont && enq.mode === "retall" && (
            <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[32px] h-[32px] rounded-full bg-white/80 text-slate-950 flex items-center justify-center pointer-events-none shadow">
              {enq.zoom > 1 ? <Move size={16} aria-hidden /> : <MoveHorizontal size={16} aria-hidden />}
            </span>
          )}

          {baixaRes && (enquadrant || mobil) && (
            <span className="absolute top-6 left-6 inline-flex items-center gap-4 px-6 py-2 rounded-[4px] bg-amber-500/90 text-slate-950 text-[10px] font-semibold pointer-events-none">
              <AlertTriangle size={10} aria-hidden /> Resolució baixa · {r.w} px
            </span>
          )}

          {player.carregant && (
            <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <Loader2 size={28} className="animate-spin motion-reduce:animate-none text-white/80" aria-label="Carregant el vídeo" />
            </span>
          )}

          {indicador && (
            <span key={indicador.n} aria-hidden className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <span className="w-[48px] h-[48px] rounded-full bg-black/50 text-white flex items-center justify-center animate-[ping_0.45s_ease-out_1] motion-reduce:animate-none">
                {indicador.tipus === "play" ? <Play size={22} /> : indicador.tipus === "pausa" ? <Pause size={22} /> : <span className="text-[13px] font-bold">{indicador.tipus === "enrere" ? "−2 s" : "+2 s"}</span>}
              </span>
            </span>
          )}

          {/* Estats de la font */}
          {(clip.estat === "ERROR" || clip.estat === "ARXIVAT" || clip.estat === "CANCELLAT" || (preparant && !clip.font) || player.errorVideo) && (
            <div className="absolute inset-x-8 bottom-8 flex justify-center pointer-events-none">
              <div className="pointer-events-auto max-w-full rounded-small bg-slate-900/90 border border-slate-700 px-12 py-10 text-[12px] text-slate-200 space-y-6 text-center" onPointerDown={(ev) => ev.stopPropagation()}>
                {clip.estat === "ERROR" ? (
                  <>
                    <p className="flex items-center justify-center gap-6 font-semibold text-red-300">
                      <AlertTriangle size={14} aria-hidden /> No s&apos;ha pogut preparar el vídeo.
                    </p>
                    {clip.error && <p className="text-slate-400 line-clamp-3">{clip.error}</p>}
                    {potEditar && (
                      <button type="button" onClick={() => accio.mutate({ id: clip.id, accio: "reintentar" })} disabled={accio.isPending} className={`${ESTUDI.botoPrimari} h-[32px] px-12 text-[12px]`}>
                        <RotateCcw size={12} aria-hidden /> Torna-ho a provar
                      </button>
                    )}
                  </>
                ) : clip.estat === "ARXIVAT" || clip.estat === "CANCELLAT" ? (
                  <>
                    <p className="flex items-center justify-center gap-6 font-semibold">
                      <Archive size={14} aria-hidden /> {clip.estat === "ARXIVAT" ? "El vídeo d'origen s'ha arxivat per alliberar espai." : "La preparació es va cancel·lar."}
                    </p>
                    <p className="text-slate-400">Pots continuar editant el text; per veure el vídeo, cal tornar-lo a descarregar.</p>
                    {potEditar && (
                      <button
                        type="button"
                        onClick={() => accio.mutate({ id: clip.id, accio: clip.estat === "ARXIVAT" ? "restaurar" : "reintentar" })}
                        disabled={accio.isPending}
                        className={`${ESTUDI.botoPrimari} h-[32px] px-12 text-[12px]`}
                      >
                        <RotateCcw size={12} aria-hidden /> Restaura
                      </button>
                    )}
                  </>
                ) : player.errorVideo ? (
                  <p className="text-amber-200">{player.errorVideo}</p>
                ) : (
                  <p>
                    <Loader2 size={12} className="inline animate-spin motion-reduce:animate-none mr-4" aria-hidden />
                    Preparant el vídeo… Mentrestant, pots editar el text, el títol i els rètols.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Vista font: el vídeo sencer amb la finestra del format destí. */
function FinestraRetall({ rx, ry, rw, rh, zoom }: { rx: number; ry: number; rw: number; rh: number; zoom: number }) {
  return (
    <div
      aria-hidden
      className="absolute pointer-events-none ring-2 ring-white"
      style={{ left: `${rx * 100}%`, top: `${ry * 100}%`, width: `${rw * 100}%`, height: `${rh * 100}%`, boxShadow: "0 0 0 9999px rgba(2,6,23,0.7)" }}
    >
      <span className="absolute inset-y-0 left-1/3 border-l border-white/20" />
      <span className="absolute inset-y-0 left-2/3 border-l border-white/20" />
      <span className="absolute inset-x-0 top-1/3 border-t border-white/20" />
      <span className="absolute inset-x-0 top-2/3 border-t border-white/20" />
      <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[28px] h-[28px] rounded-full bg-white/90 text-slate-950 flex items-center justify-center shadow">
        {zoom > 1 ? <Move size={14} /> : <MoveHorizontal size={14} />}
      </span>
    </div>
  );
}
