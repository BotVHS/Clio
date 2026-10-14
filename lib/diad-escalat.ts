/**
 * Dia D — tasques programades (NOMÉS servidor):
 *  - processaEscalats(): cada minut, escala les incidències i sol·licituds que ningú no ha
 *    atès dins del temps del seu nivell (UPDATE atòmic; salta nivells sense coordinador;
 *    notificació + WhatsApp si és URGENT o ja s'ha escalat dues vegades; audit DIAD_ESCALAT).
 *    Només amb l'elecció en directe (ACTIVA/ESCRUTINI), excepte els simulacres.
 *  - reprenActesPendents(): torna a encuar les actes que s'han quedat sense llegir (reinici).
 *  - purgaDades(): cada dia, suprimeix DNI, telèfons i correus de les eleccions amb la data de
 *    purga vençuda (RGPD 5.1.e) i revoca els accessos (audit DIAD_PURGA_DADES).
 */

import { prisma } from "./prisma";
import { audit } from "./audit-logger";
import { logger } from "./logger";
import { calculaEscalaAt, configEscalat } from "./diad-core";
import { escalaElement } from "./diad-triatge";

export const PREFIX_SIMULACRE = "simulacre-";

type CronLike = { schedule: (expr: string, fn: () => void | Promise<void>) => unknown };

export async function processaEscalats(now = new Date()): Promise<{ revisats: number; escalats: number }> {
  const filtreEstat = { in: ["OBERTA", "PRESA", "EN_CURS"] as ("OBERTA" | "PRESA" | "EN_CURS")[] };
  const [incs, sols] = await Promise.all([
    prisma.diaDIncidencia.findMany({ where: { escalaAt: { lte: now }, estat: filtreEstat }, take: 200, orderBy: { escalaAt: "asc" }, include: { eleccio: { select: { id: true, estat: true, configEscalat: true } } } }),
    prisma.diaDSollicitud.findMany({ where: { escalaAt: { lte: now }, estat: filtreEstat }, take: 200, orderBy: { escalaAt: "asc" }, include: { eleccio: { select: { id: true, estat: true, configEscalat: true } } } }),
  ]);
  let escalats = 0;
  const elements = [...incs.map((x) => ({ kind: "INCIDENCIA" as const, x })), ...sols.map((x) => ({ kind: "SOLLICITUD" as const, x }))];
  for (const { kind, x } of elements) {
    const simulacre = x.clientId?.startsWith(PREFIX_SIMULACRE) ?? false;
    const cfg = configEscalat(x.eleccio.configEscalat);
    const viu = x.eleccio.estat === "ACTIVA" || x.eleccio.estat === "ESCRUTINI";
    if (!simulacre && cfg.nomesEnDirecte && !viu) {
      // Fora del directe: no s'escala; es posposa per no revisar-lo cada minut
      await (kind === "INCIDENCIA"
        ? prisma.diaDIncidencia.updateMany({ where: { id: x.id, escalaAt: x.escalaAt }, data: { escalaAt: null } })
        : prisma.diaDSollicitud.updateMany({ where: { id: x.id, escalaAt: x.escalaAt }, data: { escalaAt: null } }));
      continue;
    }
    try {
      const r = await escalaElement(x.eleccio, kind, x, "TIMEOUT", {}, now);
      if (r.escalat) {
        escalats++;
        await audit({
          userId: null,
          action: "DIAD_ESCALAT",
          resource: kind === "INCIDENCIA" ? "DiaDIncidencia" : "DiaDSollicitud",
          resourceId: x.id,
          details: { eleccioId: x.eleccio.id, de: r.de, a: r.a, motiu: r.senseCoordinador ? "SENSE_COORDINADOR" : "TIMEOUT", simulacre },
          severity: r.a === "NACIONAL" ? "WARN" : "INFO",
        });
      } else if (x.nivellActual === "NACIONAL") {
        await (kind === "INCIDENCIA"
          ? prisma.diaDIncidencia.updateMany({ where: { id: x.id, escalaAt: x.escalaAt }, data: { escalaAt: null } })
          : prisma.diaDSollicitud.updateMany({ where: { id: x.id, escalaAt: x.escalaAt }, data: { escalaAt: null } }));
      }
    } catch (err) {
      logger.error({ err: String(err), id: x.id }, "[diad] Error escalant");
    }
  }
  return { revisats: elements.length, escalats };
}

/**
 * Reprèn l'escalada dels elements oberts sense atendre (ni presos ni amb resposta) que no en
 * tenen programada: el cron posa escalaAt = null als creats fora del directe perquè no els
 * revisi cada minut. Es crida en passar l'elecció a ACTIVA o ESCRUTINI.
 */
