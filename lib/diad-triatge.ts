/**
 * Dia D — incidències i sol·licituds: creació (nivell inicial, prioritat, escalat),
 * càrrega com a ElementCua i accions de triatge. NOMÉS servidor.
 */

import type { DiaDGravetat, DiaDIncidencia, DiaDNivellAmbit, DiaDPrioritat, DiaDSollicitud, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import {
  calculaEscalaAt,
  configEscalat,
  estatObert,
  estatSla,
  nivellInicial,
  nivellRetorn,
  potActuar,
  potVeure,
  prioritatPerDefecte,
  puntuacioCua,
  seguentNivell,
  codiMesa,
  dataLocal,
  instantLocal,
  type Ambit,
  type ElementTriatge,
  type Ubicacio,
} from "./diad-core";
import { tipusIncidencia, escalaDirecte } from "./diad-incidencies";
import { DIAD_ETIQUETES, type ElementCua, type KindElement } from "./diad-contracte";
import { avisaCoordinadors, coordinacionsActives, enDirecte } from "./diad";
import type { ActorDiaD } from "./diad-acces";

type Incidencia = DiaDIncidencia;
type Sollicitud = DiaDSollicitud;

/** Condició Prisma per a un àmbit. */
export function whereAmbit(a: Ambit): Record<string, unknown> {
  switch (a.nivell) {
    case "NACIONAL":
      return {};
    case "VEGUERIA":
      return { vegueriaCodi: a.vegueriaCodi ?? "__" };
    case "COMARCA":
      return { comarcaCodi: a.comarcaCodi ?? "__" };
    case "MUNICIPI":
      return { municipiIne: a.municipiIne ?? "__" };
    case "COLEGI":
      return { colegiId: a.colegiId ?? "__" };
  }
}

/** Filtre Prisma dels elements que pot veure l'actor (es reforça després amb potVeure). */
export function whereVisibles(actor: ActorDiaD): Record<string, unknown> {
  if (actor.warroom || actor.ambits.some((a) => a.nivell === "NACIONAL")) return { eleccioId: actor.eleccioId };
  const or: Record<string, unknown>[] = actor.ambits.map(whereAmbit);
  if (actor.personaId) or.push({ creadaPerPersonaId: actor.personaId });
  if (actor.clauAssignacio) or.push({ assignadaAId: actor.clauAssignacio });
  return { eleccioId: actor.eleccioId, OR: or.length ? or : [{ id: "__cap__" }] };
}

function aTriatge(kind: KindElement, x: Incidencia | Sollicitud): ElementTriatge {
  return {
    id: x.id,
    kind,
    estat: x.estat,
    nivellActual: x.nivellActual,
    prioritat: x.prioritat,
    creadaPerPersonaId: x.creadaPerPersonaId,
    assignadaAId: x.assignadaAId,
    mesaId: x.mesaId,
    colegiId: x.colegiId,
    municipiIne: x.municipiIne,
    comarcaCodi: x.comarcaCodi,
    vegueriaCodi: x.vegueriaCodi,
  };
}

export function ubicacioElement(x: { mesaId: string | null; colegiId: string | null; municipiIne: string; comarcaCodi: string | null; vegueriaCodi: string | null }): Ubicacio {
  return { mesaId: x.mesaId, colegiId: x.colegiId, municipiIne: x.municipiIne, comarcaCodi: x.comarcaCodi, vegueriaCodi: x.vegueriaCodi };
}

/** Noms de les claus d'assignació (personaId o "u:<userId>"). */
async function nomsClaus(claus: (string | null | undefined)[]): Promise<Map<string, string>> {
  const unics = Array.from(new Set(claus.filter((c): c is string => !!c)));
  const personaIds = unics.filter((c) => !c.startsWith("u:"));
  const userIds = unics.filter((c) => c.startsWith("u:")).map((c) => c.slice(2));
  const [persones, usuaris] = await Promise.all([
    personaIds.length ? prisma.diaDPersona.findMany({ where: { id: { in: personaIds } }, select: { id: true, nom: true } }) : [],
    userIds.length ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }) : [],
  ]);
  const m = new Map<string, string>();
  for (const p of persones) m.set(p.id, p.nom);
  for (const u of usuaris) m.set(`u:${u.id}`, u.name ?? "Coordinació");
  return m;
}

export interface FiltreElements {
  kind?: KindElement;
  ids?: string[];
  des?: Date | null;
  nomesOberts?: boolean;
  creadaPerPersonaId?: string;
  estat?: string[];
  limit?: number;
}

