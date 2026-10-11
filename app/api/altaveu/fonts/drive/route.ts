import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { filterViewableIds, getSharedSubtreeIds } from "@/lib/drive-access";
import { requireAltaveuApi } from "@/lib/altaveu/acces";
import type { FontDriveResum } from "@/lib/altaveu/api";
import { tipusDeFitxer } from "@/lib/altaveu/fonts/comu";

export const dynamic = "force-dynamic";

/**
 * GET /api/altaveu/fonts/drive?q=&tipus= — fitxers de vídeo, àudio i imatge del
 * Drive que l'usuari pot veure (propis, Espai Comú i compartits). Requereix
 * `drive.exportar ≥ VIEW` (el recurs és una còpia independent).
 */
export async function GET(req: NextRequest) {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  const { ctx } = r;
  if (!ctx.globalDriveExportar || ctx.municipiOnly) return errorResponse("No tens permís per importar fitxers del Drive", "FORBIDDEN", 403);
  const sp = req.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").trim().slice(0, 120);
  const tipus = sp.get("tipus");
  const prefixos = tipus === "VIDEO" ? ["video/"] : tipus === "AUDIO" ? ["audio/"] : tipus === "IMATGE" ? ["image/"] : ["video/", "audio/", "image/"];
  const user = { id: ctx.userId, role: ctx.role };
  const compartits = await getSharedSubtreeIds(user, 1000).catch(() => [] as string[]);
  const candidats = await prisma.driveNode.findMany({
    where: {
      tipus: "FITXER",
      eliminat: false,
      OR: prefixos.map((p) => ({ mimetype: { startsWith: p } })),
      AND: [{ OR: [{ ownerId: ctx.userId }, { esCompartit: true }, ...(compartits.length ? [{ id: { in: compartits } }] : [])] }],
      ...(q ? { nom: { contains: q, mode: "insensitive" as const } } : {}),
    },
    select: { id: true, nom: true, mimetype: true, mida: true },
    orderBy: { updatedAt: "desc" },
    take: 120,
  });
  const visibles = new Set(await filterViewableIds(user, candidats.map((c) => c.id)));
  const fitxers: FontDriveResum[] = [];
  for (const c of candidats) {
    if (!visibles.has(c.id)) continue;
    const t = tipusDeFitxer(c.mimetype, c.nom);
    if (!t) continue;
    fitxers.push({ nodeId: c.id, nom: c.nom, mime: c.mimetype ?? "", mida: c.mida != null ? Number(c.mida) : null, tipus: t });
    if (fitxers.length >= 60) break;
  }
  return NextResponse.json({ fitxers });
}
