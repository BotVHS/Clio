// POST /api/notificacions/llegir — marca com a llegides notificacions pròpies
// Cos: { ids?: string[] } o { totes: true }. Retorna { actualitzades, noLlegides }.
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";

const MAX_IDS = 200;

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  const userId = session.user.id;

  const rl = checkRateLimit(`notificacions:llegir:${userId}`, 60, 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa peticions. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const { ids, totes } = (body ?? {}) as { ids?: unknown; totes?: unknown };

  let where: { userId: string; llegida: false; id?: { in: string[] } };
  if (totes === true) {
    where = { userId, llegida: false };
  } else {
    if (!Array.isArray(ids) || !ids.length) {
      return errorResponse("Cal indicar ids o totes", "VALIDATION_ERROR", 400);
    }
    const clean = Array.from(
      new Set(ids.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 64))
    );
    if (!clean.length || clean.length > MAX_IDS) {
      return errorResponse(`Cal entre 1 i ${MAX_IDS} ids vàlids`, "VALIDATION_ERROR", 400);
    }
    // userId a la condició: mai no es toquen notificacions d'altres usuaris
    where = { userId, llegida: false, id: { in: clean } };
  }

  const res = await prisma.notificacio.updateMany({ where, data: { llegida: true } });
  const noLlegides = await prisma.notificacio.count({ where: { userId, llegida: false } });
  return Response.json({ actualitzades: res.count, noLlegides });
}
