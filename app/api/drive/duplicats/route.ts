// GET /api/drive/duplicats — grups de fitxers amb el mateix contingut (SHA-256)
// que l'usuari pot veure, ordenats pels bytes malbaratats.
// Paràmetres: ?limit=1..200 (grups, per defecte 100), ?tots=1 (només admins: tot el Drive)
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { findDuplicateGroups } from "@/lib/drive-duplicats";

export async function GET(req: NextRequest) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  // Consulta d'agregació sobre tot l'espai visible: limitada per usuari
  const rl = checkRateLimit(`drive-duplicats:${session.user.id}`, 30, 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa peticions. Torna-ho a provar d'aquí a un moment.", "RATE_LIMITED", 429);

  const sp = req.nextUrl.searchParams;
  const limitRaw = sp.get("limit");
  const limit = limitRaw ? Number(limitRaw) : 100;
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
    return errorResponse("limit ha de ser un enter entre 1 i 200", "VALIDATION_ERROR", 400);
  }
  const tots = sp.get("tots") === "1" && session.user.role === "ADMIN";

  const result = await findDuplicateGroups(session.user, { tots, limit });
  return Response.json({ ...result, isAdmin: session.user.role === "ADMIN" });
}
