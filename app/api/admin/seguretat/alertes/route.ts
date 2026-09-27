// GET /api/admin/seguretat/alertes?estat=OBERTA|REVISADA|DESCARTADA|TOTES&limit=50&cursor=<id>
// Llistat d'alertes d'accés anòmal (lib/anomaly-detector.ts). Només admins.
import { NextRequest } from "next/server";
import type { AlertaSeguretatEstat } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { REGLA_LABEL } from "@/lib/anomaly-detector-core";

const ESTATS = new Set(["OBERTA", "REVISADA", "DESCARTADA"]);

export async function GET(req: NextRequest) {
  const perm = await checkPermission("admin.sistema", "VIEW");
  if (!perm.ok) return perm.response;
  if (perm.session.user.role !== "ADMIN") return errorResponse("Només per a administradors", "FORBIDDEN", 403);

  const sp = new URL(req.url).searchParams;
  const estatParam = sp.get("estat") ?? "OBERTA";
  const estat = ESTATS.has(estatParam) ? (estatParam as AlertaSeguretatEstat) : undefined;
  const limit = Math.min(Math.max(parseInt(sp.get("limit") ?? "50", 10) || 50, 1), 200);
  const cursor = sp.get("cursor");

  const [rows, counts] = await Promise.all([
    prisma.alertaSeguretat.findMany({
      where: estat ? { estat } : {},
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    }),
    prisma.alertaSeguretat.groupBy({ by: ["estat"], _count: { _all: true } }),
  ]);
  const page = rows.slice(0, limit);
  const userIds = Array.from(
    new Set(page.flatMap((a) => [a.userId, a.resoltPerId]).filter((u): u is string => !!u))
  );
  const users = userIds.length
    ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, email: true } })
    : [];
  const byId = new Map(users.map((u) => [u.id, u]));

  return Response.json({
    alertes: page.map((a) => ({
      id: a.id,
      regla: a.regla,
      reglaLabel: REGLA_LABEL[a.regla as keyof typeof REGLA_LABEL] ?? a.regla,
      severitat: a.severitat,
      estat: a.estat,
      detalls: a.detalls,
      createdAt: a.createdAt.toISOString(),
      resoltAt: a.resoltAt?.toISOString() ?? null,
      usuari: a.userId ? byId.get(a.userId) ?? { id: a.userId, name: null, email: null } : null,
      resoltPer: a.resoltPerId ? byId.get(a.resoltPerId) ?? { id: a.resoltPerId, name: null, email: null } : null,
    })),
    nextCursor: rows.length > limit ? page[page.length - 1].id : null,
    counts: Object.fromEntries(counts.map((c) => [c.estat, c._count._all])),
  });
}
