import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { getEffectivePermissions } from "@/lib/permissions";

// ─── GET /api/me/permissions ─────────────────────────────────────────────────
// Retorna els permisos efectius de l'usuari autenticat (per amagar controls al client).
export async function GET() {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const effective = await getEffectivePermissions(session.user.id, session.user.role);
  return Response.json({ effective, role: session.user.role });
}
