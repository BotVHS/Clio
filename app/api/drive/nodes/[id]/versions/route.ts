// GET /api/drive/nodes/[id]/versions — historial de versions
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { id } = await params;
  const node = await prisma.driveNode.findUnique({
    where: { id },
    select: { ownerId: true, esCompartit: true, eliminat: true },
  });

  if (!node || node.eliminat) return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  if (!node.esCompartit && node.ownerId !== session.user.id && session.user.role !== "ADMIN") {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

  const versions = await prisma.driveVersion.findMany({
    where: { nodeId: id },
    orderBy: { versio: "desc" },
    select: { id: true, versio: true, mida: true, creatPer: true, createdAt: true },
  });

  return Response.json(versions.map((v) => ({ ...v, mida: v.mida.toString() })));
}
