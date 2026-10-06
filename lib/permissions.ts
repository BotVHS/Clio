/**
 * Motor del sistema de permisos granulars.
 *
 * Resol el nivell efectiu (NONE | VIEW | EDIT) de cada funcionalitat per a un usuari:
 *   - ADMIN: sempre el nivell màxim de cada funcionalitat.
 *   - Registre a UserPermission: el nivell guardat (limitat als nivells vàlids).
 *   - Sense registre: nivell màxim (comportament històric: tot permès).
 *   - Cascada: si la secció d'un grup és NONE, totes les funcionalitats del grup són NONE.
 */

import { esAdminOMaster } from "./roles";
import { prisma } from "./prisma";
import type { Role } from "@prisma/client";
import {
  PERMISSION_CATALOG,
  FEATURE_MAP,
  type PermLevel,
  levelAtLeast,
  maxLevel,
  defaultLevelOf,
} from "./permissions-catalog";

/** Retorna el mapa complet de permisos efectius d'un usuari. */
export async function getEffectivePermissions(
  userId: string,
  role: Role
): Promise<Record<string, PermLevel>> {
  const result: Record<string, PermLevel> = {};

  if (esAdminOMaster(role)) {
    for (const group of PERMISSION_CATALOG) {
      for (const feature of group.features) {
        result[feature.key] = maxLevel(feature);
      }
    }
    return result;
  }

  const [stored, legacyHidden] = await Promise.all([
    prisma.userPermission.findMany({
      where: { userId },
      select: { key: true, level: true },
    }),
    prisma.userModulePermission.findMany({
      where: { userId, visible: false },
      select: { module: true },
    }),
  ]);
  const storedMap = new Map(stored.map((p) => [p.key, p.level as PermLevel]));

  // Compatibilitat: mòduls ocults amb el sistema antic sense registre nou → NONE
  for (const legacy of legacyHidden) {
    if (!storedMap.has(legacy.module) && FEATURE_MAP[legacy.module]) {
      storedMap.set(legacy.module, "NONE");
    }
  }

  for (const group of PERMISSION_CATALOG) {
    const sectionLevel = resolveLevel(group.sectionKey, storedMap);

    for (const feature of group.features) {
      if (feature.key === group.sectionKey) {
        result[feature.key] = sectionLevel;
      } else if (sectionLevel === "NONE") {
        // Secció oculta → tot el grup ocult
        result[feature.key] = "NONE";
      } else {
        result[feature.key] = resolveLevel(feature.key, storedMap);
      }
    }
  }

  return result;
}

function resolveLevel(key: string, storedMap: Map<string, PermLevel>): PermLevel {
  const feature = FEATURE_MAP[key];
  if (!feature) return "NONE";
  const stored = storedMap.get(key);
  if (stored === undefined) return defaultLevelOf(feature);
  // Si el nivell guardat no és vàlid per a la funcionalitat, retalla al més proper
  if (feature.levels.includes(stored)) return stored;
  return stored === "EDIT" && feature.levels.includes("VIEW") ? "VIEW" : "NONE";
}

/** Comprova si un usuari té com a mínim `min` sobre la funcionalitat `key`. */
export async function hasPermission(
  userId: string,
  role: Role,
  key: string,
  min: PermLevel = "VIEW"
): Promise<boolean> {
  if (esAdminOMaster(role)) return true;
  const feature = FEATURE_MAP[key];
  if (!feature) return false;

  const group = PERMISSION_CATALOG.find((g) => g.features.some((f) => f.key === key));

  const keys = group && group.sectionKey !== key ? [key, group.sectionKey] : [key];
  const [stored, legacyHidden] = await Promise.all([
    prisma.userPermission.findMany({
      where: { userId, key: { in: keys } },
      select: { key: true, level: true },
    }),
    prisma.userModulePermission.findMany({
      where: { userId, module: { in: keys }, visible: false },
      select: { module: true },
    }),
  ]);
  const storedMap = new Map(stored.map((p) => [p.key, p.level as PermLevel]));
  for (const legacy of legacyHidden) {
    if (!storedMap.has(legacy.module)) storedMap.set(legacy.module, "NONE");
  }

  // Cascada de secció
  if (group && group.sectionKey !== key) {
    const sectionLevel = resolveLevel(group.sectionKey, storedMap);
    if (sectionLevel === "NONE") return false;
  }

  return levelAtLeast(resolveLevel(key, storedMap), min);
}

/** Guarda (upsert) un conjunt de permisos per a un usuari. */
export async function setUserPermissions(
  userId: string,
  permissions: Record<string, PermLevel>
): Promise<void> {
  const entries = Object.entries(permissions);
  await prisma.$transaction(
    entries.map(([key, level]) =>
      prisma.userPermission.upsert({
        where: { userId_key: { userId, key } },
        update: { level },
        create: { userId, key, level },
      })
    )
  );
}

/** Copia tots els permisos guardats d'un usuari a un altre (substitueix els existents). */
export async function copyUserPermissions(fromUserId: string, toUserId: string): Promise<void> {
  const source = await prisma.userPermission.findMany({
    where: { userId: fromUserId },
    select: { key: true, level: true },
  });
  await prisma.$transaction([
    prisma.userPermission.deleteMany({ where: { userId: toUserId } }),
    prisma.userPermission.createMany({
      data: source.map((p) => ({ userId: toUserId, key: p.key, level: p.level })),
    }),
  ]);
}

/** Restableix un usuari als valors per defecte (esborra tots els registres). */
export async function resetUserPermissions(userId: string): Promise<void> {
  await prisma.userPermission.deleteMany({ where: { userId } });
}
