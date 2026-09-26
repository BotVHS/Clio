/**
 * Tasques/revisions assignades i estats de document del Drive. NOMÉS servidor.
 * Lògica pura a lib/drive-tasques-core.ts.
 *
 * Regla d'accés: una tasca només es pot assignar a un usuari actiu que pugui
 * VEURE el node (getNodeAccess amb el seu rol), i totes les llistes es filtren
 * de nou amb l'accés vigent de qui les demana (una compartició pot caducar).
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { getNodeAccess, getNodesAccess, type DriveAccessUser } from "./drive-access";
import { notify } from "./notificacions";
import { driveNodeUrl } from "./notificacions-drive";
import { esCarpetaSafata } from "./drive-tags";
import { ordenarInbox, type InboxItem } from "./drive-tasques-core";

export const TASCA_SELECT = {
  id: true,
  nodeId: true,
  text: true,
  venciment: true,
  fetaAt: true,
  createdAt: true,
  assignat: { select: { id: true, name: true } },
  creatPer: { select: { id: true, name: true } },
} satisfies Prisma.DriveTascaSelect;

export type TascaRow = Prisma.DriveTascaGetPayload<{ select: typeof TASCA_SELECT }>;

export function serializeTasca(t: TascaRow, now = Date.now()) {
  return {
    id: t.id,
    nodeId: t.nodeId,
    text: t.text,
    venciment: t.venciment?.toISOString() ?? null,
    fetaAt: t.fetaAt?.toISOString() ?? null,
    createdAt: t.createdAt.toISOString(),
    vencuda: !!t.venciment && !t.fetaAt && t.venciment.getTime() <= now,
    assignat: { id: t.assignat.id, nom: t.assignat.name },
    creatPer: { id: t.creatPer.id, nom: t.creatPer.name },
  };
}
export type TascaJson = ReturnType<typeof serializeTasca>;

/** L'usuari existeix, és actiu i pot veure el node. */
export async function userCanViewNode(userId: string, nodeId: string): Promise<boolean> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, active: true } });
  if (!u || !u.active) return false;
  return (await getNodeAccess({ id: u.id, role: u.role } as DriveAccessUser, nodeId)).canView;
}

export async function notifyTascaAssignada(
  tasca: { id: string; nodeId: string; text: string; assignatId: string },
  nodeNom: string,
  actor: { id: string; name?: string | null }
): Promise<void> {
  await notify([tasca.assignatId], {
    tipus: "DRIVE_TASCA",
    titol: `${actor.name?.trim() || "Algú"} t'ha assignat una tasca a «${nodeNom}»`,
    cos: tasca.text,
    url: driveNodeUrl(tasca.nodeId),
    entitatId: tasca.nodeId,
    actorId: actor.id,
  });
}

/** REVISIO → APROVAT: avisa el propietari i els assignats (tasques obertes o fetes) que el poden veure. */
export async function notifyAprovacio(
  node: { id: string; nom: string; ownerId: string | null },
  actor: { id: string; name?: string | null }
): Promise<number> {
  const tasques = await prisma.driveTasca.findMany({
    where: { nodeId: node.id },
    select: { assignatId: true },
    take: 200,
  });
  const candidats = Array.from(new Set([node.ownerId, ...tasques.map((t) => t.assignatId)].filter((x): x is string => !!x)));
  const visibles: string[] = [];
  for (const id of candidats) if (await userCanViewNode(id, node.id)) visibles.push(id);
  return notify(visibles, {
    tipus: "DRIVE_TASCA",
    titol: `${actor.name?.trim() || "Algú"} ha aprovat «${node.nom}»`,
    url: driveNodeUrl(node.id),
    entitatId: node.id,
    actorId: actor.id,
  });
}

