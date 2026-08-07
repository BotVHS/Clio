// GET /api/admin/queues/status — estat de les cues BullMQ (ocr, embeddings, reindex)
import { checkPermission } from "@/lib/api-permissions";
import { queuesByName, QUEUE_NAMES } from "@/lib/queue";
import { isRedisConfigured } from "@/lib/redis";

export async function GET() {
  const perm = await checkPermission("admin.sistema", "VIEW");
  if (!perm.ok) return perm.response;

  if (!isRedisConfigured()) {
    return Response.json({ enabled: false, queues: {} });
  }

  const entries = await Promise.all(
    QUEUE_NAMES.map(async (name) => {
      const queue = queuesByName[name];
      if (!queue) return [name, null] as const;
      const counts = await queue.getJobCounts("waiting", "active", "completed", "failed", "delayed");
      return [name, counts] as const;
    })
  );

  return Response.json({ enabled: true, queues: Object.fromEntries(entries) });
}
