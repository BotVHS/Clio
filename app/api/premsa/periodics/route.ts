import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

interface CreatePeriodicBody {
  nom: string;
  zona: string;
  url: string;
  rssUrl?: string | null;
  idioma?: string;
  categoria?: string;
  actiu?: boolean;
}

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "No autenticat" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const all = searchParams.get("all") === "1"; // Admin: tots, incl. inactius

  // Usuaris normals: només actius. Admin: tots.
  const where =
    session.user.role === "ADMIN" && all ? {} : { actiu: true };

  const periodics = await prisma.periodic.findMany({
    where,
    orderBy: [{ categoria: "asc" }, { nom: "asc" }],
    select: {
      id: true,
      nom: true,
      zona: true,
      url: true,
      rssUrl: true,
      idioma: true,
      categoria: true,
      actiu: true,
      status: true,
      lastCheckAt: true,
      lastOkAt: true,
      errorMsg: true,
      _count: { select: { noticies: true } },
    },
  });

  return NextResponse.json(periodics);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.premsa", "EDIT"))) {
    return NextResponse.json({ error: "No autoritzat" }, { status: 403 });
  }

  const body: CreatePeriodicBody = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  if (typeof body.nom !== "string" || body.nom.trim().length === 0) {
    return NextResponse.json({ error: "nom is required" }, { status: 400 });
  }
  if (typeof body.zona !== "string" || body.zona.trim().length === 0) {
    return NextResponse.json({ error: "zona is required" }, { status: 400 });
  }
  if (typeof body.url !== "string" || body.url.trim().length === 0) {
    return NextResponse.json({ error: "url is required" }, { status: 400 });
  }

  await audit({
    userId: session?.user?.id ?? null, userEmail: session?.user?.email ?? null,
    action: "PREMSA_PERIODIC_CREATE", resource: "Periodic",
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  const periodic = await prisma.periodic.create({
    data: {
      nom: body.nom.slice(0, 200),
      zona: body.zona.slice(0, 200),
      url: body.url,
      rssUrl: body.rssUrl ?? null,
      idioma: typeof body.idioma === "string" ? body.idioma : "ca",
      categoria: typeof body.categoria === "string" ? body.categoria : "general",
      actiu: typeof body.actiu === "boolean" ? body.actiu : true,
    },
  });

  return NextResponse.json(periodic, { status: 201 });
}
