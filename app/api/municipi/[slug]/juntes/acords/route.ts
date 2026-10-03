import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireMunicipiApi } from "@/lib/municipi-access";

/**
 * GET ?desde=YYYY-MM-DD&fins=YYYY-MM-DD&categoria=A,B → acords (lleugers) per al
 * selector del preparador del ple.
 */
export async function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "juntes", "VIEW");
  if (!perm.ok) return perm.response;
  const sp = req.nextUrl.searchParams;
  const d = (k: string) => {
    const v = sp.get(k);
    const x = v ? new Date(v) : null;
    return x && !isNaN(x.getTime()) ? x : null;
  };
  const desde = d("desde");
  const fins = d("fins");
  const categories = (sp.get("categoria") ?? "").split(",").filter(Boolean);
  const items = await prisma.municipiJuntaAcord.findMany({
    where: {
      espaiId: perm.access.espai.id,
      ...(categories.length ? { categoria: { in: categories } } : {}),
      ...(desde || fins ? { junta: { data: { ...(desde ? { gte: desde } : {}), ...(fins ? { lte: fins } : {}) } } } : {}),
    },
    select: { id: true, juntaId: true, ordre: true, expedient: true, titol: true, resum: true, categoria: true, importTotal: true, rellevancia: true, junta: { select: { numero: true, data: true } } },
    orderBy: [{ junta: { data: "desc" } }, { ordre: "asc" }],
    take: 2000,
  });
  return NextResponse.json({
    items: items.map(({ junta, ...a }) => ({ ...a, juntaNumero: junta.numero, data: junta.data.toISOString() })),
  });
}
