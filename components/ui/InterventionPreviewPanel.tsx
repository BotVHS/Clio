"use client";

import { useEffect, useRef, useState } from "react";
import { X, Star, FileText, Pencil, Video, ArrowRight, Loader2 } from "lucide-react";
import Link from "next/link";
import { useInterventionPreview } from "@/contexts/InterventionPreviewContext";
import { Badge } from "./Badge";
import { VideoIntervencio } from "@/components/intervencions/VideoIntervencio";
import type { ClipVideoIntervencio } from "@/lib/intervencio-video-core";

const TIPUS_LABELS: Record<string, string> = {
  PREGUNTA_GOVERN:      "Pregunta al Govern",
  RESPOSTA_GOVERN:      "Resposta del Govern",
  DEFENSA_PROPOSICIO:   "Defensa de proposició",
  POSICIONAMENT:        "Posicionament",
  COMPAREIXENCA_EXPOSICIO: "Compareixença",
  SESSIO_INFORMATIVA:   "Sessió informativa",
  PROPOSTA_RESOLUCIO:   "Proposta de resolució",
  DEBAT_GENERAL:        "Debat general",
};

interface IntervencioData {
  id: string;
  politic: string;
  data: string | Date;
  tipusIntervencio: string;
  tipusSessio?: string | null;
  resum?: string | null;
  textComplet?: string | null;
  notesPrivades?: string | null;
  valoracio?: number | null;
  linkVideo?: string | null;
  paginesPDF?: string | null;
  temesPrincipals?: string[];
  tags?: string[];
  comissio?: { id: string; nom: string; color?: string | null } | null;
}

function SectionLabel({ label, color = "bg-brand" }: { label: string; color?: string }) {
  return (
    <div className="flex items-center gap-8 mb-8">
      <span className={`w-[3px] h-[12px] rounded-full ${color} flex-shrink-0`} />
      <p className="text-[10px] font-bold uppercase tracking-widest text-text-tertiary">{label}</p>
    </div>
  );
}

