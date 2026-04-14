import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// POST /api/premsa/alertes/totes-llegides → marca totes com a llegides
export async function POST(_req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "No autenticat" }, { status: 401 });

  const { count } = await prisma.alertaNoticia.updateMany({
    where: { userId: session.user.id, llegida: false },
    data: { llegida: true },
  });

  return NextResponse.json({ ok: true, count });
}
