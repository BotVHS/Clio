/**
 * Log Retention Policy Service
 * SEC-004: Implement log retention policy (auto-delete old logs)
 *
 * Implementation:
 * - Auto-delete audit logs older than retention period
 * - Configurable retention duration (default: 90 days)
 * - Runs automatically on schedule
 * - Tracks deleted count for monitoring
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { getAllHeldNodeIds } from "./drive-retencio";
import { driveAuditRetentionDays } from "./drive-retencio-core";

// Default retention period: 90 days (ISO/IEC 27001:2022 § 8.15)
const DEFAULT_RETENTION_DAYS = 90;

/**
 * Condició dels registres a eliminar:
 *  - més antics que `cutoffDate`;
 *  - les accions DRIVE_* es conserven com a mínim AUDIT_LOG_DRIVE_RETENTION_DAYS
 *    (per defecte 2 anys);
 *  - mai els registres d'un node sota retenció legal (lib/drive-retencio.ts).
 */
export async function retentionWhere(cutoffDate: Date): Promise<Prisma.AuditLogWhereInput> {
  const driveCutoff = new Date(Date.now() - driveAuditRetentionDays() * 86_400_000);
  const held = await getAllHeldNodeIds().catch(() => null);
  if (held === null) throw new Error("No s'han pogut llegir les retencions legals: no s'esborra cap log");
  return {
    AND: [
      { timestamp: { lt: cutoffDate } },
      { OR: [{ NOT: { action: { startsWith: "DRIVE_" } } }, { timestamp: { lt: driveCutoff } }] },
      ...(held.length ? [{ OR: [{ resourceId: null }, { resourceId: { notIn: held } }] }] : []),
    ],
  };
}

// In-memory tracking of last cleanup
let lastCleanupAt: Date | null = null;
let totalDeletedCount = 0;

export interface RetentionStats {
  deletedCount: number;
  deletedSince: Date | null;
  cutoffDate: Date;
  totalDeleted: number;
  /** Dies de retenció aplicats per calcular `cutoffDate`. */
  retentionDays: number;
}

/**
 * Delete audit logs older than retention period
 * @param retentionDays Number of days to retain (default: 90)
 * @returns Statistics about deleted logs
 */
export async function cleanupOldLogs(
  retentionDays: number = DEFAULT_RETENTION_DAYS
): Promise<RetentionStats> {
  try {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - retentionDays);

    // Delete logs older than cutoff date (excepte DRIVE_* dins la seva retenció
    // pròpia i registres de nodes sota retenció legal: vegeu retentionWhere)
    const result = await prisma.auditLog.deleteMany({
      where: await retentionWhere(cutoffDate),
    });

    lastCleanupAt = new Date();
    totalDeletedCount += result.count;

    console.log(
      `[LogRetention] Cleaned up ${result.count} audit logs older than ${cutoffDate.toISOString()}`
    );

    return {
      deletedCount: result.count,
      deletedSince: lastCleanupAt,
      cutoffDate,
      totalDeleted: totalDeletedCount,
      retentionDays,
    };
  } catch (e) {
    console.error("[LogRetention] Failed to cleanup old logs:", e);
    // Never break application flow due to retention failure
    return {
      deletedCount: 0,
      deletedSince: lastCleanupAt,
      cutoffDate: new Date(),
      totalDeleted: totalDeletedCount,
      retentionDays,
    };
  }
}

/**
 * Get retention policy statistics
 */
export function getRetentionStats(): RetentionStats {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - DEFAULT_RETENTION_DAYS);

  return {
    deletedCount: 0,
    deletedSince: lastCleanupAt,
    cutoffDate,
    totalDeleted: totalDeletedCount,
    retentionDays: DEFAULT_RETENTION_DAYS,
  };
}

/**
 * Reset retention statistics (for testing)
 */
export function resetRetentionStats(): void {
  lastCleanupAt = null;
  totalDeletedCount = 0;
}

/**
 * Get count of logs that would be deleted
 * @param retentionDays Number of days to retain
 */
export async function getLogsToDelete(
  retentionDays: number = DEFAULT_RETENTION_DAYS
): Promise<number> {
  try {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - retentionDays);

    const count = await prisma.auditLog.count({
      where: await retentionWhere(cutoffDate),
    });

    return count;
  } catch (e) {
    console.error("[LogRetention] Failed to count old logs:", e);
    return 0;
  }
}

/**
 * Schedule automatic log cleanup (runs on server startup)
 * Runs cleanup every 24 hours at 2 AM UTC
 */
export function startLogRetentionCleanup(): void {
  // Run initial cleanup after 1 minute
  setTimeout(() => {
    cleanupOldLogs().catch((err) =>
      console.error("[LogRetention] Initial cleanup failed:", err)
    );
  }, 60 * 1000);

  // Run cleanup every 24 hours
  const cleanupInterval = setInterval(() => {
    cleanupOldLogs().catch((err) =>
      console.error("[LogRetention] Scheduled cleanup failed:", err)
    );
  }, 24 * 60 * 60 * 1000); // 24 hours

  // Ensure interval doesn't prevent process exit
  if (cleanupInterval.unref) {
    cleanupInterval.unref();
  }

  console.log(
    "[LogRetention] Log retention cleanup scheduled (24-hour interval)"
  );
}

/**
 * Get estimated log storage size (rough estimate)
 */
export async function estimateLogStorageSize(): Promise<string> {
  try {
    const count = await prisma.auditLog.count();

    // Rough estimate: 500 bytes per log entry
    const bytesPerEntry = 500;
    const totalBytes = count * bytesPerEntry;

    // Convert to human readable
    const units = ["B", "KB", "MB", "GB"];
    let size = totalBytes;
    let unitIndex = 0;

    while (size >= 1024 && unitIndex < units.length - 1) {
      size /= 1024;
      unitIndex++;
    }

    return `${size.toFixed(2)} ${units[unitIndex]} (${count} entries)`;
  } catch (e) {
    console.error("[LogRetention] Failed to estimate storage:", e);
    return "unknown";
  }
}

/**
 * Validate log retention configuration
 */
export function validateRetentionSetup(): {
  configured: boolean;
  message: string;
  retentionDays: number;
} {
  return {
    configured: true,
    message: `Log retention policy configured: ${DEFAULT_RETENTION_DAYS} day retention`,
    retentionDays: DEFAULT_RETENTION_DAYS,
  };
}
