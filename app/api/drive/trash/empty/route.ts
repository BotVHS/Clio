// POST /api/drive/trash/empty — buidar paperera
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { deleteFile } from "@/lib/drive-storage";
import { decrementUsed } from "@/lib/drive-quota";
import { unindexDriveNode } from "@/lib/drive-search";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const where = session.user.role === "ADMIN"
    ? { eliminat: true }
    : { eliminat: true, ownerId: session.user.id };

  const nodes = await prisma.driveNode.findMany({
    where,
    select: { id: true, rutaFisica: true, mida: true, ownerId: true },
  });

  let deleted = 0;
  for (const node of nodes) {
    if (node.rutaFisica) await deleteFile(node.rutaFisica).catch(() => null);
    if (node.mida && node.ownerId) await decrementUsed(node.ownerId, node.mida).catch(() => null);
    await unindexDriveNode(node.id).catch(() => null);
    deleted++;
  }

  await prisma.driveNode.deleteMany({ where: { id: { in: nodes.map((n) => n.id) } } });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_TRASH_EMPTY",
    resource: "DriveNode",
    details: { deleted },
    outcome: "SUCCESS",
    severity: "WARN",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ success: true, deleted });
}
