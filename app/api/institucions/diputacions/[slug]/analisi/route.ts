import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { generarDetectorPatrons } from "@/lib/diputacions/detector-patrons";

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const perm = await checkPermission("institucions", "VIEW");
  if (!perm.ok) return perm.response;

  const { slug } = await params;
  const diputacio = await prisma.diputacio.findUnique({ where: { slug } });
  if (!diputacio) return errorResponse("Diputació no trobada", "NOT_FOUND", 404);

  const items = await prisma.diputacioAnalisi.findMany({
    where: { diputacioId: diputacio.id },
    orderBy: { anyExercici: "desc" },
  });
  return NextResponse.json({ items });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const perm = await checkPermission("institucions.diputacions.analisi", "EDIT");
  if (!perm.ok) return perm.response;

  const { slug } = await params;
  const diputacio = await prisma.diputacio.findUnique({ where: { slug } });
  if (!diputacio) return errorResponse("Diputació no trobada", "NOT_FOUND", 404);

  const body = await req.json().catch(() => ({}));
  const anyExercici = Number(body.anyExercici) || new Date().getFullYear();

  try {
    const resultat = await generarDetectorPatrons(diputacio.id, diputacio.nom, anyExercici);

    const analisi = await prisma.diputacioAnalisi.upsert({
      where: { diputacioId_anyExercici: { diputacioId: diputacio.id, anyExercici } },
      update: { resultat: resultat as object, generatPer: perm.session.user.id, generatAt: new Date() },
      create: { diputacioId: diputacio.id, anyExercici, resultat: resultat as object, generatPer: perm.session.user.id },
    });

    await audit({
      userId: perm.session.user.id,
      userEmail: perm.session.user.email,
      action: "DIPUTACIO_ANALISI_GENERATE",
      resource: "DiputacioAnalisi",
      resourceId: analisi.id,
      details: { diputacio: slug, anyExercici, nPatrons: resultat.patrons.length },
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    return NextResponse.json(analisi);
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : "Error generant l'anàlisi", "INTERNAL_ERROR", 500);
  }
}
