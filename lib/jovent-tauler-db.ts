/**
 * Tauler kanban del Jovent — part amb BD. NOMÉS servidor.
 * Còpia de lib/parlament-espai-tauler-db.ts per a un tauler únic (sense espai):
 * reutilitza la part pura (lib/parlament-espai-tauler.ts) i els mateixos DTO,
 * de manera que els components del tauler parlamentari serveixen tal qual.
 * Els membres són les persones que poden entrar al mòdul Jovent.
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { ROLS_ADMIN } from "./roles";
import { diaISO, type ActivitatNova, type TascaSnapshot } from "./parlament-espai-activitat";
import {
  DEFAULT_COLUMNES,
  sprintStats,
  type ColumnaDTO,
  type MembreTauler,
  type SprintDTO,
  type TascaDetallDTO,
  type TascaDTO,
  type TaulerDTO,
} from "./parlament-espai-tauler";

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

export const TASCA_SELECT = {
  id: true,
  numero: true,
  titol: true,
  tipus: true,
  prioritat: true,
  punts: true,
  etiquetes: true,
  dataLimit: true,
  columnaId: true,
  sprintId: true,
  ordre: true,
  completadaAt: true,
  arxivadaAt: true,
  createdAt: true,
  descripcio: true,
  assignats: { select: { user: { select: { id: true, name: true } } } },
  subtasques: { select: { feta: true } },
  _count: { select: { comentaris: true } },
} satisfies Prisma.JoventTascaSelect;

type TascaRow = Prisma.JoventTascaGetPayload<{ select: typeof TASCA_SELECT }>;

export function tascaDTO(t: TascaRow): TascaDTO {
  return {
    id: t.id,
    numero: t.numero,
    titol: t.titol,
    tipus: t.tipus,
    prioritat: t.prioritat,
    punts: t.punts,
    etiquetes: t.etiquetes,
    dataLimit: iso(t.dataLimit),
    columnaId: t.columnaId,
    sprintId: t.sprintId,
    ordre: t.ordre,
    completadaAt: iso(t.completadaAt),
    createdAt: t.createdAt.toISOString(),
    assignats: t.assignats.map((a) => a.user).sort((a, b) => a.name.localeCompare(b.name)),
    subtasques: { total: t.subtasques.length, fetes: t.subtasques.filter((s) => s.feta).length },
    comentaris: t._count.comentaris,
    teDescripcio: !!t.descripcio?.trim(),
    arxivadaAt: iso(t.arxivadaAt),
  };
}

function sprintDTO(s: {
  id: string; nom: string; objectiu: string | null; dataInici: Date | null; dataFi: Date | null;
  estat: SprintDTO["estat"]; iniciatAt: Date | null; tancatAt: Date | null;
}): SprintDTO {
  return {
    id: s.id, nom: s.nom, objectiu: s.objectiu, estat: s.estat,
    dataInici: iso(s.dataInici), dataFi: iso(s.dataFi), iniciatAt: iso(s.iniciatAt), tancatAt: iso(s.tancatAt),
  };
}

/** Crea les columnes per defecte si el tauler encara no en té. */
export async function ensureColumnes(): Promise<void> {
  const n = await prisma.joventColumna.count();
  if (n > 0) return;
  await prisma.joventColumna.createMany({
    data: DEFAULT_COLUMNES.map((c, i) => ({ nom: c.nom, color: c.color, finalitza: c.finalitza, limitWip: c.limitWip, ordre: (i + 1) * 1000 })),
  });
}

/**
 * Persones del Jovent que poden rebre targetes: usuaris actius de Clio (no
 * exclusius de municipi ni MCP) que són administradors o responsables actius,
 * excepte els que tenen la secció Jovent o el tauler desactivats.
 */
