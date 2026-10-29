/**
 * Rate limiter en memòria (in-process).
 * Suficient per a un sol servidor; per a multi-instància caldria Redis.
 *
 * Implementa sliding window simplificat: manté la marca de temps del primer
 * intent dins la finestra actual. Si supera el màxim, rebutja fins que
 * la finestra caduqui.
 */

interface RateLimitEntry {
  count: number;
  resetAt: number; // Unix ms
}

const store = new Map<string, RateLimitEntry>();

// Neteja periòdica per evitar que el Map creixi indefinidament
setInterval(() => {
  const now = Date.now();
  Array.from(store.entries()).forEach(([key, entry]) => {
    if (entry.resetAt < now) store.delete(key);
  });
}, 60_000);

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

/**
 * Comprova (i incrementa) el comptador per a una clau donada.
 *
 * @param key      Clau única (p.ex. "login:user@email.com" o "share:1.2.3.4")
 * @param max      Nombre màxim d'intents permesos dins la finestra
 * @param windowMs Durada de la finestra en mil·lisegons
 */
export function checkRateLimit(key: string, max: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const entry = store.get(key);

  if (!entry || entry.resetAt < now) {
    // Primera crida o finestra expirada → reinicia
    store.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: max - 1, resetAt: now + windowMs };
  }

  if (entry.count >= max) {
    return { allowed: false, remaining: 0, resetAt: entry.resetAt };
  }

  entry.count++;
  return { allowed: true, remaining: max - entry.count, resetAt: entry.resetAt };
}

/**
 * IP del client per als límits de freqüència (revisio-seguretat S14). Les
 * capçaleres de proxy només es fan servir si `CLIO_PROXY_CONFIANCA` ho indica:
 *  - `x-real-ip`: la que fixa el proxy invers (nginx.conf: `X-Real-IP $remote_addr`);
 *  - `x-forwarded-for`: l'ÚLTIMA adreça de la cadena (la que hi ha afegit el proxy
 *    de confiança; la primera la pot escriure el client);
 *  - sense valor (o `cap`): no se'n confia cap i es retorna null (límit comú).
 * Els docker-compose la fixen a `x-real-ip` (Clio sempre darrere de nginx), de
 * manera que el desplegament actual es comporta igual.
 */
export function ipClientLimit(req: { headers: Headers }, env: string | undefined = process.env.CLIO_PROXY_CONFIANCA): string | null {
  const mode = (env ?? "").trim().toLowerCase();
  const neta = (v: string | null | undefined) => {
    const x = (v ?? "").trim();
    return x && x.length <= 64 && /^[0-9a-fA-F:.]+$/.test(x) ? x : null;
  };
  if (mode === "x-real-ip") return neta(req.headers.get("x-real-ip"));
  if (mode === "x-forwarded-for") {
    const parts = (req.headers.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    return neta(parts[parts.length - 1]);
  }
  return null;
}

/**
 * Mateix límit que checkRateLimit però compartit entre instàncies i persistent
 * en reiniciar: finestra fixa a Redis (INCR + PEXPIRE). Sense Redis, o si Redis
 * falla, recau en el comptador en memòria (mai bloqueja per un error de Redis).
 */
export async function checkRateLimitDistribuit(key: string, max: number, windowMs: number): Promise<RateLimitResult> {
  const { getRedis } = await import("./redis");
  const redis = getRedis();
  if (!redis) return checkRateLimit(key, max, windowMs);
  try {
    const k = `rl:${key}`;
    const [[, count], [, ttl]] = (await redis.multi().incr(k).pttl(k).exec()) as [[unknown, number], [unknown, number]];
    let ttlMs = Number(ttl);
    if (ttlMs < 0) {
      await redis.pexpire(k, windowMs);
      ttlMs = windowMs;
    }
    const n = Number(count);
    return { allowed: n <= max, remaining: Math.max(0, max - n), resetAt: Date.now() + ttlMs };
  } catch {
    return checkRateLimit(key, max, windowMs);
  }
}
