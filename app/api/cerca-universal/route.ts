import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { runUniversalSearch } from "@/lib/cerca-universal";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { logger } from "@/lib/logger";

// ─── GET /api/cerca-universal?q=... ────────────────────────────────────────────
// Cerca semàntica combinada sobre totes les fonts amb embedding (intervencions,
// propostes, municipi, coneixement, drive), filtrada pels permisos de l'usuari.
// Sense pas d'interpretació LLM — pensada per a un accés ràpid (palette / pàgina).
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const q = req.nextUrl.searchParams.get("q") ?? "";
  if (!q.trim()) return NextResponse.json({ hits: [], tookMs: 0 });

  try {
    const result = await runUniversalSearch(q, session.user.id, session.user.role);

    await audit({
      userId: session.user.id, userEmail: session.user.email, action: "CERCA_UNIVERSAL_SEARCH",
      resource: "Cerca", details: { q, hitsCount: result.hits.length, tookMs: result.tookMs },
      outcome: "SUCCESS", severity: "DEBUG",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    }).catch(() => null);

    return NextResponse.json(result);
  } catch (err) {
    logger.error({ err }, "[cerca-universal] Error cercant");
    return errorResponse("Error cercant", "SEARCH_ERROR", 500);
  }
}