async function membresIds(ids?: string[]): Promise<MembreTauler[]> {
  const rows = await prisma.user.findMany({
    where: {
      ...(ids && { id: { in: ids } }),
      active: true,
      municipiOnly: false,
      mcpOnly: false,
      OR: [{ role: { in: [...ROLS_ADMIN] } }, { joventResponsable: { actiu: true } }],
    },
    select: { id: true, name: true, role: true },
    orderBy: { name: "asc" },
  });
  const noAdmins = rows.filter((u) => !(ROLS_ADMIN as readonly string[]).includes(u.role)).map((u) => u.id);
  const vetats = new Set<string>();
  if (noAdmins.length) {
    const [perms, ocults] = await Promise.all([
      prisma.userPermission.findMany({
        where: { userId: { in: noAdmins }, key: { in: ["jovent", "jovent.tauler"] }, level: "NONE" },
        select: { userId: true },
      }),
      prisma.userModulePermission.findMany({
        where: { userId: { in: noAdmins }, module: { in: ["jovent", "jovent.tauler"] }, visible: false },
        select: { userId: true },
      }),
    ]);
    for (const p of [...perms, ...ocults]) vetats.add(p.userId);
  }
  return rows.filter((u) => !vetats.has(u.id)).map((u) => ({ id: u.id, name: u.name }));
}

export async function membresTauler(): Promise<MembreTauler[]> {
  return membresIds();
}

/** Filtra els ids que són membres del tauler (la resta es descarten). */
export async function filtraMembres(ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const ok = new Set((await membresIds(Array.from(new Set(ids)))).map((m) => m.id));
  return Array.from(new Set(ids)).filter((id) => ok.has(id));
}

/** Tot el que necessita el tauler: columnes, sprints oberts, targetes vives, membres. */
export async function carregaTauler(): Promise<TaulerDTO> {
  await ensureColumnes();
  const [columnes, sprints, tancats, tasques, membres] = await Promise.all([
    prisma.joventColumna.findMany({ orderBy: { ordre: "asc" } }),
    prisma.joventSprint.findMany({
      where: { estat: { not: "TANCAT" } },
      orderBy: [{ estat: "asc" }, { createdAt: "asc" }],
    }),
    prisma.joventSprint.findMany({
      where: { estat: "TANCAT" },
      orderBy: { tancatAt: "desc" },
      take: 12,
      include: { tasques: { select: { punts: true, completadaAt: true, columna: { select: { finalitza: true } } } } },
    }),
    prisma.joventTasca.findMany({
      where: { arxivadaAt: null, OR: [{ sprintId: null }, { sprint: { estat: { not: "TANCAT" } } }] },
      select: TASCA_SELECT,
      orderBy: { ordre: "asc" },
    }),
    membresTauler(),
  ]);

  return {
    columnes: columnes.map(
      (c): ColumnaDTO => ({ id: c.id, nom: c.nom, color: c.color, ordre: c.ordre, limitWip: c.limitWip, finalitza: c.finalitza })
    ),
    // ACTIU primer (l'enum s'ordena per declaració: PLANIFICAT < ACTIU)
    sprints: sprints.map(sprintDTO).sort((a, b) => (a.estat === "ACTIU" ? -1 : b.estat === "ACTIU" ? 1 : 0)),
    sprintsTancats: tancats.map(({ tasques: ts, ...s }) => {
      const st = sprintStats(ts.map((t) => ({ punts: t.punts, completadaAt: t.completadaAt, finalitzada: t.columna.finalitza })));
      // L'abast es desa en tancar: les targetes pendents ja no hi són però formaven part del compromís
      const total = Math.max(st.total, s.targetesCompromeses ?? 0);
      const punts = Math.max(st.punts, s.puntsCompromesos ?? 0);
      return {
        ...sprintDTO(s),
        stats: { ...st, total, punts, progres: punts > 0 ? st.puntsFets / punts : total > 0 ? st.fetes / total : 0 },
      };
    }),
    tasques: tasques.map(tascaDTO),
    membres,
  };
}

