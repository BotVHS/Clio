/**
 * Operacions massives del Drive amb BD (POST /api/drive/bulk). NOMÉS servidor.
 *
 * - Accés per element amb la regla única (lib/drive-access): cal canEdit i que
 *   el node no sigui a la paperera. Els elements sense accés es reporten com
 *   a error (sense revelar-ne l'existència: "No trobat").
 * - Tots els canvis vàlids s'apliquen en una sola transacció.
 * - Resultat per element: { id, ok, antic?, nou?, error? }.
 */
import { prisma } from "./prisma";
import { getNodesAccess, type DriveAccessUser } from "./drive-access";
import { computeBulkRename, type BulkRenameItem } from "./drive-bulk-rename";
import { addTags, removeTags, sameTags, type BulkRequest } from "./drive-bulk-core";

export interface BulkItemResult {
  id: string;
  ok: boolean;
  /** Sense canvis (ja tenia el nom/etiquetes/color) */
  senseCanvis?: boolean;
  antic?: string;
  nou?: string;
  tags?: string[];
  color?: string | null;
  colisio?: boolean;
  error?: string;
}

/** Clau de "carpeta" per a les col·lisions de noms: les arrels depenen de l'espai. */
function siblingKey(n: { parentId: string | null; esCompartit: boolean; ownerId: string | null }): string {
  return n.parentId ?? (n.esCompartit ? "root:comu" : `root:${n.ownerId ?? ""}`);
}

export async function runBulkOperation(user: DriveAccessUser, req: BulkRequest): Promise<BulkItemResult[]> {
  const acc = await getNodesAccess(user, req.ids);
  const results = new Map<string, BulkItemResult>();
  const editable: string[] = [];
  for (const id of req.ids) {
    const a = acc.get(id);
    if (!a?.node || !a.canView) results.set(id, { id, ok: false, error: "No trobat" });
    else if (a.trashed) results.set(id, { id, ok: false, error: "És a la paperera" });
    else if (!a.canEdit) results.set(id, { id, ok: false, error: "Sense permisos d'edició" });
    else editable.push(id);
  }

  const nodes = editable.length
    ? await prisma.driveNode.findMany({
        where: { id: { in: editable }, eliminat: false },
        select: { id: true, nom: true, tipus: true, tags: true, color: true, parentId: true, esCompartit: true, ownerId: true, createdAt: true },
      })
    : [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  // Conserva l'ordre de la petició ({n} del reanomenament)
  const ordered = editable.map((id) => byId.get(id)).filter((n): n is NonNullable<typeof n> => !!n);
  for (const id of editable) if (!byId.has(id)) results.set(id, { id, ok: false, error: "No trobat" });

  type Update = { id: string; data: { nom?: string; tags?: string[]; color?: string | null } };
  const updates: Update[] = [];

  if (req.op === "rename") {
    // Germans (fora del lot) de cada carpeta afectada, per resoldre col·lisions
    const parentIds = Array.from(new Set(ordered.map((n) => n.parentId).filter((p): p is string => !!p)));
    const hasRoot = ordered.some((n) => !n.parentId);
    const siblings = await prisma.driveNode.findMany({
      where: {
        eliminat: false,
        id: { notIn: ordered.map((n) => n.id) },
        OR: [
          ...(parentIds.length ? [{ parentId: { in: parentIds } }] : []),
          ...(hasRoot
            ? [
                { parentId: null, esCompartit: true },
                { parentId: null, esCompartit: false, ownerId: { in: Array.from(new Set(ordered.filter((n) => !n.parentId && !n.esCompartit).map((n) => n.ownerId ?? ""))) } },
              ]
            : []),
        ],
      },
      select: { nom: true, parentId: true, esCompartit: true, ownerId: true },
    });
    const siblingNames = new Map<string, string[]>();
    for (const s of siblings) {
      const k = siblingKey(s);
      siblingNames.set(k, [...(siblingNames.get(k) ?? []), s.nom]);
    }
    const items: BulkRenameItem[] = ordered.map((n) => ({
      id: n.id, nom: n.nom, tipus: n.tipus, data: n.createdAt, parentId: siblingKey(n),
    }));
    for (const r of computeBulkRename(items, req.rename, siblingNames)) {
      if (r.error || !r.nou) results.set(r.id, { id: r.id, ok: false, antic: r.antic, error: r.error ?? "Nom no vàlid" });
      else if (!r.canvia) results.set(r.id, { id: r.id, ok: true, senseCanvis: true, antic: r.antic, nou: r.nou });
      else {
        results.set(r.id, { id: r.id, ok: true, antic: r.antic, nou: r.nou, ...(r.colisio ? { colisio: true } : {}) });
        updates.push({ id: r.id, data: { nom: r.nou } });
      }
    }
  } else if (req.op === "tag" || req.op === "untag") {
    for (const n of ordered) {
      const next = req.op === "tag" ? addTags(n.tags, req.tags) : { tags: removeTags(n.tags, req.tags) };
      if ("error" in next) { results.set(n.id, { id: n.id, ok: false, error: next.error }); continue; }
      if (sameTags(next.tags, n.tags)) { results.set(n.id, { id: n.id, ok: true, senseCanvis: true, tags: n.tags }); continue; }
      results.set(n.id, { id: n.id, ok: true, tags: next.tags });
      updates.push({ id: n.id, data: { tags: next.tags } });
    }
  } else if (req.op === "color") {
    const color = req.color;
    for (const n of ordered) {
      if (n.color === color) { results.set(n.id, { id: n.id, ok: true, senseCanvis: true, color: n.color }); continue; }
      results.set(n.id, { id: n.id, ok: true, color });
      updates.push({ id: n.id, data: { color } });
    }
  }

  if (updates.length && !req.dryRun) {
    await prisma.$transaction(updates.map((u) => prisma.driveNode.update({ where: { id: u.id }, data: u.data, select: { id: true } })));
  }
  return req.ids.map((id) => results.get(id) ?? { id, ok: false, error: "No trobat" });
}

/** Ids realment modificats (per a l'auditoria i la reindexació). */
export function changedIds(results: readonly BulkItemResult[]): string[] {
  return results.filter((r) => r.ok && !r.senseCanvis).map((r) => r.id);
}
