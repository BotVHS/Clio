// GET/PUT/DELETE /api/drive/nodes/[id]/tramit — metadades de tràmit parlamentari d'un document
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { getNodeAccess } from "@/lib/drive-access";
import { isDriveAdmin } from "@/lib/drive-access-core";
import { canTransition, esNomesLectura, parseTramitInput } from "@/lib/drive-tramit-core";
import { getTramitDetall, snapshotRegistre } from "@/lib/drive-tramit";
import { suggerirEnllacosParlament } from "@/lib/drive-parlament";
import { normalizeTram } from "@/lib/parlament-refs";
import { plantillaKind } from "@/lib/drive-plantilles-core";

type Ctx = { params: Promise<{ id: string }> };

/** canView → tràmit (o null), esPlantilla i si l'usuari el pot editar. */
export async function GET(_req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;

  const acc = await getNodeAccess(session.user, id);
  if (!acc.canView || acc.trashed) return errorResponse("No trobat", "NOT_FOUND", 404);
  const node = await prisma.driveNode.findUnique({ where: { id }, select: { tipus: true, nom: true, esPlantilla: true } });
  if (!node || node.tipus !== "FITXER") return errorResponse("No trobat", "NOT_FOUND", 404);

  const tramit = await getTramitDetall(id);
  return Response.json({
    tramit,
    esPlantilla: node.esPlantilla,
    potSerPlantilla: plantillaKind(node.nom) !== null,
    canEdit: acc.canEdit,
    nomesLectura: esNomesLectura(tramit?.estat),
    isAdmin: isDriveAdmin(session.user),
  });
}

/** canEdit + drive EDIT. Registrar crea una instantània (DriveVersion) i congela el contingut. */
export async function PUT(req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;

  const rl = checkRateLimit(`drive-tramit:${session.user.id}`, 60, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa canvis en poc temps. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  const acc = await getNodeAccess(session.user, id);
  if (!acc.canView || acc.trashed) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (!acc.canEdit) return errorResponse("Sense permisos", "FORBIDDEN", 403);
  const node = await prisma.driveNode.findUnique({ where: { id }, select: { tipus: true } });
  if (!node || node.tipus !== "FITXER") return errorResponse("Només els fitxers poden tenir tràmit", "VALIDATION_ERROR", 400);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const parsed = parseTramitInput(body, normalizeTram);
  if (!parsed.ok) return errorResponse(parsed.error, "VALIDATION_ERROR", 400);
  const input = parsed.value;

  if (input.comissioId && !(await prisma.comissio.findUnique({ where: { id: input.comissioId }, select: { id: true } }))) {
    return errorResponse("La comissió no existeix", "VALIDATION_ERROR", 400);
  }
  if (input.diputatCodi && !(await prisma.parlamentPerson.findUnique({ where: { codiPersona: input.diputatCodi }, select: { id: true } }))) {
    return errorResponse("El diputat no existeix", "VALIDATION_ERROR", 400);
  }

  const prev = await prisma.driveTramit.findUnique({ where: { nodeId: id }, select: { estat: true, numTram: true, numRegistre: true } });
  const admin = isDriveAdmin(session.user);
  if (!canTransition(prev?.estat ?? null, input.estat, admin)) {
    return errorResponse("Només un administrador pot reobrir un document registrat", "FORBIDDEN", 403);
  }

  await prisma.driveTramit.upsert({
    where: { nodeId: id },
    create: { nodeId: id, ...input },
    update: input,
  });

  // Instantània en passar a REGISTRAT
  let versioRegistre: number | null = null;
  if (input.estat === "REGISTRAT" && prev?.estat !== "REGISTRAT") {
    versioRegistre = await snapshotRegistre(id, session.user.id);
  }
  // Nou tram / registre → vincles suggerits
  let suggerits = 0;
  if ((input.numTram && input.numTram !== prev?.numTram) || (input.numRegistre && input.numRegistre !== prev?.numRegistre)) {
    suggerits = await suggerirEnllacosParlament(id);
  }

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_NODE_UPDATE",
    resource: "DriveTramit",
    resourceId: id,
    details: { action: "tramit", tipus: input.tipus, estat: input.estat, estatAnterior: prev?.estat ?? null, numTram: input.numTram, versioRegistre },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ tramit: await getTramitDetall(id), nomesLectura: esNomesLectura(input.estat), versioRegistre, suggerits });
}

/** Treure les metadades de tràmit (si està registrat, només admin). */
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;

  const acc = await getNodeAccess(session.user, id);
  if (!acc.canView || acc.trashed) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (!acc.canEdit) return errorResponse("Sense permisos", "FORBIDDEN", 403);
  const prev = await prisma.driveTramit.findUnique({ where: { nodeId: id }, select: { estat: true } });
  if (!prev) return Response.json({ ok: true });
  if (esNomesLectura(prev.estat) && !isDriveAdmin(session.user)) {
    return errorResponse("Només un administrador pot treure el tràmit d'un document registrat", "FORBIDDEN", 403);
  }
  await prisma.driveTramit.delete({ where: { nodeId: id } });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_NODE_UPDATE",
    resource: "DriveTramit",
    resourceId: id,
    details: { action: "tramit_delete", estatAnterior: prev.estat },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });
  return Response.json({ ok: true });
}
