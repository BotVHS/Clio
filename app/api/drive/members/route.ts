// GET /api/drive/members — usuaris i grups per compartir fitxers
// Retorna: [{ type: "user"|"group", id, name/nom, email?, membres? }]
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  // Directori d'usuaris/grups: només per a qui pot compartir
  const perm = await checkPermission("drive.compartir", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() ?? "";

  const [users, grups] = await Promise.all([
    prisma.user.findMany({
      where: {
        active: true,
        municipiOnly: false,
        id: { not: session.user.id },
        ...(q ? { OR: [
          { name: { contains: q, mode: "insensitive" } },
          { email: { contains: q, mode: "insensitive" } },
        ] } : {}),
      },
      select: { id: true, name: true, email: true },
      orderBy: { name: "asc" },
      take: 10,
    }),
    prisma.grup.findMany({
      where: q ? { nom: { contains: q, mode: "insensitive" } } : {},
      select: { id: true, nom: true, color: true, _count: { select: { membres: true } } },
      orderBy: { nom: "asc" },
      take: 10,
    }),
  ]);

  const results = [
    ...users.map((u) => ({ type: "user" as const, id: u.id, name: u.name, email: u.email })),
    ...grups.map((g) => ({ type: "group" as const, id: g.id, nom: g.nom, color: g.color, membres: g._count.membres })),
  ];

  return Response.json(results);
}
