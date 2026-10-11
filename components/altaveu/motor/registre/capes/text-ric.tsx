"use client";

/**
 * TEXT RIC a la previsualització (E1, E7, E11): CapaGrafics el fa servir en
 * lloc del text DOM quan el ClipText té camps rics (esTextRic). Pinta amb el
 * MATEIX pintor que el render (lib/altaveu/capes/pintura/text-ric.ts) en un
 * llenç de la mida del bloc; el contenidor de CapaGrafics el posiciona i hi
 * aplica la transformació i les animacions de bloc, com al text normal.
 *
 * Farciment amb vídeo (E7): un <video> amagat del recurs se sincronitza amb el
 * capçal i el pintor el dibuixa dins de les lletres.
 */

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { FormatClip } from "@/lib/altaveu/base";
import { mesuraTextRic, pintaTextRic } from "@/lib/altaveu/capes/pintura/text-ric";
import type { ImatgePintable } from "@/lib/altaveu/capes/pintura/tipus";
import type { ClipText } from "@/lib/altaveu/edicio";
import { ENTORN_NAVEGADOR, escoltaActius, urlRecurs, versioActius } from "./entorn";

function useVideoFarciment(c: ClipText, tRel: number): { video: HTMLVideoElement | null; fotograma: number } {
  const id = c.farcimentRecurs?.recursId ?? null;
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [fotograma, setFotograma] = useState(0);
  useEffect(() => {
    if (!id) return;
    const url = urlRecurs(id, "video") ?? urlRecurs(id, "imatge");
    if (!url) return;
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.crossOrigin = "anonymous";
    v.src = url;
    const nou = () => setFotograma((x) => x + 1);
    v.addEventListener("seeked", nou);
    v.addEventListener("loadeddata", nou);
    setVideo(v);
    return () => {
      v.removeEventListener("seeked", nou);
      v.removeEventListener("loadeddata", nou);
      v.removeAttribute("src");
      v.load();
      setVideo(null);
    };
  }, [id]);
  useEffect(() => {
    if (!video || !c.farcimentRecurs) return;
    const t = Math.max(0, c.farcimentRecurs.entrada + tRel);
    // El recurs es reprodueix en temps del recurs; només es busca si s'ha desfasat
    if (Math.abs(video.currentTime - t) > 1 / 30) video.currentTime = t;
  }, [video, tRel, c.farcimentRecurs]);
  return { video, fotograma };
}

export function TextRicPreview({ c, t, format, k, revela }: { c: ClipText; t: number; format: FormatClip; k: number; revela: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const versio = useSyncExternalStore(escoltaActius, versioActius, versioActius);
  const tRel = Math.max(0, t - c.inici);
  const { video, fotograma } = useVideoFarciment(c, tRel);
  const [mida, setMida] = useState<{ w: number; h: number }>({ w: 1, h: 1 });

  useLayoutEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
    const kOut = k * dpr;
    const m = mesuraTextRic(ctx, c, ENTORN_NAVEGADOR, format, kOut);
    if (cv.width !== m.w) cv.width = m.w;
    if (cv.height !== m.h) cv.height = m.h;
    if (mida.w !== m.w / dpr || mida.h !== m.h / dpr) setMida({ w: m.w / dpr, h: m.h / dpr });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    const farciment = video && video.readyState >= 2 ? (video as unknown as ImatgePintable) : null;
    pintaTextRic(ctx, c, ENTORN_NAVEGADOR, { format, tRel, kOut, centre: { x: cv.width / 2, y: cv.height / 2 }, revela, farciment });
  }, [c, format, k, tRel, revela, versio, video, fotograma, mida.w, mida.h]);

  return <canvas ref={ref} aria-label={c.text} role="img" style={{ display: "block", width: mida.w, height: mida.h }} />;
}
