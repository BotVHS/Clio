import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const perm = await checkPermission("institucions", "VIEW");
  if (!perm.ok) return perm.response;

  const { id } = await params;
  const acta = await prisma.diputacioActa.findUnique({ where: { id } });
  if (!acta) return errorResponse("Acta no trobada", "NOT_FOUND", 404);

  return NextResponse.json(acta);
}
