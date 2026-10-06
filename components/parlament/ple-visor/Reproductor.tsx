"use client";

/**
 * Reproductor natiu (<video>) per als fitxers del Canal Parlament (HLS o MP4).
 * Exposa un control imperatiu (salt, reproduir/pausa, velocitat) i notifica
 * el temps i l'estat. Si el navegador no pot reproduir la font (HLS fora de
 * Safari/iOS, error de xarxa), avisa amb `onNoReproduible` perquè el visor
 * passi a mode lectura.
 */

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { VisorFont } from "./tipus";

export interface ReproductorHandle {
  seek: (segons: number, reprodueix?: boolean) => void;
  toggle: () => void;
  setRate: (r: number) => void;
}

/** La font es pot reproduir en aquest navegador? (null mentre no se sap) */
export function useReproduible(font: VisorFont | undefined): boolean | null {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    if (!font?.url) return setOk(false);
    if (font.tipus === "mp4") return setOk(true);
    const v = document.createElement("video");
    setOk(!!v.canPlayType("application/vnd.apple.mpegurl"));
  }, [font?.url, font?.tipus]);
  return ok;
}

export const Reproductor = forwardRef<
  ReproductorHandle,
  {
    font: VisorFont;
    titol: string;
    onTime: (t: number) => void;
    onPlaying: (p: boolean) => void;
    onDurada?: (d: number) => void;
    onNoReproduible?: () => void;
    className?: string;
  }
>(function Reproductor({ font, titol, onTime, onPlaying, onDurada, onNoReproduible, className = "" }, ref) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const pendent = useRef<{ t: number; play: boolean } | null>(null);
  const llest = useRef(false);

  useEffect(() => {
    llest.current = false;
  }, [font.url]);

  useImperativeHandle(
    ref,
    () => ({
      seek(segons, reprodueix = true) {
        const v = videoRef.current;
        const t = Math.max(0, segons);
        onTime(t);
        if (!v || !llest.current) {
          pendent.current = { t, play: reprodueix };
          // preload="metadata": força la càrrega si encara no s'ha demanat
          if (v && v.readyState === 0) v.load();
          return;
        }
        v.currentTime = t;
        if (reprodueix) void v.play().catch(() => null);
      },
      toggle() {
        const v = videoRef.current;
        if (!v) return;
        if (v.paused) void v.play().catch(() => null);
        else v.pause();
      },
      setRate(r) {
        if (videoRef.current) videoRef.current.playbackRate = r;
      },
    }),
    [onTime],
  );

  return (
    <div className={`relative aspect-video w-full bg-slate-950 overflow-hidden ${className}`}>
      {font.url && (
        <video
          key={font.url}
          ref={videoRef}
          src={font.url}
          controls
          playsInline
          preload="metadata"
          aria-label={titol}
          className="absolute inset-0 w-full h-full bg-black"
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            llest.current = true;
            if (Number.isFinite(v.duration)) onDurada?.(v.duration);
            const p = pendent.current;
            if (p) {
              pendent.current = null;
              v.currentTime = p.t;
              if (p.play) void v.play().catch(() => null);
            }
          }}
          // Mentre hi ha un salt pendent, el temps 0 de la càrrega no ha de trepitjar la posició demanada
          onTimeUpdate={(e) => !pendent.current && onTime(e.currentTarget.currentTime)}
          onSeeked={(e) => !pendent.current && onTime(e.currentTarget.currentTime)}
          onPlay={() => onPlaying(true)}
          onPause={() => onPlaying(false)}
          onEnded={() => onPlaying(false)}
          onError={() => onNoReproduible?.()}
        />
      )}
    </div>
  );
});
