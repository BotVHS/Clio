// GET /api/drive/trash — nodes a la paperera de l'usuari
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";

export async function GET() {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const where = session.user.role === "ADMIN"
    ? { eliminat: true }
    : { eliminat: true, OR: [{ ownerId: session.user.id }, { esCompartit: true }] };

  const nodes = await prisma.driveNode.findMany({
    where,
    orderBy: { eliminatAt: "desc" },
    select: {
      id: true, nom: true, tipus: true, mimetype: true, mida: true,
      eliminatAt: true, esCompartit: true, thumbPath: true,
      estelat: true, processatIA: true, color: true,
    },
  });

  return Response.json(nodes.map((n) => ({ ...n, mida: n.mida?.toString() ?? null })));
}
