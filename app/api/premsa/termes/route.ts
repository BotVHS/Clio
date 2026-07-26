import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";

export async function GET(_req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "No autenticat" }, { status: 401 });

  const termes = await prisma.termeMonitoratge.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      terme: true,
      actiu: true,
      createdAt: true,
      _count: { select: { alertes: true } },
    },
  });

  return NextResponse.json(termes);
}

export async function POST(req: NextRequest) {
  const perm = await checkPermission("premsa.termes", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || typeof body.terme !== "string" || body.terme.trim().length === 0) {
    return NextResponse.json({ error: "terme is required" }, { status: 400 });
  }
  const terme_val = body.terme.trim().slice(0, 200);

  // Evitar duplicats per usuari
  const existing = await prisma.termeMonitoratge.findFirst({
    where: {
      userId: session.user.id,
      terme: { equals: terme_val, mode: "insensitive" },
    },
  });
  if (existing) {
    return NextResponse.json({ error: "Aquest terme ja existeix" }, { status: 409 });
  }

  const terme = await prisma.termeMonitoratge.create({
    data: { userId: session.user.id, terme: terme_val },
  });

  return NextResponse.json(terme, { status: 201 });
}
