/**
 * PleVisorDTO (lib/parlament-ple-visor-contracte.ts, GET .../sessions/[id]/visor)
 * → view model del visor (`VisorPle`).
 */

import type { PleVisorDTO } from "@/lib/parlament-ple-visor-contracte";
import { COLOR_SENSE_GRUP } from "../ui/viz";
import type { VisorPle } from "./tipus";

/** El grup propi figura entre els proponents del punt? */
function esPropi(proponents: string | null, propi: { sigles: string; nom: string } | null): boolean {
  if (!proponents || !propi) return false;
  const p = proponents.toLowerCase();
  return (!!propi.sigles && p.includes(propi.sigles.toLowerCase())) || p.includes(propi.nom.toLowerCase());
}

/** Camps opcionals que el servidor pot afegir al punt: extracte del cos de la iniciativa. */
type PuntAmbCos = PleVisorDTO["punts"][number] & { cos?: string | null };

export function dtoAVisor(dto: PleVisorDTO, titol?: string, hrefTram?: (numTram: string) => string): VisorPle {
  const grupPropi = dto.oradors.find((o) => o.grup?.propi)?.grup ?? null;
  const doc = dto.documents.find((d) => d.font === "DSPC") ?? dto.documents[0] ?? null;
  return {
    titol: titol ?? `${dto.sessio.organNom}${dto.sessio.numSessio ? ` · sessió ${dto.sessio.numSessio}` : ""}`,
    canalUrl: dto.fonts[0]?.urlCanal ?? null,
    fonts: dto.fonts.map((f) => ({
      id: f.id,
      titol: f.titol,
      url: f.url,
      tipus: f.tipus,
      durada: f.duradaSeg,
      horaInici: f.horaInici,
      canalUrl: f.urlCanal,
      offsetInici: f.offsetIniciSeg,
      local: !!f.local,
      urlAlternativa: f.local ? f.urlHls ?? null : null,
      driveHref: f.driveNodeId ? `/arxius?obrir=${encodeURIComponent(f.driveNodeId)}` : null,
    })),
    oradors: dto.oradors.map((o) => ({
      clau: o.clau,
      nom: o.nom,
      foto: o.foto,
      grup: o.grup ? { label: o.grup.sigles || o.grup.nom, color: o.grup.color ?? COLOR_SENSE_GRUP, nom: o.grup.nom, propi: o.grup.propi, codi: o.grup.codi } : null,
      carrec: o.carrec,
      govern: o.rol === "GOVERN",
      propi: o.propi,
      diputatId: o.diputatId,
    })),
    segments: dto.segments.map((s) => ({
      id: s.id,
      fontId: s.fontId,
      inici: s.iniciSeg,
      fi: Math.max(s.fiSeg, s.iniciSeg + 1),
      oradorClau: s.orador,
      // Segments de la transcripció amb IA (WhisperX): sense tipus del Canal
      actuacio: s.tipus ?? (s.font === "WHISPERX_QWEN" ? "Transcripció pròpia (Qwen)" : s.font === "WHISPERX" ? "Transcripció pròpia" : null),
      punt: s.punt !== null ? String(s.punt) : null,
      text: s.text,
      ...(s.parlantIa ? { parlantIa: s.parlantIa } : {}),
    })),
    punts: dto.punts.map((p) => ({
      clau: String(p.index),
      ordre: p.ordre,
      titol: p.titol,
      fontId: p.fontId,
      inici: p.iniciSeg,
      fi: p.fiSeg,
      resultat: p.resultat,
      vots: p.vots && (p.vots.favor !== null || p.vots.contra !== null) ? { favor: p.vots.favor ?? 0, contra: p.vots.contra ?? 0, abstencio: p.vots.abstencio ?? 0 } : null,
      numExpedient: p.numTrams[0] ?? null,
      tramit: p.tramit,
      proponents: p.proponents,
      cos: (p as PuntAmbCos).cos ?? null,
      href: hrefTram && p.numTrams[0] ? hrefTram(p.numTrams[0]) : null,
      propi: esPropi(p.proponents, grupPropi),
    })),
    transcripcio: dto.fontPrincipal === "IA" && dto.cobertura.segmentsIa
      ? { label: dto.cobertura.tornsFont === "WHISPERX_QWEN" ? "Transcripció pròpia (WhisperX + Qwen)" : "Transcripció pròpia (WhisperX)", href: null, provisional: dto.cobertura.tornsFont !== "WHISPERX_QWEN" }
      : doc
      ? { label: doc.font === "DSPC" ? `DSPC · ${doc.titol}` : doc.titol, href: doc.url, provisional: doc.font === "TRANSCRIPCIO" }
      : dto.cobertura.segmentsIa
        ? { label: "Transcripció automàtica (WhisperX)", href: null, provisional: true }
        : null,
  };
}
