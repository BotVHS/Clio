/**
 * PDF de les conclusions d'un ple — recollida de dades (NOMÉS servidor).
 */

import { prisma } from "../prisma";
import { normalitzarConclusions } from "../municipi-conclusions";
import { obtenirConclusions } from "../municipi-conclusions-server";
import type { ConclusionsPdfDades } from "./dades";

export type ResultatDadesConclusions =
  | { ok: true; dades: ConclusionsPdfDades }
  | { ok: false; motiu: "NO_TROBAT" | "SENSE_CONCLUSIONS" | "VERSIO_NO_TROBADA" | "CONCLUSIONS_INVALIDES" };

export async function dadesConclusionsPdf(
  espaiId: string,
  municipi: string,
  id: string,
  o: { versioId?: string | null; generatPer: string }
): Promise<ResultatDadesConclusions> {
  const c = await obtenirConclusions(espaiId, id, { versioId: o.versioId, potEditar: false });
  if (!c) return { ok: false, motiu: "NO_TROBAT" };
  if (!c.conclusions) return { ok: false, motiu: c.versions.length ? "VERSIO_NO_TROBADA" : "SENSE_CONCLUSIONS" };
  if (o.versioId && c.conclusions.id !== o.versioId) return { ok: false, motiu: "VERSIO_NO_TROBADA" };
  const norm = normalitzarConclusions(c.conclusions.contingut);
  if (!norm.conclusions) return { ok: false, motiu: "CONCLUSIONS_INVALIDES" };
  const ple = c.ple ? await prisma.municipiPle.findFirst({ where: { id: c.ple.id, espaiId }, select: { youtubeId: true, font: true, youtubeUrl: true } }) : null;
  const idx = c.versions.findIndex((v) => v.id === c.conclusions!.id);
  return {
    ok: true,
    dades: {
      municipi: { nom: municipi },
      preparacio: { id: c.preparacioId, titol: c.titol, dataPle: c.dataPle?.slice(0, 10) ?? norm.conclusions.dadesPle?.data ?? null },
      conclusions: norm.conclusions,
      versio: {
        id: c.conclusions.id,
        origen: c.conclusions.origen,
        model: c.conclusions.model,
        createdAt: c.conclusions.createdAt,
        numero: idx >= 0 ? c.versions.length - idx : 1,
        total: c.versions.length,
        avisos: [...c.conclusions.avisos, ...norm.errors],
      },
      grups: c.grups,
      regidors: c.regidors,
      video: ple?.youtubeId ? { youtubeId: ple.youtubeId, font: ple.font, url: ple.youtubeUrl } : null,
      generat: { at: new Date().toISOString(), per: o.generatPer },
    },
  };
}
