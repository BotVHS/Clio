import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { analyzePostAsync } from "@/lib/xarxes-socials-analisi";
import { logger } from "@/lib/logger";

// ─── POST /api/xarxes-socials/posts/[id]/analisi — reprocessar IA ─────────────
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { id } = await params;

  const post = await prisma.postSocial.findUnique({ where: { id } });
  if (!post) return errorResponse("Post no trobat", "NOT_FOUND", 404);

  // Evita reprocessar si ja s'està processant
  if (post.analisiEstat === "PROCESSANT") {
    return errorResponse("L'anàlisi ja s'està executant", "CONFLICT", 409);
  }

  await prisma.postSocial.update({
    where: { id },
    data: { analisiEstat: "PENDENT", analisiError: null },
  });

  analyzePostAsync(id).catch((err) =>
    logger.error({ err, postId: id }, "[xarxes-socials] Error reiniciant anàlisi")
  );

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "XARXES_SOCIALS_POST_ANALISI",
    resource: "PostSocial",
    resourceId: id,
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ queued: true });
}
