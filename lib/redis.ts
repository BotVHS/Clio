/**
 * Connexions Redis compartides — cache (lib/cache.ts) i cua de feines
 * (lib/queue.ts, lib/workers.ts). Totes dues són opcionals: sense REDIS_URL
 * configurat, els clients no es creen i les features que en depenen es
 * desactiven silenciosament (amb avís al log), sense trencar l'arrencada.
 */
import Redis from "ioredis";

const REDIS_URL = process.env.REDIS_URL;

export function isRedisConfigured(): boolean {
  return !!REDIS_URL;
}

let cacheClient: Redis | null = null;

/** Client per a lib/cache.ts (cerques, comptadors del dashboard). `null` si Redis no està configurat. */
export function getRedis(): Redis | null {
  if (!REDIS_URL) return null;
  if (cacheClient) return cacheClient;

  cacheClient = new Redis(REDIS_URL, {
    maxRetriesPerRequest: 1,
    retryStrategy: (times) => Math.min(times * 200, 2000),
  });
  cacheClient.on("error", (err) => {
    console.warn("[redis] Error de connexió (cache):", err.message);
  });
  return cacheClient;
}

/**
 * Crea una connexió IORedis dedicada per a BullMQ. BullMQ exigeix
 * `maxRetriesPerRequest: null` a la connexió — per això no es reutilitza
 * el client de cache (que necessita fallar ràpid si Redis no respon).
 */
export function createQueueConnection(): Redis | null {
  if (!REDIS_URL) return null;

  const conn = new Redis(REDIS_URL, { maxRetriesPerRequest: null });
  conn.on("error", (err) => {
    console.warn("[redis] Error de connexió (cua):", err.message);
  });
  return conn;
}
