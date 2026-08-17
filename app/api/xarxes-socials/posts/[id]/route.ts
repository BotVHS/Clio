import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { postSocialFlagUpdateSchema } from "@/lib/validations";
import { generatePostEmbeddingAsync } from "@/lib/xarxes-socials-analisi";
import { logger } from "@/lib/logger";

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

// ─── PATCH /api/xarxes-socials/posts/[id] — curació manual (KB / semàfor) ────
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { id } = await params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  }

  const parsed = postSocialFlagUpdateSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);

  const existing = await prisma.postSocial.findUnique({ where: { id } });
  if (!existing) return errorResponse("Post no trobat", "NOT_FOUND", 404);

  const post = await prisma.postSocial.update({
    where: { id },
    data: parsed.data,
    include: {
      compte: { select: { id: true, nom: true, plataforma: true, handle: true } },
    },
  });

  // Genera l'embedding en segon pla perquè el post aparegui a la cerca
  // universal i a l'MCP — només cal quan es marca (no cal en desmarcar).
  if (parsed.data.enBaseConeixement === true) {
    generatePostEmbeddingAsync(id).catch((err) =>
      logger.error({ err, postId: id }, "[xarxes-socials] Error iniciant l'embedding del post")
    );
  }

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "XARXES_SOCIALS_POST_UPDATE",
    resource: "PostSocial",
    resourceId: id,
    details: parsed.data,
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
