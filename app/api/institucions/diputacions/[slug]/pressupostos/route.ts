import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";

/**
 * GET ?any=&fase=APROVAT|LIQUIDAT&classificacio=economica|funcional&tipusPartida=D|I&nivell=1..4
 * Per defecte: darrer any aprovat, despeses, classificació econòmica, nivells 1-2.
 * Retorna també l'evolució de totals (nivell 1) per any i fase.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const perm = await checkPermission("institucions", "VIEW");
  if (!perm.ok) return perm.response;

  const { slug } = await params;
  const diputacio = await prisma.diputacio.findUnique({ where: { slug } });
  if (!diputacio) return errorResponse("Institució no trobada", "NOT_FOUND", 404);

  const sp = new URL(req.url).searchParams;
  const fase = sp.get("fase") === "LIQUIDAT" ? "LIQUIDAT" : "APROVAT";
  const classificacio = sp.get("classificacio") === "funcional" ? "funcional" : "economica";
  const tipusPartida = sp.get("tipusPartida") === "I" ? "I" : "D";
  const nivellMax = Math.min(Math.max(Number(sp.get("nivell")) || 2, 1), 4);

  const anysDisponibles = await prisma.diputacioPressupost.findMany({
    where: { diputacioId: diputacio.id, fase },
    distinct: ["anyExercici"],
    select: { anyExercici: true },
    orderBy: { anyExercici: "desc" },
  });
  const anys = anysDisponibles.map((a) => a.anyExercici);
  const anyExercici = Number(sp.get("any")) || anys[0];

  const [items, evolucio] = await Promise.all([
    anyExercici
      ? prisma.diputacioPressupost.findMany({
          where: { diputacioId: diputacio.id, anyExercici, fase, classificacioTipus: classificacio, tipusPartida, nivell: { lte: nivellMax } },
          orderBy: [{ classificacioCodi: "asc" }],
        })
      : Promise.resolve([]),
    prisma.diputacioPressupost.groupBy({
      by: ["anyExercici", "fase", "tipusPartida"],
      where: { diputacioId: diputacio.id, classificacioTipus: "economica", nivell: 1 },
      _sum: { import: true },
      orderBy: { anyExercici: "asc" },
    }),
  ]);

  return NextResponse.json({
    items,
    anys,
    anySeleccionat: anyExercici ?? null,
    fase,
    classificacio,
    tipusPartida,
    evolucio: evolucio.map((e) => ({ any: e.anyExercici, fase: e.fase, tipusPartida: e.tipusPartida, total: Number(e._sum.import ?? 0) })),
  });
}
