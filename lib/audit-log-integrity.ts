/**
 * Audit Log Integrity Service
 * SEC-005: Detect audit log tampering with hash verification
 *
 * Implementation:
 * - Add HMAC-SHA256 signature to each audit log entry
 * - Verify integrity on access
 * - Detect unauthorized modifications
 * - Chain hashes for tamper-proof history
 */

import crypto from "crypto";

// Master key for HMAC (should be same as ENCRYPTION_KEY)
function getIntegrityKey(): Buffer {
  const key = process.env.ENCRYPTION_KEY;
  if (!key) {
    throw new Error(
      "ENCRYPTION_KEY not set. Generate with: openssl rand -hex 32"
    );
  }
  if (key.length !== 64) {
    throw new Error("ENCRYPTION_KEY must be 64 hex characters (32 bytes)");
  }
  return Buffer.from(key, "hex");
}

export interface AuditLogWithSignature {
  id: string;
  timestamp: Date;
  action: string;
  resource: string;
  outcome: string;
  signature: string; // HMAC-SHA256 of critical fields
  previousSignature?: string; // Hash of previous entry for chain
}

/**
 * Generate HMAC signature for audit log entry
 * @param entry Audit log entry data
 * @returns HMAC-SHA256 signature (hex)
 */
export function generateLogSignature(entry: {
  id: string;
  timestamp: Date;
  userId?: string;
  action: string;
  resource: string;
  resourceId?: string;
  outcome: string;
  severity: string;
  previousSignature?: string;
}): string {
  try {
    const key = getIntegrityKey();

    // Create canonical form of critical fields
    const canonical = [
      entry.id,
      entry.timestamp.toISOString(),
      entry.userId || "",
      entry.action,
      entry.resource,
      entry.resourceId || "",
      entry.outcome,
      entry.severity,
      entry.previousSignature || "GENESIS",
    ].join("|");

    // Generate HMAC-SHA256
    const hmac = crypto.createHmac("sha256", key);
    hmac.update(canonical);
    return hmac.digest("hex");
  } catch (e) {
    console.error("[AuditLogIntegrity] Failed to generate signature:", e);
    throw new Error(
      `Signature generation failed: ${e instanceof Error ? e.message : String(e)}`
    );
  }
}

/**
 * Verify integrity of audit log entry
 * @param entry Audit log with signature
 * @param expectedSignature Expected signature (from database)
 * @returns true if signature matches (entry not tampered)
 */
export function verifyLogSignature(
  entry: {
    id: string;
    timestamp: Date;
    userId?: string;
    action: string;
    resource: string;
    resourceId?: string;
    outcome: string;
    severity: string;
    previousSignature?: string;
  },
  expectedSignature: string
): boolean {
  try {
    const computedSignature = generateLogSignature(entry);
    return computedSignature === expectedSignature;
  } catch (e) {
    console.error("[AuditLogIntegrity] Failed to verify signature:", e);
    return false;
  }
}

/**
 * Detect if audit log has been tampered with
 * @param entry Audit log entry
 * @param storedSignature Signature from database
 * @returns Object indicating tampering detection
 */
export function detectTampering(
  entry: {
    id: string;
    timestamp: Date;
    userId?: string;
    action: string;
    resource: string;
    resourceId?: string;
    outcome: string;
    severity: string;
    previousSignature?: string;
  },
  storedSignature: string
): {
  tampered: boolean;
  reason?: string;
  computed?: string;
  stored?: string;
} {
  try {
    const computed = generateLogSignature(entry);
    const matches = computed === storedSignature;

    if (!matches) {
      console.warn(
        `[AuditLogIntegrity] Tampering detected in log ${entry.id}: signature mismatch`
      );
      return {
        tampered: true,
        reason: "Signature mismatch - entry may have been modified",
        computed,
        stored: storedSignature.substring(0, 16) + "...",
      };
    }

    return { tampered: false };
  } catch (e) {
    console.error("[AuditLogIntegrity] Failed to detect tampering:", e);
    return {
      tampered: true,
      reason: `Verification error: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
}

/**
 * Batch verify multiple log entries
 * @param entries Array of log entries with stored signatures
 * @returns Array of verification results
 */
export function batchVerifyLogs(
  entries: Array<{
    entry: {
      id: string;
      timestamp: Date;
      userId?: string;
      action: string;
      resource: string;
      resourceId?: string;
      outcome: string;
      severity: string;
      previousSignature?: string;
    };
    storedSignature: string;
  }>
): Array<{
  logId: string;
  tampered: boolean;
  reason?: string;
}> {
  return entries.map(({ entry, storedSignature }) => {
    const result = detectTampering(entry, storedSignature);
    return {
      logId: entry.id,
      tampered: result.tampered,
      reason: result.reason,
    };
  });
}

/**
 * Generate chain signature for consecutive logs
 * This creates a tamper-proof chain where each log references the previous
 * @param previousSignature Signature of previous log entry
 * @param currentEntry Current log entry
 * @returns Signature for current entry
 */
export function generateChainedSignature(
  previousSignature: string,
  currentEntry: {
    id: string;
    timestamp: Date;
    userId?: string;
    action: string;
    resource: string;
    resourceId?: string;
    outcome: string;
    severity: string;
  }
): string {
  try {
    const key = getIntegrityKey();

    // Include previous signature in canonical form for chaining
    const canonical = [
      currentEntry.id,
      currentEntry.timestamp.toISOString(),
      currentEntry.userId || "",
      currentEntry.action,
      currentEntry.resource,
      currentEntry.resourceId || "",
      currentEntry.outcome,
      currentEntry.severity,
      previousSignature,
    ].join("|");

    const hmac = crypto.createHmac("sha256", key);
    hmac.update(canonical);
    return hmac.digest("hex");
  } catch (e) {
    console.error("[AuditLogIntegrity] Failed to generate chained signature:", e);
    throw new Error(
      `Chained signature generation failed: ${e instanceof Error ? e.message : String(e)}`
    );
  }
}

/**
 * Validate integrity setup
 */
export function validateIntegritySetup(): {
  configured: boolean;
  message: string;
} {
  try {
    getIntegrityKey();
    return {
      configured: true,
      message: "Audit log integrity protection configured",
    };
  } catch (e) {
    return {
      configured: false,
      message: `Integrity protection not configured: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
}

/**
 * Hash a sequence of logs to create a Merkle tree root
 * Useful for verifying integrity of entire log set
 * @param logs Array of (id, signature) tuples
 * @returns Root hash of the tree
 */
export function computeLogsMerkleRoot(
  logs: Array<{ id: string; signature: string }>
): string {
  try {
    if (logs.length === 0) {
      return crypto.createHash("sha256").update("EMPTY").digest("hex");
    }

    const key = getIntegrityKey();
    let combined = "";

    for (const log of logs) {
      combined += log.id + ":" + log.signature + "|";
    }

    const hmac = crypto.createHmac("sha256", key);
    hmac.update(combined);
    return hmac.digest("hex");
  } catch (e) {
    console.error("[AuditLogIntegrity] Failed to compute Merkle root:", e);
    throw new Error(
      `Merkle root computation failed: ${e instanceof Error ? e.message : String(e)}`
    );
  }
}
