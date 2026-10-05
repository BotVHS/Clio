import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament, campsCanviats } from "@/lib/parlament-espai-audit";
import { carregaComposicio } from "@/lib/parlament-composicio-server";
import { normalitzaColor, normalitzaLegislatura } from "@/lib/parlament-composicio";

type Params = { params: { slug: string } };

/** GET /api/parlament/espais/[slug]/composicio?legislatura=15 — grups i diputats de la legislatura. */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "composicio", "VIEW");
  if (!perm.ok) return perm.response;
  const dades = await carregaComposicio(perm.access.espai, req.nextUrl.searchParams.get("legislatura"));
  return NextResponse.json(dades);
}

const patchSchema = z
  .object({
    tipus: z.enum(["grup", "diputat"]),
    id: z.string().min(1).max(64),
    propi: z.boolean().optional(),
    govern: z.boolean().optional(),
    color: z.string().max(16).nullable().optional(),
    notes: z.string().max(5000).nullable().optional(),
  })
  .refine((b) => b.propi !== undefined || b.govern !== undefined || b.color !== undefined || b.notes !== undefined, {
    message: "Res a actualitzar",
  });

/**
 * PATCH /api/parlament/espais/[slug]/composicio — marca un grup o diputat com a
 * propi (o de govern), o en canvia el color o les notes internes.
 * Marcar un grup com a propi ho propaga als seus diputats.
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "composicio", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const b = parsed.data;

  let color: string | null | undefined;
  if (b.color !== undefined) {
    color = b.color === null || b.color === "" ? null : normalitzaColor(b.color);
    if (b.color && !color) return errorResponse("Color no vàlid (format #rrggbb)", "VALIDATION_ERROR", 400);
  }
  const notes = b.notes === undefined ? undefined : b.notes?.trim() || null;

  if (b.tipus === "grup") {
    const grup = await prisma.parlamentGrup.findFirst({ where: { id: b.id, espaiId }, select: { id: true, propi: true, govern: true } });
    if (!grup) return errorResponse("Grup no trobat", "NOT_FOUND", 404);
    const data = {
      ...(b.propi !== undefined && { propi: b.propi }),
      ...(b.govern !== undefined && { govern: b.govern }),
      ...(color !== undefined && { color }),
      ...(notes !== undefined && { notes }),
    };
    await prisma.$transaction([
      prisma.parlamentGrup.update({ where: { id: grup.id }, data }),
      ...(b.propi !== undefined && b.propi !== grup.propi
        ? [prisma.parlamentDiputat.updateMany({ where: { grupId: grup.id, espaiId }, data: { propi: b.propi } })]
        : []),
    ]);
    await auditParlament(perm, req, {
      action: "PARLAMENT_COMPOSICIO_UPDATE", resource: "ParlamentGrup", resourceId: grup.id,
      details: {
        camps: campsCanviats(data),
        ...(b.propi !== undefined && b.propi !== grup.propi && { propi: `${grup.propi}→${b.propi}` }),
        ...(b.govern !== undefined && b.govern !== grup.govern && { govern: `${grup.govern}→${b.govern}` }),
      },
    });
    return NextResponse.json({ ok: true });
  }

  if (b.govern !== undefined) return errorResponse("«govern» només s'aplica als grups", "VALIDATION_ERROR", 400);
  const dip = await prisma.parlamentDiputat.findFirst({ where: { id: b.id, espaiId }, select: { id: true, propi: true } });
  if (!dip) return errorResponse("Diputat no trobat", "NOT_FOUND", 404);
  const data = {
    ...(b.propi !== undefined && { propi: b.propi }),
    ...(notes !== undefined && { notes }),
  };
  if (Object.keys(data).length === 0) return errorResponse("Res a actualitzar", "VALIDATION_ERROR", 400);
  await prisma.parlamentDiputat.update({ where: { id: dip.id }, data });
  await auditParlament(perm, req, {
    action: "PARLAMENT_COMPOSICIO_UPDATE", resource: "ParlamentDiputat", resourceId: dip.id,
    details: { camps: campsCanviats(data), ...(b.propi !== undefined && b.propi !== dip.propi && { propi: `${dip.propi}→${b.propi}` }) },
  });
  return NextResponse.json({ ok: true });
}

/**
 * DELETE /api/parlament/espais/[slug]/composicio?confirmar=1[&legislatura=15] —
 * esborra tota la composició importada (o la d'una legislatura).
 */
export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "composicio", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;
  const sp = req.nextUrl.searchParams;
  if (sp.get("confirmar") !== "1") {
    return errorResponse("Cal confirmar l'eliminació (?confirmar=1)", "VALIDATION_ERROR", 400);
  }
  const legRaw = sp.get("legislatura");
  const legislatura = legRaw ? normalitzaLegislatura(legRaw) : null;
  if (legRaw && !legislatura) return errorResponse("Legislatura no vàlida", "VALIDATION_ERROR", 400);
  const where = { espaiId, ...(legislatura && { legislatura }) };

  const [diputats, grups] = await prisma.$transaction([
    prisma.parlamentDiputat.deleteMany({ where }),
    prisma.parlamentGrup.deleteMany({ where }),
  ]);
  await auditParlament(perm, req, {
    action: "PARLAMENT_COMPOSICIO_DELETE", resource: "EspaiParlamentari", resourceId: espaiId,
    details: { legislatura: legislatura ?? "totes", grups: grups.count, diputats: diputats.count },
    severity: "WARN",
  });
  return NextResponse.json({ ok: true, grups: grups.count, diputats: diputats.count });
}
