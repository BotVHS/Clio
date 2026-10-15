"use client";

/**
 * Reproductor del vídeo d'un ple: el de YouTube (YoutubePlayer) o un <video>
 * HTML5 per a la còpia local del Drive (servida per Clio amb Range) i els
 * enllaços directes a un fitxer (mp4, webm...). Mateixa interfície
 * (YoutubePlayerHandle) perquè el visor i Altaveu no hagin de saber quin és.
 *
 * Prioritat: còpia local (no depèn de l'origen i salta a qualsevol minut) →
 * enllaç directe → YouTube.
 */

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { esPleYoutube, urlVideoLocal } from "@/lib/municipi-plens";
import { YoutubePlayer, type YoutubePlayerHandle } from "./YoutubePlayer";

export type { YoutubePlayerHandle as PleVideoPlayerHandle } from "./YoutubePlayer";

export interface PleVideoFont {
  slug: string;
  pleId: string;
  font?: string | null;
  youtubeId: string;
  youtubeUrl?: string | null;
  /** Estat de la còpia local al Drive (COMPLETAT = es reprodueix des de Clio) */
  videoEstat?: string | null;
}

/** URL que reproduirà el <video>, o null si cal el reproductor de YouTube. */
export function srcVideoPle(v: PleVideoFont): string | null {
  if (v.videoEstat === "COMPLETAT") return urlVideoLocal(v.slug, v.pleId);
  if (!esPleYoutube(v) && v.youtubeUrl) return v.youtubeUrl;
  return null;
}

type Props = {
  video: PleVideoFont;
  title: string;
  onTime?: (segons: number) => void;
  onPlayingChange?: (playing: boolean) => void;
  /** Codi d'error (YouTube: 101/150/100; <video>: 1000 + MediaError.code) */
  onError?: (code: number) => void;
  onReady?: () => void;
  controls?: boolean;
  mute?: boolean;
  start?: number;
  className?: string;
};

export const PleVideoPlayer = forwardRef<YoutubePlayerHandle, Props>(function PleVideoPlayer(props, ref) {
  const src = srcVideoPle(props.video);
  if (!src) {
    const { video, ...rest } = props;
    return <YoutubePlayer ref={ref} youtubeId={video.youtubeId} {...rest} />;
  }
  return <Html5Player ref={ref} {...props} src={src} />;
});

const Html5Player = forwardRef<YoutubePlayerHandle, Props & { src: string }>(function Html5Player(
  { src, title, onTime, onPlayingChange, onError, onReady, controls = true, mute = false, start, className = "" },
  ref,
) {
  const el = useRef<HTMLVideoElement>(null);
  const onTimeRef = useRef(onTime);
  const onPlayingRef = useRef(onPlayingChange);
  const onErrorRef = useRef(onError);
  const onReadyRef = useRef(onReady);
  onTimeRef.current = onTime;
  onPlayingRef.current = onPlayingChange;
  onErrorRef.current = onError;
  onReadyRef.current = onReady;
  const startInicial = useRef(start);

  useEffect(() => {
    const v = el.current;
    if (!v) return;
    const temps = () => onTimeRef.current?.(v.currentTime);
    const play = () => onPlayingRef.current?.(true);
    const pausa = () => onPlayingRef.current?.(false);
    const error = () => onErrorRef.current?.(1000 + (v.error?.code ?? 0));
    const llest = () => {
      if (startInicial.current && startInicial.current > 0 && v.currentTime < 0.5) v.currentTime = startInicial.current;
      onReadyRef.current?.();
    };
    v.addEventListener("timeupdate", temps);
    v.addEventListener("seeked", temps);
    v.addEventListener("play", play);
    v.addEventListener("pause", pausa);
    v.addEventListener("ended", pausa);
    v.addEventListener("error", error);
    v.addEventListener("loadedmetadata", llest);
    if (v.readyState >= 1) llest();
    return () => {
      v.removeEventListener("timeupdate", temps);
      v.removeEventListener("seeked", temps);
      v.removeEventListener("play", play);
      v.removeEventListener("pause", pausa);
      v.removeEventListener("ended", pausa);
      v.removeEventListener("error", error);
      v.removeEventListener("loadedmetadata", llest);
    };
  }, [src]);

  useImperativeHandle(
    ref,
    () => ({
      seek(segons: number, opts?: { play?: boolean }) {
        const v = el.current;
        if (!v) return;
        v.currentTime = Math.max(0, segons);
        onTimeRef.current?.(v.currentTime);
        if (opts?.play ?? true) void v.play().catch(() => null);
      },
      play() {
        void el.current?.play().catch(() => null);
      },
      pause() {
        el.current?.pause();
      },
      getTime() {
        return el.current?.currentTime ?? 0;
      },
    }),
    [],
  );

  return (
    <div className={`relative aspect-video w-full bg-slate-900 overflow-hidden ${className}`}>
      <video
        ref={el}
        src={src}
        title={title}
        aria-label={title}
        controls={controls}
        muted={mute}
        playsInline
        preload="metadata"
        className="absolute inset-0 w-full h-full bg-black"
      />
    </div>
  );
});
