// GET /api/drive/nodes/[id]/dades-personals — resum de dades personals
// detectades (tipus + recomptes + mostres emmascarades; mai valors en clar).
// Per a carpetes, agregat dels descendents.
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { getNodeAccess } from "@/lib/drive-access";
import { prisma } from "@/lib/prisma";
import { parseDadesPersonals } from "@/lib/pii-detector";
import { resumDadesPersonalsSubarbre } from "@/lib/drive-dades-personals";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const { id } = await params;
  const acc = await getNodeAccess(perm.session.user, id);
  if (!acc.canView) return errorResponse("No trobat", "NOT_FOUND", 404);

  const node = await prisma.driveNode.findUnique({ where: { id }, select: { tipus: true, dadesPersonals: true } });
  if (!node) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (node.tipus === "CARPETA") {
    return Response.json({ tipus: "CARPETA", subarbre: await resumDadesPersonalsSubarbre(id) }, { headers: { "Cache-Control": "no-store" } });
  }
  return Response.json({ tipus: "FITXER", dadesPersonals: parseDadesPersonals(node.dadesPersonals) }, { headers: { "Cache-Control": "no-store" } });
}
