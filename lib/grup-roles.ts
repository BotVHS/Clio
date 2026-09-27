/**
 * Rols de grup (part amb BD). NOMÉS servidor. La part pura és a lib/grup-roles-core.ts.
 */

import { prisma } from "./prisma";
import type { RolGrupValue } from "./grup-roles-core";

export * from "./grup-roles-core";

/** L'usuari és ADMIN_GRUP del grup? */
export async function isGrupAdmin(userId: string, grupId: string): Promise<boolean> {
  const m = await prisma.grupMembre.findUnique({
    where: { grupId_userId: { grupId, userId } },
    select: { rol: true },
  });
  return m?.rol === "ADMIN_GRUP";
}

/** Rol de l'usuari al grup (null si no n'és membre). */
export async function getRolAlGrup(userId: string, grupId: string): Promise<RolGrupValue | null> {
  const m = await prisma.grupMembre.findUnique({
    where: { grupId_userId: { grupId, userId } },
    select: { rol: true },
  });
  return (m?.rol as RolGrupValue | undefined) ?? null;
}

/**
 * Membres del grup amb algun dels rols indicats (tots si `rols` és buit o
 * absent). Per defecte només usuaris actius.
 */
export async function membersWithRol(
  grupId: string,
  rols?: RolGrupValue | readonly RolGrupValue[],
  opts: { includeInactive?: boolean } = {}
): Promise<Array<{ userId: string; rol: RolGrupValue; user: { id: string; name: string; email: string; role: string } }>> {
  const list = rols == null ? [] : Array.isArray(rols) ? rols : [rols as RolGrupValue];
  const rows = await prisma.grupMembre.findMany({
    where: {
      grupId,
      ...(list.length ? { rol: { in: [...list] } } : {}),
      ...(opts.includeInactive ? {} : { user: { active: true } }),
    },
    select: { userId: true, rol: true, user: { select: { id: true, name: true, email: true, role: true } } },
    orderBy: { createdAt: "asc" },
  });
  return rows.map((r) => ({ userId: r.userId, rol: r.rol as RolGrupValue, user: r.user }));
}
