import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { ExternalLink, Star } from "lucide-react";
import Link from "next/link";
import { BackButton } from "@/components/ui/BackButton";
import { CollapsibleText } from "@/components/ui/CollapsibleText";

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

export default async function IntervencioDetailPage({
  params,
}: {
  params: { id: string };
}) {
  await auth(); // layout already guards, but ensures session context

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
    <div className="space-y-24">
      <BackButton />

      {/* Capçalera */}
      <div className="flex items-center gap-8 flex-wrap">
        {i.comissio && <Badge label={i.comissio.nom} color={i.comissio.color} />}
        <Badge label={tipusLabels[i.tipusIntervencio] || i.tipusIntervencio} />
        <span className="text-[12px] text-text-tertiary">{formatDate(i.data)}</span>
      </div>

      {/* Polític */}
      <div>
        <h1 className="text-[22px] font-bold leading-tight tracking-[-0.3px]">{i.politic}</h1>
        {i.paginesPDF && <div className="mt-4"><PaginesPDFLink value={i.paginesPDF} /></div>}
      </div>

      {/* Valoració */}
      {i.valoracio && (
        <div className="flex items-center gap-4">
          {Array.from({ length: 5 }).map((_, idx) => (
            <Star key={idx} size={14}
              className={idx < i.valoracio! ? "text-text-primary fill-text-primary" : "text-border"} />
          ))}
        </div>
      )}

      {/* Text complet */}
      {i.textComplet && (
        <CollapsibleText label="TEXT DEL DIARI DE SESSIONS" text={i.textComplet} />
      )}

      {/* Resum */}
      {i.resum && (
        <section>
          <p className="text-section-label uppercase text-text-tertiary mb-8">RESUM</p>
          <p className="text-[14px] leading-relaxed">{i.resum}</p>
        </section>
      )}

      {/* Temes principals */}
      {i.temesPrincipals?.length > 0 && (
        <div className="flex gap-8 flex-wrap">
          {i.temesPrincipals.map((t: string) => (
            <Badge key={t} label={t} />
          ))}
        </div>
      )}

      {/* Tags */}
      {i.tags?.length > 0 && (
        <div className="flex gap-8 flex-wrap">
          {i.tags.map((tag: string) => (
            <Badge key={tag} label={tag} />
          ))}
        </div>
      )}

      {/* Notes privades */}
      {i.notesPrivades && (
        <section>
          <p className="text-section-label uppercase text-text-tertiary mb-8">NOTES PRIVADES</p>
          <Card>
            <p className="text-[13px] text-text-secondary italic">{i.notesPrivades}</p>
          </Card>
        </section>
      )}

      {/* Accions */}
      <div className="flex gap-8">
        {i.linkVideo && (
          <a href={i.linkVideo} target="_blank" rel="noopener noreferrer">
            <button className="inline-flex items-center gap-6 px-16 py-8 rounded-card border border-border text-[13px] font-medium text-text-secondary hover:text-text-primary hover:border-text-tertiary transition-colors">
              <ExternalLink size={14} /> Veure vídeo
            </button>
          </a>
        )}
        <Link href={`/nova?edit=${i.id}`}>
          <button className="inline-flex items-center gap-6 px-16 py-8 rounded-card border border-border text-[13px] font-medium text-text-secondary hover:text-text-primary hover:border-text-tertiary transition-colors">
            Editar
          </button>
        </Link>
      </div>
    </div>
  );
}
