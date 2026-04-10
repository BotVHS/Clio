// GET /api/drive/trash — nodes a la paperera de l'usuari
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";

export async function GET() {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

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
