/**
 * Altaveu v3 (F10, P6) — exportació per LOTS. NOMÉS servidor.
 * Un lot és un conjunt d'exportacions creades alhora (tots els formats d'un
 * projecte o diversos projectes): comparteixen `VideoExport.lotId`.
 */

import { randomUUID } from "crypto";
import { prisma } from "../../prisma";

export function nouLotId(): string {
  return `lot_${randomUUID().replace(/-/g, "").slice(0, 20)}`;
}

/** Assigna un lot (nou o donat) a unes exportacions; retorna el lotId */
export async function marcaLot(ids: string[], lotId: string = nouLotId()): Promise<string | null> {
  if (!ids.length) return null;
  await prisma.videoExport.updateMany({ where: { id: { in: ids } }, data: { lotId } });
  return lotId;
}

/** Estat agregat d'un lot (per a la UI) */
export async function estatLot(lotId: string): Promise<{ total: number; completades: number; errors: number; enCurs: number }> {
  const rows = await prisma.videoExport.groupBy({ by: ["estat"], where: { lotId }, _count: { _all: true } });
  const n = (e: string[]) => rows.filter((r) => e.includes(r.estat)).reduce((s, r) => s + r._count._all, 0);
  return { total: n(["PENDENT", "RENDERITZANT", "COMPLETAT", "ERROR", "CANCELLAT"]), completades: n(["COMPLETAT"]), errors: n(["ERROR"]), enCurs: n(["PENDENT", "RENDERITZANT"]) };
}
