import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { postSocialCreateSchema } from "@/lib/validations";
import { analyzePostAsync } from "@/lib/xarxes-socials-analisi";
import { logger } from "@/lib/logger";

// ─── GET /api/xarxes-socials/posts ───────────────────────────────────────────
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { searchParams } = new URL(req.url);
  const compteId = searchParams.get("compteId");
  if (!compteId) return errorResponse("compteId és obligatori", "BAD_REQUEST", 400);

  const cursor = searchParams.get("cursor") || undefined;
  const limit = Math.min(parseInt(searchParams.get("limit") || "20"), 50);
  const esCriticParam = searchParams.get("esCritic");
  const sentiment = searchParams.get("sentiment") || undefined;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const where: Record<string, any> = { compteId };
  if (esCriticParam === "true") where.esCritic = true;
  if (esCriticParam === "false") where.esCritic = false;
  if (sentiment) where.sentiment = sentiment;

  const [items, total] = await Promise.all([
    prisma.postSocial.findMany({
      where,
      orderBy: { dataPublicacio: "desc" },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: {
        compte: { select: { id: true, nom: true, plataforma: true, handle: true } },
      },
    }),
    prisma.postSocial.count({ where }),
  ]);

  const hasMore = items.length > limit;
  const pageItems = hasMore ? items.slice(0, limit) : items;
  const nextCursor = hasMore ? pageItems[pageItems.length - 1].id : null;

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "XARXES_SOCIALS_POSTS_LIST",
    resource: "PostSocial",
    details: { compteId, limit },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ items: pageItems, nextCursor, total });
}

// ─── POST /api/xarxes-socials/posts ──────────────────────────────────────────
export async function POST(req: NextRequest) {
  // Accepta autenticació via sessió NextAuth o via service API key (per al scraper extern)
  const scraperKey = process.env.SCRAPER_API_KEY;
  const authHeader = req.headers.get("authorization");
  const isScraperRequest =
    scraperKey &&
    authHeader === `Bearer ${scraperKey}`;

  let registratPer: string;

  if (isScraperRequest) {
    registratPer = "scraper";
  } else {
    const session = await auth();
    if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
    registratPer = session.user.id;
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  }

  const parsed = postSocialCreateSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);

  const { compteId, dataPublicacio, textPost, imatgesUrl, videoUrl, metadades } = parsed.data;

  // Verifica que el compte existeix i és actiu
  const compte = await prisma.compteSocial.findUnique({ where: { id: compteId } });
  if (!compte) return errorResponse("Compte no trobat", "NOT_FOUND", 404);
  if (!compte.actiu) return errorResponse("Compte desactivat", "FORBIDDEN", 403);

  const post = await prisma.postSocial.create({
    data: {
      compteId,
      registratPer,
      dataPublicacio: new Date(dataPublicacio),
      textPost: textPost?.trim() || null,
      imatgesUrl: imatgesUrl ?? [],
      videoUrl: videoUrl?.trim() || null,
      metadades: (metadades ?? undefined) as object | undefined,
      analisiEstat: "PENDENT",
    },
    include: {
      compte: { select: { id: true, nom: true, plataforma: true, handle: true } },
    },
  });

  // Dispara l'anàlisi IA en segon pla (fire-and-forget)
  analyzePostAsync(post.id).catch((err) =>
    logger.error({ err, postId: post.id }, "[xarxes-socials] Error iniciant anàlisi")
  );

  const auditUserId = isScraperRequest ? null : registratPer;
  const auditUserEmail = isScraperRequest ? "scraper@system" : undefined;

  await audit({
    userId: auditUserId,
    userEmail: auditUserEmail,
    action: "XARXES_SOCIALS_POST_CREATE",
    resource: "PostSocial",
    resourceId: post.id,
    details: { compteId, plataforma: compte.plataforma },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json(post, { status: 201 });
}
