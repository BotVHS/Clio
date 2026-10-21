"use client";

/**
 * Fragment del vídeo del ple d'una intervenció. Pensat perquè, en obrir la
 * fitxa, el vídeo ja estigui carregat al minut de la intervenció: preload
 * «auto» i posició inicial (MP4: fragment #t, que fa demanar per Range
 * només el tros d'aquell minut; HLS: startPosition d'hls.js). S'atura en
 * acabar el fragment; si es torna a reproduir, continua la sessió.
 */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ExternalLink, PlayCircle } from "lucide-react";
import type { ClipVideoIntervencio } from "@/lib/intervencio-video-core";

function hms(seg: number): string {
  const s = Math.max(0, Math.round(seg));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const p = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`;
}

function hlsNatiu(): boolean {
  return !!document.createElement("video").canPlayType("application/vnd.apple.mpegurl");
}

export function VideoIntervencio({ clips }: { clips: ClipVideoIntervencio[] }) {
  const [idx, setIdx] = useState(0);
  // Còpia local que falla (fitxer mogut, sense accés): es passa a l'HLS del Canal
  const [ambHls, setAmbHls] = useState<Set<string>>(new Set());
  const [error, setError] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const aturat = useRef(false);

  const clip = clips[idx];
  const fallback = !!clip && ambHls.has(clip.id) && !!clip.urlHls;
  const tipus = fallback ? "hls" : clip?.tipus;
  const url = fallback ? clip.urlHls! : clip?.url;
  const [usaHlsJs, setUsaHlsJs] = useState<boolean | null>(null);

  useEffect(() => {
    aturat.current = false;
    setError(false);
    setUsaHlsJs(tipus === "hls" ? !hlsNatiu() : false);
  }, [clip?.id, tipus]);

  // HLS sense suport natiu: hls.js comença a carregar ja des de l'inici del fragment
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !clip || !url || !usaHlsJs) return;
    let hls: import("hls.js").default | null = null;
    let viu = true;
    import("hls.js")
      .then(({ default: Hls }) => {
        if (!viu) return;
        if (!Hls.isSupported()) return setError(true);
        hls = new Hls({ startPosition: clip.iniciSeg, maxBufferLength: 30 });
        hls.on(Hls.Events.ERROR, (_e, data) => {
          if (data.fatal) setError(true);
        });
        hls.loadSource(url);
        hls.attachMedia(v);
      })
      .catch(() => viu && setError(true));
    return () => {
      viu = false;
      hls?.destroy();
    };
  }, [clip, url, usaHlsJs]);

  if (!clip || !url) return null;
  const src = usaHlsJs === null || usaHlsJs ? undefined : tipus === "mp4" ? `${url}#t=${clip.iniciSeg}` : url;

  return (
    <section>
      <div className="flex items-center gap-8 mb-10">
        <span className="w-[3px] h-[14px] rounded-full bg-brand" />
        <p className="text-section-label uppercase text-text-tertiary">VÍDEO DE LA SESSIÓ</p>
      </div>
      <div className="bg-surface border border-border rounded-card shadow-card overflow-hidden">
        <div className="relative aspect-video w-full bg-black">
          {error ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-8 text-center p-16">
              <p className="text-[13px] text-white/80">No s&apos;ha pogut reproduir el vídeo en aquest navegador.</p>
              <a href={clip.urlCanal} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-4 text-[13px] text-white underline">
                <ExternalLink size={12} /> Obre-ho al Canal Parlament
              </a>
            </div>
          ) : (
            usaHlsJs !== null && (
              <video
                key={`${clip.id}-${tipus}`}
                ref={videoRef}
                src={src}
                controls
                playsInline
                preload="auto"
                aria-label={`${clip.titolVideo}, fragment de ${hms(clip.iniciSeg)} a ${hms(clip.fiSeg)}`}
                className="absolute inset-0 w-full h-full"
                onLoadedMetadata={(e) => {
                  // HLS natiu (Safari) o navegador que no respecta #t: es col·loca a l'inici del fragment
                  const v = e.currentTarget;
                  if (!usaHlsJs && Math.abs(v.currentTime - clip.iniciSeg) > 1) v.currentTime = clip.iniciSeg;
                }}
                onTimeUpdate={(e) => {
                  const v = e.currentTarget;
                  if (!aturat.current && v.currentTime >= clip.fiSeg) {
                    aturat.current = true;
                    v.pause();
                  }
                }}
                onError={() => {
                  if (tipus === "mp4" && clip.urlHls) setAmbHls((s) => new Set(s).add(clip.id));
                  else setError(true);
                }}
              />
            )
          )}
        </div>
        <div className="p-12 space-y-8">
          {clips.length > 1 && (
            <div className="flex gap-6 flex-wrap" role="group" aria-label="Fragments de la intervenció">
              {clips.map((c, n) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setIdx(n)}
                  aria-pressed={n === idx}
                  className={`inline-flex items-center gap-4 px-10 py-4 rounded-full border text-[12px] transition-colors ${
                    n === idx ? "border-brand text-brand bg-brand/5" : "border-border text-text-secondary hover:border-brand hover:text-brand"
                  }`}
                >
                  <PlayCircle size={12} />
                  {c.hora ? c.hora.slice(0, 5) : hms(c.iniciSeg)}
                  {c.tipusCanal.length > 0 && <span className="text-text-tertiary">· {c.tipusCanal.join(", ")}</span>}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center gap-12 flex-wrap text-[12px] text-text-tertiary">
            <span className="text-text-secondary">{clip.titolVideo}</span>
            <span>
              {hms(clip.iniciSeg)} – {hms(clip.fiSeg)} ({hms(clip.fiSeg - clip.iniciSeg)})
            </span>
            {clip.font === "IA" && <span title="Rang de temps deduït de la transcripció amb IA">Transcripció IA</span>}
            <span className="ml-auto flex items-center gap-12">
              {clip.visorUrl && (
                <Link href={clip.visorUrl} className="hover:text-text-primary transition-colors">
                  Sessió sencera
                </Link>
              )}
              <a href={clip.urlCanal} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-4 hover:text-text-primary transition-colors">
                <ExternalLink size={11} /> Canal Parlament
              </a>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
