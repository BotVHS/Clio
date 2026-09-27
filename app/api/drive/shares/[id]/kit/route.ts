// GET /api/drive/shares/[id]/kit — opcions de kit de premsa i embargament d'un enllaç públic
// PUT /api/drive/shares/[id]/kit — { kitPremsa?: boolean, demanaMitja?: boolean }
// Només el propietari del node o un admin (canManage).
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { getNodeAccess } from "@/lib/drive-access";
import { isDriveAdmin } from "@/lib/drive-access-core";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
const select = { id: true, kitPremsa: true, demanaMitja: true, actiuDes: true } as const;

async function load(id: string, user: { id: string; role?: string | null }) {
  const share = await prisma.driveShare.findUnique({
    where: { id },
    select: { id: true, tipus: true, permis: true, nodeId: true, kitPremsa: true, demanaMitja: true, actiuDes: true },
  });
  if (!share || share.tipus !== "PUBLIC" || share.permis === "NOMES_PUJADA") return null;
  if (!isDriveAdmin(user) && !(await getNodeAccess(user, share.nodeId, { allowTrashed: true })).canManage) return null;
  return share;
}

export async function GET(_req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("drive.compartir", "EDIT");
  if (!perm.ok) return perm.response;
  const { id } = await params;
  const share = await load(id, perm.session.user);
  if (!share) return errorResponse("No trobat", "NOT_FOUND", 404);
  return Response.json({ id: share.id, kitPremsa: share.kitPremsa, demanaMitja: share.demanaMitja, actiuDes: share.actiuDes });
}

export async function PUT(req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("drive.compartir", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;

  const body = (await req.json().catch(() => null)) as { kitPremsa?: unknown; demanaMitja?: unknown } | null;
  if (!body || typeof body !== "object") return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  const data: { kitPremsa?: boolean; demanaMitja?: boolean } = {};
  if (body.kitPremsa !== undefined) {
    if (typeof body.kitPremsa !== "boolean") return errorResponse("kitPremsa ha de ser booleà", "VALIDATION_ERROR", 400);
    data.kitPremsa = body.kitPremsa;
  }
  if (body.demanaMitja !== undefined) {
    if (typeof body.demanaMitja !== "boolean") return errorResponse("demanaMitja ha de ser booleà", "VALIDATION_ERROR", 400);
    data.demanaMitja = body.demanaMitja;
  }
  if (!Object.keys(data).length) return errorResponse("Res a canviar", "VALIDATION_ERROR", 400);

  const share = await load(id, session.user);
  if (!share) return errorResponse("No trobat", "NOT_FOUND", 404);

  const updated = await prisma.driveShare.update({ where: { id }, data, select });
  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "DRIVE_SHARE_CREATE", resource: "DriveNode", resourceId: share.nodeId,
    details: { op: "UPDATE_KIT_PREMSA", shareId: id, ...data },
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return Response.json(updated);
}
