// GET /api/drive/quota — quota de l'usuari actual
import { checkPermission } from "@/lib/api-permissions";
import { getQuotaStats } from "@/lib/drive-quota";

export async function GET() {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const stats = await getQuotaStats(session.user.id);
  return Response.json(stats);
}
