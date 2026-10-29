"use client";

/**
 * «Qui parla» de la reunió: el mateix panell que al ple (capçalera plegable de
 * 44 px, barra emerald «3 de 4 parlants identificats», una fila per veu), amb:
 *  - mostres de 8 s (▶ Escolta / ■ Atura amb anell de progrés) i «Una altra mostra»
 *  - el selector de participant (regidors, equip, externs) en lloc del de regidor
 *  - la pista dels participants previstos que encara no tenen veu
 */

import { useMemo, useState } from "react";
import { ChevronDown, Play, RefreshCw, Square, UserCheck } from "lucide-react";
import { IconButton } from "@/components/municipi/tauler/ui";
import { BarraProgres } from "@/components/municipi/plens/ui";
import type { GrupsIndex } from "@/components/municipi/plens/useGrups";
import { formatTemps, nomParlant } from "@/lib/municipi-plens";
import type { ParticipantInput, ParticipantReunio, veusDetectades } from "@/lib/municipi-reunions";
import { AvatarParticipant, subtitolParticipant } from "./AvatarParticipant";
import { ParticipantPickerButton, type ValorParticipant } from "./ParticipantPicker";

export type VeuDetectada = ReturnType<typeof veusDetectades>[number];

/** Estat i ordres de les mostres de veu (el reproductor del visor o un àudio ocult). */
export interface ControlMostres {
  clip: { inici: number; fi: number } | null;
  temps: number;
  play: (inici: number, fi: number) => void;
  stop: () => void;
  disponible: boolean;
}

const DURADA_MOSTRA = 8;
const MAX_PARLANTS_PLEGAT = 6;

/** Participants previstos (i no absents) que encara no tenen cap veu assignada. */
export function participantsSenseVeu(participants: ParticipantReunio[], parlantsParticipants: Record<string, string>): ParticipantReunio[] {
  const ambVeu = new Set(Object.values(parlantsParticipants));
  return participants.filter((p) => p.previst && p.assistencia !== "ABSENT" && !ambVeu.has(p.id));
}

export function IdentificacioPanel({
  veus,
  parlantsParticipants,
  participants,
  index,
  dataRef = null,
  mostres,
  onAssigna,
  onCrea,
  desant = false,
}: {
  veus: VeuDetectada[];
  parlantsParticipants: Record<string, string>;
  participants: ParticipantReunio[];
  index: GrupsIndex;
  dataRef?: Date | null;
  mostres: ControlMostres;
  onAssigna: (speaker: string, v: ValorParticipant) => void;
  onCrea?: (input: ParticipantInput) => Promise<ParticipantReunio>;
  desant?: boolean;
}) {
  const perId = useMemo(() => new Map(participants.map((p) => [p.id, p])), [participants]);
  const identificats = veus.filter((v) => perId.has(parlantsParticipants[v.speaker] ?? "")).length;
  const [obert, setObert] = useState(() => identificats < veus.length);
  const [tots, setTots] = useState(false);
  const pct = veus.length ? (identificats / veus.length) * 100 : 0;
  const llista = tots ? veus : veus.slice(0, MAX_PARLANTS_PLEGAT);
  const senseVeu = participantsSenseVeu(participants, parlantsParticipants);

  return (
    <section aria-labelledby="reunio-identificacio-titol" className="bg-surface border border-border rounded-card shadow-card">
      <button
        type="button"
        onClick={() => setObert((o) => !o)}
        aria-expanded={obert}
        aria-controls="reunio-identificacio-cos"
        className="w-full flex items-center gap-8 px-14 py-10 text-left min-h-[44px] rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
      >
        <UserCheck size={14} className="text-text-tertiary" aria-hidden />
        <h3 id="reunio-identificacio-titol" className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary flex-1">
          Qui parla
        </h3>
        <span className={`text-[11px] font-semibold tabular-nums ${identificats === veus.length ? "text-emerald-700" : "text-text-secondary"}`}>
          {identificats}/{veus.length}
        </span>
        <ChevronDown size={14} className={`text-text-tertiary transition-transform motion-reduce:transition-none ${obert ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {obert && (
        <div id="reunio-identificacio-cos" className="px-14 pb-12 space-y-12">
          <div className="space-y-5">
            <p className="text-[12px] text-text-secondary" aria-live="polite">
              <strong className="font-semibold text-text-primary tabular-nums">
                {identificats} de {veus.length}
              </strong>{" "}
              {veus.length === 1 ? "parlant identificat" : "parlants identificats"}
            </p>
            <BarraProgres value={pct} label="Parlants identificats" barCls="bg-emerald-500" height={6} />
          </div>
          <p className="text-[11px] text-text-tertiary leading-relaxed">
            Escolta una mostra de cada veu i tria qui és: un regidor, algú de l&apos;equip o una persona externa. Si algun torn està mal atribuït, corregeix-lo amb «Selecciona».
          </p>
          <ul className="space-y-8">
            {llista.map((v) => (
              <ParlantFila
                key={v.speaker}
                veu={v}
                participant={perId.get(parlantsParticipants[v.speaker] ?? "") ?? null}
                participants={participants}
                index={index}
                dataRef={dataRef}
                mostres={mostres}
                onAssigna={onAssigna}
                onCrea={onCrea}
                desant={desant}
              />
            ))}
          </ul>
          {veus.length > MAX_PARLANTS_PLEGAT && (
            <button
              type="button"
              onClick={() => setTots((t) => !t)}
              className="w-full h-[32px] rounded-small text-[12px] font-semibold text-text-secondary hover:text-text-primary hover:bg-background"
            >
              {tots ? "Mostra'n menys" : `Mostra'ls tots (${veus.length})`}
            </button>
          )}
          {senseVeu.length > 0 && (
            <p className="text-[11px] text-text-secondary leading-relaxed">
              <span className="font-semibold">Encara sense veu:</span>{" "}
              {senseVeu.map((p) => (p.carrec ? `${p.nom} (${p.carrec})` : p.nom)).join(", ")}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/** Anell de progrés de 16 px per a la mostra en curs. */
function AnellMostra({ valor }: { valor: number }) {
  const r = 6;
  const c = 2 * Math.PI * r;
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" className="-rotate-90 shrink-0" aria-hidden>
      <circle cx={8} cy={8} r={r} fill="none" stroke="currentColor" strokeOpacity={0.2} strokeWidth={2} />
      <circle cx={8} cy={8} r={r} fill="none" stroke="currentColor" strokeWidth={2} strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(1, valor)))} strokeLinecap="round" />
    </svg>
  );
}

