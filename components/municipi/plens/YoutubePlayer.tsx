"use client";

/**
 * Reproductor de YouTube incrustat (youtube-nocookie) controlat amb
 * postMessage, sense carregar l'script de l'IFrame API (la CSP no ho permet).
 *
 * Protocol (el mateix que fa servir l'script oficial per sota):
 *  - Enviem {event:"listening", id} quan carrega l'iframe; el reproductor
 *    respon amb missatges {event:"infoDelivery", info:{currentTime,...}}.
 *  - Ordres: {event:"command", func:"seekTo"|"playVideo"|..., args:[...]}.
 */

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";

const YT_ORIGIN = "https://www.youtube-nocookie.com";

export interface YoutubePlayerHandle {
  /** Salta al segon indicat i reprodueix. */
  seek: (segons: number) => void;
}

export const YoutubePlayer = forwardRef<
  YoutubePlayerHandle,
  {
    youtubeId: string;
    title: string;
    onTime?: (segons: number) => void;
    onPlayingChange?: (playing: boolean) => void;
    className?: string;
  }
>(function YoutubePlayer({ youtubeId, title, onTime, onPlayingChange, className = "" }, ref) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [origin, setOrigin] = useState<string | null>(null);
  const connectat = useRef(false);
  const pendent = useRef<number | null>(null);
  const onTimeRef = useRef(onTime);
  const onPlayingRef = useRef(onPlayingChange);
  onTimeRef.current = onTime;
  onPlayingRef.current = onPlayingChange;

  useEffect(() => setOrigin(window.location.origin), []);

  const post = useCallback((msg: Record<string, unknown>) => {
    iframeRef.current?.contentWindow?.postMessage(JSON.stringify(msg), "*");
  }, []);

  const command = useCallback((func: string, args: unknown[] = []) => post({ event: "command", func, args, id: 1, channel: "widget" }), [post]);

  const escolta = useCallback(() => post({ event: "listening", id: 1, channel: "widget" }), [post]);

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
        // Si s'havia demanat un salt abans que el reproductor estigués llest
        if (pendent.current != null) {
          const t = pendent.current;
          pendent.current = null;
          command("seekTo", [t, true]);
          command("playVideo");
        }
      }
      if ((d.event === "infoDelivery" || d.event === "initialDelivery") && d.info) {
        if (typeof d.info.currentTime === "number") onTimeRef.current?.(d.info.currentTime);
        if (typeof d.info.playerState === "number") onPlayingRef.current?.(d.info.playerState === 1);
      } else if (d.event === "onStateChange" && typeof (d as { info?: unknown }).info === "number") {
        onPlayingRef.current?.((d as { info: number }).info === 1);
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [command]);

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
      seek(segons: number) {
        const t = Math.max(0, segons);
        if (!connectat.current) pendent.current = t;
        command("seekTo", [t, true]);
        command("playVideo");
        onTimeRef.current?.(t);
      },
    }),
    [command],
  );

  const src = origin
    ? `${YT_ORIGIN}/embed/${encodeURIComponent(youtubeId)}?enablejsapi=1&origin=${encodeURIComponent(origin)}&rel=0&playsinline=1&modestbranding=1`
    : null;

  return (
    <div className={`relative aspect-video w-full bg-slate-900 overflow-hidden ${className}`}>
      {src && (
        <iframe
          ref={iframeRef}
          src={src}
          title={title}
          onLoad={onLoad}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="absolute inset-0 w-full h-full border-0"
        />
      )}
    </div>
  );
});
