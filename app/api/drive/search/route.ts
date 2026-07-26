// GET /api/drive/search?q=...
import { NextRequest } from "next/server";
import { searchDriveFullText, searchDriveSemantic } from "@/lib/drive-search";
import { prisma } from "@/lib/prisma";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkPermission } from "@/lib/api-permissions";

export async function GET(req: NextRequest) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const semantic = searchParams.get("semantic") === "true";
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "20", 10), 50);
  const offset = parseInt(searchParams.get("offset") ?? "0", 10);
  const isAdmin = session.user.role === "ADMIN";

  if (!q) return Response.json({ hits: [], total: 0 });

  let result: { hits: unknown[]; total: number };

  if (semantic) {
    const ids = await searchDriveSemantic(q, { userId: session.user.id, isAdmin, limit });
    const nodes = await prisma.driveNode.findMany({
      where: { id: { in: ids }, eliminat: false },
      select: { id: true, nom: true, tipus: true, mimetype: true, resumIA: true, ownerId: true, esCompartit: true },
    });
    // Mantenir ordre de similitud
    const ordered = ids.map((id) => nodes.find((n) => n.id === id)).filter(Boolean);
    result = { hits: ordered, total: ordered.length };
  } else {
    result = await searchDriveFullText(q, { userId: session.user.id, isAdmin, limit, offset });
  }

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_SEARCH",
    resource: "DriveNode",
    details: { q, semantic, limit },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json(result);
}
