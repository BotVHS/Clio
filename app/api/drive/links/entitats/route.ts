// GET /api/drive/links/entitats?q=&tipus= — cercador de registres per al selector "Afegir vincle"
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { allowedEnllacTipus, searchEntitats } from "@/lib/drive-enllacos";
import { isEnllacTipus, normalizeEntitatQuery } from "@/lib/drive-enllacos-core";

export async function GET(req: NextRequest) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  // Autocompletat: una consulta per tecla (amb debounce al client)
  const rl = checkRateLimit(`drive-link-search:${session.user.id}`, 120, 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa cerques. Espera un moment.", "RATE_LIMITED", 429);

  const sp = req.nextUrl.searchParams;
  const tipusParam = sp.get("tipus");
  if (tipusParam && !isEnllacTipus(tipusParam)) return errorResponse("Tipus d'entitat invàlid", "VALIDATION_ERROR", 400);
  const q = normalizeEntitatQuery(sp.get("q"));
  if (!q) return Response.json({ hits: [] });

  const allowed = await allowedEnllacTipus(session.user);
  const hits = await searchEntitats(q, allowed, isEnllacTipus(tipusParam) ? tipusParam : null);
  return Response.json({ hits });
}
