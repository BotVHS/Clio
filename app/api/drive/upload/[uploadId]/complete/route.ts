// POST /api/drive/upload/<uploadId>/complete — munta el fitxer i crea el DriveNode
import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { completeUploadSession, getSessionForUser } from "@/lib/drive-upload-server";
import { notifyDriveUpload } from "@/lib/notificacions-drive";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: { uploadId: string } };

export async function POST(req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const meta = await getSessionForUser(params.uploadId, session.user.id);
  if (!meta) return errorResponse("Sessió de pujada no trobada o caducada", "NOT_FOUND", 404);
  const alreadyCompleted = !!meta.completed;

  const reqInfo = { ipAddress: getClientIp(req), userAgent: getUserAgent(req) };
  const res = await completeUploadSession(meta, session.user, reqInfo);
  if (!res.ok) {
    const body: Record<string, unknown> = { error: res.error, code: res.code };
    if ("missing" in res && res.missing) body.missing = res.missing;
    return Response.json(body, { status: res.status });
  }

  if (!alreadyCompleted) {
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "DRIVE_FILE_UPLOAD",
      resource: "DriveNode",
      resourceId: res.node.nodeId,
      details: {
        count: 1,
        parentId: res.node.parentId,
        esCompartit: meta.esCompartit,
        mida: res.node.mida,
        chunked: true,
      },
      outcome: "SUCCESS",
      severity: "INFO",
      ...reqInfo,
    }).catch(() => null);
    // Carpeta de destinació de la pujada (no les subcarpetes creades): agregat per carpeta
    notifyDriveUpload({ folderId: meta.parentId, count: 1, actor: session.user }).catch(() => null);
  }

  return Response.json(
    { uploaded: [{ id: res.node.nodeId, nom: res.node.nom, mida: res.node.mida }], errors: [] },
    { status: 201 }
  );
}
