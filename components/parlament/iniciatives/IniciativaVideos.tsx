"use client";

/**
 * Vídeos del Canal Parlament d'una iniciativa (cercador del Canal per número
 * d'expedient): llista compacta amb miniatura, data i durada, i el mateix
 * reproductor que el visor del ple (HLS natiu a Safari/iOS; hls.js sota
 * demanda a la resta). Si el navegador no el pot reproduir, s'obre el vídeo al
 * Canal Parlament. Si el Canal ha indexat el punt de l'ordre del dia, el
 * vídeo comença en aquell minut i es llisten les intervencions del punt.
 */

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Reproductor, type ReproductorHandle } from "../ple-visor/Reproductor";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Play, Video } from "lucide-react";
import type { VideoIniciativaDTO } from "@/lib/parlament-videos-iniciatives";
import { useParlament } from "../ParlamentContext";
import { formatDia } from "../tauler/ui";
import { SectionCard, StatusBadge } from "../ui";
import { VizEmptyState } from "../ui/viz";

const hms = (s: number | null | undefined) => {
  if (s === null || s === undefined) return "";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = Math.floor(s % 60);
  return `${h ? `${h}:` : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(ss).padStart(2, "0")}`;
};

/** El navegador pot reproduir HLS (natiu o amb hls.js, carregat sota demanda)? */
function useHlsReproduible(): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (document.createElement("video").canPlayType("application/vnd.apple.mpegurl")) return setOk(true);
    let viu = true;
    import("hls.js")
      .then(({ default: Hls }) => viu && setOk(Hls.isSupported()))
      .catch(() => null);
    return () => {
      viu = false;
    };
  }, []);
  return ok;
}

