// GET  /api/drive/inbox → { items: InboxItem[] }  (safata "Per a mi")
//   Unió de: tasques obertes pròpies, notificacions del Drive no llegides ni
//   posposades, nodes propis amb suggeriments IA pendents (etiquetes/carpeta) i
//   pujades recents a carpetes Safata/Inbox. Vegeu lib/drive-tasques.ts.
// POST /api/drive/inbox { accio: "posposar", notificacioId, fins: "1d"|"1w" }
//                       { accio: "llegir", notificacioId }
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { checkRateLimit } from "@/lib/rate-limit";
import { buildInbox } from "@/lib/drive-tasques";
import { posposarFins } from "@/lib/drive-tasques-core";

export const dynamic = "force-dynamic";

export async function GET() {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rl = checkRateLimit(`drive:inbox:${session.user.id}`, 60, 60_000);
  if (!rl.allowed) return errorResponse("Massa peticions. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  return Response.json({ items: await buildInbox(session.user) });
}

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const userId = perm.session.user.id;

  const rl = checkRateLimit(`drive:inbox:post:${userId}`, 120, 60_000);
  if (!rl.allowed) return errorResponse("Massa peticions. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const b = (body ?? {}) as { accio?: unknown; notificacioId?: unknown; fins?: unknown };
  const nid = typeof b.notificacioId === "string" && b.notificacioId.length <= 64 ? b.notificacioId : null;
  if (!nid) return errorResponse("Cal notificacioId", "VALIDATION_ERROR", 400);

  let data: { posposadaFins?: Date; llegida?: boolean };
  if (b.accio === "posposar") {
    const fins = posposarFins(b.fins);
    if (!fins) return errorResponse("fins ha de ser \"1d\" o \"1w\"", "VALIDATION_ERROR", 400);
    data = { posposadaFins: fins };
  } else if (b.accio === "llegir") {
    data = { llegida: true };
  } else {
    return errorResponse("accio ha de ser \"posposar\" o \"llegir\"", "VALIDATION_ERROR", 400);
  }
  // userId a la condició: mai no es toquen notificacions d'altres usuaris
  const res = await prisma.notificacio.updateMany({ where: { id: nid, userId }, data });
  if (!res.count) return errorResponse("No trobada", "NOT_FOUND", 404);
  return Response.json({ ok: true, ...(data.posposadaFins ? { posposadaFins: data.posposadaFins.toISOString() } : {}) });
}
