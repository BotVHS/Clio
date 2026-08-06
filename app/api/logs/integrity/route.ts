/**
 * GET /api/logs/integrity
 *
 * Verificació de la integritat del registre d'auditoria — ISO/IEC 27001:2022 A.8.15.
 * Recorre la cadena de signatures HMAC i detecta si alguna entrada ha estat
 * modificada o eliminada. Només accessible per a administradors.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { verifyLogSignature, validateIntegritySetup } from "@/lib/audit-log-integrity";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN") {
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "AUDIT_INTEGRITY_CHECK",
      resource: "AuditLog",
      details: { reason: "FORBIDDEN" },
      outcome: "FAILURE",
      severity: "CRITICAL",
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });
    return errorResponse("Accés restringit", "FORBIDDEN", 403);
  }

  const setup = validateIntegritySetup();
  if (!setup.configured) {
    return NextResponse.json({
      configured: false,
      message: "La verificació d'integritat no està configurada (falta ENCRYPTION_KEY).",
      detall: setup.message,
    });
  }

  const limit = Math.min(5000, Math.max(1, parseInt(new URL(req.url).searchParams.get("limit") || "1000", 10) || 1000));

  // Es verifiquen les entrades més recents, en ordre cronològic ascendent
  const recent = await prisma.auditLog.findMany({
    orderBy: { timestamp: "desc" },
    take: limit,
    select: {
      id: true, timestamp: true, userId: true, action: true, resource: true,
      resourceId: true, outcome: true, severity: true,
      signature: true, previousSignature: true,
    },
  });
  const entries = recent.reverse();

  const tampered: Array<{ id: string; timestamp: string; action: string; reason: string }> = [];
  let verified = 0;
  let unsigned = 0;
  let expectedPrevious: string | null = null;

  for (const e of entries) {
    if (!e.signature) {
      unsigned++;
      continue;
    }

    const signatureValid = verifyLogSignature(
      {
        id: e.id,
        timestamp: e.timestamp,
        userId: e.userId ?? undefined,
        action: e.action,
        resource: e.resource,
        resourceId: e.resourceId ?? undefined,
        outcome: e.outcome,
        severity: e.severity,
        previousSignature: e.previousSignature ?? undefined,
      },
      e.signature
    );

    if (!signatureValid) {
      tampered.push({
        id: e.id,
        timestamp: e.timestamp.toISOString(),
        action: e.action,
        reason: "La signatura no coincideix amb el contingut de l'entrada",
      });
    } else if (expectedPrevious !== null && e.previousSignature !== expectedPrevious) {
      // La signatura és vàlida però trenca la cadena → falta alguna entrada intermèdia
      tampered.push({
        id: e.id,
        timestamp: e.timestamp.toISOString(),
        action: e.action,
        reason: "Cadena trencada: possible eliminació d'entrades anteriors",
      });
    } else {
      verified++;
    }

    expectedPrevious = e.signature;
  }

  const intact = tampered.length === 0;

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: intact ? "AUDIT_INTEGRITY_CHECK" : "AUDIT_TAMPERING_DETECTED",
    resource: "AuditLog",
    details: { analitzades: entries.length, verificades: verified, senseSignatura: unsigned, sospitoses: tampered.length },
    outcome: intact ? "SUCCESS" : "FAILURE",
    severity: intact ? "INFO" : "CRITICAL",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return NextResponse.json({
    configured: true,
    intact,
    analitzades: entries.length,
    verificades: verified,
    /** Entrades anteriors a l'activació de la signatura (no verificables) */
    senseSignatura: unsigned,
    sospitoses: tampered.slice(0, 100),
  });
}
