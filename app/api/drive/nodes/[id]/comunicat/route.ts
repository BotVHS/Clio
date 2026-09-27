// GET /api/drive/nodes/[id]/comunicat — estat del comunicat de premsa del fitxer (o null)
// PUT /api/drive/nodes/[id]/comunicat — { estat, embargoFins? } transició de la màquina d'estats
// Vegeu lib/drive-comunicat-core.ts (regles) i lib/drive-comunicat.ts (efectes).
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { getNodeAccess } from "@/lib/drive-access";
import { isDriveAdmin } from "@/lib/drive-access-core";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { isComunicatEstat, planTransition, type ComunicatEstat } from "@/lib/drive-comunicat-core";
import { applyShareEffect, comunicatSelect, findPublicReadShare, notifyComunicat } from "@/lib/drive-comunicat";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function loadNode(id: string) {
  return prisma.driveNode.findUnique({ where: { id }, select: { tipus: true, eliminat: true } });
}

function serialize(
  com: unknown,
  share: Awaited<ReturnType<typeof findPublicReadShare>>,
  access: { canEdit: boolean; canManage: boolean }
) {
  return {
    comunicat: com,
    // El token només per a qui pot gestionar l'enllaç (mateix criteri que nodes/[id]/share)
    share: share
      ? { id: share.id, actiuDes: share.actiuDes, expiresAt: share.expiresAt, token: access.canManage ? share.token : null }
      : null,
    canEdit: access.canEdit,
    canManage: access.canManage,
  };
}

export async function GET(_req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const { id } = await params;
  const user = perm.session.user;

  const node = await loadNode(id);
  if (!node || node.eliminat) return errorResponse("No trobat", "NOT_FOUND", 404);
  const access = await getNodeAccess(user, id);
  if (!access.canView) return errorResponse("No trobat", "NOT_FOUND", 404);

  const [com, share] = await Promise.all([
    prisma.driveComunicat.findUnique({ where: { nodeId: id }, select: comunicatSelect }),
    findPublicReadShare(id),
  ]);
  const isAdmin = isDriveAdmin(user);
  return Response.json(serialize(com, share, {
    canEdit: access.canEdit || isAdmin,
    canManage: access.canManage || isAdmin,
  }));
}

export async function PUT(req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const user = session.user;
  const { id } = await params;

  const rl = checkRateLimit(`drive-comunicat:${user.id}`, 30, 60_000);
  if (!rl.allowed) return errorResponse("Massa peticions. Torna a intentar-ho més tard.", "RATE_LIMITED", 429);

  const body = (await req.json().catch(() => null)) as { estat?: unknown; embargoFins?: unknown } | null;
  if (!body || typeof body !== "object") return errorResponse("Cos invàlid", "BAD_REQUEST", 400);

  const node = await loadNode(id);
  if (!node || node.eliminat) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (node.tipus !== "FITXER") return errorResponse("Només un fitxer pot ser un comunicat", "BAD_REQUEST", 400);
  const access = await getNodeAccess(user, id);
  if (!access.canView) return errorResponse("No trobat", "NOT_FOUND", 404);

  const current = await prisma.driveComunicat.findUnique({ where: { nodeId: id }, select: { estat: true } });
  const from = current && isComunicatEstat(current.estat) ? current.estat : null;
  const isAdmin = isDriveAdmin(user);
  const plan = planTransition(from, body.estat, body.embargoFins, {
    isAdmin, canEdit: access.canEdit, canManage: access.canManage,
  });
  if (!plan.ok) return errorResponse(plan.error, plan.status === 409 ? "CONFLICT" : plan.status === 403 ? "FORBIDDEN" : "VALIDATION_ERROR", plan.status);

  // Crear/modificar l'enllaç públic: mateix permís que compartir des del Drive
  if (plan.share !== "none") {
    const share = await checkPermission("drive.compartir", "EDIT");
    if (!share.ok) return share.response;
  }

  const to: ComunicatEstat = plan.to;
  const now = new Date();
  const data = {
    estat: to,
    embargoFins: to === "EMBARGAT" ? plan.embargoFins : to === "PUBLICAT" ? undefined : null,
    ...(to === "APROVAT" && from !== "EMBARGAT" ? { aprovatPerId: user.id, aprovatAt: now } : {}),
    ...(to === "ESBORRANY" ? { aprovatPerId: null, aprovatAt: null, publicatAt: null } : {}),
    ...(to === "PUBLICAT" ? { publicatAt: now } : {}),
  };

  // Transició condicional sobre l'estat llegit: evita carreres amb el cron o una altra pestanya
  if (current) {
    const upd = await prisma.driveComunicat.updateMany({ where: { nodeId: id, estat: current.estat }, data });
    if (!upd.count) return errorResponse("L'estat del comunicat ha canviat. Torna-ho a provar.", "CONFLICT", 409);
  } else {
    try {
      await prisma.driveComunicat.create({ data: { nodeId: id, ...data, embargoFins: data.embargoFins ?? null } });
    } catch {
      return errorResponse("L'estat del comunicat ha canviat. Torna-ho a provar.", "CONFLICT", 409);
    }
  }

  const shareId = await applyShareEffect(id, plan.share, plan.embargoFins);

  await audit({
    userId: user.id, userEmail: user.email,
    action: "DRIVE_NODE_UPDATE", resource: "DriveNode", resourceId: id,
    details: {
      op: "COMUNICAT_ESTAT", de: from ?? "NOU", a: to,
      embargoFins: plan.embargoFins?.toISOString() ?? null,
      enllac: plan.share, shareId,
    },
    // Publicar o embargar exposa (o exposarà) el fitxer sense autenticació
    outcome: "SUCCESS", severity: plan.share === "embargo" || plan.share === "publish" ? "CRITICAL" : "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  if (from !== to || to === "EMBARGAT") notifyComunicat(id, to, user.id).catch(() => null);

  const [com, share] = await Promise.all([
    prisma.driveComunicat.findUnique({ where: { nodeId: id }, select: comunicatSelect }),
    findPublicReadShare(id),
  ]);
  return Response.json(serialize(com, share, {
    canEdit: access.canEdit || isAdmin,
    canManage: access.canManage || isAdmin,
  }));
}
