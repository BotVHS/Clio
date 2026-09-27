// GET /api/admin/drive/orfes → OrphanReport
// Informe del Drive orfe: nodes d'usuaris desactivats, comparticions a usuaris
// desactivats i enllaços públics sobre els seus nodes. Requereix admin.usuaris VIEW.
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { checkRateLimit } from "@/lib/rate-limit";
import { getOrphanReport } from "@/lib/drive-handover";

export async function GET() {
  const perm = await checkPermission("admin.usuaris", "VIEW");
  if (!perm.ok) return perm.response;
  const rl = checkRateLimit(`admin:drive:orfes:${perm.session.user.id}`, 30, 60_000);
  if (!rl.allowed) return errorResponse("Massa peticions. Torna-ho a provar més tard.", "RATE_LIMITED", 429);
  return Response.json(await getOrphanReport());
}
