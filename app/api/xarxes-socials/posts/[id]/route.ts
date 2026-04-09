import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// ─── GET /api/xarxes-socials/posts/[id] ──────────────────────────────────────
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { id } = await params;

  const post = await prisma.postSocial.findUnique({
    where: { id },
    include: {
      compte: { select: { id: true, nom: true, plataforma: true, handle: true } },
    },
  });

  if (!post) return errorResponse("Post no trobat", "NOT_FOUND", 404);

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "XARXES_SOCIALS_POST_VIEW",
    resource: "PostSocial",
    resourceId: id,
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json(post);
}

// ─── DELETE /api/xarxes-socials/posts/[id] — admin ───────────────────────────
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN") return errorResponse("No autoritzat", "FORBIDDEN", 403);

  const { id } = await params;

  const post = await prisma.postSocial.findUnique({ where: { id } });
  if (!post) return errorResponse("Post no trobat", "NOT_FOUND", 404);

  await prisma.postSocial.delete({ where: { id } });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "XARXES_SOCIALS_POST_DELETE",
    resource: "PostSocial",
    resourceId: id,
    details: { compteId: post.compteId },
    outcome: "SUCCESS",
    severity: "WARN",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ success: true });
}
