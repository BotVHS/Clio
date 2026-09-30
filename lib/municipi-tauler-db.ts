/**
 * Tauler kanban dels espais municipals — part amb BD. NOMÉS servidor.
 * Tota consulta va filtrada per espai: cap id rebut del client s'usa sense
 * comprovar que pertany a l'espai de la ruta.
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { diaISO, type ActivitatNova, type TascaSnapshot } from "./municipi-activitat";
import {
  DEFAULT_COLUMNES,
  sprintStats,
  type ColumnaDTO,
  type MembreTauler,
  type SprintDTO,
  type TascaDetallDTO,
  type TascaDTO,
  type TaulerDTO,
} from "./municipi-tauler";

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
  decretId: true,
  createdAt: true,
  descripcio: true,
  assignats: { select: { user: { select: { id: true, name: true } } } },
  subtasques: { select: { feta: true } },
  _count: { select: { comentaris: true } },
} satisfies Prisma.MunicipiTascaSelect;

type TascaRow = Prisma.MunicipiTascaGetPayload<{ select: typeof TASCA_SELECT }>;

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
    teDecret: !!t.decretId,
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

/** Crea les columnes per defecte si l'espai encara no en té. */
export async function ensureColumnes(espaiId: string): Promise<void> {
  const n = await prisma.municipiColumna.count({ where: { espaiId } });
  if (n > 0) return;
  await prisma.municipiColumna.createMany({
    data: DEFAULT_COLUMNES.map((c, i) => ({ espaiId, nom: c.nom, color: c.color, finalitza: c.finalitza, limitWip: c.limitWip, ordre: (i + 1) * 1000 })),
  });
}

/** Membres de l'espai que poden rebre targetes. */
export async function membresTauler(espaiId: string): Promise<MembreTauler[]> {
  const rows = await prisma.municipiMembre.findMany({
    where: { espaiId, user: { active: true } },
    select: { user: { select: { id: true, name: true } } },
    orderBy: { user: { name: "asc" } },
  });
  return rows.map((r) => r.user);
}

/** Filtra els ids que són membres de l'espai (la resta es descarten). */
export async function filtraMembres(espaiId: string, ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const rows = await prisma.municipiMembre.findMany({
    where: { espaiId, userId: { in: ids } },
    select: { userId: true },
  });
  const ok = new Set(rows.map((r) => r.userId));
  return Array.from(new Set(ids)).filter((id) => ok.has(id));
}

