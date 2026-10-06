// GET    /api/drive/nodes/[id]/share — obté l'estat de compartició
// POST   /api/drive/nodes/[id]/share — afegeix/modifica compartició
// DELETE /api/drive/nodes/[id]/share — elimina compartició
import { esAdminOMaster } from "@/lib/roles";
import { NextRequest } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { getSubtree } from "@/lib/drive-tree";
import { indexDriveNodes } from "@/lib/drive-search";
import { getNodeAccess } from "@/lib/drive-access";
import { notifyDriveShare } from "@/lib/notificacions-drive";
import { serializeShare } from "@/lib/drive-file-request";
import { upsertFileRequest } from "@/lib/drive-file-request-manage";
import { getEffectiveClassificacio, policyBlockedResponse } from "@/lib/drive-classificacio-server";
import { canPublicLink, maxShareDays, resolveShareExpiry } from "@/lib/drive-classificacio";
import { guardPublicShareDadesPersonals } from "@/lib/drive-dades-personals";

/**
 * Token d'enllaç públic: 256 bits aleatoris (no el cuid per defecte de
 * l'esquema, que és predictible en part).
 */
function generateShareToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

/**
 * Regla única (lib/drive-access): gestionar comparticions és canManage
 * (propietari o admin). `allowTrashed`: es poden revisar/revocar les
 * comparticions d'un node a la paperera (POST ja ho impedeix per separat).
 */
