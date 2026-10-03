import { NextRequest, NextResponse } from "next/server";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { cercaSemanticaDecrets } from "@/lib/municipi-decrets-semantica-server";

/** GET ?q=&limit= — cercador semàntic de la pestanya de decrets (embeddings + text). */
export async function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "decrets", "VIEW");
  if (!perm.ok) return perm.response;
  if (!checkRateLimit(`decrets-semantica:${perm.session.user.id}`, 60, 60_000).allowed) {
    return errorResponse("Massa cerques seguides: espera un moment", "RATE_LIMITED", 429);
  }
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim().slice(0, 300);
  if (q.length < 2) return errorResponse("Escriu almenys 2 caràcters", "VALIDATION_ERROR", 400);
  const limit = Math.min(Math.max(parseInt(searchParams.get("limit") || "20", 10) || 20, 1), 50);
  const espaiId = perm.access.espai.id;
  const r = await cercaSemanticaDecrets(espaiId, q, limit);
  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email, action: "CERCA_UNIVERSAL_SEARCH",
    resource: "MunicipiDecret", details: { espaiId, q, hits: r.items.length, mode: `decrets-${r.mode}` },
    outcome: "SUCCESS", severity: "DEBUG",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  }).catch(() => null);
  return NextResponse.json(r);
}
