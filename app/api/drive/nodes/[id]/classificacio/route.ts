// GET /api/drive/nodes/[id]/classificacio — etiqueta explícita, heretada i efectiva
// PUT /api/drive/nodes/[id]/classificacio — { classificacio: "PUBLIC"|"INTERN"|"CONFIDENCIAL"|"SECRET"|null }
//
// Regles (lib/drive-classificacio.ts → decideClassificacioChange):
//  - pujar l'etiqueta: canManage (propietari o admin);
//  - rebaixar-la (efectiva o la pròpia del node): només el propietari o un ADMIN.
// Efectes: comparticions escurçades, text esborrat (SECRET) i xifratge en repòs
// del subarbre en segon pla (lib/drive-classificacio-server, lib/drive-encryption-job).
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { getNodeAccess } from "@/lib/drive-access";
import {
  CLASSIFICACIONS,
  decideClassificacioChange,
  effectiveClassificacio,
  highestExplicit,
  isClassificacio,
  type Classificacio,
} from "@/lib/drive-classificacio";
import { applyClassificacioEffects, auditPolicyBlocked } from "@/lib/drive-classificacio-server";
import { encryptSubtreeInBackground } from "@/lib/drive-encryption-job";
import { encryptionAvailable } from "@/lib/drive-encryption-at-rest";
import { indexDriveNodes } from "@/lib/drive-search";
import { checkRateLimit } from "@/lib/rate-limit";

type Ctx = { params: Promise<{ id: string }> };

function describe(chain: { classificacio?: string | null }[]) {
  const own = chain[0]?.classificacio ?? null;
  return {
    classificacio: isClassificacio(own) ? own : null,
    heretada: highestExplicit(chain.slice(1)),
    efectiva: effectiveClassificacio(chain),
  };
}

export async function GET(_req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;
  const access = await getNodeAccess(session.user, id);
  if (!access.canView) return errorResponse("No trobat", "NOT_FOUND", 404);
  const isAdmin = session.user.role === "ADMIN";
  return Response.json({
    ...describe(access.chain),
    opcions: CLASSIFICACIONS,
    potPujar: access.canManage || isAdmin,
    potBaixar: access.isOwner || isAdmin,
    xifratDisponible: encryptionAvailable(),
    canDownload: access.canDownload,
  });
}

export async function PUT(req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;

  const rl = checkRateLimit(`drive-classificacio:${session.user.id}`, 60, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa canvis. Torna-ho a provar d'aquí a uns minuts.", "RATE_LIMITED", 429);

  let body: { classificacio?: unknown };
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  }
  const raw = body?.classificacio;
  if (raw !== null && !isClassificacio(raw)) {
    return errorResponse(`classificacio ha de ser ${CLASSIFICACIONS.join(", ")} o null`, "VALIDATION_ERROR", 400);
  }
  const next: Classificacio | null = raw;

  const access = await getNodeAccess(session.user, id);
  if (!access.canView) return errorResponse("No trobat", "NOT_FOUND", 404);
  const isAdmin = session.user.role === "ADMIN";

  const decision = decideClassificacioChange(access.chain, next, {
    isOwner: access.isOwner,
    isAdmin,
    canManage: access.canManage,
  });
  if (!decision.ok) {
    await auditPolicyBlocked({
      rule: "CLASSIFICATION", classificacio: access.classificacio, nodeId: id, user: session.user, req,
      details: { direction: decision.direction, to: next },
    });
    return Response.json({ error: decision.error, code: "FORBIDDEN" }, { status: 403 });
  }

  const before = describe(access.chain);
  // SQL directe: canviar l'etiqueta no és una modificació del contingut (updatedAt intacte)
  await prisma.$executeRaw`
    UPDATE "DriveNode" SET "classificacio" = ${next}::"Classificacio" WHERE "id" = ${id}`;

  const effects = await applyClassificacioEffects(id, decision.after);
  if (decision.direction === "raise") encryptSubtreeInBackground(id);
  indexDriveNodes([id]).catch(() => null);

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_CLASSIFICATION_CHANGE",
    resource: "DriveNode",
    resourceId: id,
    details: {
      from: before.classificacio,
      to: next,
      efectivaAbans: decision.before,
      efectivaDespres: decision.after,
      direction: decision.direction,
      subarbre: effects.subtreeIds.length,
      comparticionsEscurcades: effects.sharesCapped,
      textEsborrat: effects.textCleared,
    },
    outcome: "SUCCESS",
    severity: decision.direction === "lower" ? "CRITICAL" : "WARN",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({
    classificacio: next,
    heretada: before.heretada,
    efectiva: decision.after,
    comparticionsEscurcades: effects.sharesCapped,
    xifratEnCurs: decision.direction === "raise" && encryptionAvailable(),
  });
}
