// GET /api/terminis/usuaris?q= — cercador d'usuaris per afegir-los com a seguidors d'un termini
// (només id i nom; sense correus).
import { NextRequest, NextResponse } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const perm = await checkPermission("agenda", "EDIT");
  if (!perm.ok) return perm.response;
  const q = req.nextUrl.searchParams.get("q")?.trim().slice(0, 100) ?? "";
  const users = await prisma.user.findMany({
    where: {
      active: true,
      mcpOnly: false,
      municipiOnly: false,
      ...(q ? { name: { contains: q, mode: "insensitive" } } : {}),
    },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
    take: 15,
  });
  return NextResponse.json({ users });
}
