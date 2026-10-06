"use client";

/**
 * Reproductor (<video>) per als fitxers del Canal Parlament (HLS o MP4).
 * HLS: natiu a Safari/iOS; a la resta, hls.js carregat sota demanda (import
 * dinàmic, només si cal). Exposa un control imperatiu (salt, reproduir/pausa,
 * velocitat) i notifica el temps i l'estat. Si la font no es pot reproduir
 * (navegador sense MSE, error fatal de xarxa o de format), avisa amb
 * `onNoReproduible` perquè el visor passi a mode lectura amb l'enllaç al Canal.
 */

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import type { VisorFont } from "./tipus";

export interface ReproductorHandle {
  seek: (segons: number, reprodueix?: boolean) => void;
  toggle: () => void;
  setRate: (r: number) => void;
}

function hlsNatiu(): boolean {
  return !!document.createElement("video").canPlayType("application/vnd.apple.mpegurl");
}

/** La font es pot reproduir en aquest navegador? (null mentre no se sap) */
export function useReproduible(font: VisorFont | undefined): boolean | null {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    let viu = true;
    if (!font?.url) return setOk(false);
    if (font.tipus === "mp4" || hlsNatiu()) return setOk(true);
    setOk(null);
    import("hls.js")
      .then(({ default: Hls }) => viu && setOk(Hls.isSupported()))
      .catch(() => viu && setOk(false));
    return () => {
      viu = false;
    };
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

  // Només es munta al client (després de `useReproduible`): es pot consultar el document
  const usaHlsJs = useMemo(() => font.tipus === "hls" && !!font.url && !hlsNatiu(), [font.tipus, font.url]);
  const errorRef = useRef(onNoReproduible);
  errorRef.current = onNoReproduible;

  // HLS sense suport natiu: hls.js adjuntat al <video>
  useEffect(() => {
    llest.current = false;
    const v = videoRef.current;
    if (!v || !usaHlsJs) return;
    let hls: import("hls.js").default | null = null;
    let viu = true;
    import("hls.js")
      .then(({ default: Hls }) => {
        if (!viu) return;
        if (!Hls.isSupported()) return errorRef.current?.();
        hls = new Hls({ maxBufferLength: 30 });
        let recuperacions = 0;
        hls.on(Hls.Events.ERROR, (_e, data) => {
          if (!data.fatal) return;
          // Un intent de recuperació per tipus abans de rendir-se
          if (recuperacions++ < 2 && data.type === Hls.ErrorTypes.MEDIA_ERROR) hls?.recoverMediaError();
          else if (recuperacions < 2 && data.type === Hls.ErrorTypes.NETWORK_ERROR) hls?.startLoad();
          else errorRef.current?.();
        });
        hls.loadSource(font.url as string);
        hls.attachMedia(v);
      })
      .catch(() => viu && errorRef.current?.());
    return () => {
      viu = false;
      hls?.destroy();
    };
  }, [font.url, usaHlsJs]);

  useImperativeHandle(
    ref,
    () => ({
      seek(segons, reprodueix = true) {
        const v = videoRef.current;
        const t = Math.max(0, segons);
        onTime(t);
        if (!v || !llest.current) {
          pendent.current = { t, play: reprodueix };
          // preload="metadata": força la càrrega si encara no s'ha demanat (no amb hls.js: la gestiona ell)
          if (v && v.readyState === 0 && !usaHlsJs) v.load();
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
    [onTime, usaHlsJs],
  );

  return (
    <div className={`relative aspect-video w-full bg-slate-950 overflow-hidden ${className}`}>
      {font.url && (
        <video
          key={font.url}
          ref={videoRef}
          src={usaHlsJs ? undefined : font.url}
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