export function IniciativaVideos({ tramSlug }: { tramSlug: string }) {
  const { apiBase, basePath } = useParlament();
  const q = useQuery({
    queryKey: ["parlament-iniciativa-videos", apiBase, tramSlug],
    queryFn: async (): Promise<{ videos: VideoIniciativaDTO[]; consultatAt: string | null }> => {
      const r = await fetch(`${apiBase}/iniciatives/${tramSlug}/videos`, { cache: "no-store" });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Error ${r.status}`);
      return r.json();
    },
  });
  const natiu = useHlsReproduible();
  const [actiu, setActiu] = useState<{ id: string; src: string; t: number; urlCanal: string } | null>(null);
  const repRef = useRef<ReproductorHandle>(null);

  useEffect(() => {
    if (actiu) repRef.current?.seek(actiu.t, true);
  }, [actiu]);

  // Primer les emissions normals; les de llengua de signes, agrupades al final
  const videos = (q.data?.videos ?? []).slice().sort((a, b) => Number(a.signes) - Number(b.signes));
  const descripcio = q.data?.consultatAt ? `Canal Parlament · consultat el ${formatDia(q.data.consultatAt, { day: "numeric", month: "short" })}` : "Canal Parlament";

  const reprodueix = (v: VideoIniciativaDTO, src: string | null, t: number) => {
    if (natiu && src) setActiu({ id: v.id, src, t, urlCanal: v.urlCanal });
    else window.open(v.urlCanal, "_blank", "noopener,noreferrer");
  };

  return (
    <SectionCard title="Vídeos" icon={<Video size={15} />} description={descripcio}>
      {q.isLoading ? (
        <p className="text-[12px] text-text-tertiary">Carregant…</p>
      ) : q.isError ? (
        <p className="text-[12px] text-red-700">{(q.error as Error).message}</p>
      ) : videos.length === 0 ? (
        <VizEmptyState
          cas="video"
          compact
          bordered={false}
          title={q.data?.consultatAt ? "Cap vídeo al Canal Parlament" : "Encara no s'han cercat els vídeos"}
          text={q.data?.consultatAt ? "Quan es debati en un ple o una comissió, el vídeo s'hi enllaçarà automàticament." : "La sincronització «Vídeos de les iniciatives» els cerca cada dia (primer les pròpies i seguides)."}
        />
      ) : (
        <div className="space-y-12">
          {actiu && natiu && (
            <Reproductor
              ref={repRef}
              key={actiu.src}
              font={{ id: actiu.id, titol: "Vídeo del Canal Parlament", url: actiu.src, tipus: "hls" }}
              titol="Reproductor del vídeo del Canal Parlament"
              onTime={() => {}}
              onPlaying={() => {}}
              onNoReproduible={() => {
                window.open(actiu.urlCanal, "_blank", "noopener,noreferrer");
                setActiu(null);
              }}
              className="rounded-small"
            />
          )}
          <ul className="space-y-10">
            {videos.map((v) => (
              <li key={v.id} className="rounded-small border border-border p-8">
                <div className="flex gap-10">
                  <button
                    type="button"
                    onClick={() => reprodueix(v, v.urlHls, v.iniciSeg ?? 0)}
                    className="relative shrink-0 w-[112px] aspect-video rounded-[4px] overflow-hidden bg-slate-200 group"
                    aria-label={`${natiu && v.urlHls ? "Reprodueix" : "Obre al Canal Parlament"}: ${v.titol}`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {v.keyframe && <img src={v.keyframe} alt="" loading="lazy" className="w-full h-full object-cover" />}
                    <span className="absolute inset-0 flex items-center justify-center bg-black/25 group-hover:bg-black/40 transition-colors">
                      <Play size={18} className="text-white fill-white" aria-hidden />
                    </span>
                    {v.duradaSeg ? <span className="absolute bottom-[3px] right-[3px] px-[4px] rounded-[3px] bg-black/70 text-white text-[10px] tabular-nums">{hms(v.duradaSeg)}</span> : null}
                  </button>
                  <div className="min-w-0 text-[12px]">
                    <p className="font-medium text-text-primary leading-snug">{v.titol}</p>
                    {v.descripcio && <p className="text-text-secondary line-clamp-2">{v.descripcio}</p>}
                    <div className="flex flex-wrap items-center gap-6 mt-4">
                      {v.data && <span className="text-text-tertiary tabular-nums">{formatDia(v.data, { day: "2-digit", month: "2-digit", year: "numeric" })}</span>}
                      {v.categoria && <StatusBadge size="sm">{v.categoria}</StatusBadge>}
                      {v.signes && <StatusBadge size="sm" tone="info">Llengua de signes</StatusBadge>}
                      {v.iniciSeg !== null && <StatusBadge size="sm" tone="brand">Punt al minut {hms(v.iniciSeg)}</StatusBadge>}
                    </div>
                    <div className="flex flex-wrap items-center gap-10 mt-4">
                      <a href={v.urlCanal} target="_blank" rel="noreferrer" className="inline-flex items-center gap-4 text-brand hover:underline font-medium">
                        Canal Parlament <ExternalLink size={11} aria-hidden />
                      </a>
                      {v.sessio && (
                        <Link
                          href={v.sessio.organCodi === "46" ? `${basePath}/plens/${v.sessio.id}` : `${basePath}/comissions/${v.sessio.organCodi}/${v.sessio.id}`}
                          className="text-brand hover:underline font-medium"
                        >
                          Sessió · {v.sessio.organNom}
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
                {v.intervencions.length > 0 && (
                  <ol className="mt-8 pt-8 border-t border-border space-y-2" aria-label="Intervencions del punt">
                    {v.intervencions.map((i, k) => (
                      <li key={`${i.offsetSeg}-${k}`}>
                        <button
                          type="button"
                          onClick={() => reprodueix(v, i.urlHls ?? v.urlHls, i.offsetSeg)}
                          className="w-full flex items-baseline gap-8 text-left text-[12px] rounded-[4px] px-4 py-[2px] hover:bg-slate-50"
                        >
                          <span className="tabular-nums text-text-tertiary w-[52px] shrink-0">{hms(i.offsetSeg)}</span>
                          <span className="min-w-0 truncate">
                            <span className="font-medium text-text-primary">{i.orador}</span>
                            {i.grup && <span className="text-text-tertiary"> · {i.grup}</span>}
                            {i.tipus && <span className="text-text-tertiary"> · {i.tipus}</span>}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ol>
                )}
              </li>
            ))}
          </ul>
          {!natiu && <p className="text-[11px] text-text-tertiary">Aquest navegador no reprodueix el format del Canal (HLS) directament: els vídeos s&apos;obren a parlament.cat.</p>}
        </div>
      )}
    </SectionCard>
  );
}
