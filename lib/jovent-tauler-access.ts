/**
 * Accés al tauler kanban del Jovent. NOMÉS servidor.
 *
 * Hi entra qui pot entrar al mòdul Jovent (admin de Clio o responsable actiu)
 * i té el permís granular «jovent.tauler». Les accions del tauler es tradueixen
 * a dos nivells:
 *   - veure            → jovent.tauler VIEW
 *   - crear, editar...  → jovent.tauler EDIT
 *   - sprints, columnes i moderació → jovent.tauler.sprints EDIT
 */

import type { Session } from "next-auth";
import type { NextRequest } from "next/server";
import { auth } from "./auth";
import { prisma } from "./prisma";
import { errorResponse } from "./api-utils";
import { hasPermission } from "./permissions";
import { esAdminOMaster } from "./roles";
import { audit, getClientIp, getUserAgent, type AuditAction } from "./audit-logger";

export type JoventTaulerAccio =
  | "veure"
  | "crear"
  | "editar"
  | "moure"
  | "assignar"
  | "comentar"
  | "esborrar"
  | "gestionar_sprints"
  | "configurar_columnes"
  | "moderar";

export interface JoventTaulerPermisos {
  veure: boolean;
  editar: boolean;
  sprints: boolean;
}

export function potJovent(p: JoventTaulerPermisos, accio: JoventTaulerAccio): boolean {
  if (accio === "veure") return p.veure;
  if (accio === "gestionar_sprints" || accio === "configurar_columnes" || accio === "moderar") return p.sprints;
  return p.editar;
}

/** Pot entrar al mòdul Jovent (mateix criteri que app/(app)/jovent/layout.tsx). */
async function esDelJovent(user: { id: string; role: string }): Promise<boolean> {
  const u = await prisma.user.findUnique({
    where: { id: user.id },
    select: { active: true, municipiOnly: true, mcpOnly: true, role: true, joventResponsable: { select: { actiu: true } } },
  });
  if (!u || !u.active || u.municipiOnly || u.mcpOnly) return false;
  return esAdminOMaster(u.role) || !!u.joventResponsable?.actiu;
}

/** Permisos efectius del tauler per a un usuari (tot fals si no és del Jovent). */
export async function permisosTaulerJovent(user: { id: string; role: string }): Promise<JoventTaulerPermisos> {
  const cap = { veure: false, editar: false, sprints: false };
  if (!(await esDelJovent(user))) return cap;
  const role = user.role as Parameters<typeof hasPermission>[1];
  const [seccio, veure, editar, sprints] = await Promise.all([
    hasPermission(user.id, role, "jovent", "VIEW"),
    hasPermission(user.id, role, "jovent.tauler", "VIEW"),
    hasPermission(user.id, role, "jovent.tauler", "EDIT"),
    hasPermission(user.id, role, "jovent.tauler.sprints", "EDIT"),
  ]);
  if (!seccio || !veure) return cap;
  return { veure: true, editar, sprints };
}

export type JoventTaulerApiResult =
  | { ok: true; session: Session; permisos: JoventTaulerPermisos }
  | { ok: false; response: Response };

/** Guard per a les rutes /api/jovent/tauler/... */
export async function requireJoventTaulerApi(accio: JoventTaulerAccio): Promise<JoventTaulerApiResult> {
  const session = await auth();
  if (!session?.user) return { ok: false, response: errorResponse("No autenticat", "UNAUTHORIZED", 401) };
  const permisos = await permisosTaulerJovent(session.user);
  if (!permisos.veure) return { ok: false, response: errorResponse("No autoritzat", "FORBIDDEN", 403) };
  if (!potJovent(permisos, accio)) {
    return { ok: false, response: errorResponse("No tens permís per fer aquesta acció al tauler", "FORBIDDEN", 403) };
  }
  return { ok: true, session, permisos };
}

/** Registre d'auditoria del tauler (mai llança). */
export async function auditJovent(
  perm: { session: Session },
  req: NextRequest | null,
  ev: { action: AuditAction; resource: string; resourceId?: string | null; details?: Record<string, unknown>; severity?: "INFO" | "WARN" }
): Promise<void> {
  await audit({
    userId: perm.session.user.id,
    userEmail: perm.session.user.email ?? null,
    action: ev.action,
    resource: ev.resource,
    resourceId: ev.resourceId ?? null,
    details: ev.details ?? null,
    outcome: "SUCCESS",
    severity: ev.severity ?? "INFO",
    ipAddress: req ? getClientIp(req) : null,
    userAgent: req ? getUserAgent(req) : null,
  }).catch(() => null);
}
