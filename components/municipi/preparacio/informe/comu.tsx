"use client";

/**
 * Peces de l'informe reutilitzades per diverses seccions: recomanació de vot,
 * previsió de vots per grup, posicionament del partit, esmenes, intervenció
 * suggerida, textos copiables, encaix amb les prioritats i dades clau.
 */

import { useState } from "react";
import { Check, CircleHelp, Copy, MinusCircle, Scale, Split, ThumbsDown, ThumbsUp, Timer } from "lucide-react";
import { copiaText } from "@/components/municipi/plens/ui";
import {
  ACCIO_RECOMANADA_LABEL,
  CLASSES_COLOR,
  COHERENCIA_LABEL,
  COLOR_ACCIO_RECOMANADA,
  COLOR_COHERENCIA,
  COLOR_GRAVETAT,
  COLOR_ORIGEN_POSICIO,
  COLOR_PREVISIO_VOT,
  COLOR_PRIORITAT,
  COLOR_RECOMANACIO_VOT,
  EIX_PRIORITAT_LABEL,
  GRAVETAT_LABEL,
  ORIGEN_POSICIO_LABEL,
  PREVISIO_VOT_LABEL,
  PRIORITAT_LABEL,
  RECOMANACIO_VOT_LABEL,
  TIPUS_ESMENA_LABEL,
  type AccioRecomanada,
  type DadaClau,
  type Esmena,
  type IntervencioSuggerida,
  type Posicionament,
  type PrevisioVotGrup,
  type Prioritat,
  type RecomanacioVot,
  type RefFont,
} from "@/lib/municipi-preparacio";
import { BarraConfianca, Bloc, Fonts, GrupMarca, Vinyetes, Xip, percent, useRefs } from "../ui";

// ─── Xips ────────────────────────────────────────────────────────────────────

const ICONA_VOT: Record<RecomanacioVot, typeof ThumbsUp> = {
  A_FAVOR: ThumbsUp,
  EN_CONTRA: ThumbsDown,
  ABSTENCIO: MinusCircle,
  VOT_SEPARAT: Split,
  LLIBERTAT: Scale,
  PENDENT: CircleHelp,
};

/** Recomanació de vot: gran (targetes) o petita (llistes) */
export function VotXip({ vot, mida = "md" }: { vot: RecomanacioVot; mida?: "sm" | "md" | "lg" }) {
  const c = CLASSES_COLOR[COLOR_RECOMANACIO_VOT[vot]];
  const Icon = ICONA_VOT[vot];
  if (mida === "lg") {
    return (
      <span className={`inline-flex items-center gap-8 rounded-card border-2 px-14 py-8 ${c.bg} ${c.text} ${c.border}`}>
        <Icon size={18} aria-hidden />
        <span className="flex flex-col leading-tight">
          <span className="text-[9px] font-bold uppercase tracking-[1.5px] opacity-80">Recomanació</span>
          <span className="text-[16px] font-bold">{RECOMANACIO_VOT_LABEL[vot]}</span>
        </span>
      </span>
    );
  }
  return (
    <Xip color={COLOR_RECOMANACIO_VOT[vot]} size={mida === "sm" ? "xs" : "sm"} icon={<Icon size={mida === "sm" ? 10 : 12} aria-hidden />}>
      {RECOMANACIO_VOT_LABEL[vot]}
    </Xip>
  );
}

export function PrioritatXip({ prioritat }: { prioritat: Prioritat | undefined }) {
  if (!prioritat) return null;
  return (
    <Xip color={COLOR_PRIORITAT[prioritat]} size="xs">
      Prioritat {PRIORITAT_LABEL[prioritat].toLowerCase()}
    </Xip>
  );
}

export function GravetatXip({ gravetat }: { gravetat: number }) {
  return (
    <Xip color={COLOR_GRAVETAT[gravetat] ?? "slate"} size="xs">
      Gravetat {(GRAVETAT_LABEL[gravetat] ?? "—").toLowerCase()}
    </Xip>
  );
}

export function AccioXip({ accio }: { accio: AccioRecomanada | undefined }) {
  if (!accio) return null;
  return (
    <Xip color={COLOR_ACCIO_RECOMANADA[accio]} size="xs">
      {ACCIO_RECOMANADA_LABEL[accio]}
    </Xip>
  );
}

