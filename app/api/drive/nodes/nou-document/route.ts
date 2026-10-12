// POST /api/drive/nodes/nou-document — crea un document ofimàtic en blanc
//   { format: "docx" | "odt" | "xlsx" | "ods" | "pptx", nom?: string, parentId?: string | null, esCompartit?: boolean }
//   → { id, nom, parentId } (201). L'editor s'obre a /arxius/{id}/editar
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { resolveUploadTarget } from "@/lib/drive-upload-server";
import type { OfficeFormat } from "@/lib/drive-file-types";
import { blankOfficeBuffer } from "@/lib/office/save";
import { desaFitxerOffice } from "@/lib/office/drive-office";
import { GeneratedSaveError } from "@/lib/drive-save-generated";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

const FORMATS: OfficeFormat[] = ["docx", "odt", "xlsx", "ods", "pptx"];
const NOM_PER_DEFECTE: Partial<Record<OfficeFormat, string>> = {
  docx: "Document sense títol", odt: "Document sense títol",
  xlsx: "Full de càlcul sense títol", ods: "Full de càlcul sense títol",
  pptx: "Presentació sense títol",
};

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  let body: { format?: unknown; nom?: unknown; parentId?: unknown; esCompartit?: unknown };
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const format = body.format as OfficeFormat;
  if (!FORMATS.includes(format)) return errorResponse("Format no suportat", "VALIDATION_ERROR", 400);
  const parentId = typeof body.parentId === "string" && body.parentId ? body.parentId : null;

  const target = await resolveUploadTarget(session.user, parentId, body.esCompartit === true);
  if (!target.ok) return errorResponse(target.error, target.code, target.status);

  const nomBase = typeof body.nom === "string" && body.nom.trim()
    ? body.nom.trim().replace(/\.(docx|odt|xlsx|ods|pptx)$/i, "")
    : NOM_PER_DEFECTE[format]!;

  try {
    const buffer = await blankOfficeBuffer(format);
    const creat = await desaFitxerOffice({ user: session.user, target: target.value, nomBase, format, buffer });
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "DRIVE_FILE_UPLOAD",
      resource: "DriveNode",
      resourceId: creat.id,
      details: { action: "new_document", format },
      outcome: "SUCCESS",
      severity: "INFO",
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });
    return Response.json(creat, { status: 201 });
  } catch (err) {
    if (err instanceof GeneratedSaveError) return errorResponse(err.message, err.code, err.status);
    console.error("[drive-nou-document] Error creant el document", err);
    return errorResponse("No s'ha pogut crear el document", "INTERNAL_ERROR", 500);
  }
}