/**
 * Carrega incidències i sol·licituds visibles per a l'actor com a ElementCua, ordenades
 * per puntuació de la cua (prioritat + temps d'espera respecte del SLA).
 */
export async function carregaElements(actor: ActorDiaD, f: FiltreElements = {}, now = new Date()): Promise<ElementCua[]> {
  const base: Prisma.DiaDIncidenciaWhereInput & Prisma.DiaDSollicitudWhereInput = { ...(whereVisibles(actor) as object) };
  const extra: Record<string, unknown> = {};
  if (f.ids?.length) extra.id = { in: f.ids };
  if (f.des) extra.updatedAt = { gt: f.des };
  if (f.nomesOberts) extra.estat = { in: ["OBERTA", "PRESA", "EN_CURS"] };
  else if (f.estat?.length) extra.estat = { in: f.estat };
  if (f.creadaPerPersonaId) extra.creadaPerPersonaId = f.creadaPerPersonaId;
  const where = { AND: [base, extra] };
  const take = Math.min(f.limit ?? 300, 1000);
  const [incs, sols] = await Promise.all([
    f.kind === "SOLLICITUD" ? [] : prisma.diaDIncidencia.findMany({ where: where as Prisma.DiaDIncidenciaWhereInput, orderBy: { updatedAt: "desc" }, take, include: { _count: { select: { fitxers: true } } } }),
    f.kind === "INCIDENCIA" ? [] : prisma.diaDSollicitud.findMany({ where: where as Prisma.DiaDSollicitudWhereInput, orderBy: { updatedAt: "desc" }, take }),
  ]);
  return construeixElements(actor, incs, sols, now);
}

export async function construeixElements(
  actor: ActorDiaD,
  incs: (Incidencia & { _count?: { fitxers: number } })[],
  sols: Sollicitud[],
  now = new Date()
): Promise<ElementCua[]> {
  const cfg = configEscalat(actor.eleccio.configEscalat);
  const totes = [...incs.map((x) => ({ kind: "INCIDENCIA" as const, x })), ...sols.map((x) => ({ kind: "SOLLICITUD" as const, x }))].filter(({ kind, x }) => potVeure(actor, aTriatge(kind, x)));
  const mesaIds = Array.from(new Set(totes.map((t) => t.x.mesaId).filter((m): m is string => !!m)));
  const colegiIds = Array.from(new Set(totes.map((t) => t.x.colegiId).filter((c): c is string => !!c)));
  const veuIntern = actor.warroom || actor.ambits.length > 0;
  const [meses, colegis, noms, darrers] = await Promise.all([
    mesaIds.length ? prisma.diaDMesa.findMany({ where: { id: { in: mesaIds } }, select: { id: true, municipiIne: true, districte: true, seccio: true, mesa: true } }) : [],
    colegiIds.length ? prisma.diaDColegi.findMany({ where: { id: { in: colegiIds } }, select: { id: true, nom: true } }) : [],
    nomsClaus(totes.flatMap((t) => [t.x.creadaPerPersonaId, t.x.assignadaAId])),
    totes.length
      ? prisma.diaDMissatgeFil.findMany({
          where: {
            OR: [{ incidenciaId: { in: totes.filter((t) => t.kind === "INCIDENCIA").map((t) => t.x.id) } }, { sollicitudId: { in: totes.filter((t) => t.kind === "SOLLICITUD").map((t) => t.x.id) } }],
            ...(veuIntern ? {} : { intern: false }),
          },
          orderBy: { createdAt: "desc" },
          select: { incidenciaId: true, sollicitudId: true, text: true, autorNom: true, createdAt: true },
          take: 2000,
        })
      : [],
  ]);
  const codiDe = new Map(meses.map((m) => [m.id, codiMesa(m)]));
  const colegiDe = new Map(colegis.map((c) => [c.id, c.nom]));
  const darrer = new Map<string, { text: string; autor: string | null; at: string }>();
  for (const d of darrers) {
    const k = d.incidenciaId ?? d.sollicitudId!;
    if (!darrer.has(k)) darrer.set(k, { text: d.text.slice(0, 200), autor: d.autorNom, at: d.createdAt.toISOString() });
  }
  const out: ElementCua[] = totes.map(({ kind, x }) => {
    const t = aTriatge(kind, x);
    const inc = kind === "INCIDENCIA" ? (x as Incidencia & { _count?: { fitxers: number } }) : null;
    const sol = kind === "SOLLICITUD" ? (x as Sollicitud) : null;
    const persona = (k: string | null) => (k ? { id: k, nom: noms.get(k) ?? "—" } : null);
    return {
      kind,
      id: x.id,
      codi: inc ? inc.codi : sol!.tipus,
      titol: inc ? inc.titol : DIAD_ETIQUETES.tipusSollicitud[sol!.tipus],
      descripcio: inc ? inc.descripcio : sol!.descripcio,
      gravetat: inc ? inc.gravetat : null,
      prioritat: x.prioritat,
      estat: x.estat,
      nivellActual: x.nivellActual,
      escalats: x.escalats,
      mesaId: x.mesaId,
      mesaCodi: x.mesaId ? codiDe.get(x.mesaId) ?? null : null,
      colegiId: x.colegiId,
      colegiNom: x.colegiId ? colegiDe.get(x.colegiId) ?? null : null,
      municipiIne: x.municipiIne,
      creadaPer: persona(x.creadaPerPersonaId),
      assignadaA: persona(x.assignadaAId),
      ...(inc ? { protestaFormulada: inc.protestaFormulada, consignadaActa: inc.consignadaActa, reclamacioJE: inc.reclamacioJE, ocorregudaAt: inc.ocorregudaAt.toISOString() } : { incidenciaId: sol!.incidenciaId }),
      resolucio: inc ? inc.resolucio : null,
      sla: estatSla(x, cfg, now),
      puntuacio: Math.round(puntuacioCua(x, cfg, now) * 10) / 10,
      darrerMissatge: darrer.get(x.id) ?? null,
      fitxers: inc?._count?.fitxers ?? 0,
      createdAt: x.createdAt.toISOString(),
      updatedAt: x.updatedAt.toISOString(),
      escalaAt: x.escalaAt?.toISOString() ?? null,
      presaAt: x.presaAt?.toISOString() ?? null,
      primeraRespostaAt: x.primeraRespostaAt?.toISOString() ?? null,
      resoltaAt: x.resoltaAt?.toISOString() ?? null,
      permisos: {
        actuar: potActuar(actor, t, "estat"),
        respondre: potActuar(actor, t, "respondre"),
        cancellar: kind === "SOLLICITUD" && estatObert(x.estat) && potActuar(actor, t, "cancellar"),
        retornar: potActuar(actor, t, "retornar") && x.nivellActual !== "COLEGI",
      },
      versio: x.updatedAt.toISOString(),
    };
  });
  return out.sort((a, b) => b.puntuacio - a.puntuacio || b.createdAt.localeCompare(a.createdAt));
}

