import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

export async function GET() {
  const perm = await checkPermission("cerca-ia.historial", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  try {
    const rows = await prisma.cercaIAQuery.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, query: true, answer: true, hits: true, createdAt: true },
    });
    return NextResponse.json(rows);
  } catch {
    return errorResponse("Error carregant historial", "DB_ERROR", 500);
  }
}

export async function DELETE() {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  try {
    const { count } = await prisma.cercaIAQuery.deleteMany({ where: { userId: session.user.id } });
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "CERCA_IA_HISTORIAL",
      resource: "CercaIAQuery",
      details: { operacio: "purga", eliminades: count },
      outcome: "SUCCESS",
      severity: "INFO",
    });
    return NextResponse.json({ ok: true });
  } catch {
    return errorResponse("Error esborrant historial", "DB_ERROR", 500);
  }
}
