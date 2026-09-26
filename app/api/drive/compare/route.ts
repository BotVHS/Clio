// GET /api/drive/compare?a=<node:ID|version:ID>&b=<node:ID|version:ID>
// Compara el text de dos fitxers (o versions) per paràgrafs i paraules.
// Resposta: { a: {nom, versio, …}, b: {…}, hunks: [{tipus, a, b, parts?}], stats, truncated }
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { compareDocs, parseCompareRef, publicDoc, CompareError } from "@/lib/drive-compare";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const a = parseCompareRef(req.nextUrl.searchParams.get("a"));
  const b = parseCompareRef(req.nextUrl.searchParams.get("b"));
  if (!a || !b) return errorResponse("Paràmetres a/b invàlids (node:<id> o version:<id>)", "VALIDATION_ERROR", 400);

  // Extreure i comparar dos documents és costós (PDF, DOCX…)
  const rl = checkRateLimit(`drive-compare:${session.user.id}`, 60, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa comparacions. Torna-ho a provar d'aquí a uns minuts.", "RATE_LIMITED", 429);

  try {
    const { docs, result } = await compareDocs(session.user, a, b);
    return Response.json(
      { a: publicDoc(docs[0]), b: publicDoc(docs[1]), hunks: result.hunks, stats: result.stats, truncated: result.truncated },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    if (err instanceof CompareError) return errorResponse(err.message, err.code, err.status);
    logger.error({ err }, "[drive-compare] Error comparant");
    return errorResponse("Error comparant els documents", "INTERNAL_ERROR", 500);
  }
}
