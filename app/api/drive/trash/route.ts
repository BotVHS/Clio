// GET /api/drive/trash — nodes a la paperera de l'usuari
import { prisma } from "@/lib/prisma";
import { withUserStars } from "@/lib/drive-stars";
import { checkPermission } from "@/lib/api-permissions";

export async function GET() {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const where = session.user.role === "ADMIN"
    ? { eliminat: true }
    : { eliminat: true, OR: [{ ownerId: session.user.id }, { esCompartit: true }] };

  const rawNodes = await prisma.driveNode.findMany({
    where,
    orderBy: { eliminatAt: "desc" },
    select: {
      id: true, nom: true, tipus: true, mimetype: true, mida: true,
      eliminatAt: true, esCompartit: true, thumbPath: true,
      processatIA: true, color: true,
    },
  });
  const nodes = await withUserStars(session.user.id, rawNodes);

  return Response.json(nodes.map((n) => ({ ...n, mida: n.mida?.toString() ?? null })));
}
