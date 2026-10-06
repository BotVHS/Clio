/**
 * Helpers de visibilitat de mòduls/seccions.
 *
 * Des de la introducció del sistema de permisos granulars (lib/permissions.ts),
 * aquests helpers deleguen al nou motor: una secció és "visible" si el seu
 * nivell efectiu és VIEW o superior.
 */

import { esAdminOMaster } from "./roles";
import type { Role } from "@prisma/client";
import { getEffectivePermissions, hasPermission } from "./permissions";
import { SECTION_KEYS, type PermLevel } from "./permissions-catalog";

/**
 * Retorna el Set de claus de secció visibles per a un usuari.
 * - ADMIN: sempre totes les seccions.
 */
export async function getUserVisibleModules(
  userId: string,
  role: Role
): Promise<Set<string>> {
  if (esAdminOMaster(role)) return new Set(SECTION_KEYS);

  const effective = await getEffectivePermissions(userId, role);
  return new Set(SECTION_KEYS.filter((k) => effective[k] !== "NONE"));
}

/**
 * Comprova si un usuari pot accedir (com a mínim VIEW) a una secció o funcionalitat.
 */
export async function canAccessModule(
  userId: string,
  role: Role,
  moduleKey: string,
  min: PermLevel = "VIEW"
): Promise<boolean> {
  return hasPermission(userId, role, moduleKey, min);
}
