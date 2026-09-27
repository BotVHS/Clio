// POST /api/drive/pdf/{fusionar,dividir,rotar,imatges-a-pdf,comprimir}
//
// Cos JSON (vegeu parsePdfOpInput a lib/drive-pdf-tools):
//   fusionar       { nodeIds: string[], nom? }                    (PDFs i/o imatges, en ordre)
//   dividir        { nodeId, rangs: "1-3,5", mode: "separar"|"extreure", nom? }
//   rotar          { nodeId, angle: 90|180|270, rangs?, nom? }
//   imatges-a-pdf  { nodeIds: string[], greyscale?, nom? }
//   comprimir      { nodeId, nivell?: "baixa"|"mitjana"|"alta", greyscale?, nom? }  (AMB PÈRDUA)
//   + parentId? opcional: carpeta destí (per defecte, la del primer fitxer)
//
// Respostes: 201 { nodes: [...] } si s'ha fet dins la petició;
//            202 { jobId } si s'ha encuat (consultar GET /api/drive/pdf/jobs/<jobId>).
import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp, getUserAgent } from "@/lib/audit-logger";
import { PDF_OP_NAMES, PdfToolError, parsePdfOpInput, type PdfOpName } from "@/lib/drive-pdf-tools";
import { checkPdfSources, enqueuePdfOp, resolvePdfDestination, runPdfOp, shouldQueuePdfOp } from "@/lib/drive-pdf-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: NextRequest, { params }: { params: Promise<{ op: string }> }) {
  const { op: opName } = await params;
  if (!PDF_OP_NAMES.includes(opName as PdfOpName)) return errorResponse("Operació desconeguda", "NOT_FOUND", 404);

  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rl = checkRateLimit(`drive-pdf:${session.user.id}`, 40, 60 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa operacions PDF. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("JSON invàlid", "BAD_REQUEST", 400); }

  const reqInfo = { ipAddress: getClientIp(req), userAgent: getUserAgent(req) };
  try {
    const op = parsePdfOpInput(opName as PdfOpName, body);
    // Comprovacions ràpides abans d'encuar: permisos, tipus, mida i destí
    const sources = await checkPdfSources(session.user, op);
    await resolvePdfDestination(session.user, sources[0], op.parentId);

    if (shouldQueuePdfOp(op, sources)) {
      const jobId = await enqueuePdfOp(session.user, op, reqInfo);
      return Response.json({ jobId, estat: "pendent" }, { status: 202 });
    }
    const result = await runPdfOp(session.user, op, reqInfo);
    return Response.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof PdfToolError) return errorResponse(err.message, err.code, err.status);
    console.error("[drive-pdf] Error:", err);
    return errorResponse("Error intern processant el PDF", "INTERNAL_ERROR", 500);
  }
}
