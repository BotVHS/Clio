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
  const field = searchParams.get("field") === "grup" ? "grup" : "politic";

  if (!q) return NextResponse.json([]);

  const rows = await prisma.intervencio.findMany({
    where: {
      [field]: { contains: q, mode: "insensitive" },
    },
    select: { [field]: true },
    distinct: [field as "politic" | "grup"],
    take: 8,
    orderBy: { [field]: "asc" },
  });

  const values = rows
    .map((r) => (field === "grup" ? r.grup : r.politic))
    .filter(Boolean) as string[];

  return NextResponse.json(values);
}
