import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { filterViewableIds, getSharedSubtreeIds } from "@/lib/drive-access";
import type { CrearRecursResponse } from "@/lib/altaveu/api";
import { requireAltaveuApi } from "@/lib/altaveu/acces";
import { posicionsCua } from "@/lib/altaveu/cua";
import { RECURS_INCLUDE, auditAltaveuParams, espaiPerSlug, recursDetall } from "@/lib/altaveu/db";
import { respostaErrorFont } from "@/lib/altaveu/fonts";
import { crearRecursPaginaPdf, infoPdfDrive } from "@/lib/altaveu/preparacio/pdf";

export const dynamic = "force-dynamic";

/**
 * (E8) Documents PDF del Drive per a la capa «document».
 * GET /api/altaveu/documents?q=           → PDF del Drive que l'usuari pot veure
 * GET /api/altaveu/documents?nodeId=      → { nom, pagines }
 * POST /api/altaveu/documents { nodeId, pagina, projecteId?, espaiSlug? } → recurs IMATGE de la pàgina
 */
export async function GET(req: NextRequest) {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  const { ctx } = r;
  if (!ctx.globalDriveExportar || ctx.municipiOnly) return errorResponse("No tens permís per importar fitxers del Drive", "FORBIDDEN", 403);
  const sp = req.nextUrl.searchParams;
  const nodeId = sp.get("nodeId");
  if (nodeId) {
    try {
      return NextResponse.json(await infoPdfDrive(ctx, nodeId));
    } catch (err) {
      const resp = respostaErrorFont(err);
      if (resp) return resp;
      throw err;
    }
  }
  const q = (sp.get("q") ?? "").trim().slice(0, 120);
  const user = { id: ctx.userId, role: ctx.role };
  const compartits = await getSharedSubtreeIds(user, 1000).catch(() => [] as string[]);
  const candidats = await prisma.driveNode.findMany({
    where: {
      tipus: "FITXER",
      eliminat: false,
      OR: [{ mimetype: "application/pdf" }, { nom: { endsWith: ".pdf", mode: "insensitive" } }],
      AND: [{ OR: [{ ownerId: ctx.userId }, { esCompartit: true }, ...(compartits.length ? [{ id: { in: compartits } }] : [])] }],
      ...(q ? { nom: { contains: q, mode: "insensitive" as const } } : {}),
    },
    select: { id: true, nom: true, mida: true, updatedAt: true },
    orderBy: { updatedAt: "desc" },
    take: 100,
  });
  const visibles = new Set(await filterViewableIds(user, candidats.map((c) => c.id)));
  const documents = candidats.filter((c) => visibles.has(c.id)).slice(0, 50).map((c) => ({ nodeId: c.id, nom: c.nom, mida: c.mida != null ? Number(c.mida) : null, data: c.updatedAt.toISOString() }));
  return NextResponse.json({ documents });
}

const postSchema = z.object({
  nodeId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  pagina: z.number().int().min(1).max(5000),
  projecteId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).optional(),
  espaiSlug: z.string().regex(/^[a-z0-9-]{1,80}$/).optional(),
});

export async function POST(req: NextRequest) {
  const r = await requireAltaveuApi("EDIT");
  if (!r.ok) return r.response;
  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  const espaiId = d.espaiSlug ? espaiPerSlug(r.ctx, d.espaiSlug) : null;
  if (d.espaiSlug && !espaiId) return errorResponse("Espai no trobat", "NOT_FOUND", 404);
  try {
    const { recurs, reutilitzat } = await crearRecursPaginaPdf(r.ctx, { nodeId: d.nodeId, pagina: d.pagina, espaiId, projecteId: d.projecteId ?? null });
    const row = await prisma.videoRecurs.findUniqueOrThrow({ where: { id: recurs.id }, include: RECURS_INCLUDE });
    if (!reutilitzat) {
      await audit(auditAltaveuParams(r.session, req, { action: "ALTAVEU_RECURS_CREATE", resource: "VideoRecurs", resourceId: recurs.id, espaiId: recurs.espaiMunicipalId, details: { origen: "DRIVE", origenRef: recurs.origenRef, pdfPagina: d.pagina, projecteId: d.projecteId ?? null } }));
    }
    const body: CrearRecursResponse = { recurs: recursDetall(row, await posicionsCua(), { projecteId: d.projecteId }), ...(reutilitzat ? { reutilitzat: true } : {}) };
    return NextResponse.json(body, { status: reutilitzat ? 200 : 201 });
  } catch (err) {
    const resp = respostaErrorFont(err);
    if (resp) return resp;
    throw err;
  }
}
