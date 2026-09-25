// GET /api/drive/search?q=...
import { NextRequest } from "next/server";
import { searchDriveFullText, searchDriveSemantic } from "@/lib/drive-search";
import { prisma } from "@/lib/prisma";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkPermission } from "@/lib/api-permissions";
import { checkRateLimit } from "@/lib/rate-limit";
import { errorResponse } from "@/lib/api-utils";
import { getStarredIds } from "@/lib/drive-stars";
import { filterViewableIds } from "@/lib/drive-access";

export async function GET(req: NextRequest) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const semantic = searchParams.get("semantic") === "true";
  const limit = Math.min(Math.max(parseInt(searchParams.get("limit") ?? "20", 10) || 20, 1), 50);
  const offset = Math.max(parseInt(searchParams.get("offset") ?? "0", 10) || 0, 0);
  const isAdmin = session.user.role === "ADMIN";

  if (!q) return Response.json({ hits: [], total: 0 });
  if (q.length > 500) return Response.json({ hits: [], total: 0 });

  // Filtre de permisos a la BD (font de veritat): l'índex de Meilisearch pot
  // estar desfasat (elements a la paperera, moguts d'espai, etc.). Regla única
  // (lib/drive-access): propis, Espai Comú i compartits amb l'usuari (USER/GRUP,
  // directes o per un avantpassat), sense res que pengi de la paperera.
  const viewable = async (ids: string[]) => new Set(await filterViewableIds(session.user, ids));

  let result: { hits: unknown[]; total: number };

  if (semantic) {
    // La cerca semàntica calcula un embedding per consulta (cost de CPU/IA)
    const rl = checkRateLimit(`drive-semantic:${session.user.id}`, 30, 60 * 1000);
    if (!rl.allowed) return errorResponse("Massa cerques semàntiques. Espera un moment.", "RATE_LIMITED", 429);
    const ids = await searchDriveSemantic(q, { userId: session.user.id, isAdmin, limit });
    const allowedIds = await viewable(ids);
    const nodes = await prisma.driveNode.findMany({
      where: { id: { in: ids.filter((id) => allowedIds.has(id)) }, eliminat: false },
      select: { id: true, nom: true, tipus: true, mimetype: true, resumIA: true, ownerId: true, esCompartit: true },
    });
    // Mantenir ordre de similitud
    const ordered = ids.map((id) => nodes.find((n) => n.id === id)).filter(Boolean);
    result = { hits: ordered, total: ordered.length };
  } else {
    const ft = await searchDriveFullText(q, { userId: session.user.id, isAdmin, limit, offset });
    const allowed = ft.hits.length ? await viewable(ft.hits.map((h) => h.id)) : new Set<string>();
    const hits = ft.hits.filter((h) => allowed.has(h.id));
    result = { hits, total: Math.max(ft.total - (ft.hits.length - hits.length), hits.length) };
  }

  // `estelat` per a l'usuari de la sessió (DriveStar), com a la resta de l'API
  const starred = await getStarredIds(
    session.user.id,
    (result.hits as { id: string }[]).map((h) => h.id)
  );
  result = {
    ...result,
    hits: (result.hits as { id: string }[]).map((h) => ({ ...h, estelat: starred.has(h.id) })),
  };

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_SEARCH",
    resource: "DriveNode",
    details: { q, semantic, limit },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json(result);
}
