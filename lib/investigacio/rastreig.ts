/**
 * Rastreig recursiu en segon pla (NOMÉS servidor).
 *
 * La frontera és persistent (InvInvestigacioEntitat: estat PENDENT/FENT/FET/FULLA/ERROR
 * i `restant` = nivells que encara es poden explorar des del node, null = il·limitat),
 * de manera que un rastreig es reprèn sol després d'un reinici del servidor.
 *
 * Fases:
 *  1. Expansió en amplada (BFS per nivells): tipo=vinculaciones de cada node pendent.
 *     datoscif retorna nodes a nivell 1 i 2; un node a nivell n queda a `restant - n`.
 *     S'atura en esgotar la frontera, en arribar al màxim de nodes o si l'usuari l'atura.
 *  2. Enriquiment: fitxa HTML de cada empresa (CIF, adreça, capital, actes...) i,
 *     opcionalment, l'historial complet de càrrecs i la fitxa de les persones.
 *  3. Duplicats: fusions automàtiques i suggeriments (lib/investigacio/identitats.ts).
 *
 * Un sol rastreig actiu per investigació. Totes les peticions passen per la cua
 * cortesa de lib/investigacio/datoscif.ts.
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { logger } from "../logger";
import { DatoscifBloquejat } from "./datoscif-parse";
import { carrecs as carrecsDatoscif, fitxa as fitxaDatoscif, vinculacions, TTL } from "./datoscif";
import { desaFitxa, desaPaginaCarrecs, desaVinculacions } from "./desa";
import { recalculaDuplicats } from "./identitats";
import { llegeixParametres, type ParametresInvestigacio } from "./parametres";

const LOT = 4;
const actius = new Map<string, { aturar: boolean }>();

export type EstatMembre = "PENDENT" | "FENT" | "FET" | "FULLA" | "ERROR";

export interface OpcionsRastreig {
  /** Entitats des d'on començar (per defecte, l'origen de la investigació) */
  arrels?: string[];
  /** Nivells des de les arrels; per defecte, els de la investigació. null = il·limitat */
  profunditat?: number | null;
  parametres?: Partial<ParametresInvestigacio>;
  userId?: string | null;
}

/** Inicia (o amplia) el rastreig d'una investigació. Retorna l'id del rastreig. */
export async function iniciaRastreig(investigacioId: string, opts: OpcionsRastreig = {}): Promise<string> {
  const inv = await prisma.invInvestigacio.findUnique({ where: { id: investigacioId }, select: { id: true, origenId: true, parametres: true } });
  if (!inv) throw new Error("Investigació no trobada");
  const params = { ...llegeixParametres(inv.parametres), ...(opts.parametres ?? {}) };
  const profunditat = opts.profunditat !== undefined ? opts.profunditat : params.profunditat;
  const arrels = opts.arrels?.length ? opts.arrels : inv.origenId ? [inv.origenId] : [];
  if (!arrels.length) throw new Error("La investigació no té cap entitat d'origen");

  for (const entitatId of arrels) {
    const ex = await prisma.invInvestigacioEntitat.findUnique({ where: { investigacioId_entitatId: { investigacioId, entitatId } } });
    const nivell = ex?.nivell ?? (entitatId === inv.origenId ? 0 : 1);
    const restant = maxRestant(ex?.restant, profunditat, !!ex);
    await prisma.invInvestigacioEntitat.upsert({
      where: { investigacioId_entitatId: { investigacioId, entitatId } },
      create: { investigacioId, entitatId, nivell, restant, estat: "PENDENT", afegidaPer: "MANUAL" },
      update: { restant, estat: "PENDENT", intents: 0, error: null, ocult: false },
    });
  }

  const enCurs = await prisma.invRastreig.findFirst({ where: { investigacioId, estat: { in: ["PENDENT", "EN_CURS", "ATURANT"] } }, orderBy: { iniciatAt: "desc" } });
  if (enCurs && actius.has(enCurs.id)) {
    if (enCurs.estat === "ATURANT") await prisma.invRastreig.update({ where: { id: enCurs.id }, data: { estat: "EN_CURS" } });
    actius.get(enCurs.id)!.aturar = false;
    return enCurs.id;
  }
  const r = await prisma.invRastreig.create({
    data: { investigacioId, estat: "EN_CURS", parametres: { ...params, profunditat, arrels } as Prisma.InputJsonValue, iniciatPerId: opts.userId ?? null, heartbeatAt: new Date() },
  });
  executa(r.id);
  return r.id;
}

