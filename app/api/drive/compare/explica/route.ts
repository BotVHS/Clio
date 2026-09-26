// POST /api/drive/compare/explica  { a: "node:<id>|version:<id>", b: "…" }
// Anàlisi IA del significat polític dels canvis (només s'envien els blocs canviats).
// Resposta: { explicacio: {resum, canvisSubstancials:[{tipus, abans, despres, valoracio}], veredicte}, model, cached, truncated }
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { explainCompare, parseCompareRef, CompareError } from "@/lib/drive-compare";
import { LlmError } from "@/lib/llm";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive.ia", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  let body: { a?: unknown; b?: unknown };
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  }
  const a = parseCompareRef(body?.a);
  const b = parseCompareRef(body?.b);
  if (!a || !b) return errorResponse("Paràmetres a/b invàlids (node:<id> o version:<id>)", "VALIDATION_ERROR", 400);

  // Cada anàlisi pot ser una crida al LLM (cost / càrrega)
  const rl = checkRateLimit(`drive-compare-ia:${session.user.id}`, 15, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa anàlisis. Torna-ho a provar d'aquí a uns minuts.", "RATE_LIMITED", 429);

  try {
    const res = await explainCompare(session.user, a, b);
    return Response.json(res, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    if (err instanceof CompareError) return errorResponse(err.message, err.code, err.status);
    if (err instanceof LlmError) return errorResponse("El servei d'IA no està disponible ara mateix", "BAD_GATEWAY", 502);
    logger.error({ err }, "[drive-compare] Error explicant els canvis");
    return errorResponse("Error analitzant els canvis", "INTERNAL_ERROR", 500);
  }
}
