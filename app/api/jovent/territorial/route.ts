import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { TERRITORIS, MUNICIPIS_BY_COMARCA, getMunicipisByTerritoriId } from "@/lib/jovent-data";

// GET /api/jovent/territorial — per-municipality / per-comarca breakdown
export async function GET(_req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  try {
    const responsable = await prisma.joventResponsable.findUnique({ where: { userId: session.user.id } });
    if (!responsable && session.user.role !== "ADMIN") {
      return errorResponse("No autoritzat", "FORBIDDEN", 403);
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const scope: any = responsable?.rol === "CAP_TERRITORIAL" && responsable.territori
      ? { territori: responsable.territori }
      : {};

    const [byMunicipi, byComarca, byTerritori] = await Promise.all([
      prisma.militantJove.groupBy({ by: ["municipi"], where: scope, _count: true }),
      prisma.militantJove.groupBy({ by: ["comarca"],  where: scope, _count: true }),
      prisma.militantJove.groupBy({ by: ["territori"], where: scope, _count: true }),
    ]);

    const munCounts = Object.fromEntries(byMunicipi.map(r => [r.municipi, r._count]));
    const comarcaCounts = Object.fromEntries(byComarca.map(r => [r.comarca, r._count]));

    // Determine scope of municipis to check
    let allMunicipis: string[];
    if (responsable?.rol === "CAP_TERRITORIAL" && responsable.territori) {
      allMunicipis = getMunicipisByTerritoriId(responsable.territori);
    } else {
      allMunicipis = Array.from(new Set(Object.values(MUNICIPIS_BY_COMARCA).flat()));
    }

    const uniqueMunicipis = Array.from(new Set(allMunicipis));
    const senseMilitants  = uniqueMunicipis.filter(m => !munCounts[m]);
    const ambMilitants    = uniqueMunicipis.filter(m => munCounts[m]);

    // Build comarca list with their municipis
    const comarquesDetail = TERRITORIS.flatMap(t =>
      t.comarques.map(c => ({
        comarca:     c,
        territori:   t.nom,
        territoriId: t.id,
        total:       comarcaCounts[c] ?? 0,
        municipis:   (MUNICIPIS_BY_COMARCA[c] ?? []).map(m => ({
          nom:   m,
          count: munCounts[m] ?? 0,
        })),
      }))
    );

    return NextResponse.json({
      munCounts,
      comarcaCounts,
      byTerritori: Object.fromEntries(byTerritori.map(r => [r.territori, r._count])),
      uniqueMunicipis,
      ambMilitants,
      senseMilitants,
      comarquesDetail,
    });
  } catch (error) {
    logger.error({ error }, "Error fetching territorial analysis");
    return errorResponse("Error obtenint anàlisi territorial", "FETCH_ERROR", 500);
  }
}