export async function reactivaEscalats(eleccio: { id: string; configEscalat: unknown }, now = new Date()): Promise<number> {
  const cfg = configEscalat(eleccio.configEscalat);
  let total = 0;
  for (const prioritat of ["URGENT", "ALTA", "NORMAL", "BAIXA"] as const) {
    const where = {
      eleccioId: eleccio.id,
      prioritat,
      estat: "OBERTA" as const,
      escalaAt: null,
      presaAt: null,
      primeraRespostaAt: null,
      assignadaAId: null,
      nivellActual: { not: "NACIONAL" as const },
    };
    const data = { escalaAt: calculaEscalaAt(prioritat, cfg, now) };
    const [i, s] = await Promise.all([prisma.diaDIncidencia.updateMany({ where, data }), prisma.diaDSollicitud.updateMany({ where, data })]);
    total += i.count + s.count;
  }
  return total;
}

/** Actes en cua o "llegint" fa massa estona (procés reiniciat): es tornen a encuar. */
export async function reprenActesPendents(now = new Date()): Promise<number> {
  const limit = new Date(now.getTime() - 3 * 60_000);
  const actes = await prisma.diaDActa.findMany({
    where: { OR: [{ estat: "PENDENT_IA", updatedAt: { lt: limit } }, { estat: "PROCESSANT_IA", updatedAt: { lt: new Date(now.getTime() - 10 * 60_000) } }] },
    select: { id: true },
    take: 20,
  });
  if (!actes.length) return 0;
  const { encuaLecturaActa } = await import("./diad-acta-ia");
  for (const a of actes) {
    await prisma.diaDActa.update({ where: { id: a.id }, data: { estat: "PENDENT_IA" } }).catch(() => null);
    encuaLecturaActa(a.id);
  }
  return actes.length;
}

/** Purga (RGPD 5.1.e): dades de contacte i identificació de les persones, accessos i sessions. */
export async function purgaDades(now = new Date()): Promise<{ eleccions: number; persones: number }> {
  // Mai abans del dia de l'elecció (una data de purga desfasada no pot esborrar els interventors)
  const eleccions = await prisma.diaDEleccio.findMany({ where: { purgaDadesAt: { lte: now }, dadesPurgadesAt: null, data: { lt: now } }, select: { id: true, nom: true } });
  let persones = 0;
  let fetes = 0;
  for (const e of eleccions) {
    // Una elecció que falla no atura la purga de les altres
    const r = await prisma.$transaction(async (tx) => {
      const p = await tx.diaDPersona.updateMany({
        where: { eleccioId: e.id },
        data: { dniXifrat: null, dniHash: null, dniFinal: null, telefonXifrat: null, telefonHash: null, emailXifrat: null, notes: null, actiu: false, userId: null },
      });
      // Noms anonimitzats: cada persona passa a "Persona <id curt>". Una sola sentència: abans era
      // un UPDATE per persona dins la transacció interactiva (límit de 5 s de Prisma), que amb
      // milers d'interventors caducava i la purga fallava cada nit sense completar-se mai
      await tx.$executeRaw`UPDATE "DiaDPersona" SET "nom" = 'Persona ' || right("id", 6) WHERE "eleccioId" = ${e.id}`;
      await tx.diaDAcces.updateMany({ where: { eleccioId: e.id, revocatAt: null }, data: { revocatAt: now } });
      await tx.diaDSessio.deleteMany({ where: { acces: { eleccioId: e.id } } });
      await tx.diaDMissatgeFil.updateMany({ where: { OR: [{ incidencia: { eleccioId: e.id } }, { sollicitud: { eleccioId: e.id } }] }, data: { autorNom: null } });
      await tx.diaDEleccio.update({ where: { id: e.id }, data: { dadesPurgadesAt: now } });
      return p.count;
    }, { timeout: 120_000, maxWait: 10_000 }).catch((err) => {
      logger.error({ err: String(err), eleccioId: e.id }, "[diad] Error purgant les dades d'una elecció");
      return null;
    });
    if (r == null) continue;
    fetes++;
    persones += r;
    await audit({
      userId: null,
      action: "DIAD_PURGA_DADES",
      resource: "DiaDEleccio",
      resourceId: e.id,
      details: { persones: r },
      severity: "WARN",
    });
  }
  return { eleccions: fetes, persones };
}

/** Programa les tasques del Dia D (sense solapaments dins del procés). */
export function registerDiaDCron(cron: CronLike): void {
  if (process.env.DIAD_CRON_ENABLED === "false") {
    console.log("[scheduler] Dia D: tasques desactivades (DIAD_CRON_ENABLED=false)");
    return;
  }
  let enCurs = false;
  cron.schedule("* * * * *", async () => {
    if (enCurs) return;
    enCurs = true;
    try {
      const r = await processaEscalats();
      if (r.escalats) console.log(`[diad] ${r.escalats} elements escalats`);
      await reprenActesPendents();
    } catch (err) {
      logger.error({ err: String(err) }, "[diad] Error al cron d'escalat");
    } finally {
      enCurs = false;
    }
  });
  cron.schedule("40 3 * * *", async () => {
    try {
      const r = await purgaDades();
      if (r.eleccions) console.log(`[diad] Purga de dades: ${r.eleccions} eleccions, ${r.persones} persones`);
    } catch (err) {
      logger.error({ err: String(err) }, "[diad] Error a la purga de dades");
    }
  });
  console.log("[scheduler] Dia D: escalat cada minut i purga de dades diària (03:40)");
}