/** Botó ▶ Escolta / ■ Atura d'una mostra de veu (i «Una altra mostra»). */
export function BotoMostra({ veu, etiqueta, mostres }: { veu: VeuDetectada; etiqueta: string; mostres: ControlMostres }) {
  const [i, setI] = useState(0);
  const m = veu.mostres[i % Math.max(1, veu.mostres.length)];
  if (!m || !mostres.disponible) return null;
  const fi = Math.min(m.start + DURADA_MOSTRA, m.end);
  const sona = !!mostres.clip && Math.abs(mostres.clip.inici - m.start) < 0.01 && Math.abs(mostres.clip.fi - fi) < 0.01;
  const progres = sona ? (mostres.temps - m.start) / Math.max(0.1, fi - m.start) : 0;
  return (
    <span className="inline-flex items-center shrink-0">
      <button
        type="button"
        onClick={() => (sona ? mostres.stop() : mostres.play(m.start, fi))}
        className="inline-flex items-center gap-4 h-[32px] px-8 rounded-small text-[12px] font-semibold text-brand hover:bg-brand-light transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        aria-label={sona ? `Atura la mostra de ${etiqueta}` : `Escolta ${etiqueta} (${formatTemps(m.start)})`}
      >
        {sona ? (
          <>
            <span className="relative inline-flex items-center justify-center">
              <AnellMostra valor={progres} />
              <Square size={6} className="absolute fill-current" aria-hidden />
            </span>
            Atura
          </>
        ) : (
          <>
            <Play size={12} className="fill-current" aria-hidden /> Escolta
          </>
        )}
      </button>
      {veu.mostres.length > 1 && (
        <IconButton
          label={`Una altra mostra de ${etiqueta}`}
          onClick={() => {
            const seg = (i + 1) % veu.mostres.length;
            setI(seg);
            const n = veu.mostres[seg];
            if (sona && n) mostres.play(n.start, Math.min(n.start + DURADA_MOSTRA, n.end));
          }}
          size={28}
        >
          <RefreshCw size={12} />
        </IconButton>
      )}
    </span>
  );
}

