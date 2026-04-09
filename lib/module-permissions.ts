/**
 * Helpers per al sistema de permisos de mòduls.
 *
 * Per defecte tots els mòduls són visibles.
 * Un admin no es pot restringir a si mateix i sempre veu tot.
 */

import { prisma } from "./prisma";
import { MODULE_KEYS } from "./modules";
import type { Role } from "@prisma/client";

/**
 * Retorna el Set de claus de mòduls visibles per a un usuari.
 * - ADMIN: sempre retorna tots els mòduls.
 * - Absència de registre per a un mòdul = visible (opt-out).
 */
export async function getUserVisibleModules(
  userId: string,
  role: Role
): Promise<Set<string>> {
  if (role === "ADMIN") {
    return new Set(MODULE_KEYS);
  }

  const permissions = await prisma.userModulePermission.findMany({
    where: { userId },
    select: { module: true, visible: true },
  });

  const hiddenSet = new Set(
    permissions.filter((p) => !p.visible).map((p) => p.module)
  );

  return new Set(MODULE_KEYS.filter((k) => !hiddenSet.has(k)));
}

/**
 * Comprova si un usuari pot accedir a un mòdul concret.
 * - ADMIN: sempre té accés.
 */
export async function canAccessModule(
  userId: string,
  role: Role,
  moduleKey: string
): Promise<boolean> {
  if (role === "ADMIN") return true;

  const permission = await prisma.userModulePermission.findUnique({
    where: { userId_module: { userId, module: moduleKey } },
    select: { visible: true },
  });

  // Absència de registre = visible
  return permission === null || permission.visible;
}

/**
 * Actualitza la visibilitat d'un mòdul per a un usuari.
 */
export async function setModuleVisibility(
  userId: string,
  moduleKey: string,
  visible: boolean
): Promise<void> {
  await prisma.userModulePermission.upsert({
    where: { userId_module: { userId, module: moduleKey } },
    update: { visible },
    create: { userId, module: moduleKey, visible },
  });
}

/**
 * Retorna tots els permisos d'un usuari com a mapa.
 * Inclou mòduls sense registre (visible = true per defecte).
 */
export async function getAllModulePermissions(
  userId: string
): Promise<Record<string, boolean>> {
  const stored = await prisma.userModulePermission.findMany({
    where: { userId },
    select: { module: true, visible: true },
  });

  const storedMap = Object.fromEntries(stored.map((p) => [p.module, p.visible]));

  return Object.fromEntries(
    MODULE_KEYS.map((key) => [key, storedMap[key] ?? true])
  );
}