/** El més permissiu: null (il·limitat) guanya */
function maxRestant(a: number | null | undefined, b: number | null, existeix: boolean): number | null {
  if (!existeix) return b;
  if (a === null || b === null) return null;
  return Math.max(a ?? 0, b);
}

export async function aturaRastreig(investigacioId: string) {
  const rs = await prisma.invRastreig.findMany({ where: { investigacioId, estat: { in: ["PENDENT", "EN_CURS"] } }, select: { id: true } });
  for (const r of rs) {
    const a = actius.get(r.id);
    if (a) a.aturar = true;
    await prisma.invRastreig.update({ where: { id: r.id }, data: { estat: a ? "ATURANT" : "ATURAT", ...(a ? {} : { acabatAt: new Date(), motiuFi: "Aturat per l'usuari" }) } });
  }
}

/** En arrencar el servidor: reprèn els rastreigs que havien quedat a mitges */
export async function repenRastreigs() {
  const rs = await prisma.invRastreig.findMany({ where: { estat: { in: ["EN_CURS", "PENDENT", "ATURANT"] } }, select: { id: true, estat: true } });
  for (const r of rs) {
    if (actius.has(r.id)) continue;
    if (r.estat === "ATURANT") {
      await prisma.invRastreig.update({ where: { id: r.id }, data: { estat: "ATURAT", acabatAt: new Date(), motiuFi: "Aturat per l'usuari" } });
      continue;
    }
    // Els membres que estaven «FENT» quan es va aturar el procés tornen a la cua
    executa(r.id);
  }
  if (rs.length) logger.info({ n: rs.length }, "[investigacio] rastreigs represos");
}

function executa(rastreigId: string) {
  if (actius.has(rastreigId)) return;
  const ctl = { aturar: false };
  actius.set(rastreigId, ctl);
  bucle(rastreigId, ctl)
    .catch(async (e) => {
      logger.error({ err: e, rastreigId }, "[investigacio] error del rastreig");
      await prisma.invRastreig.update({ where: { id: rastreigId }, data: { estat: "ERROR", ultimError: String((e as Error).message).slice(0, 500), acabatAt: new Date() } }).catch(() => null);
    })
    .finally(() => actius.delete(rastreigId));
}

