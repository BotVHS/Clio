import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { getEffectivePermissions } from "@/lib/permissions";
import { rolPermisos } from "@/lib/municipi-access";
import { municipiLevelAtLeast } from "@/lib/municipi-permissions";
import type { CandidatsMembresResponse } from "@/lib/altaveu/api";
import { potCompartir, requireProjecte } from "@/lib/altaveu/acces";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

/** GET /api/altaveu/projectes/[id]/membres/candidats?q= — usuaris amb qui es pot compartir (només el propietari). */
export async function GET(req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "VIEW");
  if (!r.ok) return r.response;
  const { ctx, projecte } = r;
  if (!potCompartir(ctx, projecte)) return errorResponse("Només el propietari pot compartir el projecte", "FORBIDDEN", 403);
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
  const filtreText = q ? { OR: [{ name: { contains: q, mode: "insensitive" as const } }, { email: { contains: q, mode: "insensitive" as const } }] } : {};
  const exclosos = [projecte.propietariId, ...projecte.membres.map((m) => m.userId)].filter((x): x is string => !!x);

  let candidats: CandidatsMembresResponse["candidats"] = [];
  if (projecte.espaiMunicipalId) {
    const rows = await prisma.municipiMembre.findMany({
      where: { espaiId: projecte.espaiMunicipalId, espai: { actiu: true }, userId: { notIn: exclosos }, user: { active: true, ...filtreText } },
      select: { user: { select: { id: true, name: true, email: true } }, rol: { select: { sistema: true, permisos: true } } },
      take: 100,
    });
    candidats = rows
      .filter((m) => municipiLevelAtLeast(rolPermisos(m.rol).altaveu, "VIEW"))
      .map((m) => ({ userId: m.user.id, name: m.user.name ?? "", email: m.user.email }));
  } else {
    const rows = await prisma.user.findMany({
      where: { active: true, municipiOnly: false, mcpOnly: false, id: { notIn: exclosos }, ...filtreText },
      select: { id: true, name: true, email: true, role: true },
      orderBy: { name: "asc" },
      take: 50,
    });
    for (const u of rows) {
      const perms = await getEffectivePermissions(u.id, u.role);
      if (perms.altaveu === "VIEW" || perms.altaveu === "EDIT") candidats.push({ userId: u.id, name: u.name ?? "", email: u.email });
    }
  }
  candidats.sort((a, b) => a.name.localeCompare(b.name, "ca"));
  return NextResponse.json({ candidats: candidats.slice(0, 20) } satisfies CandidatsMembresResponse);
}
