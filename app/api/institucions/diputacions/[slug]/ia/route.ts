import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { preguntaSobreDiputacio } from "@/lib/diputacions/cerca-ia";

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const perm = await checkPermission("institucions", "VIEW");
  if (!perm.ok) return perm.response;

  const { slug } = await params;
  const diputacio = await prisma.diputacio.findUnique({ where: { slug } });
  if (!diputacio) return errorResponse("Diputació no trobada", "NOT_FOUND", 404);

  const items = await prisma.diputacioIAQuery.findMany({
    where: { diputacioId: diputacio.id, userId: perm.session.user.id },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  return NextResponse.json({ items });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const perm = await checkPermission("institucions", "VIEW");
  if (!perm.ok) return perm.response;

  const { slug } = await params;
  const diputacio = await prisma.diputacio.findUnique({ where: { slug } });
  if (!diputacio) return errorResponse("Diputació no trobada", "NOT_FOUND", 404);

  const body = await req.json().catch(() => ({}));
  const pregunta: string = typeof body.pregunta === "string" ? body.pregunta.trim() : "";
  if (!pregunta) return errorResponse("La pregunta és obligatòria", "VALIDATION_ERROR", 400);
  if (pregunta.length > 500) return errorResponse("Pregunta massa llarga (màxim 500 caràcters)", "VALIDATION_ERROR", 400);

  try {
    const { resposta, fonts } = await preguntaSobreDiputacio(diputacio.id, diputacio.nom, pregunta);

    await prisma.diputacioIAQuery.create({
      data: { diputacioId: diputacio.id, userId: perm.session.user.id, pregunta, resposta },
    });

    await audit({
      userId: perm.session.user.id,
      userEmail: perm.session.user.email,
      action: "DIPUTACIO_IA_QUERY",
      resource: "DiputacioIAQuery",
      resourceId: diputacio.id,
      details: { diputacio: slug, preguntaLength: pregunta.length },
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    return NextResponse.json({ resposta, fonts });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : "Error consultant la IA", "INTERNAL_ERROR", 500);
  }
}