async function bucle(rastreigId: string, ctl: { aturar: boolean }) {
  const r = await prisma.invRastreig.findUniqueOrThrow({ where: { id: rastreigId } });
  const investigacioId = r.investigacioId;
  const params = llegeixParametres(r.parametres);
  await prisma.invInvestigacioEntitat.updateMany({ where: { investigacioId, estat: "FENT" }, data: { estat: "PENDENT" } });

  let errors = r.errors;
  let peticions = r.peticions;
  let motiuFi: string | null = null;
  const heartbeat = async (extra: Prisma.InvRastreigUpdateInput = {}) => {
    const visitats = await prisma.invInvestigacioEntitat.count({ where: { investigacioId, estat: { in: ["FET", "FULLA"] } } });
    const fresc = await prisma.invRastreig.update({ where: { id: rastreigId }, data: { nodesVisitats: visitats, errors, peticions, heartbeatAt: new Date(), ...extra }, select: { estat: true } });
    if (fresc.estat === "ATURANT") ctl.aturar = true;
  };

  const ambBloqueig = async (e: unknown): Promise<boolean> => {
    if (!(e instanceof DatoscifBloquejat)) return false;
    await heartbeat({ estat: "BLOQUEJAT", ultimError: e.message, acabatAt: new Date(), motiuFi: "datoscif ha bloquejat l'accés" });
    return true;
  };

  // ── 1. Expansió ──────────────────────────────────────────────────────────────
  while (!ctl.aturar) {
    const lot = await prisma.invInvestigacioEntitat.findMany({
      where: { investigacioId, estat: "PENDENT" },
      orderBy: [{ nivell: "asc" }, { createdAt: "asc" }],
      take: LOT,
      include: { entitat: { select: { id: true, slug: true, tipus: true } } },
    });
    if (!lot.length) break;
    await prisma.invInvestigacioEntitat.updateMany({ where: { investigacioId, entitatId: { in: lot.map((m) => m.entitatId) } }, data: { estat: "FENT" } });
    const resultats = await Promise.allSettled(lot.map((m) => expandeix(investigacioId, m, params)));
    for (let i = 0; i < lot.length; i++) {
      const res = resultats[i];
      const m = lot[i];
      peticions++;
      if (res.status === "fulfilled") {
        if (res.value.limit) motiuFi = `Límit de ${params.maxNodes} nodes assolit`;
        continue;
      }
      if (await ambBloqueig(res.reason)) {
        await prisma.invInvestigacioEntitat.updateMany({ where: { investigacioId, estat: "FENT" }, data: { estat: "PENDENT" } });
        return;
      }
      errors++;
      const intents = m.intents + 1;
      await prisma.invInvestigacioEntitat.update({
        where: { investigacioId_entitatId: { investigacioId, entitatId: m.entitatId } },
        data: { estat: intents >= 3 ? "ERROR" : "PENDENT", intents, error: String((res.reason as Error)?.message ?? res.reason).slice(0, 300) },
      });
      await prisma.invRastreig.update({ where: { id: rastreigId }, data: { ultimError: `${m.entitat.slug}: ${String((res.reason as Error)?.message ?? res.reason).slice(0, 200)}` } });
    }
    await heartbeat();
  }

  // ── 2. Enriquiment ───────────────────────────────────────────────────────────
  if (!ctl.aturar && (params.fitxes || params.fitxesPersones || params.carrecsComplets)) {
    const caducat = new Date(Date.now() - TTL.fitxa);
    const tipus: ("EMPRESA" | "PERSONA")[] = [...(params.fitxes ? ["EMPRESA" as const] : []), ...(params.fitxesPersones ? ["PERSONA" as const] : [])];
    const pendents = await prisma.invInvestigacioEntitat.findMany({
      where: {
        investigacioId, ocult: false,
        entitat: params.carrecsComplets
          ? { OR: [{ tipus: { in: tipus }, OR: [{ fitxaAt: null }, { fitxaAt: { lt: caducat } }] }, { tipus: "EMPRESA", carrecsAt: null }] }
          : { tipus: { in: tipus }, OR: [{ fitxaAt: null }, { fitxaAt: { lt: caducat } }] },
      },
      orderBy: { nivell: "asc" },
      select: { entitat: { select: { id: true, slug: true, tipus: true, fitxaAt: true, carrecsAt: true } } },
    });
    for (let i = 0; i < pendents.length && !ctl.aturar; i += LOT) {
      const lot = pendents.slice(i, i + LOT).map((p) => p.entitat);
      const res = await Promise.allSettled(lot.map(async (e) => {
        if (tipus.includes(e.tipus) && (!e.fitxaAt || e.fitxaAt < caducat)) {
          await desaFitxa(e, await fitxaDatoscif(e.slug, e.tipus));
          peticions++;
        }
        if (params.carrecsComplets && e.tipus === "EMPRESA" && !e.carrecsAt) {
          for (let pag = 1; pag <= 5; pag++) {
            const p = await carrecsDatoscif(e.slug, "EMPRESA", pag, 2);
            peticions++;
            await desaPaginaCarrecs(p);
            if (pag >= p.pagines) break;
          }
          await prisma.invEntitat.update({ where: { id: e.id }, data: { carrecsAt: new Date() } });
        }
      }));
      for (const x of res) {
        if (x.status === "rejected") {
          if (await ambBloqueig(x.reason)) return;
          errors++;
        }
      }
      await heartbeat();
    }
  }

  // ── 3. Duplicats ─────────────────────────────────────────────────────────────
  if (!ctl.aturar) await recalculaDuplicatsInvestigacio(investigacioId).catch((e) => logger.warn({ err: e }, "[investigacio] duplicats"));

  await heartbeat({
    estat: ctl.aturar ? "ATURAT" : "COMPLETAT",
    acabatAt: new Date(),
    motiuFi: ctl.aturar ? "Aturat per l'usuari" : motiuFi ?? "Frontera esgotada",
  });
}

