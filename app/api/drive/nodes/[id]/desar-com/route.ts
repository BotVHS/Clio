// POST /api/drive/nodes/[id]/desar-com — desa el contingut d'un editor ofimàtic com a
// fitxer NOU (a la mateixa carpeta) en un altre format: DOCX ↔ ODT, XLSX/ODS/XLS,
// ODP → PPTX. Cos: { format, nom?, ...cos de desat de l'editor (vegeu content/route.ts) }
// → { id, nom, parentId }
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { getNodeAccess } from "@/lib/drive-access";
import { resolveUploadTarget } from "@/lib/drive-upload-server";
import { getOfficeFormat, type OfficeFormat } from "@/lib/drive-file-types";
import { buildOfficeBuffer, familiaFormat, FORMATS_DESTI, OfficeSaveError } from "@/lib/office/save";
import { desaFitxerOffice } from "@/lib/office/drive-office";
import { GeneratedSaveError } from "@/lib/drive-save-generated";
import { readFileContent } from "@/lib/drive-preview";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

const MAX_BYTES = 50 * 1024 * 1024;

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  // Una còpia en un altre format és una exportació del contingut (mateix permís que descarregar)
  const exp = await checkPermission("drive.exportar", "VIEW");
  if (!exp.ok) return exp.response;
  const { id } = await params;

  const node = await prisma.driveNode.findUnique({
    where: { id },
    select: {
      nom: true, mimetype: true, tipus: true, eliminat: true, parentId: true, esCompartit: true, rutaFisica: true, marcaAigua: true,
      encryptedFileKey: true, encryptionIV: true, encryptionAuthTag: true,
    },
  });
  if (!node || node.eliminat || node.tipus !== "FITXER") return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  const access = await getNodeAccess(session.user, id);
  if (!access.canView) return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  // Una còpia en un altre format equival a exportar el contingut
  if (!access.canDownload) return errorResponse("L'etiqueta de confidencialitat no permet fer-ne còpies", "FORBIDDEN", 403);

  const origen = getOfficeFormat(node.mimetype, node.nom);
  if (!origen) return errorResponse("Aquest fitxer no és un document ofimàtic", "UNSUPPORTED_TYPE", 415);

  let body: Record<string, unknown>;
  try { body = (await req.json()) as Record<string, unknown>; } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const format = body.format as OfficeFormat;
  const familia = familiaFormat(origen);
  if (typeof format !== "string" || !FORMATS_DESTI[familia].includes(format)) {
    return errorResponse("Format de destinació no vàlid per a aquest document", "VALIDATION_ERROR", 400);
  }

  // Mateixa carpeta i espai que l'original (cal poder-hi escriure)
  const target = await resolveUploadTarget(session.user, node.parentId, node.esCompartit);
  if (!target.ok) return errorResponse(target.error, target.code, target.status);

  let buffer: Buffer;
  try {
    buffer = await buildOfficeBuffer({
      format,
      body,
      // L'original serveix per recuperar recursos (imatges no modificades…) si és del mateix
      // format, o d'una presentació ODP (les imatges hi tenen `mediaRef` dins el ZIP de l'ODP)
      original: async () => {
        if ((origen !== format && origen !== "odp") || !node.rutaFisica) return undefined;
        try { return await readFileContent(resolvePhysicalPath(node.rutaFisica), node, node.nom); } catch { return undefined; }
      },
    });
  } catch (err) {
    if (err instanceof OfficeSaveError) return errorResponse(err.message, err.code, err.status);
    console.error("[drive-desar-com] Error generant el document", id, err);
    return errorResponse("No s'ha pogut generar el fitxer", "INTERNAL_ERROR", 500);
  }
  if (buffer.length > MAX_BYTES) return errorResponse("Contingut massa gran", "PAYLOAD_TOO_LARGE", 413);

  const dot = node.nom.lastIndexOf(".");
  const nomBase = typeof body.nom === "string" && body.nom.trim() ? body.nom.trim().replace(/\.[a-z0-9]{2,5}$/i, "") : (dot > 0 ? node.nom.slice(0, dot) : node.nom);
  try {
    const creat = await desaFitxerOffice({ user: session.user, target: target.value, nomBase, format, buffer });
    // La marca d'aigua pròpia del fitxer (no heretada de la carpeta) passa a la còpia
    if (node.marcaAigua) await prisma.driveNode.update({ where: { id: creat.id }, data: { marcaAigua: true } });
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "DRIVE_NODE_DUPLICATE",
      resource: "DriveNode",
      resourceId: creat.id,
      details: { action: "save_as", from: id, format },
      outcome: "SUCCESS",
      severity: "INFO",
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });
    return Response.json(creat, { status: 201 });
  } catch (err) {
    if (err instanceof GeneratedSaveError) return errorResponse(err.message, err.code, err.status);
    console.error("[drive-desar-com] Error desant la còpia", id, err);
    return errorResponse("No s'ha pogut desar la còpia", "INTERNAL_ERROR", 500);
  }
}
