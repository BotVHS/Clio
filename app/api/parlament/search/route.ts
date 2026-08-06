import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { getParlamentPersons } from "@/lib/parlament";
import type { ParlamentPersonId, ParlamentSearchResult } from "@/lib/parlament";
import { fetchAllPersonInterventions } from "@/lib/parlament-fetch";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const sp = new URL(req.url).searchParams;
  const personId = sp.get("personId") as ParlamentPersonId | null;

  const allPersons = await getParlamentPersons();
  const personsToFetch = personId
    ? allPersons.filter((p) => p.id === personId)
    : allPersons;

  if (personsToFetch.length === 0) {
    return errorResponse("Persona no trobada", "NOT_FOUND", 404);
  }

  try {
    const results: ParlamentSearchResult[] = await Promise.all(
      personsToFetch.map(async (person) => {
        const items = await fetchAllPersonInterventions(
          person.codiPersona,
          person.nomCerca,
        );
        return {
          personId: person.id,
          items,
          total: items.length,
          fetchedAt: new Date().toISOString(),
        };
      })
    );

    await audit({
      userId: session?.user?.id ?? null, userEmail: session?.user?.email ?? null,
      action: "PARLAMENT_SEARCH", resource: "Intervencio",
      details: { resultats: Array.isArray(results) ? results.length : undefined },
      outcome: "SUCCESS", severity: "INFO",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
    return NextResponse.json(results);
  } catch (err) {
    console.error("Error in parliament search", { err });
    return errorResponse(
      err instanceof Error ? err.message : "Error de connexió amb parlament.cat",
      "PROXY_ERROR",
      502
    );
  }
}
