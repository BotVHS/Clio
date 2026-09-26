// GET /api/drive/pdf/jobs/[id] — estat d'una feina d'eines PDF (només del mateix usuari)
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { getPdfJobStatus } from "@/lib/drive-pdf-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const { id } = await params;
  if (!/^[lq]_[A-Za-z0-9-]{1,80}$/.test(id)) return errorResponse("Feina no trobada", "NOT_FOUND", 404);
  const status = await getPdfJobStatus(id, perm.session.user.id);
  if (!status) return errorResponse("Feina no trobada", "NOT_FOUND", 404);
  return Response.json(status, { headers: { "Cache-Control": "no-store" } });
}
