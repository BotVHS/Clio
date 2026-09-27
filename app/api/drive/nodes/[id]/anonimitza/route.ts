// POST /api/drive/nodes/[id]/anonimitza — crea una còpia anonimitzada
// ("<nom> (anonimitzat).ext") al costat de l'original a partir de la revisió
// de l'usuari: { revisio: [{ tipus, valor, accio: "ocultar" | "mantenir" }] }.
// L'original no es modifica. La còpia queda marcada "revisió humana obligatòria".
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { getNodeAccess } from "@/lib/drive-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { AnonError, crearCopiaAnonimitzada } from "@/lib/drive-anonimitza";
import { validateRevisio } from "@/lib/drive-anonimitza-core";
import { logger } from "@/lib/logger";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rl = checkRateLimit(`drive-anonimitza:${session.user.id}`, 10, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa anonimitzacions. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  const { id } = await params;
  const acc = await getNodeAccess(session.user, id);
  if (!acc.canView) return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const v = validateRevisio(body);
  if (!v.ok) return errorResponse(v.error, "VALIDATION_ERROR", 400);

  try {
    const r = await crearCopiaAnonimitzada(session.user, id, v.items, acc);
    const ocultats = v.items.filter((i) => i.accio === "ocultar");
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "DRIVE_REDACTION",
      resource: "DriveNode",
      resourceId: r.nodeId,
      // Sense valors: només tipus i recomptes
      details: {
        originalId: id,
        format: r.format,
        substitucions: r.substitucions,
        ocultats: ocultats.length,
        mantinguts: v.items.length - ocultats.length,
        tipus: Array.from(new Set(ocultats.map((i) => i.tipus))).join(","),
      },
      outcome: "SUCCESS",
      severity: "WARN",
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });
    return Response.json(r, { status: 201 });
  } catch (err) {
    if (err instanceof AnonError) return errorResponse(err.message, err.code, err.status);
    logger.error({ err, nodeId: id }, "[anonimitza] Error creant la còpia anonimitzada");
    return errorResponse("No s'ha pogut crear la còpia anonimitzada", "INTERNAL_SERVER_ERROR", 500);
  }
}
