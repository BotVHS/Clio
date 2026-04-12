/**
 * Token Revocation Service
 * SEC-001: Prevent session hijacking by revoking JWT tokens on logout
 *
 * Implementation: In-memory revocation list with optional Redis backend for multi-server
 * For single-server deployments, in-memory is sufficient and performant
 */

import { prisma } from "./prisma";

// In-memory revocation cache (sessionId -> expiration time)
// For production multi-server, use Redis with same interface
const revokedTokens = new Map<string, number>();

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

  // Add to revocation list
  revokedTokens.set(sessionId, expirationTime);

  // Audit the revocation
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
    console.error("[TokenRevocation] Failed to audit token revocation:", e);
    // Never break logout due to audit failure
  }
}

/**
 * Check if a token has been revoked
 * @param sessionId JWT 'sub' claim
 * @returns true if token is revoked, false if valid
 */
export function isTokenRevoked(sessionId: string | undefined): boolean {
  if (!sessionId) return false;

  const expirationTime = revokedTokens.get(sessionId);
  if (expirationTime === undefined) {
    return false; // Token not in revocation list
  }

  const now = Date.now();
  if (now > expirationTime) {
    // Token naturally expired, remove from revocation list
    revokedTokens.delete(sessionId);
    return false;
  }

  // Token is revoked and still within expiration window
  return true;
}

/**
 * Cleanup job: Remove expired entries from revocation list
 * Runs every 10 minutes to prevent unbounded memory growth
 *
 * For 10,000 revoked tokens: ~200KB memory usage
 * Cleanup removes 100s of expired entries per run
 */
export function startTokenRevocationCleanup(): void {
  const CLEANUP_INTERVAL = 10 * 60 * 1000; // 10 minutes
  const CLEANUP_BATCH_SIZE = 100; // Process up to 100 entries per cleanup

  const interval = setInterval(() => {
    const now = Date.now();
    let cleaned = 0;

    for (const [sessionId, expirationTime] of revokedTokens.entries()) {
      if (cleaned >= CLEANUP_BATCH_SIZE) break;

      if (now > expirationTime) {
        revokedTokens.delete(sessionId);
        cleaned++;
      }
    }

    if (cleaned > 0) {
      console.log(
        `[TokenRevocation] Cleaned ${cleaned} expired token entries (total in cache: ${revokedTokens.size})`
      );
    }
  }, CLEANUP_INTERVAL);

  // Unref the interval so it doesn't keep the process alive
  if (typeof interval.unref === 'function') {
    interval.unref();
  }

  return; // Return void, interval runs in background
}

/**
 * Get statistics about revoked tokens (for monitoring)
 */
export function getRevocationStats(): {
  totalRevoked: number;
  memoryEstimate: string;
} {
  // Rough memory estimate: 50 bytes per entry + Map overhead
  const memoryBytes = revokedTokens.size * 50 + 1024;
  const memoryMB = (memoryBytes / 1024 / 1024).toFixed(2);

  return {
    totalRevoked: revokedTokens.size,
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
  revokedTokens.clear();
}
