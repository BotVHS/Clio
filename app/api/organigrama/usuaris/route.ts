import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";

// ─── GET /api/organigrama/usuaris?q=… ──────────────────────────────────────────
// Cerca lleugera d'usuaris de Clio per vincular-los a un node de persona
// (independent d'admin.usuaris: només cal poder editar organigrames).
export async function GET(req: NextRequest) {
  const perm = await checkPermission("organigrama", "EDIT");
  if (!perm.ok) return perm.response;

  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  const users = await prisma.user.findMany({
    where: {
      municipiOnly: false,
      ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] } : {}),
    },
    select: { id: true, name: true, email: true, active: true },
    orderBy: { name: "asc" },
    take: 25,
  });
  return NextResponse.json(users);
}
