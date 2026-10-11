/**
 * Cache genèrica sobre Redis per a resultats cars de recalcular a cada
 * petició (cerca semàntica, comptadors del dashboard). Si Redis no està
 * configurat o no respon, cau sempre a calcular el resultat en directe —
 * la cache mai és un requisit perquè una funcionalitat funcioni.
 */
import { createHash } from "crypto";
import { getRedis } from "./redis";
import { logger } from "./logger";

export function hashKey(input: string): string {
  return createHash("sha1").update(input).digest("hex");
}

export async function getOrSetCache<T>(key: string, ttlSeconds: number, fn: () => Promise<T>): Promise<T> {
  const redis = getRedis();
  if (!redis) return fn();
  // Redis configurat però caigut o reconnectant: cada ordre esperaria el seu
  // reintent (~0,5-1 s per lectura i escriptura). Es calcula en directe.
  if (redis.status !== "ready") return fn();

  try {
    const cached = await redis.get(key);
    if (cached !== null) return JSON.parse(cached) as T;
  } catch (err) {
    logger.warn({ err, key }, "[cache] Error llegint de Redis, es calcula en directe");
  }

  const result = await fn();

  try {
    await redis.set(key, JSON.stringify(result), "EX", ttlSeconds);
  } catch (err) {
    logger.warn({ err, key }, "[cache] Error escrivint a Redis");
  }

  return result;
}
