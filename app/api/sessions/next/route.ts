import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";

export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  }

  const now = new Date();
  const next = await prisma.sessio.findFirst({
    where: { data: { gte: now } },
    orderBy: { data: "asc" },
    select: { data: true },
  });

  return NextResponse.json(next ? { data: next.data } : null);
}
