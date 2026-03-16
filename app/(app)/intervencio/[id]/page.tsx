"use client";

import { useIntervencio } from "@/lib/hooks";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { ArrowLeft, ExternalLink, Edit, Star, ChevronDown, ChevronUp } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

const tipusLabels: Record<string, string> = {
  PREGUNTA_PRESIDENT: "Pregunta al President",
  RESPOSTA_PRESIDENT: "Resposta del President",
  PREGUNTA_GOVERN: "Pregunta al Govern",
  RESPOSTA_GOVERN: "Resposta del Govern",
  DEFENSA_PROPOSICIO: "Defensa de proposició",
  DEFENSA_CRITICA: "Defensa crítica",
  POSICIONAMENT: "Posicionament",
  COMPAREIXENCA_EXPOSICIO: "Compareixença",
  DIPUTAT_PREGUNTA: "Diputat/da pregunta",
  COMPAREIXENT_RESPOSTA: "Compareixent respon",
  SESSIO_INFORMATIVA: "Sessió informativa",
  PROPOSTA_RESOLUCIO: "Proposta de resolució",
  SOL_LICITUD: "Sol·licitud",
  DEBAT_GENERAL: "Debat general",
};

const votacioLabels: Record<string, string> = {
  APROVAT: "Aprovat",
  REBUTJAT: "Rebutjat",
  ABSTENCIO: "Abstenció",
  SENSE_VOTACIO: "Sense votació",
  NO_HI_EREM: "No hi érem",
};

const tonalidatLabels: Record<string, string> = {
  CRITICA: "Crítica",
  PROPOSITIVA: "Propositiva",
  INFORMATIVA: "Informativa",
  NEUTRAL: "Neutral",
};

function formatDate(date: string) {
  return new Date(date).toLocaleDateString("ca-ES", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
}

function CollapsibleText({ label, text }: { label: string; text: string }) {
  const [expanded, setExpanded] = useState(false);
  const isLong = text.length > 300;
  return (
    <section>
      <p className="text-section-label uppercase text-text-tertiary mb-8">{label}</p>
      <div className="relative">
        <p className={`text-[14px] leading-relaxed whitespace-pre-wrap ${isLong && !expanded ? "line-clamp-6" : ""}`}>
          {text}
        </p>
        {isLong && (
          <button onClick={() => setExpanded(!expanded)}
            className="flex items-center gap-4 text-[13px] text-text-secondary hover:text-text-primary mt-8 transition-colors">
            {expanded ? <><ChevronUp size={14} /> Llegir menys</> : <><ChevronDown size={14} /> Llegir més</>}
          </button>
        )}
      </div>
    </section>
  );
}

export default function IntervencioDetailPage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const { data: i, isLoading, error } = useIntervencio(params.id);

  if (isLoading) return <div className="space-y-16"><CardSkeleton /><CardSkeleton /></div>;

  if (error || !i) {
    return (
      <div className="text-center py-48">
        <p className="text-text-secondary">Intervenció no trobada</p>
        <Button variant="ghost" onClick={() => router.back()} className="mt-16">Tornar</Button>
      </div>
    );
  }

  const isGovern = i.tipusIntervencio === "PREGUNTA_GOVERN" || i.tipusIntervencio === "RESPOSTA_GOVERN";
  const isComp = i.tipusIntervencio === "COMPAREIXENCA_EXPOSICIO" || i.tipusIntervencio === "DIPUTAT_PREGUNTA" || i.tipusIntervencio === "COMPAREIXENT_RESPOSTA";

  return (
    <div className="space-y-24">
      <button onClick={() => router.back()}
        className="flex items-center gap-4 text-text-secondary text-[14px] hover:text-text-primary transition-colors">
        <ArrowLeft size={16} /> Tornar
      </button>

      {/* Capçalera */}
      <div className="flex items-center gap-8 flex-wrap">
        {i.comissio && <Badge label={i.comissio.nom} color={i.comissio.color} />}
        <Badge label={tipusLabels[i.tipusIntervencio] || i.tipusIntervencio} />
        {i.tonalitat && <Badge label={tonalidatLabels[i.tonalitat] || i.tonalitat} />}
        <span className="text-[12px] text-text-tertiary">{formatDate(String(i.data))}</span>
      </div>

      {/* Polític */}
      <div>
        <h1 className="text-[22px] font-bold leading-tight tracking-[-0.3px]">{i.politic}</h1>
        {i.grup && <p className="text-[14px] text-text-secondary mt-4">{i.grup}</p>}
        {i.tramit && <p className="text-[12px] text-text-tertiary mt-2">Tràmit: {i.tramit}</p>}
        {i.paginesPDF && <p className="text-[12px] text-text-tertiary">Pàg. {i.paginesPDF}</p>}
      </div>

      {/* Conseller que respon (preguntes govern) */}
      {isGovern && i.conseilerRespon && (
        <p className="text-[14px] text-text-secondary">
          Respon: <span className="text-text-primary font-medium">{i.conseilerRespon}</span>
        </p>
      )}

      {/* Compareixent */}
      {isComp && i.compareixent && (
        <p className="text-[14px] text-text-secondary">
          Compareix: <span className="text-text-primary font-medium">{i.compareixent}</span>
          {i.entitat && <span className="text-text-tertiary"> ({i.entitat})</span>}
        </p>
      )}

      {/* Votació + Valoració */}
      {(i.votacio || i.valoracio) && (
        <div className="flex items-center gap-16">
          {i.votacio && <Badge label={votacioLabels[i.votacio] || i.votacio} />}
          {i.valoracio && (
            <div className="flex items-center gap-4">
              {Array.from({ length: 5 }).map((_, idx) => (
                <Star key={idx} size={14}
                  className={idx < (i.valoracio ?? 0) ? "text-text-primary fill-text-primary" : "text-border"} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Textos principals */}
      {isGovern ? (
        <>
          {i.textPregunta && <CollapsibleText label="TEXT DE LA PREGUNTA" text={i.textPregunta} />}
          {i.textResposta && <CollapsibleText label="TEXT DE LA RESPOSTA" text={i.textResposta} />}
        </>
      ) : isComp ? (
        <>
          {i.textExposicio && <CollapsibleText label="EXPOSICIÓ" text={i.textExposicio} />}
          {i.textComplet && <CollapsibleText label="INTERVENCIÓ" text={i.textComplet} />}
          {i.textRespostaCompareixent && <CollapsibleText label="RESPOSTA DEL COMPAREIXENT" text={i.textRespostaCompareixent} />}
        </>
      ) : (
        i.textComplet && <CollapsibleText label="TEXT COMPLET" text={i.textComplet} />
      )}

      {/* Resum (generat o manual) */}
      {i.resum && (
        <section>
          <p className="text-section-label uppercase text-text-tertiary mb-8">RESUM</p>
          <p className="text-[14px] leading-relaxed">{i.resum}</p>
        </section>
      )}
      {i.textResum && !i.resum && (
        <section>
          <p className="text-section-label uppercase text-text-tertiary mb-8">RESUM</p>
          <p className="text-[14px] leading-relaxed">{i.textResum}</p>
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
            <Button variant="secondary" size="sm"><ExternalLink size={14} /> Veure vídeo</Button>
          </a>
        )}
        <Link href={`/nova?edit=${i.id}`}>
          <Button variant="secondary" size="sm"><Edit size={14} /> Editar</Button>
        </Link>
      </div>
    </div>
  );
}
