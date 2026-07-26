/**
 * Enforcement de permisos granulars a rutes API.
 *
 * Ús:
 *   const perm = await checkPermission("intervencions", "EDIT");
 *   if (!perm.ok) return perm.response;
 *   // perm.session disponible
 */

import type { Session } from "next-auth";
import { auth } from "./auth";
import { errorResponse } from "./api-utils";
import { hasPermission } from "./permissions";
import { audit } from "./audit-logger";
import type { PermLevel } from "./permissions-catalog";

type CheckResult =
  | { ok: true; session: Session }
  | { ok: false; response: Response };

export async function checkPermission(
  key: string,
  min: PermLevel = "VIEW"
): Promise<CheckResult> {
  const session = await auth();
  if (!session?.user) {
    return { ok: false, response: errorResponse("No autenticat", "UNAUTHORIZED", 401) };
  }

  const allowed = await hasPermission(session.user.id, session.user.role, key, min);
  if (!allowed) {
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "PERMISSION_DENIED",
      resource: "UserPermission",
      resourceId: key,
      details: { key, min },
      outcome: "FAILURE",
      severity: "WARN",
    }).catch(() => null);

    return {
      ok: false,
      response: errorResponse(
        min === "EDIT" ? "No tens permís d'edició per a aquesta funcionalitat" : "No tens accés a aquesta funcionalitat",
        "FORBIDDEN",
        403
      ),
    };
  }

  return { ok: true, session };
}
