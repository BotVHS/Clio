// GET /api/notificacions?nomesNoLlegides=1&cursor=<id> — notificacions pròpies
// Retorna { items, noLlegides, nextCursor }. Paginació per cursor (id de la
// darrera fila rebuda), de més nova a més antiga.
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  const userId = session.user.id;

  // La campana fa polling cada 60 s (i en recuperar el focus): marge ampli
  const rl = checkRateLimit(`notificacions:get:${userId}`, 120, 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa peticions. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  const { searchParams } = new URL(req.url);
  const nomesNoLlegides = ["1", "true"].includes(searchParams.get("nomesNoLlegides") ?? "");
  const cursor = searchParams.get("cursor")?.trim() || null;
  if (cursor && !/^[A-Za-z0-9_-]{1,64}$/.test(cursor)) {
    return errorResponse("Cursor invàlid", "VALIDATION_ERROR", 400);
  }

  // La condició userId s'aplica sempre: un cursor aliè no retorna res d'un altre usuari
  const where = { userId, ...(nomesNoLlegides ? { llegida: false } : {}) };
  const [rows, noLlegides] = await Promise.all([
    prisma.notificacio
      .findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: PAGE_SIZE + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: {
          id: true,
          tipus: true,
          titol: true,
          cos: true,
          url: true,
          entitatId: true,
          llegida: true,
          createdAt: true,
          actor: { select: { id: true, name: true } },
        },
      })
      .catch(() => null),
    prisma.notificacio.count({ where: { userId, llegida: false } }),
  ]);
  if (!rows) return errorResponse("Cursor invàlid", "VALIDATION_ERROR", 400);

  const items = rows.slice(0, PAGE_SIZE);
  const nextCursor = rows.length > PAGE_SIZE ? items[items.length - 1].id : null;
  return Response.json({ items, noLlegides, nextCursor });
}
