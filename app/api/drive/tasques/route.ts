// GET /api/drive/tasques?meves=1            → tasques obertes pròpies (amb el node)
// GET /api/drive/tasques?nodeIds=a,b,c      → tasques obertes d'aquests nodes (vista kanban)
// Totes les llistes es filtren amb l'accés vigent de qui les demana.
import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { checkRateLimit } from "@/lib/rate-limit";
import { getMevesTasquesObertes, getTasquesObertesDeNodes } from "@/lib/drive-tasques";

export const dynamic = "force-dynamic";

const MAX_NODE_IDS = 500;

export async function GET(req: NextRequest) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rl = checkRateLimit(`drive:tasques:list:${session.user.id}`, 120, 60_000);
  if (!rl.allowed) return errorResponse("Massa peticions. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  const sp = new URL(req.url).searchParams;
  if (sp.get("meves") === "1") {
    return Response.json({ tasques: await getMevesTasquesObertes(session.user) });
  }
  const raw = sp.get("nodeIds");
  if (raw !== null) {
    const ids = Array.from(new Set(raw.split(",").map((s) => s.trim()).filter((s) => /^[A-Za-z0-9_-]{1,64}$/.test(s))));
    if (ids.length > MAX_NODE_IDS) return errorResponse(`Màxim ${MAX_NODE_IDS} nodes`, "VALIDATION_ERROR", 400);
    return Response.json({ tasques: ids.length ? await getTasquesObertesDeNodes(session.user, ids) : [] });
  }
  return errorResponse("Cal indicar meves=1 o nodeIds", "VALIDATION_ERROR", 400);
}