/** Detall d'una targeta. */
export async function carregaTasca(id: string): Promise<TascaDetallDTO | null> {
  const t = await prisma.joventTasca.findFirst({
    where: { id },
    select: {
      ...TASCA_SELECT,
      updatedAt: true,
      sprint: { select: { id: true, nom: true, estat: true } },
      activitats: {
        select: { id: true, tipus: true, dades: true, createdAt: true, actor: { select: { id: true, name: true } } },
        orderBy: { createdAt: "desc" },
        take: 100,
      },
      creador: { select: { id: true, name: true } },
      subtasques: {
        select: { id: true, titol: true, feta: true, ordre: true, assignat: { select: { id: true, name: true } } },
        orderBy: { ordre: "asc" },
      },
      comentaris: {
        select: { id: true, text: true, createdAt: true, autor: { select: { id: true, name: true } } },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!t) return null;
  const base = tascaDTO({ ...t, subtasques: t.subtasques.map((s) => ({ feta: s.feta })) });
  return {
    ...base,
    descripcio: t.descripcio,
    creador: t.creador,
    updatedAt: t.updatedAt.toISOString(),
    llistaSubtasques: t.subtasques,
    llistaComentaris: t.comentaris.map((c) => ({ ...c, createdAt: c.createdAt.toISOString() })),
    activitat: t.activitats.map((a) => ({
      ...a,
      createdAt: a.createdAt.toISOString(),
    })),
    sprintTancat: t.sprint?.estat === "TANCAT" ? { id: t.sprint.id, nom: t.sprint.nom } : null,
  };
}

// ─── Historial d'activitat ───────────────────────────────────────────────────

type Db = Prisma.TransactionClient | typeof prisma;

/** Instantània de la targeta per calcular l'historial (null si no existeix). */
export async function snapshotTasca(db: Db, id: string): Promise<TascaSnapshot | null> {
  const t = await db.joventTasca.findFirst({
    where: { id },
    select: {
      titol: true, prioritat: true, tipus: true, punts: true, dataLimit: true,
      columna: { select: { id: true, nom: true } },
      sprint: { select: { id: true, nom: true } },
      assignats: { select: { user: { select: { id: true, name: true } } } },
    },
  });
  if (!t) return null;
  return {
    titol: t.titol,
    columna: t.columna,
    sprint: t.sprint,
    prioritat: t.prioritat,
    tipus: t.tipus,
    punts: t.punts,
    dataLimit: diaISO(t.dataLimit),
    assignats: t.assignats.map((a) => a.user),
  };
}

/** Desa esdeveniments de l'historial d'una targeta. */
export async function registraActivitat(
  db: Db,
  ctx: { tascaId: string; actorId: string | null },
  items: ActivitatNova[]
): Promise<void> {
  if (!items.length) return;
  const base = Date.now();
  await db.joventTascaActivitat.createMany({
    data: items.map((a, i) => ({
      tascaId: ctx.tascaId,
      actorId: ctx.actorId,
      tipus: a.tipus,
      dades: (a.dades ?? undefined) as Prisma.InputJsonValue | undefined,
      usuariId: a.usuariId ?? null,
      // Mil·lisegons correlatius: conserva l'ordre dins d'un mateix canvi
      createdAt: new Date(base + i),
    })),
  });
}

/** Número correlatiu següent de targeta. */
export async function seguentNumero(db: Db = prisma): Promise<number> {
  const max = await db.joventTasca.aggregate({ _max: { numero: true } });
  return (max._max.numero ?? 0) + 1;
}

/** Ordre per afegir una targeta al final d'una columna/llista. */
export async function ordreFinal(where: Prisma.JoventTascaWhereInput): Promise<number> {
  const last = await prisma.joventTasca.findFirst({ where, orderBy: { ordre: "desc" }, select: { ordre: true } });
  return (last?.ordre ?? 0) + 1000;
}

/**
 * Crea una targeta amb el número correlatiu següent. La numeració es
 * serialitza amb un bloqueig consultiu de PostgreSQL (alliberat en
 * acabar la transacció): sense ell, 5-6 creacions alhora esgotaven els
 * reintents i alguna rebia un 409. Els reintents queden com a xarxa de
 * seguretat. null si no ho ha aconseguit.
 */
export async function creaTascaNumerada(
  data: Omit<Prisma.JoventTascaUncheckedCreateInput, "numero">
): Promise<TascaRow | null> {
  for (let intent = 0; intent < 4; intent++) {
    try {
      return await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"jovent-tasca"}))`;
        return tx.joventTasca.create({
          data: { ...data, numero: await seguentNumero(tx) },
          select: TASCA_SELECT,
        });
      });
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002") throw e;
    }
  }
  return null;
}

/** Primera columna (estat inicial) del tauler. */
export async function columnaInicial() {
  await ensureColumnes();
  return prisma.joventColumna.findFirst({ orderBy: { ordre: "asc" }, select: { id: true, finalitza: true } });
}
