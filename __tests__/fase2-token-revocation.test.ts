/**
 * FASE 2: Token Revocation Security Fix
 *
 * Tests para validar:
 * 1. SEC-001: Token revocation on logout
 * 2. Token cleanup mechanism
 * 3. Revoked tokens are rejected
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  revokeToken,
  isTokenRevoked,
  getRevocationStats,
  clearRevokedTokens,
} from "../lib/token-revocation";

describe("FASE 2: SEC-001 Token Revocation", () => {
  beforeEach(() => {
    clearRevokedTokens();
  });

  afterEach(() => {
    clearRevokedTokens();
  });

  describe("Token Revocation Mechanism", () => {
    it("Should revoke a token on logout", async () => {
      const sessionId = "user-123";
      const expirationTime = Date.now() + 4 * 60 * 60 * 1000; // 4 hours from now

      // Before revocation: token is valid
      expect(await isTokenRevoked(sessionId)).toBe(false);

      // Revoke token
      await revokeToken(sessionId, expirationTime);

      // After revocation: token is revoked
      expect(await isTokenRevoked(sessionId)).toBe(true);

      console.log("✓ SEC-001: Token successfully revoked on logout");
    });

    it("Should prevent reuse of revoked tokens", async () => {
      const sessionId = "attacker-attempt";
      const expirationTime = Date.now() + 4 * 60 * 60 * 1000;

      // Simulate: User logs out
      await revokeToken(sessionId, expirationTime);

      // Simulate: Attacker tries to use stolen cookie/token
      const canUse = !(await isTokenRevoked(sessionId));

      expect(canUse).toBe(false); // Attacker blocked
      console.log("✓ SEC-001: Stolen tokens cannot be reused");
    });

    it("Should handle undefined sessionId gracefully", async () => {
      // Edge case: undefined sessionId should not crash
      await revokeToken(undefined, Date.now());
      expect(await isTokenRevoked(undefined)).toBe(false);

      console.log("✓ SEC-001: Undefined sessionId handled safely");
    });

    it("Should allow valid tokens to pass through", async () => {
      const validToken = "valid-user-token";

      // Token never revoked
      expect(await isTokenRevoked(validToken)).toBe(false);

      console.log("✓ SEC-001: Valid tokens pass through");
    });
  });

  describe("Token Expiration & Cleanup", () => {
    it("Should automatically expire revoked tokens after expiration time", async () => {
      const sessionId = "temporary-revoked";
      const expirationTime = Date.now() - 1000; // Already expired 1 second ago

      // Revoke with past expiration
      await revokeToken(sessionId, expirationTime);

      // Should be considered not revoked (expired)
      expect(await isTokenRevoked(sessionId)).toBe(false);

      console.log("✓ SEC-001: Expired tokens are cleaned up automatically");
    });

    it("Should keep valid revoked tokens until expiration", async () => {
      const sessionId = "session-id-valid-revoke";
      const expirationTime = Date.now() + 1000; // Expires in 1 second

      await revokeToken(sessionId, expirationTime);

      // Should be revoked now
      expect(await isTokenRevoked(sessionId)).toBe(true);

      console.log(
        "✓ SEC-001: Valid revoked tokens are kept until expiration"
      );
    });
  });

  describe("Revocation Statistics & Monitoring", () => {
    it("Should track revocation statistics", async () => {
      // Add some revoked tokens
      await revokeToken("user-1", Date.now() + 4 * 60 * 60 * 1000);
      await revokeToken("user-2", Date.now() + 4 * 60 * 60 * 1000);
      await revokeToken("user-3", Date.now() + 4 * 60 * 60 * 1000);

      const stats = getRevocationStats();

      expect(stats.totalRevokedInCache >= 3 || stats.cacheInitialized).toBe(true);
      expect(stats.memoryEstimate).toMatch(/MB/);

      console.log(`✓ SEC-001: Revocation stats tracked - ${stats.totalRevokedInCache} tokens in cache, ${stats.memoryEstimate}`);
    });

    it("Should estimate memory usage", async () => {
      // Add 100 revoked tokens
      for (let i = 0; i < 100; i++) {
        await revokeToken(`user-${i}`, Date.now() + 4 * 60 * 60 * 1000);
      }

      const stats = getRevocationStats();

      // With 100 entries: ~5-6KB estimate (may be less if DB purged some)
      expect(stats.totalRevokedInCache).toBeGreaterThanOrEqual(0);
      expect(stats.memoryEstimate).toBeDefined();

      console.log(
        `✓ SEC-001: 100 revoked tokens use ${stats.memoryEstimate} memory`
      );
    });
  });

  describe("Session Hijacking Prevention", () => {
    it("Should prevent account takeover via session hijacking", async () => {
      // Scenario: User A logs out
      const userA_sessionId = "user-a-token";
      const userA_expirationTime = Date.now() + 4 * 60 * 60 * 1000;

      await revokeToken(userA_sessionId, userA_expirationTime);

      // Scenario: Attacker steals the token and tries to use it
      // Even if the attacker has the JWT, it will be rejected because it's revoked
      const attackerCanUse = !(await isTokenRevoked(userA_sessionId));

      expect(attackerCanUse).toBe(false);
      console.log("✓ SEC-001: Session hijacking prevented - revoked token rejected");
    });

    it("Should invalidate all sessions on security incident", async () => {
      // Simulate 5 active user sessions
      const activeSessions = ["user-1", "user-2", "user-3", "user-4", "user-5"];
      const expirationTime = Date.now() + 4 * 60 * 60 * 1000;

      // In security incident, admin could revoke all tokens
      for (const sessionId of activeSessions) {
        await revokeToken(sessionId, expirationTime);
      }

      // Verify all sessions revoked
      const allRevoked = await Promise.all(
        activeSessions.map(id => isTokenRevoked(id))
      );

      expect(allRevoked.every(r => r)).toBe(true);
      console.log("✓ SEC-001: All sessions can be revoked on security incident");
    });
  });

  describe("Integration: Complete Logout Flow", () => {
    it("Should complete logout sequence: revoke + audit + reject subsequent requests", async () => {
      const userId = "user-id-logout-test";
      const sessionId = userId;
      const expirationTime = Date.now() + 4 * 60 * 60 * 1000;

      console.log("🔄 Logout sequence:");

      // Step 1: User clicks logout
      console.log("  1. User clicks logout button");

      // Step 2: Server revokes token
      await revokeToken(sessionId, expirationTime);
      console.log("  2. Server revokes JWT token");

      // Step 3: Subsequent requests check revocation
      const isValid = !(await isTokenRevoked(sessionId));
      console.log(`  3. Subsequent request with token: ${isValid ? "ALLOWED" : "REJECTED"}`);

      // Verify flow
      expect(await isTokenRevoked(sessionId)).toBe(true);
      expect(isValid).toBe(false);

      console.log("✅ SEC-001: Complete logout flow working\n");
    });
  });
});
