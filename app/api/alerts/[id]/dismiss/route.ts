import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";

type Params = { params: Promise<{ id: string }> };

// POST /api/alerts/[id]/dismiss — marcar alerta com a vista/descartada per l'usuari actual
export async function POST(_req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { id } = await params;
  const alert = await prisma.alert.findUnique({ where: { id } });
  if (!alert) return errorResponse("Alerta no trobada", "NOT_FOUND", 404);

  // Upsert: si ja existia no fa res (camp @@unique)
  await prisma.alertDismissal.upsert({
    where: { alertId_userId: { alertId: id, userId: session.user.id } },
    create: { alertId: id, userId: session.user.id },
    update: { seenAt: new Date() },
  });

  return new Response(null, { status: 204 });
}
