import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { createEspaiMunicipal, requireClioAdminApi } from "@/lib/municipi-access";
import { esConflicteUnic } from "@/lib/municipi-db";
import { isValidMunicipiSlug, slugifyMunicipi } from "@/lib/municipi-permissions";

/** GET /api/admin/espais-municipals — tots els municipis amb recomptes. */
export async function GET() {
  const perm = await requireClioAdminApi();
  if (!perm.ok) return perm.response;

  const espais = await prisma.espaiMunicipal.findMany({
    orderBy: { nom: "asc" },
    select: {
      id: true, slug: true, nom: true, descripcio: true, actiu: true, createdAt: true,
      _count: { select: { membres: true, decrets: true, rols: true } },
    },
  });
  return NextResponse.json(espais);
}

const createSchema = z.object({
  nom: z.string().trim().min(1).max(120),
  slug: z.string().trim().toLowerCase().max(50).optional().nullable(),
  descripcio: z.string().trim().max(500).optional().nullable(),
});

/** POST /api/admin/espais-municipals — crea un municipi amb els rols per defecte. */
export async function POST(req: NextRequest) {
  const perm = await requireClioAdminApi();
  if (!perm.ok) return perm.response;

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const slug = parsed.data.slug || slugifyMunicipi(parsed.data.nom);
  if (!isValidMunicipiSlug(slug)) {
    return errorResponse("Identificador invàlid: només minúscules, números i guions (no pot ser una paraula reservada)", "VALIDATION_ERROR", 400);
  }
  if (await prisma.espaiMunicipal.findUnique({ where: { slug }, select: { id: true } })) {
    return errorResponse("Ja existeix un municipi amb aquest identificador", "CONFLICT", 409);
  }

  const espai = await createEspaiMunicipal({ slug, nom: parsed.data.nom, descripcio: parsed.data.descripcio }).catch((e) => {
    if (esConflicteUnic(e)) return null;
    throw e;
  });
  if (!espai) return errorResponse("Ja existeix un municipi amb aquest identificador", "CONFLICT", 409);

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "ESPAI_MUNICIPAL_CREATE", resource: "EspaiMunicipal", resourceId: espai.id,
    details: { slug, nom: espai.nom },
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  return NextResponse.json(espai, { status: 201 });
}
