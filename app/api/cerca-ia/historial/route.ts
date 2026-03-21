import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  try {
    const rows = await prisma.$queryRawUnsafe<
      Array<{ id: string; query: string; answer: string; hits: unknown; createdAt: Date }>
    >(
      `SELECT id, query, answer, hits, "createdAt" FROM "CercaIAQuery" WHERE "userId" = $1 ORDER BY "createdAt" DESC LIMIT 20`,
      session.user.id
    );
    return NextResponse.json(rows);
  } catch (err) {
    return errorResponse("Error carregant historial", "DB_ERROR", 500);
  }
}

export async function DELETE() {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  try {
    await prisma.$executeRawUnsafe(
      `DELETE FROM "CercaIAQuery" WHERE "userId" = $1`,
      session.user.id
    );
    return NextResponse.json({ ok: true });
  } catch {
    return errorResponse("Error esborrant historial", "DB_ERROR", 500);
  }
}
