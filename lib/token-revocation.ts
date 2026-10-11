/**
 * Token Revocation Service
 * SEC-HOTFIX-002: Persistent token revocation to prevent session hijacking after server restart
 *
 * Implementation: Database-backed revocation with in-memory cache for performance
 * - Revocations persisted to database (survives server restart)
 * - In-memory cache for fast lookups (L1 cache)
 * - Periodic cleanup of expired entries
 * - Safe for multi-server deployments
 */

import { prisma } from "./prisma";

// In-memory revocation cache (sessionId -> expiration time)
// Acts as L1 cache for performance, with database as source of truth
const revokedTokensCache = new Map<string, number>();
let cacheInitialized = false;

/**
 * Initialize the revocation cache from database (called once on startup)
 * Loads all non-expired revoked tokens into memory cache
 */
async function initializeCache(): Promise<void> {
  if (cacheInitialized) return;

  try {
    const now = new Date();
    // Load all revocations that haven't expired yet
    const revocations = await prisma.auditLog.findMany({
      where: {
        action: "TOKEN_REVOKED",
        timestamp: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) }, // Last 24 hours
      },
      select: { sessionId: true, details: true },
      orderBy: { timestamp: "desc" },
      take: 10000, // Limit to prevent memory issues
    });

    for (const entry of revocations) {
      try {
        if (entry.sessionId && entry.details) {
          const details = typeof entry.details === "object" ? entry.details : {};
          const expirationTime = (details as { expirationTime?: string | number } | null)?.expirationTime;
          if (expirationTime) {
            const expTime = new Date(expirationTime).getTime();
            if (expTime > now.getTime()) {
              revokedTokensCache.set(entry.sessionId, expTime);
            }
          }
        }
      } catch {
        // Skip malformed entries
      }
    }

    cacheInitialized = true;
    console.log(`[TokenRevocation] Initialized cache with ${revokedTokensCache.size} revoked tokens`);
  } catch (e) {
    console.error("[TokenRevocation] Failed to initialize cache:", e);
    // Continue without cache initialization - database will be source of truth
    cacheInitialized = true;
  }
}

/**
 * Revoke a JWT token (called on logout)
 * @param sessionId JWT 'sub' claim (user ID)
 * @param expirationTime Token expiration timestamp (ms)
 */
export async function revokeToken(
  sessionId: string | undefined,
  expirationTime: number
): Promise<void> {
  if (!sessionId) return;

  await initializeCache();

  // Add to in-memory cache for immediate effect
  revokedTokensCache.set(sessionId, expirationTime);

  // Persist to database (source of truth, survives server restart)
  try {
    await prisma.auditLog.create({
      data: {
        userId: sessionId,
        action: "TOKEN_REVOKED",
        resource: "Session",
        sessionId,
        outcome: "SUCCESS",
        severity: "INFO",
        details: { expirationTime: new Date(expirationTime).toISOString() },
      },
    });
  } catch (e) {
    console.error("[TokenRevocation] Failed to persist token revocation:", e);
    // Don't break logout, but log the error - cache still has the revocation
  }
}

/**
 * Check if a token has been revoked
 * @param sessionId JWT 'sub' claim
 * @returns true if token is revoked, false if valid
 */
export async function isTokenRevoked(sessionId: string | undefined): Promise<boolean> {
  if (!sessionId) return false;

  await initializeCache();

  const now = Date.now();

  // Check in-memory cache first (fast path)
  const cachedExpiration = revokedTokensCache.get(sessionId);
  if (cachedExpiration !== undefined) {
    if (now > cachedExpiration) {
      // Token naturally expired, remove from cache
      revokedTokensCache.delete(sessionId);
      return false;
    }
    // Token is revoked and still valid
    return true;
  }

  // Cache miss - check database (slow path, but ensures correctness)
  try {
    const revocation = await prisma.auditLog.findFirst({
      where: {
        sessionId,
        action: "TOKEN_REVOKED",
      },
      select: { details: true },
      orderBy: { timestamp: "desc" },
      take: 1,
    });

    if (!revocation) {
      return false; // Not in revocation list
    }

    try {
      const details = typeof revocation.details === "object" ? revocation.details : {};
      const expirationTime = (details as { expirationTime?: string | number } | null)?.expirationTime;
      if (!expirationTime) {
        return false;
      }

      const expTime = new Date(expirationTime).getTime();
      if (now > expTime) {
        // Token naturally expired
        return false;
      }

      // Update cache for future lookups
      revokedTokensCache.set(sessionId, expTime);
      return true;
    } catch {
      // Malformed entry, treat as not revoked
      return false;
    }
  } catch (e) {
    console.error("[TokenRevocation] Database lookup failed:", e);
    // Fail safely: if we can't check the database, allow the token
    // (better to allow than block all users on database error)
    return false;
  }
}

/**
 * Cleanup job: Remove expired entries from database and cache
 * Runs every 10 minutes to prevent unbounded growth
 */
export function startTokenRevocationCleanup(): void {
  const CLEANUP_INTERVAL = 10 * 60 * 1000; // 10 minutes

  const interval = setInterval(async () => {
    try {
      const now = new Date();

      // Clean cache
      let cacheCleanedCount = 0;
      for (const [sessionId, expirationTime] of revokedTokensCache.entries()) {
        if (now.getTime() > expirationTime) {
          revokedTokensCache.delete(sessionId);
          cacheCleanedCount++;
        }
      }

      // Clean database (keep only recent revocations for audit trail)
      const cutoffDate = new Date(now.getTime() - 24 * 60 * 60 * 1000); // 24 hours
      const result = await prisma.auditLog.deleteMany({
        where: {
          action: "TOKEN_REVOKED",
          timestamp: { lt: cutoffDate },
        },
      });

      if (cacheCleanedCount > 0 || result.count > 0) {
        console.log(
          `[TokenRevocation] Cleanup: ${cacheCleanedCount} cache entries, ${result.count} DB entries removed ` +
          `(cache size: ${revokedTokensCache.size})`
        );
      }
    } catch (e) {
      console.error("[TokenRevocation] Cleanup failed:", e);
      // Continue even if cleanup fails
    }
  }, CLEANUP_INTERVAL);

  // Unref the interval so it doesn't keep the process alive
  if (typeof interval.unref === "function") {
    interval.unref();
  }
}

/**
 * Get statistics about revoked tokens (for monitoring)
 */
export function getRevocationStats(): {
  totalRevokedInCache: number;
  cacheInitialized: boolean;
  memoryEstimate: string;
} {
  // Rough memory estimate: 50 bytes per entry + Map overhead
  const memoryBytes = revokedTokensCache.size * 50 + 1024;
  const memoryMB = (memoryBytes / 1024 / 1024).toFixed(2);

  return {
    totalRevokedInCache: revokedTokensCache.size,
    cacheInitialized,
    memoryEstimate: `~${memoryMB}MB`,
  };
}

/**
 * Clear all revoked tokens (for testing only, not recommended in production)
 */
export function clearRevokedTokens(): void {
  if (process.env.NODE_ENV !== "test") {
    console.warn("[TokenRevocation] Clearing revoked tokens in non-test environment");
  }
  revokedTokensCache.clear();
  cacheInitialized = false;
}
