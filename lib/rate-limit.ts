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
