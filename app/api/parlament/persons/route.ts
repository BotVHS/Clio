import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

export async function GET() {
  const session = await auth();
  const persons = await prisma.parlamentPerson.findMany({ orderBy: { createdAt: "asc" } });
  await audit({
    userId: session?.user?.id ?? null, userEmail: session?.user?.email ?? null,
    action: "PARLAMENT_PERSONS_LIST", resource: "ParlamentPerson",
    details: { count: persons.length }, outcome: "SUCCESS", severity: "INFO",
  });
  return NextResponse.json(persons);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.sistema", "EDIT"))) return errorResponse("Accés denegat", "FORBIDDEN", 403);

  const body = await req.json();
  const { nom, codiPersona, nomCerca } = body;
  if (!nom || !codiPersona) return errorResponse("Falten camps", "BAD_REQUEST", 400);

  // Generate id slug from nom
  const id = nom.toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  const person = await prisma.parlamentPerson.create({
    data: { id, nom, codiPersona, nomCerca: nomCerca || "" },
  });
  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "PARLAMENT_PERSONS_CREATE", resource: "ParlamentPerson", resourceId: person.id,
    details: { codiPersona }, outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json(person, { status: 201 });
}
