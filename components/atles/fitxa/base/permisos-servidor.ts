/**
 * Atles (fitxes i gestió) — permisos per a les pàgines de servidor: decideixen quines
 * accions es mostren. Cada API torna a comprovar el permís i l'abast (defensa en fondària).
 * Només s'ha d'importar des de components de servidor (app/(app)/atles/**).
 */

import type { Role } from "@prisma/client";
import { auth } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import type { PermLevel } from "@/lib/permissions-catalog";

export async function teAtles(clau: string, nivell: PermLevel = "EDIT"): Promise<boolean> {
  const s = await auth();
  if (!s?.user) return false;
  return hasPermission(s.user.id, s.user.role as Role, clau, nivell).catch(() => false);
}
