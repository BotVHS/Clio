// POST /api/drive/colleccions/preview { regles } → { total, truncat, nodes (mostra) }
// Recompte en viu per a l'editor de col·leccions (sense desar res).
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { colleccioReglesSchema } from "@/lib/drive-colleccions-core";
import { evaluateColleccio } from "@/lib/drive-colleccions";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const parsed = colleccioReglesSchema.safeParse((body as { regles?: unknown } | null)?.regles ?? {});
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const regles = parsed.data;

  const rl = regles.q && regles.semantic
    ? checkRateLimit(`drive-semantic:${session.user.id}`, 30, 60_000)
    : checkRateLimit(`drive:colleccions:preview:${session.user.id}`, 60, 60_000);
  if (!rl.allowed) return errorResponse("Massa peticions. Espera un moment.", "RATE_LIMITED", 429);

  const r = await evaluateColleccio(session.user, regles, 1, 5);
  return Response.json({ total: r.total, truncat: r.truncat, nodes: r.nodes });
}
