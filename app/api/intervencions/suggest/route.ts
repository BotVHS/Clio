import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  }

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").toLowerCase().trim();

  if (!q) return NextResponse.json([]);

  const rows = await prisma.intervencio.findMany({
    where: { politic: { contains: q, mode: "insensitive" } },
    select: { politic: true },
    distinct: ["politic"],
    take: 8,
    orderBy: { politic: "asc" },
  });

  return NextResponse.json(rows.map((r) => r.politic).filter(Boolean));
}
