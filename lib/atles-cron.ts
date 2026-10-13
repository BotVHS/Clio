/**
 * Atles — tasques programades (registrades a instrumentation-node.ts):
 *  - 06:40 cada dia: conciliació automàtica segura de militants joves i espais (INE),
 *    registre a l'historial dels canvis d'estat calculats (p. ex. un mandat que caduca o
 *    un objectiu vençut) i notificació de les alertes crítiques noves.
 */

import { logger } from "./logger";
import { prisma } from "./prisma";
import { invalidaAtles, registraCanvisEstat } from "./atles-dades";
import { calcul } from "./atles-api";
import { conciliacioAutomatica, notificaAlertes } from "./atles-integracions";

type CronLike = { schedule: (expr: string, fn: () => void | Promise<void>) => unknown };

export async function executaManteniment(): Promise<{ conciliats: number; canvisEstat: number; alertes: number; notificacions: number }> {
  const conc = await conciliacioAutomatica().catch((err) => {
    logger.warn({ err: String(err) }, "[atles] Conciliació automàtica fallida");
    return { militantsJoves: 0, espais: 0 };
  });
  invalidaAtles();
  const c = await calcul();
  const estats = new Map(c.ctx.unitats.map((id) => {
    const e = c.ctx.estat.get(id);
    return [id, e?.estat ? { clau: e.estat.clau, manual: e.manual } : null] as const;
  }));
  const canvisEstat = await registraCanvisEstat(estats, c.inst.dades.implantacions, { estatMinim: c.ctx.ix.estatsActius[0]?.clau });
  const regles = new Set((await prisma.atlesReglaAlerta.findMany({ where: { activa: true, notificar: true }, select: { clau: true } })).map((r) => r.clau));
  const n = await notificaAlertes(c.alertes, { ancestres: (id) => c.ctx.arbre.ancestres(id), reglesNotificables: regles });
  if (canvisEstat) invalidaAtles();
  return { conciliats: conc.militantsJoves + conc.espais, canvisEstat, alertes: n.alertes, notificacions: n.notificacions };
}

export function registerAtlesCron(cron: CronLike): void {
  cron.schedule("40 6 * * *", async () => {
    try {
      const r = await executaManteniment();
      logger.info(r, "[cron] Atles: manteniment diari");
    } catch (err) {
      logger.error({ err: String(err) }, "[cron] Atles: error en el manteniment diari");
    }
  });
}