/** Text de la mostra que es pot escoltar (la mateixa que el botó). */
function TextMostra({ veu }: { veu: VeuDetectada }) {
  const m = veu.mostres[0];
  if (!m?.text) return null;
  return <p className="text-[12px] italic text-text-secondary leading-snug line-clamp-2 break-words">«{m.text.length > 160 ? `${m.text.slice(0, 160).trimEnd()}…` : m.text}»</p>;
}

export function ParlantFila({
  veu,
  participant,
  participants,
  index,
  dataRef = null,
  mostres,
  onAssigna,
  onCrea,
  desant = false,
  potEditar = true,
  ampla = false,
  extra,
}: {
  veu: VeuDetectada;
  participant: ParticipantReunio | null;
  participants: ParticipantReunio[];
  index: GrupsIndex;
  dataRef?: Date | null;
  mostres: ControlMostres;
  onAssigna: (speaker: string, v: ValorParticipant) => void;
  onCrea?: (input: ParticipantInput) => Promise<ParticipantReunio>;
  desant?: boolean;
  potEditar?: boolean;
  /** Versió ampla (pestanya «Parlants i blocs») */
  ampla?: boolean;
  /** Contingut addicional sota el selector (p. ex. xips de bloc) */
  extra?: React.ReactNode;
}) {
  const etiqueta = nomParlant(veu.speaker, {});
  const selector = potEditar ? (
    <ParticipantPickerButton
      participants={participants}
      index={index}
      dataRef={dataRef}
      valor={participant ? participant.id : undefined}
      block
      label={`Participant de ${etiqueta}`}
      placeholder="Qui és?"
      disabled={desant}
      especials={participant ? [{ valor: null, label: "Treu l'assignació", hint: "Tornarà a ser una veu sense identificar" }] : []}
      onCrea={onCrea}
      onTria={(v) => onAssigna(veu.speaker, v)}
    />
  ) : participant ? (
    <span className="inline-flex items-center gap-6 min-w-0 text-[12px] font-medium text-text-primary">
      <AvatarParticipant participant={participant} index={index} dataRef={dataRef} size={22} />
      <span className="truncate">{participant.nom}</span>
      <span className="text-[11px] text-text-tertiary truncate">{subtitolParticipant(participant, index, dataRef)}</span>
    </span>
  ) : (
    <span className="text-[12px] text-text-tertiary">Sense identificar</span>
  );

  if (ampla) {
    return (
      <li className="px-12 sm:px-16 py-12 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center gap-8 sm:gap-12">
          <div className="flex items-center gap-8 min-w-0 sm:w-[220px] sm:shrink-0">
            <AvatarParticipant participant={null} speaker={veu.speaker} nom={etiqueta} size={28} />
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold text-text-primary truncate">{etiqueta}</span>
              <span className="block text-[11px] text-text-secondary tabular-nums">
                {String(Math.round(veu.pct)).replace(".", ",")} % · {veu.segments} {veu.segments === 1 ? "segment" : "segments"} · {formatTemps(veu.segons)}
              </span>
            </span>
            <span className="ml-auto sm:hidden">
              <BotoMostra veu={veu} etiqueta={etiqueta} mostres={mostres} />
            </span>
          </div>
          <span className="hidden sm:inline-flex">
            <BotoMostra veu={veu} etiqueta={etiqueta} mostres={mostres} />
          </span>
          <div className="flex-1 min-w-0 sm:max-w-[320px]">{selector}</div>
        </div>
        <TextMostra veu={veu} />
        {extra}
      </li>
    );
  }

  return (
    <li className={`rounded-small border px-10 py-8 space-y-6 ${participant ? "border-border bg-surface" : "border-border bg-background/60"}`}>
      <div className="flex items-center gap-8">
        <AvatarParticipant participant={null} speaker={veu.speaker} nom={etiqueta} size={24} />
        <span className="flex-1 min-w-0">
          <span className="block text-[12px] font-semibold text-text-primary truncate">{etiqueta}</span>
          <span className="block text-[11px] text-text-tertiary tabular-nums">{Math.round(veu.pct)}% del temps</span>
        </span>
        <BotoMostra veu={veu} etiqueta={etiqueta} mostres={mostres} />
      </div>
      <TextMostra veu={veu} />
      <div className="flex items-center gap-4">
        <div className="flex-1 min-w-0">{selector}</div>
      </div>
      {extra}
    </li>
  );
}