export function PuntRef({ numero }: { numero: string | undefined }) {
  if (!numero) return null;
  return (
    <a
      href={`#punt-${encodeURIComponent(numero)}`}
      className="inline-flex items-center min-h-[20px] px-6 rounded-pill border border-border bg-background text-[10px] font-bold text-text-secondary hover:text-brand hover:border-brand/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
    >
      Punt {numero}
    </a>
  );
}

/** Color de la vora esquerra segons la gravetat (1-3) */
export const ACCENT_GRAVETAT: Record<number, string> = { 3: "#e11d48", 2: "#f59e0b", 1: "#94a3b8" };

// ─── Copiar ──────────────────────────────────────────────────────────────────

export function BotoCopiar({ text, label = "Copia", compacte = false, className = "" }: { text: string; label?: string; compacte?: boolean; className?: string }) {
  const [fet, setFet] = useState(false);
  return (
    <button
      type="button"
      aria-label={fet ? "Copiat" : label}
      title={fet ? "Copiat" : label}
      onClick={async () => {
        if (await copiaText(text)) {
          setFet(true);
          window.setTimeout(() => setFet(false), 1600);
        }
      }}
      className={`inline-flex items-center justify-center gap-4 shrink-0 rounded-small text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 print:hidden ${
        compacte ? "w-[32px] h-[32px]" : "h-[28px] px-8"
      } ${fet ? "text-emerald-700 bg-emerald-50" : "text-text-secondary hover:text-text-primary hover:bg-background border border-border bg-surface"} ${className}`}
    >
      {fet ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
      {!compacte && <span>{fet ? "Copiat" : label}</span>}
    </button>
  );
}

/** Text llest per fer servir (pregunta, prec, esmena...) amb botó de copiar */
export function TextCopiable({ text, titol, label = "Copia el text", className = "", preformatat = false }: { text: string; titol?: string; label?: string; className?: string; preformatat?: boolean }) {
  return (
    <div className={`rounded-small border border-brand/15 bg-brand-light/50 ${className}`}>
      <div className="flex items-start gap-8 px-10 pt-8">
        {titol && <p className="flex-1 text-[10px] font-bold uppercase tracking-[1.5px] text-brand pt-6">{titol}</p>}
        <BotoCopiar text={text} label={label} className={titol ? "" : "ml-auto"} />
      </div>
      <p className={`px-10 pb-10 pt-4 text-[13px] text-text-primary leading-relaxed ${preformatat ? "whitespace-pre-wrap" : ""}`}>{text}</p>
    </div>
  );
}

// ─── Posicionament, vots i esmenes ───────────────────────────────────────────

export function PosicionamentPartit({ p }: { p: Posicionament }) {
  return (
    <div className={`rounded-small border px-12 py-10 ${p.origen === "CORPUS" ? "border-emerald-200 bg-emerald-50/40" : "border-amber-200 bg-amber-50/40"}`}>
      <div className="flex flex-wrap items-center gap-6 mb-6">
        <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary mr-auto">Posicionament del partit</p>
        <Xip color={COLOR_ORIGEN_POSICIO[p.origen]} size="xs" title={p.origen === "INFERIDA" ? "Sense fonts del partit: la IA l'ha deduït" : "Fonamentada en intervencions o Base de Coneixement"}>
          {ORIGEN_POSICIO_LABEL[p.origen]}
        </Xip>
        {p.coherencia && (
          <Xip color={COLOR_COHERENCIA[p.coherencia]} size="xs">
            {COHERENCIA_LABEL[p.coherencia]}
          </Xip>
        )}
        <BarraConfianca valor={p.confianca} compacte />
      </div>
      <p className="text-[13px] text-text-primary leading-relaxed">{p.resum}</p>
      {p.precedents.length > 0 && (
        <div className="mt-8">
          <p className="text-[11px] font-semibold text-text-secondary mb-3">Precedents</p>
          <Vinyetes items={p.precedents} className="!text-[12px]" />
        </div>
      )}
      <Fonts fonts={p.fonts} className="mt-8" />
    </div>
  );
}

/** Previsió del vot dels altres grups, amb el color de cada grup */
export function PrevisioVots({ items, resultat }: { items: PrevisioVotGrup[]; resultat?: string }) {
  const refs = useRefs();
  if (!items.length && !resultat) return null;
  return (
    <Bloc titol="Previsió de vots">
      {items.length > 0 && (
        <ul className="grid gap-6 grid-cols-1 sm:grid-cols-2">
          {items.map((v, i) => {
            const grup = v.grupId ? refs.grups.get(v.grupId) ?? null : null;
            const c = CLASSES_COLOR[COLOR_PREVISIO_VOT[v.vot]];
            return (
              <li
                key={`${v.grupId ?? v.nom}-${i}`}
                className="rounded-small border border-border bg-surface px-10 py-6 border-l-[4px]"
                style={{ borderLeftColor: grup?.color ?? "#cbd5e1" }}
              >
                <div className="flex items-center gap-6">
                  <GrupMarca grup={grup} nom={v.nom} className="flex-1" />
                  <span className={`inline-flex items-center gap-4 text-[11px] font-bold ${c.text}`}>
                    <span className={`w-[7px] h-[7px] rounded-full ${c.dot}`} aria-hidden />
                    {PREVISIO_VOT_LABEL[v.vot]}
                  </span>
                  {v.probabilitat != null && <span className="text-[10px] text-text-tertiary tabular-nums">{percent(v.probabilitat)}</span>}
                </div>
                {v.basatEn && <p className="text-[11px] text-text-secondary leading-snug mt-3">{v.basatEn}</p>}
                <Fonts fonts={v.fonts} className="mt-4" />
              </li>
            );
          })}
        </ul>
      )}
      {resultat && (
        <p className="mt-6 text-[12px] text-text-secondary">
          <span className="font-semibold text-text-primary">Resultat previst:</span> {resultat}
        </p>
      )}
    </Bloc>
  );
}

export function VotSeparat({ parts }: { parts: { part: string; vot: RecomanacioVot }[] }) {
  if (!parts.length) return null;
  return (
    <Bloc titol="Vot per parts">
      <ul className="space-y-4">
        {parts.map((x, i) => (
          <li key={i} className="flex items-start gap-8 text-[12px]">
            <VotXip vot={x.vot} mida="sm" />
            <span className="text-text-primary leading-snug">{x.part}</span>
          </li>
        ))}
      </ul>
    </Bloc>
  );
}

export function Esmenes({ items }: { items: Esmena[] }) {
  if (!items.length) return null;
  return (
    <Bloc titol={`Esmenes proposades (${items.length})`}>
      <ol className="space-y-8">
        {items.map((e, i) => (
          <li key={i} className="rounded-small border border-border p-10">
            <div className="flex flex-wrap items-center gap-6 mb-6">
              <span className="text-[12px] font-bold text-text-primary">Esmena {i + 1}</span>
              <Xip color="emerald" size="xs">
                {TIPUS_ESMENA_LABEL[e.tipus]}
              </Xip>
              {e.aQuin && <span className="text-[11px] text-text-secondary">a {e.aQuin}</span>}
              {e.probabilitatAcceptacio != null && (
                <span className="ml-auto">
                  <BarraConfianca valor={e.probabilitatAcceptacio} label="Acceptació" />
                </span>
              )}
            </div>
            <TextCopiable text={e.text} label="Copia l'esmena" />
            {e.justificacio && <p className="text-[12px] text-text-secondary leading-relaxed mt-6">{e.justificacio}</p>}
            {e.siEsRebutja && (
              <p className="text-[12px] text-text-secondary mt-4">
                <span className="font-semibold text-text-primary">Si es rebutja:</span> {e.siEsRebutja}
              </p>
            )}
          </li>
        ))}
      </ol>
    </Bloc>
  );
}

function textIntervencio(i: IntervencioSuggerida): string {
  return [
    i.obertura,
    i.arguments.length ? i.arguments.map((a) => `- ${a}`).join("\n") : null,
    i.dades.length ? `Dades:\n${i.dades.map((d) => `- ${d}`).join("\n")}` : null,
    i.tancament,
    i.replica ? `Rèplica: ${i.replica}` : null,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function Intervencio({ i }: { i: IntervencioSuggerida }) {
  const durada = i.duradaSegons ? `${Math.floor(i.duradaSegons / 60)}:${String(i.duradaSegons % 60).padStart(2, "0")} min` : null;
  return (
    <div className="rounded-small border border-border bg-surface">
      <div className="flex flex-wrap items-center gap-8 px-10 py-6 border-b border-border">
        <p className="flex-1 text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary">Guió de la intervenció</p>
        {durada && (
          <span className="inline-flex items-center gap-3 text-[11px] text-text-secondary">
            <Timer size={11} aria-hidden /> {durada}
          </span>
        )}
        {i.to && <span className="text-[11px] text-text-secondary">To: {i.to}</span>}
        <BotoCopiar text={textIntervencio(i)} label="Copia el guió" />
      </div>
      <div className="px-10 py-8 space-y-6 text-[13px] leading-relaxed text-text-primary">
        {i.obertura && <p className="font-semibold">«{i.obertura}»</p>}
        <Vinyetes items={i.arguments} marcador="→" />
        {i.dades.length > 0 && (
          <div>
            <p className="text-[11px] font-semibold text-text-secondary">Dades a esmentar</p>
            <Vinyetes items={i.dades} className="!text-[12px]" />
          </div>
        )}
        {i.tancament && <p className="font-semibold">«{i.tancament}»</p>}
        {i.replica && (
          <p className="text-[12px] text-text-secondary">
            <span className="font-semibold text-text-primary">Rèplica:</span> {i.replica}
          </p>
        )}
        <Fonts fonts={i.fonts} />
      </div>
    </div>
  );
}

export function Encaix({ e }: { e: { eixos: (keyof typeof EIX_PRIORITAT_LABEL)[]; explicacio?: string; fonts: RefFont[] } | undefined }) {
  if (!e || (!e.eixos.length && !e.explicacio)) return null;
  return (
    <Bloc titol="Encaix amb les prioritats del partit">
      {e.eixos.length > 0 && (
        <div className="flex flex-wrap gap-4 mb-4">
          {e.eixos.map((x) => (
            <Xip key={x} color="indigo" size="xs">
              {EIX_PRIORITAT_LABEL[x]}
            </Xip>
          ))}
        </div>
      )}
      {e.explicacio && <p className="text-[12px] text-text-secondary leading-relaxed">{e.explicacio}</p>}
      <Fonts fonts={e.fonts} className="mt-4" />
    </Bloc>
  );
}

export function DadesClau({ items, titol = "Dades clau" }: { items: DadaClau[]; titol?: string }) {
  if (!items.length) return null;
  return (
    <Bloc titol={titol}>
      <dl className="grid gap-6 grid-cols-1 sm:grid-cols-2">
        {items.map((d, i) => (
          <div key={i} className="rounded-small border border-border bg-background/60 px-10 py-8 min-w-0">
            <dt className="text-[11px] text-text-secondary">{d.etiqueta}</dt>
            <dd className="text-[16px] font-bold text-text-primary tabular-nums leading-tight mt-1 break-words">{d.valor}</dd>
            {d.context && <dd className="text-[11px] text-text-secondary mt-2 leading-snug">{d.context}</dd>}
            <dd>
              <Fonts fonts={d.fonts} className="mt-4" />
            </dd>
          </div>
        ))}
      </dl>
    </Bloc>
  );
}

/** Dues columnes «a favor / en contra» */
export function ArgumentsDosBandes({ aFavor, enContra }: { aFavor: string[]; enContra: string[] }) {
  if (!aFavor.length && !enContra.length) return null;
  return (
    <div className="grid gap-10 sm:grid-cols-2">
      {aFavor.length > 0 && (
        <div className="rounded-small border border-emerald-200 bg-emerald-50/40 px-10 py-8">
          <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-emerald-800 mb-4">Arguments a favor</p>
          <Vinyetes items={aFavor} className="!text-[12px]" marcador="+" />
        </div>
      )}
      {enContra.length > 0 && (
        <div className="rounded-small border border-rose-200 bg-rose-50/40 px-10 py-8">
          <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-rose-800 mb-4">Arguments en contra</p>
          <Vinyetes items={enContra} className="!text-[12px]" marcador="−" />
        </div>
      )}
    </div>
  );
}

/** Targeta d'element de llista de l'informe */
export function Targeta({ children, id, className = "", accent }: { children: React.ReactNode; id?: string; className?: string; accent?: string }) {
  return (
    <article
      id={id}
      className={`scroll-mt-[120px] rounded-small border border-border bg-surface p-12 sm:p-14 min-w-0 ${accent ? "border-l-[4px]" : ""} ${className}`}
      style={accent ? { borderLeftColor: accent } : undefined}
    >
      {children}
    </article>
  );
}

/** Copia una llista sencera (preguntes, precs...) */
export function textLlista(items: string[]): string {
  return items.map((t, i) => `${i + 1}. ${t}`).join("\n\n");
}
