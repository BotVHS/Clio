import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { importTwitterPostsAsync } from "@/lib/twitter-scraper";
import { logger } from "@/lib/logger";

// ─── POST /api/xarxes-socials/comptes/[id]/importar — admin ─────────────────
// Dispara la importació de posts en segon pla (fire-and-forget). Nomes X/Twitter
// implementat per ara.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN") return errorResponse("No autoritzat", "FORBIDDEN", 403);

  const { id } = await params;

  const compte = await prisma.compteSocial.findUnique({ where: { id } });
  if (!compte) return errorResponse("Compte no trobat", "NOT_FOUND", 404);

  if (compte.plataforma !== "TWITTER") {
    return errorResponse(
      "La importació automàtica encara només està implementada per a X/Twitter",
      "BAD_REQUEST",
      400
    );
  }

  if (compte.syncEstat === "PROCESSANT") {
    return errorResponse("Ja hi ha una importació en curs per a aquest compte", "CONFLICT", 409);
  }

  const updated = await prisma.compteSocial.update({
    where: { id },
    data: { syncEstat: "PROCESSANT", syncError: null },
    include: { _count: { select: { posts: true } } },
  });

  importTwitterPostsAsync(id).catch((err) =>
    logger.error({ err, compteId: id }, "[xarxes-socials] Error iniciant importació de Twitter")
  );

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "XARXES_SOCIALS_IMPORT_TWITTER",
    resource: "CompteSocial",
    resourceId: id,
    details: { handle: compte.handle, plataforma: compte.plataforma },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json(updated, { status: 202 });
}