export async function carregaElement(actor: ActorDiaD, kind: KindElement, id: string): Promise<ElementCua | null> {
  const r = await carregaElements(actor, { kind, ids: [id], limit: 1 });
  return r[0] ?? null;
}

/** Resum de la cua (KPI de la safata). */
export function resumCua(items: ElementCua[], actor: ActorDiaD, now = new Date()) {
  const oberts = items.filter((i) => estatObert(i.estat));
  const avui = dataLocal(now);
  const respostes = items.filter((i) => i.primeraRespostaAt).map((i) => (Date.parse(i.primeraRespostaAt!) - Date.parse(i.createdAt)) / 60000);
  return {
    obertes: oberts.length,
    vencudes: oberts.filter((i) => i.sla.vencut).length,
    senseAssignar: oberts.filter((i) => !i.assignadaA).length,
    meves: oberts.filter((i) => i.assignadaA && i.assignadaA.id === actor.clauAssignacio).length,
    escalades: oberts.filter((i) => i.escalats > 0).length,
    resoltesAvui: items.filter((i) => i.resoltaAt && dataLocal(new Date(i.resoltaAt)) === avui).length,
    tempsMitjaPrimeraRespostaMin: respostes.length ? Math.round((respostes.reduce((a, b) => a + b, 0) / respostes.length) * 10) / 10 : null,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Creació
// ═══════════════════════════════════════════════════════════════════════════

/** L'escrutini és en curs (per pujar la prioritat): elecció en ESCRUTINI o passat el tancament el dia D. */
export function escrutiniEnCurs(e: { estat: string; data: Date; horaTancament: string }, now = new Date()): boolean {
  if (e.estat === "ESCRUTINI") return true;
  return dataLocal(now) === dataLocal(new Date(`${e.data.toISOString().slice(0, 10)}T12:00:00Z`)) && now >= instantLocal(e.data, e.horaTancament);
}

/**
 * Creació idempotent per clientId quan no hi ha restricció única que ho garanteixi (elements
 * creats per un usuari de Clio o pel sistema: creadaPerPersonaId null → els NULL no xoquen a
 * l'índex únic). Comprovació i inserció sota un bloqueig transaccional per clau.
 */
async function creaIdempotent<T>(clau: string | null, troba: (tx: Prisma.TransactionClient) => Promise<T | null>, crea: (tx: Prisma.TransactionClient) => Promise<T>): Promise<{ fila: T; duplicat: boolean }> {
  if (!clau) return { fila: await crea(prisma), duplicat: false };
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${clau}))`;
    const ja = await troba(tx);
    if (ja) return { fila: ja, duplicat: true };
    return { fila: await crea(tx), duplicat: false };
  });
}

export interface NovaIncidencia {
  clientId: string | null;
  codi: string;
  ubicacio: Ubicacio & { municipiIne: string };
  descripcio?: string | null;
  gravetat?: DiaDGravetat;
  fase?: Incidencia["fase"];
  protestaFormulada?: boolean;
  consignadaActa?: boolean;
  reclamacioJE?: boolean;
  ocorregudaAt?: Date;
  creadaPerPersonaId?: string | null;
  creadaPerUserId?: string | null;
  prioritaria?: boolean;
}

/**
 * Crea una incidència (idempotent per clientId i autor). Calcula nivell inicial, prioritat i
 * escalaAt; avisa els coordinadors si és greu.
 */
export async function creaIncidencia(eleccio: { id: string; estat: string; data: Date; horaTancament: string; configEscalat: unknown }, n: NovaIncidencia, now = new Date()): Promise<{ incidencia: Incidencia; duplicat: boolean }> {
  if (n.clientId) {
    const existent = await prisma.diaDIncidencia.findFirst({
      where: n.creadaPerPersonaId ? { creadaPerPersonaId: n.creadaPerPersonaId, clientId: n.clientId } : { eleccioId: eleccio.id, creadaPerUserId: n.creadaPerUserId ?? null, clientId: n.clientId },
    });
    if (existent) return { incidencia: existent, duplicat: true };
  }
  const tipus = tipusIncidencia(n.codi);
  const gravetat = n.gravetat ?? tipus?.gravetat ?? "MITJANA";
  const coords = await coordinacionsActives(eleccio.id);
  const nivell = nivellInicial(n.ubicacio, coords, now);
  const prioritat = prioritatPerDefecte({ kind: "INCIDENCIA", gravetat }, { escrutini: escrutiniEnCurs(eleccio, now), mesaPrioritaria: n.prioritaria });
  const cfg = configEscalat(eleccio.configEscalat);
  const clauInc = n.clientId && !n.creadaPerPersonaId ? `diad-inc:${eleccio.id}:${n.creadaPerUserId ?? "-"}:${n.clientId}` : null;
  try {
    const { fila: incidencia, duplicat: jaCreada } = await creaIdempotent(clauInc, (tx) => tx.diaDIncidencia.findFirst({ where: { eleccioId: eleccio.id, creadaPerPersonaId: null, creadaPerUserId: n.creadaPerUserId ?? null, clientId: n.clientId } }), (tx) => tx.diaDIncidencia.create({
      data: {
        eleccioId: eleccio.id,
        mesaId: n.ubicacio.mesaId ?? null,
        colegiId: n.ubicacio.colegiId ?? null,
        municipiIne: n.ubicacio.municipiIne,
        comarcaCodi: n.ubicacio.comarcaCodi ?? null,
        vegueriaCodi: n.ubicacio.vegueriaCodi ?? null,
        creadaPerPersonaId: n.creadaPerPersonaId ?? null,
        creadaPerUserId: n.creadaPerUserId ?? null,
        codi: n.codi,
        titol: tipus?.titol ?? "Incidència",
        gravetat,
        fase: n.fase ?? tipus?.fase ?? "VOTACIO",
        descripcio: n.descripcio ?? "",
        protestaFormulada: n.protestaFormulada ?? false,
        consignadaActa: n.consignadaActa ?? false,
        reclamacioJE: n.reclamacioJE ?? false,
        prioritat,
        nivellActual: nivell,
        escalaAt: calculaEscalaAt(prioritat, cfg, now),
        clientId: n.clientId,
        ocorregudaAt: n.ocorregudaAt ?? now,
      },
    }));
    if (jaCreada) return { incidencia, duplicat: true };
    if (gravetat === "CRITICA" || gravetat === "ALTA" || (tipus && escalaDirecte(tipus))) {
      await avisaCoordinadors(eleccio.id, n.ubicacio, nivell, { titol: `Incidència ${DIAD_ETIQUETES.gravetat[gravetat].toLowerCase()}: ${incidencia.titol}`, url: "/dia-d", entitatId: incidencia.id }, { whatsapp: gravetat === "CRITICA" });
    }
    return { incidencia, duplicat: false };
  } catch (err) {
    if ((err as { code?: string }).code === "P2002" && n.clientId) {
      const existent = await prisma.diaDIncidencia.findFirst({ where: { creadaPerPersonaId: n.creadaPerPersonaId ?? null, clientId: n.clientId } });
      if (existent) return { incidencia: existent, duplicat: true };
    }
    throw err;
  }
}

export interface NovaSollicitud {
  clientId: string | null;
  tipus: Sollicitud["tipus"];
  urgent?: boolean;
  ubicacio: Ubicacio & { municipiIne: string };
  descripcio?: string | null;
  creadaPerPersonaId?: string | null;
  creadaPerUserId?: string | null;
  prioritaria?: boolean;
  prioritat?: DiaDPrioritat;
}

export async function creaSollicitud(eleccio: { id: string; estat: string; data: Date; horaTancament: string; configEscalat: unknown }, n: NovaSollicitud, now = new Date()): Promise<{ sollicitud: Sollicitud; duplicat: boolean }> {
  if (n.clientId) {
    const existent = await prisma.diaDSollicitud.findFirst({
      where: n.creadaPerPersonaId ? { creadaPerPersonaId: n.creadaPerPersonaId, clientId: n.clientId } : { eleccioId: eleccio.id, creadaPerUserId: n.creadaPerUserId ?? null, clientId: n.clientId },
    });
    if (existent) return { sollicitud: existent, duplicat: true };
  }
  const coords = await coordinacionsActives(eleccio.id);
  const nivell = nivellInicial(n.ubicacio, coords, now);
  const prioritat = n.prioritat ?? prioritatPerDefecte({ kind: "SOLLICITUD", tipus: n.tipus }, { urgent: n.urgent, escrutini: escrutiniEnCurs(eleccio, now), mesaPrioritaria: n.prioritaria });
  const cfg = configEscalat(eleccio.configEscalat);
  const clauSol = n.clientId && !n.creadaPerPersonaId ? `diad-sol:${eleccio.id}:${n.creadaPerUserId ?? "-"}:${n.clientId}` : null;
  try {
    const { fila: sollicitud, duplicat: jaCreada } = await creaIdempotent(clauSol, (tx) => tx.diaDSollicitud.findFirst({ where: { eleccioId: eleccio.id, creadaPerPersonaId: null, creadaPerUserId: n.creadaPerUserId ?? null, clientId: n.clientId } }), (tx) => tx.diaDSollicitud.create({
      data: {
        eleccioId: eleccio.id,
        mesaId: n.ubicacio.mesaId ?? null,
        colegiId: n.ubicacio.colegiId ?? null,
        municipiIne: n.ubicacio.municipiIne,
        comarcaCodi: n.ubicacio.comarcaCodi ?? null,
        vegueriaCodi: n.ubicacio.vegueriaCodi ?? null,
        creadaPerPersonaId: n.creadaPerPersonaId ?? null,
        creadaPerUserId: n.creadaPerUserId ?? null,
        tipus: n.tipus,
        prioritat,
        descripcio: n.descripcio ?? null,
        nivellActual: nivell,
        escalaAt: calculaEscalaAt(prioritat, cfg, now),
        clientId: n.clientId,
      },
    }));
    if (jaCreada) return { sollicitud, duplicat: true };
    if (prioritat === "URGENT" || prioritat === "ALTA") {
      await avisaCoordinadors(eleccio.id, n.ubicacio, nivell, { titol: `Sol·licitud ${prioritat === "URGENT" ? "urgent" : ""}: ${DIAD_ETIQUETES.tipusSollicitud[n.tipus]}`, url: "/dia-d", entitatId: sollicitud.id }, { whatsapp: prioritat === "URGENT" });
    }
    return { sollicitud, duplicat: false };
  } catch (err) {
    if ((err as { code?: string }).code === "P2002" && n.clientId) {
      const existent = await prisma.diaDSollicitud.findFirst({ where: { creadaPerPersonaId: n.creadaPerPersonaId ?? null, clientId: n.clientId } });
      if (existent) return { sollicitud: existent, duplicat: true };
    }
    throw err;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Escalat (manual i automàtic)
// ═══════════════════════════════════════════════════════════════════════════

export type ResultatEscalat = { escalat: true; de: DiaDNivellAmbit; a: DiaDNivellAmbit; senseCoordinador: boolean } | { escalat: false; motiu: string };

/**
 * Escala un element al nivell següent amb UPDATE atòmic (condicionat a l'estat llegit).
 * `motiu`: TIMEOUT (cron), MANUAL, SENSE_COORDINADOR o RETORN (baixa de nivell).
 */
export async function escalaElement(
  eleccio: { id: string; configEscalat: unknown; estat: string },
  kind: KindElement,
  x: Pick<Incidencia, "id" | "nivellActual" | "escalaAt" | "prioritat" | "mesaId" | "colegiId" | "municipiIne" | "comarcaCodi" | "vegueriaCodi" | "escalats" | "estat" | "updatedAt">,
  motiu: "TIMEOUT" | "MANUAL" | "RETORN",
  autor: { personaId?: string | null; userId?: string | null } = {},
  now = new Date()
): Promise<ResultatEscalat> {
  const coords = await coordinacionsActives(eleccio.id);
  const u = ubicacioElement(x);
  const cfg = configEscalat(eleccio.configEscalat);
  let desti: DiaDNivellAmbit;
  let senseCoordinador = false;
  if (motiu === "RETORN") {
    const r = nivellRetorn(x.nivellActual, u, coords, now);
    if (!r) return { escalat: false, motiu: "No hi ha cap nivell inferior amb coordinador" };
    desti = r;
  } else {
    const s = seguentNivell(x.nivellActual, u, coords, now);
    if (!s) return { escalat: false, motiu: "Ja és al nivell nacional" };
    desti = s.nivell;
    senseCoordinador = s.senseCoordinador;
  }
  const data = {
    nivellActual: desti,
    escalats: motiu === "RETORN" ? x.escalats : { increment: 1 },
    escalaAt: desti === "NACIONAL" || !estatObert(x.estat) ? null : calculaEscalaAt(x.prioritat, cfg, now),
    // En escalar, l'element torna a la safata del nou nivell (sense assignar)
    ...(motiu !== "RETORN" ? { assignadaAId: null, estat: x.estat === "PRESA" || x.estat === "EN_CURS" ? ("OBERTA" as const) : x.estat, presaAt: null } : {}),
  };
  const cond = motiu === "TIMEOUT" ? { id: x.id, nivellActual: x.nivellActual, escalaAt: x.escalaAt } : { id: x.id, updatedAt: x.updatedAt };
  const res =
    kind === "INCIDENCIA"
      ? await prisma.diaDIncidencia.updateMany({ where: cond, data: data as Prisma.DiaDIncidenciaUpdateManyMutationInput })
      : await prisma.diaDSollicitud.updateMany({ where: cond, data: data as Prisma.DiaDSollicitudUpdateManyMutationInput });
  if (res.count !== 1) return { escalat: false, motiu: "L'element ha canviat mentrestant" };
  await prisma.diaDEscalat.create({
    data: {
      entitat: kind,
      entitatId: x.id,
      deNivell: x.nivellActual,
      aNivell: desti,
      motiu: senseCoordinador && motiu === "TIMEOUT" ? "SENSE_COORDINADOR" : motiu,
      perPersonaId: autor.personaId ?? null,
      perUserId: autor.userId ?? null,
    },
  });
  if (motiu !== "RETORN") {
    const urgent = x.prioritat === "URGENT" || x.escalats + 1 >= 2;
    await avisaCoordinadors(
      eleccio.id,
      u,
      desti,
      { titol: `${kind === "INCIDENCIA" ? "Incidència" : "Sol·licitud"} escalada (${desti.toLowerCase()})`, cos: motiu === "TIMEOUT" ? "Ningú no l'ha atesa a temps al nivell anterior" : "Escalada manualment", url: "/dia-d", entitatId: x.id },
      { whatsapp: urgent }
    );
  }
  return { escalat: true, de: x.nivellActual, a: desti, senseCoordinador };
}

/** Historial d'escalades d'un element. */
export async function historialEscalat(kind: KindElement, id: string) {
  const rows = await prisma.diaDEscalat.findMany({ where: { entitat: kind, entitatId: id }, orderBy: { at: "asc" } });
  return rows.map((r) => ({ deNivell: r.deNivell, aNivell: r.aNivell, motiu: r.motiu, at: r.at.toISOString() }));
}

export { enDirecte };
