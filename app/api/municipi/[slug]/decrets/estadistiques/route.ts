import { NextRequest, NextResponse } from "next/server";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { estadistiquesDecretsSql } from "@/lib/municipi-decrets-stats-server";
import { parseDataFiltre } from "@/lib/municipi-decrets-filtres";

// Tauler dels decrets: agregacions de l'anàlisi IA (categories, imports,
// beneficiaris, alertes, fets i tendències). GET ?desde=YYYY-MM-DD&fins=YYYY-MM-DD
// Tot s'agrega a la BD (lib/municipi-decrets-stats-server.ts): la memòria no
// creix amb el nombre de decrets.

export async function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "decrets", "VIEW");
  if (!perm.ok) return perm.response;
  if (!checkRateLimit(`municipi-decrets-stats:${perm.session.user.id}`, 60, 60_000).allowed) {
    return errorResponse("Massa peticions seguides: espera un moment", "RATE_LIMITED", 429);
  }

  const { searchParams } = new URL(req.url);
  const desde = parseDataFiltre(searchParams.get("desde"), "inici");
  const fins = parseDataFiltre(searchParams.get("fins"), "fi");

  const stats = await estadistiquesDecretsSql(perm.access.espai.id, { desde, fins });
  // `retallat` es manté per compatibilitat amb la UI: ja no hi ha cap límit de files
  return NextResponse.json({ ...stats, retallat: false }, { headers: { "Cache-Control": "no-store" } });
}
