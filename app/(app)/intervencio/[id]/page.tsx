import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { ExternalLink, Star, FileText, Pencil, Video } from "lucide-react";
import Link from "next/link";
import { BackButton } from "@/components/ui/BackButton";
import { CollapsibleText } from "@/components/ui/CollapsibleText";
import { RelatedFilesCard } from "@/components/drive/RelatedFilesCard";
import { VideoIntervencio } from "@/components/intervencions/VideoIntervencio";
import { fragmentVideoIntervencio, type IntervencioPerVideo } from "@/lib/intervencio-video";
import { logger } from "@/lib/logger";
import { Suspense } from "react";
import type { Session } from "next-auth";

const tipusLabels: Record<string, string> = {
  PREGUNTA_GOVERN: "Pregunta al Govern",
  RESPOSTA_GOVERN: "Resposta del Govern",
  DEFENSA_PROPOSICIO: "Defensa de proposició",
  POSICIONAMENT: "Posicionament",
  COMPAREIXENCA_EXPOSICIO: "Compareixença",
  SESSIO_INFORMATIVA: "Sessió informativa",
  PROPOSTA_RESOLUCIO: "Proposta de resolució",
  DEBAT_GENERAL: "Debat general",
};

function formatDate(date: Date) {
  return date.toLocaleDateString("ca-ES", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
}

function PaginesPDFLink({ value }: { value: string }) {
  const urlMatch = value.match(/https?:\/\/\S+/);
  const pagesMatch = value.match(/\(([^)]+)\)/);
  const pagesLabel = pagesMatch ? pagesMatch[1] : null;
  const url = urlMatch ? urlMatch[0].replace(/[()]/g, "") : null;

  if (url) {
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-4 text-[12px] text-text-tertiary hover:text-text-primary transition-colors"
      >
        <ExternalLink size={11} />
        {pagesLabel ?? "Veure PDF"}
      </a>
    );
  }
  return <p className="text-[12px] text-text-tertiary">{value}</p>;
}

/** Es carrega en paral·lel amb la resta de la fitxa (Suspense): no la retarda. */
async function SeccioVideo({ intervencio, session }: { intervencio: IntervencioPerVideo; session: Session }) {
  const fragment = await fragmentVideoIntervencio(intervencio, session).catch((err) => {
    logger.warn({ err, intervencioId: intervencio.id }, "[intervencio] Fragment de vídeo no disponible");
    return { clips: [] };
  });
  if (!fragment.clips.length) return null;
  return <VideoIntervencio clips={fragment.clips} />;
}

export default async function IntervencioDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const session = await auth(); // layout already guards, but ensures session context

  const intervencio = await prisma.intervencio.findUnique({
    where: { id: params.id },
    include: {
      comissio: true,
      autor: { select: { id: true, name: true } },
    },
  });

  if (!intervencio) notFound();

  const i = intervencio;

  return (
    <div className="space-y-24 max-w-2xl">
      <BackButton />

      {/* Hero capçalera */}
      <div className="bg-surface border border-border rounded-card p-20 shadow-card"
        style={i.comissio?.color ? { borderLeftWidth: 4, borderLeftColor: i.comissio.color } : {}}>
        <div className="flex items-center gap-8 flex-wrap mb-12">
          {i.comissio && <Badge label={i.comissio.nom} color={i.comissio.color} />}
          <Badge label={tipusLabels[i.tipusIntervencio] || i.tipusIntervencio} />
          <span className="text-[12px] text-text-tertiary ml-auto capitalize">{formatDate(i.data)}</span>
        </div>
        <h1 className="text-[22px] font-bold leading-tight tracking-[-0.3px] text-text-primary">{i.politic}</h1>

        <div className="flex items-center gap-16 mt-12 flex-wrap">
          {/* Valoració */}
          {i.valoracio && (
            <div className="flex items-center gap-3">
              {Array.from({ length: 5 }).map((_, idx) => (
                <Star key={idx} size={13}
                  className={idx < i.valoracio! ? "text-amber-400 fill-amber-400" : "text-border"} />
              ))}
            </div>
          )}
          {/* PDF */}
          {i.paginesPDF && (
            <div className="flex items-center gap-4">
              <FileText size={12} className="text-text-tertiary" />
              <PaginesPDFLink value={i.paginesPDF} />
            </div>
          )}
        </div>
      </div>

      {session?.user && (
        <Suspense fallback={<div className="aspect-video w-full rounded-card bg-surface border border-border animate-pulse" aria-hidden />}>
          <SeccioVideo intervencio={i} session={session} />
        </Suspense>
      )}

      {/* Resum */}
      {i.resum && (
        <section>
          <div className="flex items-center gap-8 mb-10">
            <span className="w-[3px] h-[14px] rounded-full bg-brand" />
            <p className="text-section-label uppercase text-text-tertiary">RESUM</p>
          </div>
          <p className="text-[14px] leading-relaxed text-text-secondary">{i.resum}</p>
        </section>
      )}

      {/* Text complet */}
      {i.textComplet && (
        <CollapsibleText label="TEXT DEL DIARI DE SESSIONS" text={i.textComplet} />
      )}

      {/* Temes i Tags */}
      {(i.temesPrincipals?.length > 0 || i.tags?.length > 0) && (
        <section className="space-y-8">
          {i.temesPrincipals?.length > 0 && (
            <div className="flex gap-6 flex-wrap">
              {i.temesPrincipals.map((t: string) => <Badge key={t} label={t} />)}
            </div>
          )}
          {i.tags?.length > 0 && (
            <div className="flex gap-6 flex-wrap">
              {i.tags.map((tag: string) => <Badge key={tag} label={`#${tag}`} />)}
            </div>
          )}
        </section>
      )}

      {/* Notes privades */}
      {i.notesPrivades && (
        <section>
          <div className="flex items-center gap-8 mb-10">
            <span className="w-[3px] h-[14px] rounded-full bg-amber-400" />
            <p className="text-section-label uppercase text-text-tertiary">NOTES PRIVADES</p>
          </div>
          <div className="bg-amber-50 border border-amber-100 rounded-card p-16 shadow-card">
            <p className="text-[13px] text-amber-900/70 italic leading-relaxed">{i.notesPrivades}</p>
          </div>
        </section>
      )}

      {/* Arxius del Drive vinculats */}
      <RelatedFilesCard entitatTipus="INTERVENCIO" entitatId={i.id} />

      {/* Accions */}
      <div className="flex gap-8 pt-4 border-t border-border">
        {i.linkVideo && (
          <a href={i.linkVideo} target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center gap-6 px-16 py-8 rounded-card border border-border bg-surface shadow-card text-[13px] font-medium text-text-secondary hover:text-brand hover:border-brand transition-all">
            <Video size={14} /> Veure vídeo
          </a>
        )}
        <Link href={`/nova?edit=${i.id}`}
          className="inline-flex items-center gap-6 px-16 py-8 rounded-card border border-border bg-surface shadow-card text-[13px] font-medium text-text-secondary hover:text-brand hover:border-brand transition-all">
          <Pencil size={14} /> Editar
        </Link>
      </div>
    </div>
  );
}
