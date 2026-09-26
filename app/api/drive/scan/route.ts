// POST /api/drive/scan — escàner de documents (mòbil): fotos → PDF A4 nou.
//
// multipart/form-data:
//   files       (1..20 imatges JPEG/PNG/WebP, ≤15 MB cadascuna, en l'ordre de les pàgines)
//   rotacions   JSON opcional: graus per imatge ([0, 90, ...]) — el client ja retalla/gira,
//               però es permet un gir final al servidor
//   greyscale   "true" → escala de grisos
//   nom         nom del document (sense .pdf)
//   parentId    carpeta destí (buit → arrel) · esCompartit "true" → Espai Comú
//
// Sharp normalitza cada imatge (EXIF, contrast, A4 a 150 ppp, JPEG q80) i el PDF
// resultant es desa com a DriveNode nou; createUploadedFileNode llança la IA/OCR,
// que omple textExtret (cerca i RAG).
import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { checkRateLimit } from "@/lib/rate-limit";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { SIMPLE_UPLOAD_MAX_BYTES } from "@/lib/drive-upload";
import { resolveUploadTarget } from "@/lib/drive-upload-server";
import { notifyDriveUpload } from "@/lib/notificacions-drive";
import { savePdfNode } from "@/lib/drive-pdf-jobs";
import { PdfToolError, imagesToPdf, outputPdfName } from "@/lib/drive-pdf-tools";
import { SCAN_MAX_IMAGES, SCAN_MAX_IMAGE_BYTES, isScanImageMagic, parseRotations } from "@/lib/drive-scan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const contentLength = Number(req.headers.get("content-length") ?? NaN);
  if (!Number.isFinite(contentLength)) return errorResponse("Cal la capçalera Content-Length", "LENGTH_REQUIRED", 411);
  if (contentLength > SIMPLE_UPLOAD_MAX_BYTES) {
    return errorResponse("Les fotos pesen massa (màxim 50 MB en total)", "TOO_LARGE", 413);
  }
  const rl = checkRateLimit(`drive-scan:${session.user.id}`, 30, 60 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa escanejos. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  let form: FormData;
  try { form = await req.formData(); } catch { return errorResponse("Formulari invàlid", "BAD_REQUEST", 400); }

  const files = form.getAll("files").filter((f): f is File => typeof f !== "string");
  if (!files.length) return errorResponse("Cap imatge rebuda", "VALIDATION_ERROR", 400);
  if (files.length > SCAN_MAX_IMAGES) return errorResponse(`Màxim ${SCAN_MAX_IMAGES} pàgines`, "TOO_MANY_INPUTS", 413);

  const parentIdRaw = form.get("parentId");
  const parentId = typeof parentIdRaw === "string" && parentIdRaw ? parentIdRaw : null;
  const esCompartit = form.get("esCompartit") === "true";
  const greyscale = form.get("greyscale") === "true";
  const nomRaw = form.get("nom");
  const nomReq = typeof nomRaw === "string" ? nomRaw.slice(0, 200) : "";
  const rotRaw = form.get("rotacions");
  const rotations = parseRotations(typeof rotRaw === "string" ? rotRaw : null, files.length);

  // Destí: canEdit sobre la carpeta (o arrel pròpia / Espai Comú arrel només admin)
  const targetRes = await resolveUploadTarget(session.user, parentId, esCompartit);
  if (!targetRes.ok) return errorResponse(targetRes.error, targetRes.code, targetRes.status);

  const images: Buffer[] = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    if (f.size > SCAN_MAX_IMAGE_BYTES) return errorResponse(`La pàgina ${i + 1} pesa massa (màxim 15 MB)`, "TOO_LARGE", 413);
    const buf = Buffer.from(await f.arrayBuffer());
    if (!isScanImageMagic(buf)) return errorResponse(`La pàgina ${i + 1} no és una imatge JPEG, PNG o WebP`, "UNSUPPORTED_TYPE", 415);
    images.push(buf);
  }

  const reqInfo = { ipAddress: getClientIp(req), userAgent: getUserAgent(req) };
  try {
    const d = new Date();
    const fallback = `Escaneig ${d.toISOString().slice(0, 10)} ${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")}`;
    const nom = outputPdfName(nomReq, fallback);
    const pdf = await imagesToPdf(images, {
      normalize: true,
      greyscale,
      title: nom.replace(/\.pdf$/i, ""),
      perImage: rotations.map((r) => (r ? { rotate: r } : undefined)),
    });
    const node = await savePdfNode(session.user, targetRes.value, nom, pdf);
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "DRIVE_FILE_UPLOAD",
      resource: "DriveNode",
      resourceId: node.id,
      details: { via: "scan", pagines: images.length, greyscale, parentId: targetRes.value.parentId, esCompartit: targetRes.value.esCompartit },
      outcome: "SUCCESS",
      severity: "INFO",
      ...reqInfo,
    }).catch(() => null);
    if (node.parentId) notifyDriveUpload({ folderId: node.parentId, count: 1, actor: session.user }).catch(() => null);
    return Response.json({ node, pagines: images.length }, { status: 201 });
  } catch (err) {
    if (err instanceof PdfToolError) return errorResponse(err.message, err.code, err.status);
    console.error("[drive-scan] Error:", err);
    return errorResponse("Error intern generant el PDF", "INTERNAL_ERROR", 500);
  }
}
