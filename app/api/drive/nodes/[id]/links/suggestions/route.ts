// GET /api/drive/nodes/[id]/links/suggestions — vincles suggerits per IA (similitud d'embeddings)
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { getNodeAccess } from "@/lib/drive-access";
import { allowedEnllacTipus, suggestEntitats } from "@/lib/drive-enllacos";
import { entitatKey } from "@/lib/drive-enllacos-core";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive.ia", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  // Escaneja els embeddings de totes les fonts permeses: cost de CPU/BD
  const rl = checkRateLimit(`drive-link-suggest:${session.user.id}`, 30, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa sol·licituds. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  const { id } = await params;
  if (!(await getNodeAccess(session.user, id)).canView) {
    return errorResponse("No trobat", "NOT_FOUND", 404);
  }

  const node = await prisma.driveNode.findUnique({
    where: { id },
    select: { embedding: true, enllacos: { select: { entitatTipus: true, entitatId: true } } },
  });
  if (!node?.embedding) return Response.json({ suggestions: [] });

  const allowed = await allowedEnllacTipus(session.user);
  const exclude = new Set(node.enllacos.map((l) => entitatKey(l.entitatTipus, l.entitatId)));
  const suggestions = await suggestEntitats(node.embedding, allowed, exclude);
  return Response.json({ suggestions });
}
