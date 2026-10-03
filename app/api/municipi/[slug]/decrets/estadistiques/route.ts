import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { calcularEstadistiques, type FilaDecret } from "@/lib/municipi-decrets-stats";
import type { AnalisiDecretIA } from "@/lib/municipi-decrets-ia";
import { parseDataFiltre } from "@/lib/municipi-decrets-filtres";

// Tauler dels decrets: agregacions de l'anàlisi IA (categories, imports,
// beneficiaris, alertes, fets i tendències). GET ?desde=YYYY-MM-DD&fins=YYYY-MM-DD

const MAX_DECRETS = 20_000;

export async function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "decrets", "VIEW");
  if (!perm.ok) return perm.response;
  if (!checkRateLimit(`municipi-decrets-stats:${perm.session.user.id}`, 60, 60_000).allowed) {
    return errorResponse("Massa peticions seguides: espera un moment", "RATE_LIMITED", 429);
  }

  const { searchParams } = new URL(req.url);
  const desde = parseDataFiltre(searchParams.get("desde"), "inici");
  const fins = parseDataFiltre(searchParams.get("fins"), "fi");

  const rows = await prisma.municipiDecret.findMany({
    where: {
      espaiId: perm.access.espai.id,
      ...((desde || fins) && { data: { ...(desde && { gte: desde }), ...(fins && { lte: fins }) } }),
    },
    orderBy: { data: "desc" },
    take: MAX_DECRETS,
    select: {
      id: true, titol: true, numero: true, data: true, categoria: true, importTotal: true,
      rellevancia: true, numAlertes: true, temesPrincipals: true, ia: true,
    },
  });

  const files: FilaDecret[] = rows.map((r) => ({
    ...r,
    // `ia` només s'escriu validat (normalitzarAnalisi); en reanalitzar-se, es manté l'anterior
    ia: r.ia && typeof r.ia === "object" && (r.ia as { versio?: unknown }).versio === 1 ? (r.ia as unknown as AnalisiDecretIA) : null,
  }));

  return NextResponse.json(
    { ...calcularEstadistiques(files), retallat: rows.length >= MAX_DECRETS },
    { headers: { "Cache-Control": "no-store" } }
  );
}
