import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { asseguraCataleg } from "@/lib/diputacions/cataleg";

/** GET /api/institucions — totes les institucions del catàleg amb recomptes i salut. */
export async function GET() {
  const perm = await checkPermission("institucions", "VIEW");
  if (!perm.ok) return perm.response;
  await asseguraCataleg();
  const [items, alertes, fonts] = await Promise.all([
    prisma.diputacio.findMany({
      orderBy: [{ ordre: "asc" }, { nom: "asc" }],
      select: {
        id: true, slug: true, nom: true, tipus: true, actiu: true, provincia: true, comarca: true, poblacio: true, colorPrimari: true,
        _count: { select: { licitacions: true, subvencions: true, convenis: true, actes: true, retribucions: true, agenda: true } },
      },
    }),
    prisma.institucioAlerta.groupBy({ by: ["diputacioId", "severitat"], where: { estat: { in: ["NOVA", "DESTACADA"] } }, _count: true }),
    prisma.institucioFontEstat.findMany({ select: { diputacioId: true, ultimOk: true, ultimError: true, errorsConsecutius: true } }),
  ]);
  return NextResponse.json({
    items: items.map((i) => {
      const f = fonts.filter((x) => x.diputacioId === i.id);
      return {
        ...i,
        alertes: Object.fromEntries(alertes.filter((a) => a.diputacioId === i.id).map((a) => [a.severitat, a._count])),
        ultimaSync: f.map((x) => x.ultimOk).filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0] ?? null,
        fontsAmbError: f.filter((x) => x.errorsConsecutius > 0).length,
      };
    }),
  });
}
