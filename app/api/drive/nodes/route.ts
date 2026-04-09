// GET /api/drive/nodes — llista fills d'una carpeta
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { searchParams } = new URL(req.url);
  const parentId = searchParams.get("parentId") ?? null;
  const shared = searchParams.get("shared") === "true";

  const where = shared
    ? { parentId, esCompartit: true, eliminat: false }
    : {
        parentId,
        esCompartit: false,
        ownerId: session.user.id,
        eliminat: false,
      };

  const nodes = await prisma.driveNode.findMany({
    where,
    orderBy: [{ tipus: "asc" }, { nom: "asc" }],
    select: {
      id: true,
      nom: true,
      tipus: true,
      mimetype: true,
      mida: true,
      estelat: true,
      esCompartit: true,
      thumbPath: true,
      processatIA: true,
      resumIA: true,
      tags: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { fills: true } },
    },
  });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_NODE_LIST",
    resource: "DriveNode",
    resourceId: parentId,
    details: { parentId, shared },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json(nodes.map((n) => ({ ...n, mida: n.mida?.toString() ?? null })));
}
