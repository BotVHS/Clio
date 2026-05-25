import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";

export async function GET(_req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const [intervencions, propostes] = await Promise.all([
    prisma.intervencio.count(),
    prisma.propostaResolucio.count(),
  ]);

  return NextResponse.json({ intervencions, propostes });
}
