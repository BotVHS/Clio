"use client";

/**
 * Identitat visual d'un participant d'una reunió (avatar, color i subtítol).
 *
 *  - REGIDOR (o EQUIP amb regidor): AvatarRegidor amb el color del grup municipal
 *  - EQUIP: inicials sobre el color de marca, rodó
 *  - EXTERN: inicials sobre slate-600, quadrat arrodonit (es distingeix dels regidors)
 *  - Sense participant: AvatarParlant (paleta de la veu SPEAKER_NN)
 *
 * El color de BLOC no substitueix mai l'avatar: només surt com a quadradet o vora.
 */

import { BANDOL_LABEL, TIPUS_PARTICIPANT_LABEL, type ParticipantReunio } from "@/lib/municipi-reunions";
import type { GrupMunicipal } from "@/lib/municipi-grups";
import { AvatarRegidor, colorDeGrup, grupDeRegidorEnData, grupPerClau, inicials, textSobre } from "@/components/municipi/plens/regidors-ui";
import { AvatarParlant } from "@/components/municipi/plens/ui";
import { colorHexParlant } from "@/components/altaveu/rapid/utils";
import type { GrupsIndex } from "@/components/municipi/plens/useGrups";

export const COLOR_EQUIP = "#0f4c81";
export const COLOR_EXTERN = "#475569";
/** Color neutre per a «sense bloc» / «no identificat» a barres i pistes */
export const COLOR_NEUTRE = "#cbd5e1";

type IndexMinim = Pick<GrupsIndex, "grupPerId" | "regidorPerId">;

/** Grup municipal del participant el dia de la reunió (el desat al participant o, si no, l'historial del regidor). */
export function grupDeParticipant(p: ParticipantReunio | null | undefined, index: IndexMinim | null | undefined, dataRef: Date | null = null): GrupMunicipal | null {
  if (!p || !index) return null;
  if (p.grupMunicipalId) return grupPerClau(p.grupMunicipalId, index);
  const r = p.regidorId ? index.regidorPerId.get(p.regidorId) : undefined;
  return grupDeRegidorEnData(r, index, dataRef);
}

/** Color d'identitat (hex) d'un participant, o de la veu si no n'hi ha. */
export function colorParticipant(p: ParticipantReunio | null | undefined, index: IndexMinim | null | undefined, speaker: string | null = null, dataRef: Date | null = null): string {
  if (!p) return colorHexParlant(speaker);
  if (p.tipus === "REGIDOR" || (p.tipus === "EQUIP" && p.regidorId)) return colorDeGrup(grupDeParticipant(p, index, dataRef));
  if (p.tipus === "EQUIP") return COLOR_EQUIP;
  return COLOR_EXTERN;
}

/** «ERC · Regidora d'Economia», «Interventora · Ajuntament», «Nosaltres · Assessora». */
export function subtitolParticipant(p: ParticipantReunio, index: IndexMinim | null | undefined, dataRef: Date | null = null): string {
  if (p.tipus === "EXTERN") return [p.carrec, p.entitat].filter(Boolean).join(" · ") || TIPUS_PARTICIPANT_LABEL.EXTERN;
  if (p.tipus === "EQUIP" && !p.regidorId) return [BANDOL_LABEL.NOSALTRES, p.carrec].filter(Boolean).join(" · ");
  const g = grupDeParticipant(p, index, dataRef);
  return [g ? g.sigles || g.nom : null, p.carrec].filter(Boolean).join(" · ");
}

export function AvatarParticipant({
  participant,
  index,
  speaker = null,
  nom,
  size = 28,
  dataRef = null,
  className = "",
}: {
  participant: ParticipantReunio | null | undefined;
  index?: IndexMinim | null;
  /** Veu de la diarització (per a l'avatar de «no identificat») */
  speaker?: string | null;
  /** Nom a mostrar quan no hi ha participant («Parlant 3») */
  nom?: string;
  size?: number;
  dataRef?: Date | null;
  className?: string;
}) {
  if (!participant) return <AvatarParlant speaker={speaker} nom={nom ?? "?"} size={size} />;
  const fontSize = Math.max(10, Math.round(size * 0.36));
  if (participant.tipus === "REGIDOR" || (participant.tipus === "EQUIP" && participant.regidorId)) {
    const r = participant.regidorId ? index?.regidorPerId.get(participant.regidorId) : undefined;
    return <AvatarRegidor regidor={r ?? { nom: participant.nom, foto: null }} grup={grupDeParticipant(participant, index, dataRef)} size={size} className={className} />;
  }
  const extern = participant.tipus === "EXTERN";
  const color = extern ? COLOR_EXTERN : COLOR_EQUIP;
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize, backgroundColor: color, color: textSobre(color) }}
      className={`inline-flex items-center justify-center font-semibold shrink-0 select-none ${extern ? "rounded-[6px]" : "rounded-full"} ${className}`}
    >
      {inicials(participant.nom)}
    </span>
  );
}
