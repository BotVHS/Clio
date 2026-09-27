/**
 * Recordatoris de venciment de les tasques del Drive (cron horari). NOMÉS servidor.
 *
 * Cada tasca oberta amb venciment rep com a màxim dos avisos (DRIVE_VENCIMENT):
 * un 24 h abans i un altre quan ja ha vençut. Les marques
 * recordatoriEnviatAt / vencudaAvisadaAt es reclamen amb un updateMany
 * condicional abans de notificar, de manera que dos processos no dupliquen l'avís.
 */

import { prisma } from "./prisma";
import { logger } from "./logger";
import { notify } from "./notificacions";
import { driveNodeUrl } from "./notificacions-drive";
import { userCanViewNode } from "./drive-tasques";
import { RECORDATORI_ABANS_MS, recordatoriPendent } from "./drive-tasques-core";

const LOT = 500;

export async function runTasquesReminders(now = new Date()): Promise<{ aviat: number; vencuda: number }> {
  const limit = new Date(now.getTime() + RECORDATORI_ABANS_MS);
  const rows = await prisma.driveTasca.findMany({
    where: {
      fetaAt: null,
      venciment: { not: null, lte: limit },
      OR: [{ recordatoriEnviatAt: null }, { vencudaAvisadaAt: null }],
      node: { eliminat: false },
    },
    select: {
      id: true, nodeId: true, assignatId: true, text: true, venciment: true, fetaAt: true,
      recordatoriEnviatAt: true, vencudaAvisadaAt: true,
      node: { select: { nom: true } },
    },
    orderBy: { venciment: "asc" },
    take: LOT,
  });

  const out = { aviat: 0, vencuda: 0 };
  for (const t of rows) {
    const quin = recordatoriPendent(t, now.getTime());
    if (!quin) continue;
    // Reclamació atòmica: només un procés envia cada avís
    const claimed = await prisma.driveTasca.updateMany({
      where: quin === "vencuda"
        ? { id: t.id, vencudaAvisadaAt: null, fetaAt: null }
        : { id: t.id, recordatoriEnviatAt: null, fetaAt: null },
      data: quin === "vencuda"
        // Si ja ha vençut, el recordatori previ ja no té sentit
        ? { vencudaAvisadaAt: now, recordatoriEnviatAt: t.recordatoriEnviatAt ?? now }
        : { recordatoriEnviatAt: now },
    });
    if (!claimed.count) continue;
    // Si l'assignat ha perdut l'accés al node, no se li revela res
    if (!(await userCanViewNode(t.assignatId, t.nodeId))) continue;
    await notify([t.assignatId], {
      tipus: "DRIVE_VENCIMENT",
      titol: quin === "vencuda"
        ? `Tasca vençuda a «${t.node.nom}»`
        : `La tasca a «${t.node.nom}» vençà en menys de 24 h`,
      cos: t.text,
      url: driveNodeUrl(t.nodeId),
      entitatId: t.nodeId,
    });
    out[quin]++;
  }
  return out;
}

interface CronLike {
  schedule: (expr: string, fn: () => void | Promise<void>) => unknown;
}

/** Registra el cron horari (cridat des d'instrumentation.ts). */
export function registerTasquesCron(cron: CronLike): void {
  cron.schedule("7 * * * *", async () => {
    try {
      const r = await runTasquesReminders();
      if (r.aviat || r.vencuda) logger.info(r, "[cron] Recordatoris de tasques del Drive enviats");
    } catch (err) {
      logger.error({ err: String(err) }, "[cron] Error en els recordatoris de tasques del Drive");
    }
  });
  console.log("[scheduler] Drive task reminders scheduled hourly (:07)");
}
