import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { searchIntervencions } from "@/lib/meilisearch";
import { cercaSchema } from "@/lib/validations";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  }

  const { searchParams } = new URL(req.url);
  const rawParams = Object.fromEntries(searchParams.entries());
  const parsed = cercaSchema.safeParse(rawParams);

  if (!parsed.success) {
    return zodErrorResponse(parsed.error);
  }

  const { q, comissio, tipusIntervencio, tipusSessio, votacio, tonalitat, valoracio, sort, limit, offset } =
    parsed.data;

  const filter: string[] = [];
  if (comissio) filter.push(`comissio = "${comissio}"`);
  if (tipusIntervencio) filter.push(`tipusIntervencio = "${tipusIntervencio}"`);
  if (tipusSessio) filter.push(`tipusSessio = "${tipusSessio}"`);
  if (votacio) filter.push(`votacio = "${votacio}"`);
  if (tonalitat) filter.push(`tonalitat = "${tonalitat}"`);
  if (valoracio) filter.push(`valoracio = ${valoracio}`);

  try {
    const results = await searchIntervencions(q, {
      filter: filter.length > 0 ? filter : undefined,
      sort: sort ? [sort] : ["data:desc"],
      limit,
      offset,
    });

    return NextResponse.json({
      hits: results.hits,
      total: results.estimatedTotalHits,
      processingTimeMs: results.processingTimeMs,
    });
  } catch (error) {
    logger.error({ error }, "Error searching intervencions");
    return errorResponse("Error cercant intervencions", "SEARCH_ERROR", 500);
  }
}
