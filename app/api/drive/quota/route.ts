// GET /api/drive/quota — quota de l'usuari actual
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { getQuotaStats } from "@/lib/drive-quota";

export async function GET() {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  const stats = await getQuotaStats(session.user.id);
  return Response.json(stats);
}
