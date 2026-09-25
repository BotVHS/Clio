// POST   /api/drive/nodes/[id]/bloqueig — adquirir o renovar el bloqueig d'edició (TTL 2 min)
//        body opcional { forcar: true } (només administradors: pren el bloqueig a qui el tingui)
//        ?release=1 → allibera'l (variant per a navigator.sendBeacon, que només fa POST)
// DELETE /api/drive/nodes/[id]/bloqueig — alliberar-lo (qui el té o un administrador)
// Vegeu lib/drive-lock-core.ts
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { getNodeAccess } from "@/lib/drive-access";
import { isDriveAdmin } from "@/lib/drive-access-core";
import { acquireDriveLock, releaseDriveLock } from "@/lib/drive-lock";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Permís d'edició sobre un fitxer viu (mateixa regla que desar el contingut). */
async function authorize(id: string) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return { error: perm.response } as const;
  const node = await prisma.driveNode.findUnique({ where: { id }, select: { tipus: true, eliminat: true } });
  if (!node || node.eliminat || node.tipus !== "FITXER") {
    return { error: errorResponse("Fitxer no trobat", "NOT_FOUND", 404) } as const;
  }
  const access = await getNodeAccess(perm.session.user, id);
  if (!access.canEdit) return { error: errorResponse("Sense permisos", "FORBIDDEN", 403) } as const;
  return { session: perm.session } as const;
}

async function release(id: string) {
  const auth = await authorize(id);
  if ("error" in auth) return auth.error;
  const user = auth.session.user;
  await releaseDriveLock(id, user.id, isDriveAdmin(user));
  return Response.json({ ok: true });
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (req.nextUrl.searchParams.get("release") === "1") return release(id);

  const auth = await authorize(id);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  const body = (await req.json().catch(() => null)) as { forcar?: unknown } | null;
  const isAdmin = isDriveAdmin(session.user);
  if (body?.forcar === true && !isAdmin) {
    return errorResponse("Només un administrador pot forçar el bloqueig", "FORBIDDEN", 403);
  }
  const forcar = body?.forcar === true && isAdmin;

  const res = await acquireDriveLock(id, session.user.id, { forcar });
  if (!res.ok) {
    return Response.json(
      {
        error: `${res.bloquejatPer.nom} està editant aquest document`,
        code: "LOCKED",
        bloquejatPer: res.bloquejatPer,
        fins: res.fins.toISOString(),
      },
      { status: 423 }
    );
  }

  if (forcar) {
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "DRIVE_NODE_UPDATE",
      resource: "DriveNode",
      resourceId: id,
      details: { action: "lock_force" },
      outcome: "SUCCESS",
      severity: "WARN",
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });
  }

  return Response.json({ ok: true, fins: res.fins.toISOString() });
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return release(id);
}
