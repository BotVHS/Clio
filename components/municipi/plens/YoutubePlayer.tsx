"use client";

/**
 * Reproductor de YouTube incrustat (youtube-nocookie) controlat amb
 * postMessage, sense carregar l'script de l'IFrame API (la CSP no ho permet).
 *
 * Protocol (el mateix que fa servir l'script oficial per sota):
 *  - Enviem {event:"listening", id} quan carrega l'iframe; el reproductor
 *    respon amb missatges {event:"infoDelivery", info:{currentTime,...}}.
 *  - Ordres: {event:"command", func:"seekTo"|"playVideo"|..., args:[...]}.
 *
 * El temps que arriba per `infoDelivery` (~4 Hz) s'interpola amb
 * `performance.now()` mentre reprodueix: `getTime()` és prou precís per moure
 * un capçal de línia de temps.
 */

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";

const YT_ORIGIN = "https://www.youtube-nocookie.com";

export interface YoutubePlayerHandle {
  /** Salta al segon indicat i reprodueix (amb `{ play: false }` només salta). */
  seek: (segons: number, opts?: { play?: boolean }) => void;
  play: () => void;
  pause: () => void;
  /** Temps actual estimat (s), interpolat entre missatges del reproductor. */
  getTime: () => number;
}

export const YoutubePlayer = forwardRef<
  YoutubePlayerHandle,
  {
    youtubeId: string;
    title: string;
    onTime?: (segons: number) => void;
    onPlayingChange?: (playing: boolean) => void;
    /** Codi d'error del reproductor (101/150: no es pot incrustar; 100: no trobat) */
    onError?: (code: number) => void;
    /** El reproductor ha respost (connexió postMessage establerta) */
    onReady?: () => void;
    /** Controls natius de YouTube (per defecte, sí) */
    controls?: boolean;
    /** Comença silenciat */
    mute?: boolean;
    /** Segon inicial (sense reproduir) */
    start?: number;
    className?: string;
  }
