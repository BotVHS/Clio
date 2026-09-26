/**
 * Fitxers duplicats del Drive (mateix SHA-256 de contingut). NOMÉS servidor.
 *
 * Candidats: fitxers vius amb hash propis, de l'Espai Comú i compartits amb
 * l'usuari (els admins poden demanar `tots`: tot el Drive). Després es
 * filtren amb la regla única d'accés (lib/drive-access), que també exclou
 * els que pengen d'una carpeta a la paperera. Els grups s'ordenen pels bytes
 * malbaratats: (còpies - 1) × mida.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { getNodesAccess, getSharedSubtreeIds, type DriveAccessUser } from "./drive-access";
import { isDriveAdmin } from "./drive-access-core";

/** Màxim de hashes duplicats que es consideren (abans del filtre d'accés). */
const MAX_HASHES = 500;
/** Màxim de nodes carregats per construir els grups. */
const MAX_NODES = 5000;

export interface DuplicateNode {
  id: string;
  nom: string;
  mimetype: string | null;
  mida: string;
  esCompartit: boolean;
  parentId: string | null;
  /** Ruta visible per a l'usuari (carpetes, de l'arrel al pare) */
  ruta: { id: string; nom: string }[];
  owner: { id: string; nom: string | null } | null;
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
  /** Es pot enviar a la paperera (mateixa regla que DELETE /api/drive/nodes/[id]) */
  canTrash: boolean;
}

export interface DuplicateGroup {
  sha256: string;
  mida: string;
  copies: number;
  /** Bytes que s'alliberarien conservant-ne només una còpia */
  malbaratat: string;
  nodes: DuplicateNode[];
}

export interface DuplicatesResult {
  grups: DuplicateGroup[];
  totalMalbaratat: string;
  /** Fitxers candidats encara sense hash (no xifrats): cal el backfill */
  senseHash: number;
}

/** Condició SQL dels fitxers candidats per a l'usuari. */
async function candidateSql(user: DriveAccessUser, tots: boolean): Promise<Prisma.Sql> {
  const base = Prisma.sql`d.tipus = 'FITXER' AND d.eliminat = false`;
  if (tots && isDriveAdmin(user)) return base;
  const shared = isDriveAdmin(user) ? [] : await getSharedSubtreeIds(user);
  const scope = shared.length
    ? Prisma.sql`(d."ownerId" = ${user.id} OR d."esCompartit" = true OR d.id IN (${Prisma.join(shared)}))`
    : Prisma.sql`(d."ownerId" = ${user.id} OR d."esCompartit" = true)`;
  return Prisma.sql`${base} AND ${scope}`;
}

