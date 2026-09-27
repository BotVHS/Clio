/**
 * Helpers compartits de les rutes /api/drive/vigilancies (NOMÉS servidor):
 * serialització sense l'embedding i coincidències recents filtrades per accés.
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { getNodesAccess, type DriveAccessUser } from "./drive-access";
import { normalizeFiltres } from "./drive-vigilancies-core";

export const vigilanciaSelect = {
  id: true, consulta: true, filtres: true, llindar: true, actiu: true,
  createdAt: true, ultimaCoincidenciaAt: true,
  _count: { select: { coincidencies: true } },
} satisfies Prisma.DriveVigilanciaSelect;

type VigilanciaRow = Prisma.DriveVigilanciaGetPayload<{ select: typeof vigilanciaSelect }>;

export interface CoincidenciaDTO {
  nodeId: string;
  nom: string;
  mimetype: string | null;
  score: number;
  createdAt: string;
}

export function serializeVigilancia(v: VigilanciaRow, coincidencies: CoincidenciaDTO[] = []) {
  return {
    id: v.id,
    consulta: v.consulta,
    filtres: normalizeFiltres(v.filtres),
    llindar: v.llindar,
    actiu: v.actiu,
    createdAt: v.createdAt.toISOString(),
    ultimaCoincidenciaAt: v.ultimaCoincidenciaAt?.toISOString() ?? null,
    totalCoincidencies: v._count.coincidencies,
    coincidencies,
  };
}

/** Darreres coincidències de cada vigilància que l'usuari encara pot veure. */
export async function recentCoincidencies(
  user: DriveAccessUser,
  vigilanciaIds: string[],
  perVigilancia = 5
): Promise<Map<string, CoincidenciaDTO[]>> {
  const out = new Map<string, CoincidenciaDTO[]>();
  if (!vigilanciaIds.length) return out;
  const rows = await prisma.driveVigilanciaCoincidencia.findMany({
    where: { vigilanciaId: { in: vigilanciaIds }, node: { eliminat: false } },
    orderBy: { createdAt: "desc" },
    take: vigilanciaIds.length * perVigilancia * 3,
    select: {
      vigilanciaId: true, score: true, createdAt: true,
      node: { select: { id: true, nom: true, mimetype: true } },
    },
  });
  const access = await getNodesAccess(user, Array.from(new Set(rows.map((r) => r.node.id))));
  for (const r of rows) {
    if (!access.get(r.node.id)?.canView) continue;
    const list = out.get(r.vigilanciaId) ?? [];
    if (list.length >= perVigilancia) continue;
    list.push({ nodeId: r.node.id, nom: r.node.nom, mimetype: r.node.mimetype, score: r.score, createdAt: r.createdAt.toISOString() });
    out.set(r.vigilanciaId, list);
  }
  return out;
}
