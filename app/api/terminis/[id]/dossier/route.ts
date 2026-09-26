// GET /api/terminis/[id]/dossier — "Dossier de sessió" (ZIP amb index.docx + fitxers vinculats visibles)
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { buildDossier } from "@/lib/terminis-dossier";
import { isValidId } from "@/lib/terminis-core";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("agenda", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;
  if (!isValidId(id)) return errorResponse("Termini no trobat", "NOT_FOUND", 404);

  const rl = checkRateLimit(`terminis-dossier:${session.user.id}`, 10, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa dossiers generats. Torna-ho a provar d'aquí a uns minuts.", "RATE_LIMITED", 429);

  const res = await buildDossier(session.user, id);
  if (!res.ok) return errorResponse(res.error, res.status === 404 ? "NOT_FOUND" : "PAYLOAD_TOO_LARGE", res.status);

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "TERMINI_DOSSIER_DOWNLOAD",
    resource: "TerminiParlamentari",
    resourceId: id,
    details: { files: res.files, nodeIds: res.nodeIds },
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  }).catch(() => null);

  return res.response;
}
