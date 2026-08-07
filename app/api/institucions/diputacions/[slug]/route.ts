import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const perm = await checkPermission("institucions", "VIEW");
  if (!perm.ok) return perm.response;

  const { slug } = await params;
  const diputacio = await prisma.diputacio.findUnique({
    where: { slug },
    include: {
      syncLogs: { orderBy: { startedAt: "desc" }, take: 10 },
    },
  });
  if (!diputacio) return errorResponse("Diputació no trobada", "NOT_FOUND", 404);

  return NextResponse.json(diputacio);
}
