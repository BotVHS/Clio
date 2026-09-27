// GET /api/drive/shares/[id]/estadistiques — descàrregues d'un enllaç públic
// (total, visitants únics, per fitxer, per dia, per mitjà, per via).
// Només el propietari del node o un admin (canManage, mateix criteri que gestionar l'enllaç).
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { getNodeAccess } from "@/lib/drive-access";
import { isDriveAdmin } from "@/lib/drive-access-core";
import { checkRateLimit } from "@/lib/rate-limit";
import { getShareStats } from "@/lib/drive-share-stats";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const { id } = await params;

  const rl = checkRateLimit(`drive-share-stats:${user.id}`, 30, 60_000);
  if (!rl.allowed) return errorResponse("Massa peticions. Torna a intentar-ho més tard.", "RATE_LIMITED", 429);

  const share = await prisma.driveShare.findUnique({
    where: { id },
    select: { id: true, tipus: true, nodeId: true, kitPremsa: true, demanaMitja: true, actiuDes: true, createdAt: true },
  });
  if (!share || share.tipus !== "PUBLIC") return errorResponse("No trobat", "NOT_FOUND", 404);
  if (!isDriveAdmin(user) && !(await getNodeAccess(user, share.nodeId, { allowTrashed: true })).canManage) {
    // No es revela l'existència d'enllaços aliens
    return errorResponse("No trobat", "NOT_FOUND", 404);
  }

  const stats = await getShareStats(share.id);
  return Response.json({
    share: {
      id: share.id, kitPremsa: share.kitPremsa, demanaMitja: share.demanaMitja,
      actiuDes: share.actiuDes, createdAt: share.createdAt,
    },
    ...stats,
  });
}
