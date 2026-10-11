/**
 * Altaveu v3 · G5 — serialització del calendari de publicació. NOMÉS servidor.
 */

import type { Prisma } from "@prisma/client";
import type { PublicacioResum } from "../api-v3";
import { nomsUsuaris } from "./servidor";

export const SELECT_PUBLICACIO = {
  id: true,
  projecteId: true,
  exportId: true,
  xarxa: true,
  dataHora: true,
  estat: true,
  notes: true,
  url: true,
  autorId: true,
  projecte: { select: { titol: true } },
} satisfies Prisma.VideoPublicacioSelect;

export type PublicacioRow = Prisma.VideoPublicacioGetPayload<{ select: typeof SELECT_PUBLICACIO }>;

export async function publicacionsResum(rows: PublicacioRow[]): Promise<PublicacioResum[]> {
  const noms = await nomsUsuaris(rows.map((r) => r.autorId));
  return rows.map((r) => ({
    id: r.id,
    projecteId: r.projecteId,
    projecteTitol: r.projecte.titol,
    exportId: r.exportId,
    xarxa: r.xarxa,
    dataHora: r.dataHora.toISOString(),
    estat: (["PLANIFICAT", "PUBLICAT", "CANCELLAT"].includes(r.estat) ? r.estat : "PLANIFICAT") as PublicacioResum["estat"],
    notes: r.notes,
    url: r.url,
    autor: r.autorId ? { id: r.autorId, name: noms.get(r.autorId) ?? "" } : null,
  }));
}