>(function YoutubePlayer({ youtubeId, title, onTime, onPlayingChange, onError, onReady, controls = true, mute = false, start, className = "" }, ref) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [origin, setOrigin] = useState<string | null>(null);
  const connectat = useRef(false);
  const pendent = useRef<{ t: number; play: boolean } | null>(null);
  const onTimeRef = useRef(onTime);
  const onPlayingRef = useRef(onPlayingChange);
  const onErrorRef = useRef(onError);
  const onReadyRef = useRef(onReady);
  onTimeRef.current = onTime;
  onPlayingRef.current = onPlayingChange;
  onErrorRef.current = onError;
  onReadyRef.current = onReady;
  // Rellotge local per interpolar el temps entre missatges
  const rellotge = useRef({ t: start ?? 0, at: 0, playing: false });
  // El segon inicial només es fa servir en el primer src (canviar-lo no recarrega l'iframe)
  const startInicial = useRef(start);

  useEffect(() => setOrigin(window.location.origin), []);

  const post = useCallback((msg: Record<string, unknown>) => {
    iframeRef.current?.contentWindow?.postMessage(JSON.stringify(msg), "*");
  }, []);

  const command = useCallback((func: string, args: unknown[] = []) => post({ event: "command", func, args, id: 1, channel: "widget" }), [post]);

  const escolta = useCallback(() => post({ event: "listening", id: 1, channel: "widget" }), [post]);

  const marcaTemps = useCallback((t: number) => {
    rellotge.current.t = t;
    rellotge.current.at = performance.now();
  }, []);

  const marcaPlaying = useCallback((p: boolean) => {
    const r = rellotge.current;
    if (r.playing && !p) {
      // Congela el temps interpolat en pausar
      r.t = r.t + (performance.now() - r.at) / 1000;
    }
    r.at = performance.now();
    r.playing = p;
  }, []);

  // Missatges del reproductor
  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (e.origin !== YT_ORIGIN) return;
      if (iframeRef.current && e.source !== iframeRef.current.contentWindow) return;
      let data: unknown = e.data;
      if (typeof data === "string") {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      if (!data || typeof data !== "object") return;
      const d = data as { event?: string; info?: { currentTime?: unknown; playerState?: unknown } | null };
      if (!connectat.current) {
        connectat.current = true;
        onReadyRef.current?.();
        if (mute) command("mute");
        // Si s'havia demanat un salt abans que el reproductor estigués llest
        if (pendent.current != null) {
          const p = pendent.current;
          pendent.current = null;
          command("seekTo", [p.t, true]);
          if (p.play) command("playVideo");
        }
      }
      if ((d.event === "infoDelivery" || d.event === "initialDelivery") && d.info) {
        if (typeof d.info.playerState === "number") {
          const p = d.info.playerState === 1;
          marcaPlaying(p);
          onPlayingRef.current?.(p);
        }
        if (typeof d.info.currentTime === "number") {
          marcaTemps(d.info.currentTime);
          onTimeRef.current?.(d.info.currentTime);
        }
      } else if (d.event === "onStateChange" && typeof (d as { info?: unknown }).info === "number") {
        const p = (d as { info: number }).info === 1;
        marcaPlaying(p);
        onPlayingRef.current?.(p);
      } else if (d.event === "onError" && typeof (d as { info?: unknown }).info === "number") {
        onErrorRef.current?.((d as { info: number }).info);
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [command, mute, marcaPlaying, marcaTemps]);

  // Alguns navegadors perden el primer «listening»: el repetim fins que el reproductor respongui
  const onLoad = useCallback(() => {
    connectat.current = false;
    let intents = 0;
    escolta();
    const t = window.setInterval(() => {
      intents++;
      if (connectat.current || intents > 15) {
        window.clearInterval(t);
        return;
      }
      escolta();
    }, 700);
  }, [escolta]);

  useImperativeHandle(
    ref,
    () => ({
      seek(segons: number, opts?: { play?: boolean }) {
        const t = Math.max(0, segons);
        const play = opts?.play ?? true;
        if (!connectat.current) pendent.current = { t, play };
        command("seekTo", [t, true]);
        if (play) command("playVideo");
        marcaTemps(t);
        onTimeRef.current?.(t);
      },
      play() {
        if (!connectat.current) {
          pendent.current = { t: rellotge.current.t, play: true };
          return;
        }
        command("playVideo");
      },
      pause() {
        if (pendent.current) pendent.current.play = false;
        command("pauseVideo");
        marcaPlaying(false);
        onPlayingRef.current?.(false);
      },
      getTime() {
        const r = rellotge.current;
        if (!r.playing) return r.t;
        // Limita l'extrapolació (si el reproductor deixa de respondre, no corre indefinidament)
        return r.t + Math.min(2, (performance.now() - r.at) / 1000);
      },
    }),
    [command, marcaPlaying, marcaTemps],
  );

  const params = new URLSearchParams({ enablejsapi: "1", rel: "0", playsinline: "1", modestbranding: "1" });
  if (!controls) {
    params.set("controls", "0");
    params.set("disablekb", "1");
    params.set("fs", "0");
    params.set("iv_load_policy", "3");
  }
  if (mute) params.set("mute", "1");
  if (startInicial.current != null && startInicial.current > 0) params.set("start", String(Math.floor(startInicial.current)));
  const src = origin ? `${YT_ORIGIN}/embed/${encodeURIComponent(youtubeId)}?${params.toString()}&origin=${encodeURIComponent(origin)}` : null;

  return (
    <div className={`relative aspect-video w-full bg-slate-900 overflow-hidden ${className}`}>
      {src && (
        <iframe
          ref={iframeRef}
          src={src}
          title={title}
          onLoad={onLoad}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen={controls}
          referrerPolicy="strict-origin-when-cross-origin"
          className="absolute inset-0 w-full h-full border-0"
        />
      )}
    </div>
  );
});