/** Tot el que necessita el tauler: columnes, sprints oberts, targetes vives, membres. */
export async function carregaTauler(espaiId: string): Promise<TaulerDTO> {
  await ensureColumnes(espaiId);
  const [columnes, sprints, tancats, tasques, membres] = await Promise.all([
    prisma.municipiColumna.findMany({ where: { espaiId }, orderBy: { ordre: "asc" } }),
    prisma.municipiSprint.findMany({
      where: { espaiId, estat: { not: "TANCAT" } },
      orderBy: [{ estat: "asc" }, { createdAt: "asc" }],
    }),
    prisma.municipiSprint.findMany({
      where: { espaiId, estat: "TANCAT" },
      orderBy: { tancatAt: "desc" },
      take: 12,
      include: { tasques: { select: { punts: true, completadaAt: true, columna: { select: { finalitza: true } } } } },
    }),
    prisma.municipiTasca.findMany({
      where: { espaiId, arxivadaAt: null, OR: [{ sprintId: null }, { sprint: { estat: { not: "TANCAT" } } }] },
      select: TASCA_SELECT,
      orderBy: { ordre: "asc" },
    }),
    membresTauler(espaiId),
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

/** Substitueix els títols de decret de l'activitat per un text genèric. */
function amagaDecret(dades: Prisma.JsonValue): Prisma.JsonValue {
  if (!dades || typeof dades !== "object" || Array.isArray(dades)) return dades;
  const d = dades as Record<string, Prisma.JsonValue>;
  return { ...d, de: d.de ? "un decret" : null, a: d.a ? "un decret" : null };
}

/**
 * Detall d'una targeta. `veuDecrets`: si qui mira no té accés als decrets, del
 * decret vinculat només se'n diu que existeix (teDecret), sense títol ni id.
 */
export async function carregaTasca(espaiId: string, id: string, veuDecrets: boolean): Promise<TascaDetallDTO | null> {
  const t = await prisma.municipiTasca.findFirst({
    where: { id, espaiId },
    select: {
      ...TASCA_SELECT,
      updatedAt: true,
      sprint: { select: { id: true, nom: true, estat: true } },
      decret: { select: { id: true, titol: true, numero: true, data: true, espaiId: true } },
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
      // Sense accés als decrets, l'historial no n'ha de revelar el títol
      dades: !veuDecrets && a.tipus === "DECRET" ? amagaDecret(a.dades) : a.dades,
      createdAt: a.createdAt.toISOString(),
    })),
    decret:
      veuDecrets && t.decret && t.decret.espaiId === espaiId
        ? { id: t.decret.id, titol: t.decret.titol, numero: t.decret.numero, data: t.decret.data.toISOString() }
        : null,
    sprintTancat: t.sprint?.estat === "TANCAT" ? { id: t.sprint.id, nom: t.sprint.nom } : null,
  };
}

// ─── Historial d'activitat ───────────────────────────────────────────────────

type Db = Prisma.TransactionClient | typeof prisma;

/** Instantània de la targeta per calcular l'historial (null si no és de l'espai). */
export async function snapshotTasca(db: Db, espaiId: string, id: string): Promise<TascaSnapshot | null> {
  const t = await db.municipiTasca.findFirst({
    where: { id, espaiId },
    select: {
      titol: true, prioritat: true, tipus: true, punts: true, dataLimit: true,
      columna: { select: { id: true, nom: true } },
      sprint: { select: { id: true, nom: true } },
      decret: { select: { id: true, titol: true } },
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
    decret: t.decret,
  };
}

/** Desa esdeveniments de l'historial d'una targeta. */
export async function registraActivitat(
  db: Db,
  ctx: { espaiId: string; tascaId: string; actorId: string | null },
  items: ActivitatNova[]
): Promise<void> {
  if (!items.length) return;
  const base = Date.now();
  await db.municipiTascaActivitat.createMany({
    data: items.map((a, i) => ({
      espaiId: ctx.espaiId,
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

/** Número correlatiu següent de targeta de l'espai. */
export async function seguentNumero(espaiId: string, db: Db = prisma): Promise<number> {
  const max = await db.municipiTasca.aggregate({ where: { espaiId }, _max: { numero: true } });
  return (max._max.numero ?? 0) + 1;
}

/** Ordre per afegir una targeta al final d'una columna/llista. */
export async function ordreFinal(where: Prisma.MunicipiTascaWhereInput): Promise<number> {
  const last = await prisma.municipiTasca.findFirst({ where, orderBy: { ordre: "desc" }, select: { ordre: true } });
  return (last?.ordre ?? 0) + 1000;
}

/**
 * Crea una targeta amb el número correlatiu següent. La numeració es
 * serialitza per espai amb un bloqueig consultiu de PostgreSQL (alliberat en
 * acabar la transacció): sense ell, 5-6 creacions alhora esgotaven els
 * reintents i alguna rebia un 409. Els reintents queden com a xarxa de
 * seguretat. null si no ho ha aconseguit.
 */
export async function creaTascaNumerada(
  espaiId: string,
  data: Omit<Prisma.MunicipiTascaUncheckedCreateInput, "numero" | "espaiId">
): Promise<TascaRow | null> {
  for (let intent = 0; intent < 4; intent++) {
    try {
      return await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`municipi-tasca:${espaiId}`}))`;
        return tx.municipiTasca.create({
          data: { ...data, espaiId, numero: await seguentNumero(espaiId, tx) },
          select: TASCA_SELECT,
        });
      });
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002") throw e;
    }
  }
  return null;
}

/** Primera columna (estat inicial) del tauler de l'espai. */
export async function columnaInicial(espaiId: string) {
  await ensureColumnes(espaiId);
  return prisma.municipiColumna.findFirst({ where: { espaiId }, orderBy: { ordre: "asc" }, select: { id: true, finalitza: true } });
}
