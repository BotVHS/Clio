import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// POST /api/premsa/alertes/[id]/llegir → marca una alerta com a llegida
export async function POST(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "No autenticat" }, { status: 401 });

  const alerta = await prisma.alertaNoticia.findUnique({
    where: { id: params.id },
    select: { userId: true },
  });

  if (!alerta) return NextResponse.json({ error: "No trobada" }, { status: 404 });
  if (alerta.userId !== session.user.id) {
    return NextResponse.json({ error: "No autoritzat" }, { status: 403 });
  }

  await prisma.alertaNoticia.update({
    where: { id: params.id },
    data: { llegida: true },
  });

  return NextResponse.json({ ok: true });
}

// POST /api/premsa/alertes/totes-llegides → marca totes les alertes de l'usuari
