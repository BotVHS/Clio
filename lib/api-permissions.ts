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
import { prisma } from "./prisma";
import type { PermLevel } from "./permissions-catalog";

/** Funcionalitats permeses als comptes "només MCP" (gestió de claus/grants MCP a /compte). */
function isMcpOnlyAllowedKey(key: string): boolean {
  return key === "mcp" || key.startsWith("mcp.");
}

/**
 * Comptes "només MCP": sense accés a l'API del panell. El middleware ja els
 * redirigeix, però el flag del JWT es revalida com a molt cada 60 s → es
 * comprova també a la BD perquè el canvi s'apliqui a l'instant.
 */
async function isMcpOnly(session: Session): Promise<boolean> {
  if (session.user.mcpOnly) return true;
  try {
    const u = await prisma.user.findUnique({ where: { id: session.user.id }, select: { mcpOnly: true } });
    return !!u?.mcpOnly;
  } catch {
    // Error de BD: es confia en el flag del JWT (mateix criteri que la revalidació de sessió)
    return false;
  }
}

/**
 * Comptes exclusius de municipi: cap funcionalitat de Clio (el seu accés passa
 * només per lib/municipi-access.ts). Com amb mcpOnly, es confirma a la BD.
 */
async function isMunicipiOnly(session: Session): Promise<boolean> {
  if (session.user.municipiOnly) return true;
  try {
    const u = await prisma.user.findUnique({ where: { id: session.user.id }, select: { municipiOnly: true } });
    return !!u?.municipiOnly;
  } catch {
    return false;
  }
}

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

  if (!isMcpOnlyAllowedKey(key) && (await isMcpOnly(session))) {
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "PERMISSION_DENIED",
      resource: "UserPermission",
      resourceId: key,
      details: { key, min, reason: "MCP_ONLY" },
      outcome: "FAILURE",
      severity: "WARN",
    }).catch(() => null);
    return {
      ok: false,
      response: errorResponse("Aquest compte només té accés via MCP", "FORBIDDEN", 403),
    };
  }

  if (await isMunicipiOnly(session)) {
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "PERMISSION_DENIED",
      resource: "UserPermission",
      resourceId: key,
      details: { key, min, reason: "MUNICIPI_ONLY" },
      outcome: "FAILURE",
      severity: "WARN",
    }).catch(() => null);
    return {
      ok: false,
      response: errorResponse("Aquest compte només té accés als municipis assignats", "FORBIDDEN", 403),
    };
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
