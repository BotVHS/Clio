import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { canMunicipi, requireMunicipiApi } from "@/lib/municipi-access";

/**
 * GET /api/municipi/[slug]/decrets/[id]/tasques — targetes del tauler vinculades
 * al decret. Cal veure els decrets i també el tauler (si no, llista buida).
 */
export async function GET(_req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "decrets", "VIEW");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const decret = await prisma.municipiDecret.findFirst({ where: { id: params.id, espaiId }, select: { id: true } });
  if (!decret) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (!canMunicipi(perm.access, "tauler", "VIEW")) return NextResponse.json({ tasques: [], potVeureTauler: false });

  const rows = await prisma.municipiTasca.findMany({
    where: { espaiId, decretId: decret.id },
    select: {
      id: true, numero: true, titol: true, arxivadaAt: true, completadaAt: true,
      columna: { select: { nom: true, color: true, finalitza: true } },
      sprint: { select: { nom: true, estat: true } },
      assignats: { select: { user: { select: { id: true, name: true } } } },
    },
    orderBy: { numero: "asc" },
    take: 100,
  });
  return NextResponse.json({
    potVeureTauler: true,
    tasques: rows.map((t) => ({
      id: t.id,
      numero: t.numero,
      titol: t.titol,
      arxivada: !!t.arxivadaAt,
      columna: t.columna,
      sprint: t.sprint,
      assignats: t.assignats.map((a) => a.user),
    })),
  });
}
