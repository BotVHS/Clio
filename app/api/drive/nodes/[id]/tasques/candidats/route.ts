// GET /api/drive/nodes/[id]/tasques/candidats?q= → [{ id, nom, email }]
// Usuaris actius (inclòs un mateix) que poden VEURE el node: candidats a rebre
// una tasca. Requereix poder editar el node (és qui pot crear tasques).
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { getNodeAccess, type DriveAccessUser } from "@/lib/drive-access";
import { checkRateLimit } from "@/lib/rate-limit";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rl = checkRateLimit(`drive:tasques:candidats:${session.user.id}`, 120, 60_000);
  if (!rl.allowed) return errorResponse("Massa peticions. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  const { id } = await params;
  const acc = await getNodeAccess(session.user, id);
  if (!acc.node || !acc.canView) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (!acc.canEdit) return errorResponse("Sense permisos", "FORBIDDEN", 403);

  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 100);
  const users = await prisma.user.findMany({
    where: {
      active: true,
      mcpOnly: false,
      municipiOnly: false,
      ...(q ? { OR: [
        { name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
      ] } : {}),
    },
    select: { id: true, name: true, email: true, role: true },
    orderBy: { name: "asc" },
    take: 25,
  });
  const checks = await Promise.all(
    users.map(async (u) => ((await getNodeAccess({ id: u.id, role: u.role } as DriveAccessUser, id)).canView ? u : null))
  );
  return Response.json(
    checks
      .filter((u): u is NonNullable<typeof u> => !!u)
      .slice(0, 10)
      .map((u) => ({ id: u.id, nom: u.name, email: u.email, jo: u.id === session.user.id }))
  );
}