export function InterventionPreviewPanel() {
  const { previewId, setPreviewId } = useInterventionPreview();
  const previewIdRef = useRef(previewId);
  previewIdRef.current = previewId;
  const [data, setData]     = useState<IntervencioData | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchedId, setFetchedId] = useState<string | null>(null);
  const [clips, setClips] = useState<ClipVideoIntervencio[]>([]);

  useEffect(() => {
    if (!previewId || previewId === fetchedId) return;
    setLoading(true);
    setData(null);
    setClips([]);
    // En paral·lel amb la fitxa: el vídeo comença a carregar tan aviat com arriba
    const id = previewId;
    fetch(`/api/intervencions/${id}/video`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { clips?: ClipVideoIntervencio[] } | null) => { if (d?.clips) setClips((prev) => (id === previewIdRef.current ? d.clips! : prev)); })
      .catch(() => {});
    fetch(`/api/intervencions/${previewId}`)
      .then((r) => r.ok ? r.json() : null)
      .then((d) => { setData(d); setFetchedId(previewId); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [previewId, fetchedId]);

  // Clear cached data when panel closes
  useEffect(() => {
    if (!previewId) { setData(null); setFetchedId(null); setClips([]); }
  }, [previewId]);

  // Escape key to close
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") setPreviewId(null); };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [setPreviewId]);

  if (!previewId) return null;

  const dateStr = data?.data
    ? new Date(data.data).toLocaleDateString("ca-ES", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
    : null;

  const pdfUrl = (() => {
    if (!data?.paginesPDF) return null;
    const m = data.paginesPDF.match(/https?:\/\/\S+/);
    return m ? m[0].replace(/[()]/g, "") : null;
  })();

  return (
    <>
      {/* Panel — fixed in the white space to the right of the main content */}
      <div className="fixed top-[52px] right-0 bottom-0 z-40 hidden lg:flex flex-col bg-surface border-l border-border shadow-[-4px_0_20px_rgba(13,27,42,0.06)] animate-slide-in-right lg:w-[360px] xl:w-[420px]">
        {/* Header */}
        <div className="flex items-center justify-between px-18 py-12 border-b border-border flex-shrink-0 bg-background">
          <span className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary">Previsualització</span>
          <div className="flex items-center gap-8">
            {data && (
              <Link
                href={`/intervencio/${data.id}`}
                className="flex items-center gap-5 px-10 py-5 rounded-small bg-brand text-white text-[11px] font-semibold hover:bg-brand-hover transition-colors"
              >
                Veure complet <ArrowRight size={10} />
              </Link>
            )}
            <button
              onClick={() => setPreviewId(null)}
              className="w-[26px] h-[26px] rounded-small border border-border bg-surface flex items-center justify-center text-text-tertiary hover:text-text-primary hover:border-text-tertiary transition-colors"
              title="Tancar (Esc)"
            >
              <X size={12} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto">
          {loading && (
            <div className="flex items-center justify-center py-40">
              <Loader2 size={20} className="text-brand animate-spin" />
            </div>
          )}

          {!loading && !data && (
            <div className="flex items-center justify-center py-40 text-[13px] text-text-tertiary">
              No s&apos;ha pogut carregar
            </div>
          )}

          {!loading && data && (
            <div className="p-18 space-y-20">
              {/* Hero card */}
              <div
                className="rounded-card p-16 border border-border shadow-card"
                style={data.comissio?.color ? { borderLeftWidth: 4, borderLeftColor: data.comissio.color } : {}}
              >
                <div className="flex items-center gap-6 flex-wrap mb-10">
                  {data.comissio && (
                    <Badge label={data.comissio.nom} color={data.comissio.color ?? undefined} size="sm" />
                  )}
                  <Badge label={TIPUS_LABELS[data.tipusIntervencio] || data.tipusIntervencio} size="sm" />
                </div>
                <h2 className="text-[17px] font-bold text-text-primary leading-snug tracking-[-0.2px]">
                  {data.politic}
                </h2>
                {dateStr && (
                  <p className="text-[11px] text-text-tertiary mt-8 capitalize">{dateStr}</p>
                )}
                {data.valoracio && (
                  <div className="flex items-center gap-3 mt-8">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star
                        key={i}
                        size={11}
                        className={i < data.valoracio! ? "text-amber-400 fill-amber-400" : "text-border"}
                      />
                    ))}
                  </div>
                )}
              </div>

              {clips.length > 0 && <VideoIntervencio key={data.id} clips={clips} />}

              {/* Resum */}
              {data.resum && (
                <section>
                  <SectionLabel label="Resum" />
                  <p className="text-[13px] text-text-secondary leading-relaxed">{data.resum}</p>
                </section>
              )}

              {/* Text complet (excerpt) */}
              {data.textComplet && (
                <section>
                  <SectionLabel label="Text del diari de sessions" />
                  <p className="text-[12px] text-text-secondary leading-relaxed line-clamp-8">
                    {data.textComplet}
                  </p>
                  {data.textComplet.length > 400 && (
                    <Link
                      href={`/intervencio/${data.id}`}
                      className="text-[11px] text-brand hover:underline mt-6 inline-block"
                    >
                      Llegir text complet →
                    </Link>
                  )}
                </section>
              )}

              {/* Temes i Tags */}
              {((data.temesPrincipals?.length ?? 0) > 0 || (data.tags?.length ?? 0) > 0) && (
                <section className="space-y-6">
                  {(data.temesPrincipals?.length ?? 0) > 0 && (
                    <>
                      <SectionLabel label="Temes" />
                      <div className="flex gap-4 flex-wrap">
                        {data.temesPrincipals!.map((t) => <Badge key={t} label={t} size="sm" />)}
                      </div>
                    </>
                  )}
                  {(data.tags?.length ?? 0) > 0 && (
                    <div className="flex gap-4 flex-wrap mt-4">
                      {data.tags!.map((t) => (
                        <span key={t} className="px-7 py-[2px] rounded-pill text-[10px] font-medium border border-border text-text-tertiary bg-background">
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Notes privades */}
              {data.notesPrivades && (
                <section>
                  <SectionLabel label="Notes privades" color="bg-amber-400" />
                  <div className="bg-amber-50 border border-amber-100 rounded-card p-14">
                    <p className="text-[12px] text-amber-800/70 italic leading-relaxed">{data.notesPrivades}</p>
                  </div>
                </section>
              )}

              {/* Accions */}
              <div className="flex gap-6 pt-4 border-t border-border flex-wrap">
                {data.linkVideo && (
                  <a
                    href={data.linkVideo}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-5 px-10 py-6 rounded-card border border-border bg-background text-[11px] font-medium text-text-secondary hover:text-brand hover:border-brand transition-all"
                  >
                    <Video size={11} /> Vídeo
                  </a>
                )}
                {pdfUrl && (
                  <a
                    href={pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-5 px-10 py-6 rounded-card border border-border bg-background text-[11px] font-medium text-text-secondary hover:text-brand hover:border-brand transition-all"
                  >
                    <FileText size={11} /> PDF
                  </a>
                )}
                <Link
                  href={`/nova?edit=${data.id}`}
                  className="flex items-center gap-5 px-10 py-6 rounded-card border border-border bg-background text-[11px] font-medium text-text-secondary hover:text-brand hover:border-brand transition-all"
                >
                  <Pencil size={11} /> Editar
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
