import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";


interface UpdatePeriodicBody {
  nom?: string;
  zona?: string;
  url?: string;
  rssUrl?: string | null;
  idioma?: string;
  categoria?: string;
  actiu?: boolean;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "No autenticat" }, { status: 401 });

  const periodic = await prisma.periodic.findUnique({
    where: { id: params.id },
    include: {
      _count: { select: { noticies: true } },
    },
  });

  if (!periodic) return NextResponse.json({ error: "No trobat" }, { status: 404 });
  return NextResponse.json(periodic);
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.premsa", "EDIT"))) {
    return NextResponse.json({ error: "No autoritzat" }, { status: 403 });
  }

  const body: UpdatePeriodicBody = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  const data: UpdatePeriodicBody = {};
  if (typeof body.nom === "string" && body.nom.length > 0) data.nom = body.nom.slice(0, 200);
  if (typeof body.zona === "string") data.zona = body.zona.slice(0, 200);
  if (typeof body.url === "string") data.url = body.url;
  if (body.rssUrl === null || typeof body.rssUrl === "string") data.rssUrl = body.rssUrl;
  if (typeof body.idioma === "string") data.idioma = body.idioma;
  if (typeof body.categoria === "string") data.categoria = body.categoria;
  if (typeof body.actiu === "boolean") data.actiu = body.actiu;

  await audit({
    userId: session?.user?.id ?? null, userEmail: session?.user?.email ?? null,
    action: "PREMSA_PERIODIC_UPDATE", resource: "Periodic", resourceId: params.id,
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  const periodic = await prisma.periodic.update({
    where: { id: params.id },
    data,
  });

  return NextResponse.json(periodic);
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.premsa", "EDIT"))) {
    return NextResponse.json({ error: "No autoritzat" }, { status: 403 });
  }

  await prisma.periodic.delete({ where: { id: params.id } });
  await audit({
    userId: session?.user?.id ?? null, userEmail: session?.user?.email ?? null,
    action: "PREMSA_PERIODIC_DELETE", resource: "Periodic", resourceId: params.id,
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json({ ok: true });
}
