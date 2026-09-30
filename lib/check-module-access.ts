/**
 * Helper per a protecció de seccions i funcionalitats en Server Components.
 * Comprova si l'usuari té el nivell mínim requerit i redirigeix si no.
 */

import { redirect } from "next/navigation";
import { auth } from "./auth";
import { hasPermission } from "./permissions";
import { audit } from "./audit-logger";
import type { PermLevel } from "./permissions-catalog";

/**
 * Comprova accés a una secció/funcionalitat des d'un Server Component.
 * Si l'usuari no té el nivell mínim → redirigeix a "/".
 */
export async function requireModuleAccess(
  moduleKey: string,
  min: PermLevel = "VIEW"
): Promise<void> {
  const session = await auth();
  if (!session?.user) redirect("/login");
  // Comptes exclusius de municipi: cap secció de Clio
  if (session.user.municipiOnly) redirect("/municipi");

  const allowed = await hasPermission(session.user.id, session.user.role, moduleKey, min);
  if (!allowed) {
    // Log accés denegat (sense request disponible en server components)
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "MODULE_ACCESS_DENIED",
      resource: "Module",
      resourceId: moduleKey,
      details: { moduleKey, min },
      outcome: "FAILURE",
      severity: "WARN",
    }).catch(() => null);

    redirect("/");
  }
}
