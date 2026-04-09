import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { compteSocialCreateSchema } from "@/lib/validations";

// ─── GET /api/xarxes-socials/comptes ─────────────────────────────────────────
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const comptes = await prisma.compteSocial.findMany({
    where: { actiu: true },
    orderBy: [{ plataforma: "asc" }, { nom: "asc" }],
    include: { _count: { select: { posts: true } } },
  });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "XARXES_SOCIALS_COMPTES_LIST",
    resource: "CompteSocial",
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json(comptes);
}

// ─── POST /api/xarxes-socials/comptes — crear compte (admin) ─────────────────
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN") return errorResponse("No autoritzat", "FORBIDDEN", 403);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  }

  const parsed = compteSocialCreateSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);

  const { nom, plataforma, handle, urlPerfil } = parsed.data;

  // Comprova duplicats
  const existing = await prisma.compteSocial.findUnique({
    where: { plataforma_handle: { plataforma, handle } },
  });
  if (existing) {
    return errorResponse(
      `Ja existeix un compte ${plataforma} amb el handle @${handle}`,
      "DUPLICATE",
      409
    );
  }

  const compte = await prisma.compteSocial.create({
    data: {
      nom: nom.trim(),
      plataforma,
      handle: handle.trim(),
      urlPerfil: urlPerfil?.trim() || null,
      creatPer: session.user.id,
    },
    include: { _count: { select: { posts: true } } },
  });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "XARXES_SOCIALS_COMPTE_CREATE",
    resource: "CompteSocial",
    resourceId: compte.id,
    details: { nom, plataforma, handle },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json(compte, { status: 201 });
}