export async function recalculaDuplicatsInvestigacio(investigacioId: string) {
  const ids = (await prisma.invInvestigacioEntitat.findMany({ where: { investigacioId }, select: { entitatId: true } })).map((m) => m.entitatId);
  return recalculaDuplicats(ids);
}

/** Expandeix un node: descarrega les seves vinculacions i afegeix els veïns a la frontera */
async function expandeix(
  investigacioId: string,
  m: { entitatId: string; nivell: number; restant: number | null; entitat: { id: string; slug: string; tipus: string } },
  params: ParametresInvestigacio
): Promise<{ limit: boolean }> {
  const res = await vinculacions(m.entitat.slug, { activo: params.activo, vinculacion: params.vinculacion });
  const ids = await desaVinculacions(res, params);
  await prisma.invEntitat.update({ where: { id: m.entitatId }, data: { vinclesAt: new Date() } });

  const veins = res.nodes.filter((n) => n.slug !== m.entitat.slug && ids.has(n.slug));
  // Veïns només a través dels links (per si la llista de nodes no els inclou)
  const slugsLinks = new Set(res.links.flatMap((l) => [l.origen, l.desti]));
  for (const s of slugsLinks) if (s !== m.entitat.slug && ids.has(s) && !veins.some((v) => v.slug === s)) veins.push({ slug: s, nom: s, tipus: "EMPRESA", uri: null, nivell: 1, fins: null, robinson: false });

  const existents = await prisma.invInvestigacioEntitat.findMany({
    where: { investigacioId, entitatId: { in: veins.map((v) => ids.get(v.slug)!) } },
    select: { entitatId: true, nivell: true, restant: true, estat: true },
  });
  const perId = new Map(existents.map((e) => [e.entitatId, e]));
  let total = await prisma.invInvestigacioEntitat.count({ where: { investigacioId } });
  let limit = false;
  const nous: Prisma.InvInvestigacioEntitatCreateManyInput[] = [];
  // Primer els de nivell 1 (relació directa) i les persones
  veins.sort((a, b) => a.nivell - b.nivell);
  for (const v of veins) {
    const entitatId = ids.get(v.slug)!;
    const restant = m.restant === null ? null : m.restant - v.nivell;
    if (restant !== null && restant < 0) continue;
    const nivell = m.nivell + v.nivell;
    const ex = perId.get(entitatId);
    if (ex) {
      const millor = ex.restant !== null && (restant === null || restant > ex.restant);
      if (millor || nivell < ex.nivell) {
        const reobre = millor && (ex.estat === "FULLA" || ex.estat === "FET") && (restant === null || restant > 0);
        await prisma.invInvestigacioEntitat.update({
          where: { investigacioId_entitatId: { investigacioId, entitatId } },
          data: { nivell: Math.min(nivell, ex.nivell), ...(millor ? { restant } : {}), ...(reobre ? { estat: "PENDENT" } : {}) },
        });
      }
      continue;
    }
    if (total >= params.maxNodes) {
      limit = true;
      continue;
    }
    nous.push({ investigacioId, entitatId, nivell, restant, estat: restant === 0 ? "FULLA" : "PENDENT" });
    total++;
  }
  if (nous.length) await prisma.invInvestigacioEntitat.createMany({ data: nous, skipDuplicates: true });
  await prisma.invInvestigacioEntitat.update({ where: { investigacioId_entitatId: { investigacioId, entitatId: m.entitatId } }, data: { estat: "FET", error: null } });
  return { limit };
}

export function rastreigActiu(rastreigId: string): boolean {
  return actius.has(rastreigId);
}
