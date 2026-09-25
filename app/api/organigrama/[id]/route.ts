import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { hasPermission } from "@/lib/permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { AUTO_SNAPSHOT_MS, MAX_VERSIONS, dadesTooLarge, updateSchema } from "@/lib/organigrama/schema";

type Ctx = { params: { id: string } };

// ─── GET /api/organigrama/[id] ─────────────────────────────────────────────────
export async function GET(_req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("organigrama", "VIEW");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;

  const org = await prisma.organigrama.findUnique({
    where: { id: params.id },
    select: {
      id: true, nom: true, descripcio: true, ambit: true, territori: true, dades: true,
      revisio: true, arxivat: true, createdAt: true, updatedAt: true,
      creatPer: { select: { id: true, name: true } },
      editatPer: { select: { id: true, name: true } },
    },
  });
  if (!org) return errorResponse("Organigrama no trobat", "NOT_FOUND", 404);

  const [potEditar, potEliminar, potCompartir] = await Promise.all([
    hasPermission(user.id, user.role, "organigrama", "EDIT"),
    hasPermission(user.id, user.role, "organigrama.eliminar", "EDIT"),
    hasPermission(user.id, user.role, "organigrama.compartir", "EDIT"),
  ]);
  return NextResponse.json({ ...org, permisos: { editar: potEditar, eliminar: potEliminar, compartir: potCompartir } });
}

// ─── PATCH /api/organigrama/[id] ───────────────────────────────────────────────
// Desa canvis (autodesat del diagrama i/o metadades). Si s'envia `revisio` i no
// coincideix amb la de la BD, algú altre ha desat entremig → 409.
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("organigrama", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos de la petició invàlid", "VALIDATION_ERROR", 400);
  }
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const { revisio, dades, ...meta } = parsed.data;
  if (dades && dadesTooLarge(dades)) {
    return errorResponse("El diagrama és massa gran", "PAYLOAD_TOO_LARGE", 413);
  }

  const actual = await prisma.organigrama.findUnique({
    where: { id: params.id },
    select: { revisio: true, dades: true, editatPer: { select: { name: true } } },
  });
  if (!actual) return errorResponse("Organigrama no trobat", "NOT_FOUND", 404);
  if (revisio !== undefined && revisio !== actual.revisio) {
    return NextResponse.json(
      {
        error: `${actual.editatPer?.name ?? "Una altra persona"} ha desat canvis mentre editaves`,
        code: "CONFLICT",
        revisio: actual.revisio,
      },
      { status: 409 },
    );
  }

  // Instantània automàtica de l'estat anterior si fa estona que no se'n fa cap
  if (dades) {
    const darrera = await prisma.organigramaVersio.findFirst({
      where: { organigramaId: params.id },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });
    if (!darrera || Date.now() - darrera.createdAt.getTime() > AUTO_SNAPSHOT_MS) {
      await prisma.organigramaVersio.create({
        data: {
          organigramaId: params.id, revisio: actual.revisio,
          dades: actual.dades as Prisma.InputJsonValue, creatPerId: user.id,
        },
      });
      await purgeAutoVersions(params.id);
    }
  }

  // updateMany amb la revisió a la condició: evita que dos desats simultanis
  // passin tots dos la comprovació anterior.
  const res = await prisma.organigrama.updateMany({
    where: { id: params.id, revisio: actual.revisio },
    data: {
      ...meta,
      ...(dades ? { dades: dades as Prisma.InputJsonValue } : {}),
      revisio: { increment: 1 },
      editatPerId: user.id,
    },
  });
  if (res.count === 0) {
    return NextResponse.json({ error: "Conflicte d'edició, torna-ho a provar", code: "CONFLICT" }, { status: 409 });
  }

  // L'autodesat del contingut no s'audita a cada tecla; sí els canvis de metadades.
  const metaKeys = Object.keys(meta).filter((k) => k !== "miniatura");
  if (metaKeys.length > 0) {
    await audit({
      userId: user.id, userEmail: user.email,
      action: "ORGANIGRAMA_UPDATE", resource: "Organigrama", resourceId: params.id,
      details: { camps: metaKeys, arxivat: meta.arxivat },
      outcome: "SUCCESS", severity: "INFO",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
  }

  return NextResponse.json({ ok: true, revisio: actual.revisio + 1 });
}

// ─── DELETE /api/organigrama/[id] ──────────────────────────────────────────────
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("organigrama.eliminar", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;

  const org = await prisma.organigrama.findUnique({ where: { id: params.id }, select: { nom: true } });
  if (!org) return errorResponse("Organigrama no trobat", "NOT_FOUND", 404);
  await prisma.organigrama.delete({ where: { id: params.id } });

  await audit({
    userId: user.id, userEmail: user.email,
    action: "ORGANIGRAMA_DELETE", resource: "Organigrama", resourceId: params.id,
    details: { nom: org.nom },
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json({ ok: true });
}

/** Manté com a màxim MAX_VERSIONS versions, esborrant primer les automàtiques més antigues. */
async function purgeAutoVersions(organigramaId: string) {
  const total = await prisma.organigramaVersio.count({ where: { organigramaId } });
  if (total <= MAX_VERSIONS) return;
  const sobrants = await prisma.organigramaVersio.findMany({
    where: { organigramaId, nom: null },
    orderBy: { createdAt: "asc" },
    take: total - MAX_VERSIONS,
    select: { id: true },
  });
  if (sobrants.length) {
    await prisma.organigramaVersio.deleteMany({ where: { id: { in: sobrants.map((v) => v.id) } } });
  }
}
