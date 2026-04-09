/**
 * Helper per a protecció de mòduls en Server Components.
 * Comprova si l'usuari pot accedir al mòdul i redirigeix si no.
 */

import { redirect } from "next/navigation";
import { auth } from "./auth";
import { canAccessModule } from "./module-permissions";
import { audit } from "./audit-logger";

/**
 * Comprova accés al mòdul des d'un Server Component.
 * Si l'usuari no té accés → redirigeix a "/".
 */
export async function requireModuleAccess(moduleKey: string): Promise<void> {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const allowed = await canAccessModule(session.user.id, session.user.role, moduleKey);
  if (!allowed) {
    // Log accés denegat (sense request disponible en server components)
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "MODULE_ACCESS_DENIED",
      resource: "Module",
      resourceId: moduleKey,
      details: { moduleKey },
      outcome: "FAILURE",
      severity: "WARN",
    }).catch(() => null);

    redirect("/");
  }
}