export async function findDuplicateGroups(
  user: DriveAccessUser,
  opts: { tots?: boolean; limit?: number } = {}
): Promise<DuplicatesResult> {
  const where = await candidateSql(user, !!opts.tots);
  const limit = Math.min(Math.max(opts.limit ?? 100, 1), 200);

  const [hashes, senseHashRows] = await Promise.all([
    prisma.$queryRaw<Array<{ sha256: string }>>`
      SELECT d.sha256 FROM "DriveNode" d
      WHERE ${where} AND d.sha256 IS NOT NULL
      GROUP BY d.sha256
      HAVING count(*) > 1
      ORDER BY (count(*) - 1) * max(coalesce(d.mida, 0)) DESC, d.sha256
      LIMIT ${MAX_HASHES}`,
    prisma.$queryRaw<Array<{ n: number }>>`
      SELECT count(*)::int AS n FROM "DriveNode" d
      WHERE ${where} AND d.sha256 IS NULL AND d."rutaFisica" IS NOT NULL AND d."encryptedFileKey" IS NULL`,
  ]);
  const senseHash = Number(senseHashRows[0]?.n ?? 0);
  if (!hashes.length) return { grups: [], totalMalbaratat: "0", senseHash };

  const rows = await prisma.$queryRaw<
    Array<{ id: string; nom: string; mimetype: string | null; mida: bigint | null; sha256: string; esCompartit: boolean;
      parentId: string | null; ownerId: string | null; ownerNom: string | null; createdAt: Date; updatedAt: Date }>
  >`
    SELECT d.id, d.nom, d.mimetype, d.mida, d.sha256, d."esCompartit", d."parentId", d."ownerId",
           u.name AS "ownerNom", d."createdAt", d."updatedAt"
    FROM "DriveNode" d LEFT JOIN "User" u ON u.id = d."ownerId"
    WHERE ${where} AND d.sha256 IN (${Prisma.join(hashes.map((h) => h.sha256))})
    ORDER BY d."createdAt" ASC
    LIMIT ${MAX_NODES}`;

  const acc = await getNodesAccess(user, rows.map((r) => r.id));
  const visible = rows.filter((r) => acc.get(r.id)?.canView);

  // Ruta visible: avantpassats consecutius (des del pare) que l'usuari pot veure.
  // Evita revelar noms de carpetes per sobre d'una arrel compartida.
  const ancestorIds = new Set<string>();
  for (const r of visible) for (const a of acc.get(r.id)!.chain.slice(1)) ancestorIds.add(a.id);
  const ancAcc = ancestorIds.size ? await getNodesAccess(user, Array.from(ancestorIds)) : new Map();
  const rutaOf = (id: string) => {
    const ruta: { id: string; nom: string }[] = [];
    for (const a of acc.get(id)!.chain.slice(1)) {
      if (!ancAcc.get(a.id)?.canView) break;
      ruta.unshift({ id: a.id, nom: a.nom });
    }
    return ruta;
  };

  const groups = new Map<string, DuplicateNode[]>();
  const sizes = new Map<string, bigint>();
  for (const r of visible) {
    const a = acc.get(r.id)!;
    const list = groups.get(r.sha256) ?? [];
    list.push({
      id: r.id,
      nom: r.nom,
      mimetype: r.mimetype,
      mida: (r.mida ?? BigInt(0)).toString(),
      esCompartit: r.esCompartit,
      parentId: r.parentId,
      ruta: rutaOf(r.id),
      owner: r.ownerId ? { id: r.ownerId, nom: r.ownerNom } : null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      canEdit: a.canEdit,
      canTrash: a.canEdit && a.via !== "share",
    });
    groups.set(r.sha256, list);
    const m = r.mida ?? BigInt(0);
    if (!sizes.has(r.sha256) || m > sizes.get(r.sha256)!) sizes.set(r.sha256, m);
  }

  const out: (DuplicateGroup & { _w: bigint })[] = [];
  groups.forEach((nodes, sha256) => {
    if (nodes.length < 2) return;
    const mida = sizes.get(sha256) ?? BigInt(0);
    const w = mida * BigInt(nodes.length - 1);
    out.push({ sha256, mida: mida.toString(), copies: nodes.length, malbaratat: w.toString(), nodes, _w: w });
  });
  out.sort((a, b) => (b._w > a._w ? 1 : b._w < a._w ? -1 : a.sha256.localeCompare(b.sha256)));
  const total = out.reduce((s, g) => s + g._w, BigInt(0));
  return {
    grups: out.slice(0, limit).map(({ _w, ...g }) => { void _w; return g; }),
    totalMalbaratat: total.toString(),
    senseHash,
  };
}

/** Lot de fitxers sense hash per al backfill (ordre per id, amb cursor). */
export async function pendingHashBatch(after: string | null, take: number) {
  return prisma.driveNode.findMany({
    where: {
      tipus: "FITXER",
      eliminat: false,
      sha256: null,
      rutaFisica: { not: null },
      // Els fitxers xifrats al disc no es poden hashejar en clar per aquesta via
      encryptedFileKey: null,
      ...(after ? { id: { gt: after } } : {}),
    },
    orderBy: { id: "asc" },
    take,
    select: { id: true, rutaFisica: true },
  });
}
