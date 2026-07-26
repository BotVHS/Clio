import { NextRequest, NextResponse } from "next/server";
import { searchIntervencions } from "@/lib/meilisearch";
import { cercaSchema } from "@/lib/validations";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkPermission } from "@/lib/api-permissions";

export async function GET(req: NextRequest) {
  const perm = await checkPermission("cerca", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { searchParams } = new URL(req.url);
  const rawParams = Object.fromEntries(searchParams.entries());
  const parsed = cercaSchema.safeParse(rawParams);

  if (!parsed.success) {
    return zodErrorResponse(parsed.error);
  }

  const { q, comissio, tipusIntervencio, tipusSessio, valoracio, sort, limit, offset } =
    parsed.data;

  // docType filter: "intervencio" | "proposta_resolucio" | undefined (totes)
  const docType = searchParams.get("docType");

  const filter: string[] = [];
  if (docType === "intervencio") filter.push(`docType = "intervencio"`);
  if (docType === "proposta_resolucio") filter.push(`docType = "proposta_resolucio"`);
  if (comissio) filter.push(`comissio = "${comissio}"`);
  if (tipusIntervencio) filter.push(`tipusIntervencio = "${tipusIntervencio}"`);
  if (tipusSessio) filter.push(`tipusSessio = "${tipusSessio}"`);
  if (valoracio) filter.push(`valoracio = ${valoracio}`);

  try {
    const results = await searchIntervencions(q, {
      filter: filter.length > 0 ? filter : undefined,
      sort: sort ? [sort] : ["data:desc"],
      limit,
      offset,
    });

    await audit({ userId: session.user.id, userEmail: session.user.email, action: "CERCA_SEARCH", resource: "Cerca", details: { q, filters: filter, total: results.estimatedTotalHits }, outcome: "SUCCESS", severity: "DEBUG", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
    return NextResponse.json({
      hits: results.hits,
      total: results.estimatedTotalHits,
      processingTimeMs: results.processingTimeMs,
    });
  } catch (error) {
    logger.error({ error }, "Error searching");
    return errorResponse("Error cercant", "SEARCH_ERROR", 500);
  }
}