/** Tasques obertes de l'usuari sobre nodes que encara pot veure. */
export async function getMevesTasquesObertes(user: DriveAccessUser, take = 200) {
  const rows = await prisma.driveTasca.findMany({
    where: { assignatId: user.id, fetaAt: null, node: { eliminat: false } },
    orderBy: [{ venciment: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
    select: { ...TASCA_SELECT, node: { select: { id: true, nom: true, tipus: true, mimetype: true } } },
    take,
  });
  if (!rows.length) return [];
  const acc = await getNodesAccess(user, Array.from(new Set(rows.map((r) => r.nodeId))));
  const now = Date.now();
  return rows
    .filter((r) => acc.get(r.nodeId)?.canView)
    .map((r) => ({ ...serializeTasca(r, now), node: r.node }));
}

/** Tasques obertes (amb assignat) dels nodes indicats que l'usuari pot veure (vista kanban). */
export async function getTasquesObertesDeNodes(user: DriveAccessUser, nodeIds: string[]) {
  const acc = await getNodesAccess(user, nodeIds);
  const visibles = nodeIds.filter((id) => acc.get(id)?.canView);
  if (!visibles.length) return [];
  const rows = await prisma.driveTasca.findMany({
    where: { nodeId: { in: visibles }, fetaAt: null },
    orderBy: [{ venciment: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    select: TASCA_SELECT,
    take: 1000,
  });
  const now = Date.now();
  return rows.map((r) => serializeTasca(r, now));
}

// ─── Safata "Per a mi" ──────────────────────────────────────────────────────

const DRIVE_NOTIF_TIPUS = [
  "DRIVE_MENCIO",
  "DRIVE_COMPARTIT",
  "DRIVE_COMENTARI",
  "DRIVE_PUJADA",
  "DRIVE_TASCA",
  "DRIVE_VENCIMENT",
] as const;

/** Finestra de les pujades recents a carpetes Safata/Inbox. */
export const SAFATA_FINESTRA_MS = 7 * 24 * 3600_000;
const SAFATA_NOMS = ["safata", "inbox", "safata d'entrada", "safata dentrada", "safata d’entrada"];

export async function buildInbox(user: DriveAccessUser, now = new Date()): Promise<InboxItem[]> {
  const [tasques, notificacions, suggeriments, safates] = await Promise.all([
    getMevesTasquesObertes(user, 100),
    prisma.notificacio.findMany({
      where: {
        userId: user.id,
        llegida: false,
        tipus: { in: [...DRIVE_NOTIF_TIPUS] },
        OR: [{ posposadaFins: null }, { posposadaFins: { lte: now } }],
      },
      orderBy: { createdAt: "desc" },
      select: { id: true, tipus: true, titol: true, cos: true, entitatId: true, createdAt: true },
      take: 100,
    }),
    prisma.driveNode.findMany({
      where: {
        ownerId: user.id,
        eliminat: false,
        OR: [{ NOT: { tagsSuggerits: { isEmpty: true } } }, { carpetaSuggeridaId: { not: null } }],
      },
      orderBy: { updatedAt: "desc" },
      select: { id: true, nom: true, tagsSuggerits: true, carpetaSuggeridaId: true, updatedAt: true },
      take: 50,
    }),
    prisma.driveNode.findMany({
      where: {
        tipus: "CARPETA",
        eliminat: false,
        OR: SAFATA_NOMS.map((n) => ({ nom: { equals: n, mode: "insensitive" as const } })),
        AND: [{ OR: [{ ownerId: user.id }, { esCompartit: true }] }],
      },
      select: { id: true, nom: true },
      take: 20,
    }),
  ]);

  // Pujades recents a les safates (que l'usuari pot veure)
  const safataIds = safates.filter((s) => esCarpetaSafata(s.nom)).map((s) => s.id);
  const pujades = safataIds.length
    ? await prisma.driveNode.findMany({
        where: {
          parentId: { in: safataIds },
          tipus: "FITXER",
          eliminat: false,
          createdAt: { gte: new Date(now.getTime() - SAFATA_FINESTRA_MS) },
        },
        orderBy: { createdAt: "desc" },
        select: { id: true, nom: true, createdAt: true, parent: { select: { nom: true } }, owner: { select: { name: true } } },
        take: 30,
      })
    : [];

  // Carpetes suggerides: només les que l'usuari pot veure
  const carpetaIds = Array.from(new Set(suggeriments.map((s) => s.carpetaSuggeridaId).filter((x): x is string => !!x)));
  const checkIds = [...carpetaIds, ...pujades.map((p) => p.id), ...suggeriments.map((s) => s.id)];
  const acc = checkIds.length ? await getNodesAccess(user, checkIds) : new Map();

  const items: InboxItem[] = [];
  for (const t of tasques) {
    items.push({
      key: `tasca:${t.id}`, tipus: "tasca", id: t.id, nodeId: t.nodeId,
      titol: t.text, detall: t.node.nom, data: t.createdAt,
      venciment: t.venciment, vencuda: t.vencuda,
    });
  }
  for (const n of notificacions) {
    items.push({
      key: `notificacio:${n.id}`, tipus: "notificacio", id: n.id, nodeId: n.entitatId,
      titol: n.titol, detall: n.cos, data: n.createdAt.toISOString(),
    });
  }
  const suggerits = new Set<string>();
  for (const s of suggeriments) {
    if (!acc.get(s.id)?.canView) continue;
    const dest = s.carpetaSuggeridaId ? acc.get(s.carpetaSuggeridaId) : null;
    const carpeta = dest?.canView && dest.node?.tipus === "CARPETA" ? { id: dest.node.id, nom: dest.node.nom } : null;
    if (!carpeta && !s.tagsSuggerits.length) continue;
    suggerits.add(s.id);
    items.push({
      key: `suggeriment:${s.id}`, tipus: "suggeriment", id: s.id, nodeId: s.id,
      titol: s.nom,
      detall: carpeta ? `Moure a «${carpeta.nom}»` : `Etiquetes: ${s.tagsSuggerits.join(", ")}`,
      data: s.updatedAt.toISOString(),
      tagsSuggerits: s.tagsSuggerits, carpetaSuggerida: carpeta,
    });
  }
  for (const p of pujades) {
    if (suggerits.has(p.id) || !acc.get(p.id)?.canView) continue;
    items.push({
      key: `pujada:${p.id}`, tipus: "pujada", id: p.id, nodeId: p.id,
      titol: p.nom,
      detall: `${p.owner?.name ?? "Algú"} → ${p.parent?.nom ?? "Safata"}`,
      data: p.createdAt.toISOString(),
    });
  }
  return ordenarInbox(items);
}
