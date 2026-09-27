// GET /api/drive/colleccions/[id]/nodes?page=1&pageSize=50
// Avalua la col·lecció per a qui la consulta: el resultat SEMPRE s'intersecta
// amb els nodes que pot veure (lib/drive-access). Resposta:
// { colleccio, nodes, total, page, pageSize, truncat }
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { parsePagina, parseRegles } from "@/lib/drive-colleccions-core";
import { evaluateColleccio, getReadableColleccio, serializeColleccio } from "@/lib/drive-colleccions";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;

  const c = await getReadableColleccio(session.user.id, id);
  if (!c) return errorResponse("Col·lecció no trobada", "NOT_FOUND", 404);
  const regles = parseRegles(c.regles);
  if (!regles) return errorResponse("Les regles de la col·lecció no són vàlides", "INVALID_RULES", 422);

  // La cerca semàntica calcula un embedding; la resta són consultes de BD
  const rl = regles.q && regles.semantic
    ? checkRateLimit(`drive-semantic:${session.user.id}`, 30, 60_000)
    : checkRateLimit(`drive:colleccions:eval:${session.user.id}`, 120, 60_000);
  if (!rl.allowed) return errorResponse("Massa peticions. Espera un moment.", "RATE_LIMITED", 429);

  const { page, pageSize } = parsePagina(new URL(req.url).searchParams);
  const result = await evaluateColleccio(session.user, regles, page, pageSize);
  return Response.json({ colleccio: serializeColleccio(c, session.user.id), ...result });
}
