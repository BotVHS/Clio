// POST /api/drive/bulk — operacions massives sobre diversos nodes
// Cos: { ids: string[], op: "tag"|"untag"|"rename"|"color", tags?, rename?, color?, dryRun? }
// Resposta: { results: [{ id, ok, antic?, nou?, tags?, color?, colisio?, senseCanvis?, error? }], canviats }
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { indexDriveNodes } from "@/lib/drive-search";
import { parseBulkRequest } from "@/lib/drive-bulk-core";
import { runBulkOperation, changedIds } from "@/lib/drive-bulk";

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rl = checkRateLimit(`drive-bulk:${session.user.id}`, 60, 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa operacions massives. Torna-ho a provar d'aquí a un moment.", "RATE_LIMITED", 429);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const parsed = parseBulkRequest(body);
  if (!parsed.ok) return errorResponse(parsed.error, "VALIDATION_ERROR", 400);
  const request = parsed.value;

  const results = await runBulkOperation(session.user, request);
  const changed = changedIds(results);

  if (!request.dryRun && changed.length) {
    const ipAddress = getClientIp(req);
    const userAgent = getUserAgent(req);
    const byId = new Map(results.map((r) => [r.id, r]));
    // Una entrada d'auditoria per element modificat
    for (const id of changed) {
      const r = byId.get(id)!;
      await audit({
        userId: session.user.id,
        userEmail: session.user.email,
        action: request.op === "rename" ? "DRIVE_NODE_RENAME" : "DRIVE_NODE_UPDATE",
        resource: "DriveNode",
        resourceId: id,
        details: {
          operation: `bulk_${request.op}`,
          ...(request.op === "rename" ? { nomAntic: r.antic, nomNou: r.nou } : {}),
          ...(request.op === "tag" || request.op === "untag" ? { etiquetes: request.tags.join(", ") } : {}),
          ...(request.op === "color" ? { color: request.color } : {}),
        },
        outcome: "SUCCESS",
        severity: "INFO",
        ipAddress,
        userAgent,
      });
    }
    indexDriveNodes(changed).catch(() => null);
  }

  return Response.json({ results, canviats: changed.length, dryRun: request.dryRun });
}
