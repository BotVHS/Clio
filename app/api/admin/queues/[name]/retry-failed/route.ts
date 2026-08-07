// POST /api/admin/queues/[name]/retry-failed — reintenta tots els jobs fallits d'una cua
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { queuesByName, type QueueName, QUEUE_NAMES } from "@/lib/queue";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ name: string }> }
) {
  const perm = await checkPermission("admin.sistema", "EDIT");
  if (!perm.ok) return perm.response;

  const { name } = await params;
  if (!QUEUE_NAMES.includes(name as QueueName)) {
    return errorResponse("Cua desconeguda", "VALIDATION_ERROR", 400);
  }

  const queue = queuesByName[name as QueueName];
  if (!queue) {
    return errorResponse("Cua no disponible (Redis no configurat)", "QUEUE_UNAVAILABLE", 503);
  }

  const failed = await queue.getFailed();
  await Promise.all(failed.map((job) => job.retry().catch(() => null)));

  return Response.json({ retried: failed.length });
}