async function canManage(userId: string, role: string, nodeId: string) {
  if (esAdminOMaster(role)) return true;
  return (await getNodeAccess({ id: userId, role }, nodeId, { allowTrashed: true })).canManage;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // Retorna els tokens dels enllaços públics → mateix permís que gestionar-los
  const perm = await checkPermission("drive.compartir", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;
  if (!await canManage(session.user.id, session.user.role, id)) {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

  const [node, shares] = await Promise.all([
    prisma.driveNode.findUnique({ where: { id }, select: { esCompartit: true } }),
    prisma.driveShare.findMany({
      where: { nodeId: id },
      select: {
        id: true,
        tipus: true,
        userId: true,
        grupId: true,
        permis: true,
        // Necessari per mostrar/copiar l'enllaç públic existent (només per a qui pot gestionar-lo: canManage)
        token: true,
        expiresAt: true,
        createdAt: true,
        // Sol·licitud de fitxers (NOMES_PUJADA): passwordHash només per derivar hasPassword
        maxBytes: true, maxFitxers: true, passwordHash: true, usos: true, bytesRebuts: true, missatge: true,
        user: { select: { id: true, name: true, email: true } },
        grup: { select: { id: true, nom: true, color: true, _count: { select: { membres: true } } } },
      },
    }),
  ]);

  return Response.json({ esCompartit: node?.esCompartit, shares: shares.map((s) => serializeShare(s)) });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive.compartir", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;
  if (!await canManage(session.user.id, session.user.role, id)) {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }

  const { tipus, userId, grupId, esCompartit, expiresAt, permis } = body as {
    tipus?: string;
    userId?: string;
    grupId?: string;
    esCompartit?: boolean;
    expiresAt?: string;
    permis?: "LECTURA" | "ESCRIPTURA" | "NOMES_PUJADA";
  };

  // Sol·licitud de fitxers: enllaç públic que només permet pujar a la carpeta
  if (tipus === "PUBLIC" && permis === "NOMES_PUJADA") {
    return upsertFileRequest(req, session.user, id, body);
  }

  const permisValue = permis === "LECTURA" ? "LECTURA" : "ESCRIPTURA";

  let expiresAtDate: Date | null = null;
  if (expiresAt !== undefined && expiresAt !== null && expiresAt !== "") {
    expiresAtDate = new Date(expiresAt);
    if (isNaN(expiresAtDate.getTime())) {
      return errorResponse("Data de caducitat invàlida", "VALIDATION_ERROR", 400);
    }
    if (expiresAtDate.getTime() <= Date.now()) {
      return errorResponse("La data de caducitat ha de ser futura", "VALIDATION_ERROR", 400);
    }
  }

  const target = await prisma.driveNode.findUnique({
    where: { id },
    select: { eliminat: true, ownerId: true, tipus: true },
  });
  if (!target || target.eliminat) return errorResponse("No trobat", "NOT_FOUND", 404);

  // Canviar Espai Comú
  if (typeof esCompartit === "boolean") {
    // Propagar a tot el subarbre: si no, els fills d'una carpeta compartida
    // quedarien fora del llistat de l'Espai Comú (que filtra per esCompartit).
    //
    // Regla de propietat (M1):
    //  - Compartir: els nodes conserven el propietari (i la quota) actuals; el
    //    que altres usuaris hi afegeixin després també és del propietari de la
    //    carpeta (vegeu UploadTarget a lib/drive-upload-server).
    //  - Deixar de compartir: si el subarbre conté nodes que no són de qui ho
    //    demana (aportacions d'altres usuaris, sense propietari), només un ADMIN
    //    ho pot fer; si no, el propietari s'apropiaria de fitxers aliens (i
    //    després els podria purgar). Els nodes sense propietari passen al
    //    propietari del node (o a l'admin si no en té). NO es carreguen a la seva
    //    quota: els bytes ja es van carregar a qui els va pujar (doble càrrec).
    const subtree = await getSubtree([id]);
    const ids = subtree.map((r) => r.id);
    const isAdmin = session.user.role === "ADMIN";
    if (!esCompartit && !isAdmin && subtree.some((r) => r.ownerId !== session.user.id)) {
      return errorResponse(
        "Aquesta carpeta conté elements d'altres usuaris: només un administrador la pot treure de l'Espai Comú",
        "FORBIDDEN",
        403
      );
    }
    const adopter = target.ownerId ?? session.user.id;
    await prisma.$transaction([
      prisma.driveNode.updateMany({ where: { id: { in: ids } }, data: { esCompartit } }),
      ...(!esCompartit
        ? [prisma.driveNode.updateMany({ where: { id: { in: ids }, ownerId: null }, data: { ownerId: adopter } })]
        : []),
    ]);
    indexDriveNodes(ids).catch(() => null);
    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: esCompartit ? "DRIVE_SHARE_CREATE" : "DRIVE_SHARE_DELETE",
      resource: "DriveNode", resourceId: id,
      details: { tipus: "ESPAI_COMU", esCompartit },
      outcome: "SUCCESS", severity: "WARN",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
    return Response.json({ success: true, esCompartit });
  }

  if (!tipus || !["PUBLIC", "USER", "GRUP"].includes(tipus)) {
    return errorResponse("Tipus invàlid", "VALIDATION_ERROR", 400);
  }

  // Etiqueta de confidencialitat (lib/drive-classificacio): enllaços públics
  // prohibits a CONFIDENCIAL/SECRET; caducitat obligatòria i limitada (90/30 dies)
  const classificacio = await getEffectiveClassificacio(id);
  if (tipus === "PUBLIC" && !canPublicLink(classificacio)) {
    return policyBlockedResponse({ rule: "PUBLIC_LINK", classificacio, nodeId: id, user: session.user, req });
  }
  const expiry = resolveShareExpiry(classificacio, expiresAtDate);
  if (!expiry.ok) {
    return policyBlockedResponse({
      rule: "SHARE_EXPIRY", classificacio, nodeId: id, user: session.user, req, message: expiry.error, status: 400,
      details: { tipus, maxDays: expiry.maxDays },
    });
  }
  // Només s'imposa caducitat a USER/GRUP quan l'etiqueta ho exigeix (si no, com abans: sense caducitat)
  const labelExpiry = maxShareDays(classificacio) !== null ? expiry.expiresAt : undefined;

  // USER share
  if (tipus === "USER") {
    if (!userId) return errorResponse("Cal indicar userId", "VALIDATION_ERROR", 400);
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) return errorResponse("Usuari no trobat", "NOT_FOUND", 404);

    const share = await prisma.driveShare.upsert({
      where: { nodeId_userId: { nodeId: id, userId } },
      update: { permis: permisValue, ...(labelExpiry !== undefined ? { expiresAt: labelExpiry } : {}) },
      // Només els enllaços PUBLIC necessiten token
      create: { nodeId: id, tipus: "USER", userId, permis: permisValue, token: null, expiresAt: labelExpiry ?? null },
      include: { user: { select: { id: true, name: true, email: true } } },
    });
    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "DRIVE_SHARE_CREATE", resource: "DriveNode", resourceId: id,
      details: { tipus: "USER", targetUserId: userId, permis: permisValue, shareId: share.id },
      outcome: "SUCCESS", severity: "WARN",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
    notifyDriveShare({ nodeId: id, tipus: "USER", userId, permis: permisValue, createdAt: share.createdAt, actor: session.user }).catch(() => null);
    return Response.json(serializeShare(share), { status: 201 });
  }

  // GRUP share
  if (tipus === "GRUP") {
    if (!grupId) return errorResponse("Cal indicar grupId", "VALIDATION_ERROR", 400);
    const grup = await prisma.grup.findUnique({ where: { id: grupId }, select: { id: true } });
    if (!grup) return errorResponse("Grup no trobat", "NOT_FOUND", 404);

    const share = await prisma.driveShare.upsert({
      where: { nodeId_grupId: { nodeId: id, grupId } },
      update: { permis: permisValue, ...(labelExpiry !== undefined ? { expiresAt: labelExpiry } : {}) },
      create: { nodeId: id, tipus: "GRUP", grupId, permis: permisValue, token: null, expiresAt: labelExpiry ?? null },
      include: { grup: { select: { id: true, nom: true, color: true, _count: { select: { membres: true } } } } },
    });
    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "DRIVE_SHARE_CREATE", resource: "DriveNode", resourceId: id,
      details: { tipus: "GRUP", grupId, permis: permisValue, shareId: share.id },
      outcome: "SUCCESS", severity: "WARN",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
    notifyDriveShare({ nodeId: id, tipus: "GRUP", grupId, permis: permisValue, createdAt: share.createdAt, actor: session.user }).catch(() => null);
    return Response.json(serializeShare(share), { status: 201 });
  }

  // PUBLIC share — un sol enllaç públic per node. (L'antic upsert per
  // nodeId_userId amb userId "" no trobava mai el registre existent i en creava
  // un de nou a cada crida.)
  const existing = await prisma.driveShare.findFirst({
    where: { nodeId: id, tipus: "PUBLIC", permis: { not: "NOMES_PUJADA" } },
  });
  // RGPD: un enllaç públic NOU d'un node amb dades personals exige confirmació + motiu (auditat)
  const dpGuard = existing ? null : await guardPublicShareDadesPersonals(req, session.user, id, body); if (dpGuard) return dpGuard;
  const share = existing
    ? await prisma.driveShare.update({
        where: { id: existing.id },
        data: { expiresAt: expiresAtDate, ...(existing.token ? {} : { token: generateShareToken() }) },
      })
    : await prisma.driveShare.create({
        data: { nodeId: id, tipus: "PUBLIC", expiresAt: expiresAtDate, token: generateShareToken() },
      });

  // Compartició pública: exposa el fitxer sense autenticació → severitat crítica
  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "DRIVE_SHARE_CREATE", resource: "DriveNode", resourceId: id,
    details: { tipus: "PUBLIC", shareId: share.id, expiresAt: expiresAtDate?.toISOString() ?? null },
    outcome: "SUCCESS", severity: "CRITICAL",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  return Response.json(serializeShare(share), { status: 201 });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive.compartir", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;
  if (!await canManage(session.user.id, session.user.role, id)) {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

  let body: { shareId?: string } = {};
  try { body = await req.json(); } catch { /* body opcional */ }

  const shareId = body.shareId ?? new URL(req.url).searchParams.get("shareId");
  if (!shareId) return errorResponse("Cal indicar shareId", "VALIDATION_ERROR", 400);

  const share = await prisma.driveShare.findUnique({ where: { id: shareId } });
  if (!share || share.nodeId !== id) return errorResponse("Not found", "NOT_FOUND", 404);

  await prisma.driveShare.delete({ where: { id: shareId } });
  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "DRIVE_SHARE_DELETE", resource: "DriveNode", resourceId: id,
    details: { shareId, tipus: share.tipus },
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return Response.json({ success: true });
}
