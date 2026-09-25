// POST /api/drive/nodes/[id]/tags-suggerits — accepta i/o rebutja etiquetes suggerides per la IA
// Cos: { accepta: string[], rebutja?: string[] }
// Les acceptades s'afegeixen a `tags` i surten de `tagsSuggerits`; les rebutjades només en surten.
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkPermission } from "@/lib/api-permissions";
import { getNodeAccess } from "@/lib/drive-access";
import { indexDriveNodes } from "@/lib/drive-search";
import { aplicarRespostaTags, MAX_TAG_LEN } from "@/lib/drive-tags";

/** Mateixos límits que PUT /api/drive/nodes/[id] */
const MAX_TAGS = 50;
const MAX_TAGS_TOTAL_LEN = 1000;

function isStringList(v: unknown): v is string[] {
  return Array.isArray(v) && v.length <= MAX_TAGS && v.every((t) => typeof t === "string" && t.length <= MAX_TAG_LEN);
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { id } = await params;
  const acc = await getNodeAccess(session.user, id);
  if (!acc.node || !acc.canView) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (!acc.canEdit) return errorResponse("Sense permisos", "FORBIDDEN", 403);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const { accepta, rebutja } = (body ?? {}) as { accepta?: unknown; rebutja?: unknown };
  if (!isStringList(accepta) || (rebutja !== undefined && !isStringList(rebutja))) {
    return errorResponse("accepta/rebutja han de ser llistes d'etiquetes", "VALIDATION_ERROR", 400);
  }

  const node = await prisma.driveNode.findUnique({
    where: { id },
    select: { tags: true, tagsSuggerits: true },
  });
  if (!node) return errorResponse("No trobat", "NOT_FOUND", 404);

  const next = aplicarRespostaTags(node.tags ?? [], node.tagsSuggerits ?? [], accepta, rebutja ?? []);
  if (next.tags.length > MAX_TAGS) {
    return errorResponse(`Màxim ${MAX_TAGS} etiquetes`, "VALIDATION_ERROR", 400);
  }
  if (next.tags.reduce((n, t) => n + t.length, 0) > MAX_TAGS_TOTAL_LEN) {
    return errorResponse("El total de tags és massa llarg (màxim 1000 caràcters)", "VALIDATION_ERROR", 400);
  }

  const tagsChanged = next.tags.length !== (node.tags ?? []).length;
  const updated = await prisma.driveNode.update({
    where: { id },
    data: { tags: next.tags, tagsSuggerits: next.tagsSuggerits },
    select: { tags: true, tagsSuggerits: true },
  });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_NODE_UPDATE",
    resource: "DriveNode",
    resourceId: id,
    details: { tagsSuggerits: { accepta, rebutja: rebutja ?? [] } },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  if (tagsChanged) indexDriveNodes([id]).catch(() => null);

  return Response.json(updated);
}
