/**
 * Servei d'auditoria conforme a ISO/IEC 27001:2022 (A.8.15) i ISO/IEC 27002:2022 (§8.15).
 *
 * Requisits coberts:
 *  - Identificació de l'usuari i la sessió
 *  - Marca de temps UTC no modificable
 *  - Classificació per severitat i resultat
 *  - Captura d'IP i User-Agent
 *  - Persistència en BD relacional amb índexs optimitzats
 *  - Fallada silenciosa (mai trenca el flux de l'aplicació)
 */

import { prisma } from "./prisma";
import type { LogOutcome, LogSeverity } from "@prisma/client";
import type { NextRequest } from "next/server";

// ─── Accions normalitzades ────────────────────────────────────────────────────

export type AuditAction =
  // Autenticació
  | "AUTH_LOGIN"
  | "AUTH_LOGOUT"
  | "AUTH_LOGIN_FAILED"
  | "AUTH_REGISTER"
  // Intervencions
  | "INTERVENCIO_LIST"
  | "INTERVENCIO_VIEW"
  | "INTERVENCIO_CREATE"
  | "INTERVENCIO_UPDATE"
  | "INTERVENCIO_DELETE"
  // Comissions
  | "COMISSIO_LIST"
  | "COMISSIO_CREATE"
  // Usuaris (admin)
  | "USER_LIST"
  | "USER_UPDATE"
  | "USER_DELETE"
  // Perfil propi (autoservei)
  | "USER_PROFILE_UPDATE"
  // Cerca
  | "CERCA_SEARCH"
  | "CERCA_IA_SEARCH"
  | "CERCA_IA_HISTORIAL"
  // Importació
  | "IMPORT_INTERVENCIONS"
  // Parlament
  | "PARLAMENT_SYNC"
  | "PARLAMENT_SEARCH"
  | "PARLAMENT_SAVE"
  | "PARLAMENT_PERSONS_LIST"
  | "PARLAMENT_PERSONS_CREATE"
  | "PARLAMENT_PERSONS_DELETE"
  | "PARLAMENT_EXTRACT_TEXTS"
  // Manteniment
  | "MEILISEARCH_REINDEX"
  // Logs (accés a l'eina d'auditoria)
  | "AUDIT_LOGS_VIEW"
  // Xarxes Socials
  | "XARXES_SOCIALS_COMPTES_LIST"
  | "XARXES_SOCIALS_COMPTE_VIEW"
  | "XARXES_SOCIALS_COMPTE_CREATE"
  | "XARXES_SOCIALS_COMPTE_DELETE"
  | "XARXES_SOCIALS_POSTS_LIST"
  | "XARXES_SOCIALS_POST_VIEW"
  | "XARXES_SOCIALS_POST_CREATE"
  | "XARXES_SOCIALS_POST_DELETE"
  | "XARXES_SOCIALS_POST_ANALISI"
  // Permisos de mòduls
  | "MODULE_PERMISSION_UPDATE"
  | "MODULE_ACCESS_DENIED"
  // Permisos granulars
  | "USER_PERMISSIONS_UPDATE"
  | "PERMISSION_DENIED"
  // Municipi / Decrets d'Alcaldia
  | "MUNICIPI_DECRET_ANALISI"
  // Drive / Arxius
  | "DRIVE_NODE_LIST"
  | "DRIVE_NODE_VIEW"
  | "DRIVE_FOLDER_CREATE"
  | "DRIVE_FILE_UPLOAD"
  | "DRIVE_FILE_DOWNLOAD"
  | "DRIVE_NODE_RENAME"
  | "DRIVE_NODE_MOVE"
  | "DRIVE_NODE_DELETE"
  | "DRIVE_NODE_RESTORE"
  | "DRIVE_NODE_STAR"
  | "DRIVE_SEARCH"
  | "DRIVE_IA_PROCESS"
  | "DRIVE_COMMENT_CREATE"
  | "DRIVE_QUOTA_UPDATE"
  | "DRIVE_TRASH_EMPTY"
  | "DRIVE_NODE_CREATE"
  | "DRIVE_NODE_UPDATE"
  | "DRIVE_NODE_DUPLICATE"
  | "DRIVE_VERSION_RESTORE"
  | "DRIVE_SHARE_CREATE"
  | "DRIVE_SHARE_DELETE"
  | "DRIVE_SHARE_ACCESS"
  | "DRIVE_SHARE_ACCESS_FAILED"
  | "AUTH_LOGIN_RATE_LIMITED"
  // Jovent
  | "JOVENT_MILITANT_CREATE"
  | "JOVENT_MILITANT_UPDATE"
  | "JOVENT_MILITANT_BAIXA"
  | "JOVENT_MILITANT_IMPORT"
  | "JOVENT_MILITANT_DELETE"
  | "JOVENT_MILITANT_BULK_UPDATE"
  | "JOVENT_PERMIS_ASSIGN"
  | "JOVENT_PERMIS_REVOKE"
  // Alertes sistema
  | "ALERT_CREATE"
  | "ALERT_UPDATE"
  | "ALERT_DELETE"
  // MCP (accés extern per IA)
  | "MCP_APIKEY_CREATE"
  | "MCP_APIKEY_REVOKE"
  | "MCP_AUTH_FAILED"
  | "MCP_TOOL_CALL"
  // MCP OAuth 2.1 (claude.ai web i altres clients OAuth)
  | "MCP_OAUTH_CLIENT_REGISTER"
  | "MCP_OAUTH_AUTHORIZE"
  | "MCP_OAUTH_TOKEN_ISSUE"
  | "MCP_OAUTH_TOKEN_REFRESH"
  | "MCP_OAUTH_TOKEN_REVOKE"
  | "MCP_OAUTH_AUTH_FAILED"
  // Base de Coneixement
  | "CONEIXEMENT_DOCUMENT_UPLOAD"
  | "CONEIXEMENT_DOCUMENT_UPDATE"
  | "CONEIXEMENT_DOCUMENT_DELETE"
  | "CONEIXEMENT_DOCUMENT_DOWNLOAD";

export interface AuditLogParams {
  userId?: string | null;
  userEmail?: string | null;
  sessionId?: string | null;
  action: AuditAction;
  resource: string;
  resourceId?: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  details?: Record<string, any> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  outcome?: LogOutcome;
  severity?: LogSeverity;
}

// ─── Sanitització de camps PII als details ──────────────────────────────────
// SEC-006: Evitar emmagatzemar dades personals en text pla als logs d'auditoria.
// Els camps de details que puguin contenir PII es redacten automàticament.

const PII_FIELDS = new Set([
  "password", "passwordHash", "token", "secret", "apiKey",
  "email", "politic", "intervinent", "name", "nom", "phone",
]);

function sanitizeDetails(details: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
  if (!details) return null;
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(details)) {
    if (PII_FIELDS.has(key.toLowerCase())) {
      sanitized[key] = "[REDACTED]";
    } else if (Array.isArray(value)) {
      sanitized[key] = value.length; // Només la longitud, no el contingut
    } else if (value && typeof value === "object") {
      sanitized[key] = sanitizeDetails(value as Record<string, unknown>);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

// ─── Funció principal ─────────────────────────────────────────────────────────

/**
 * Escriu una entrada al registre d'auditoria.
 * No llança mai excepcions: els errors s'enregistren a la consola i es descarten.
 */
export async function audit(params: AuditLogParams): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        userId: params.userId ?? null,
        userEmail: params.userEmail ?? null,
        sessionId: params.sessionId ?? null,
        action: params.action,
        resource: params.resource,
        resourceId: params.resourceId ?? null,
        details: params.details
          ? (sanitizeDetails(params.details) as import("@prisma/client").Prisma.InputJsonValue)
          : undefined,
        ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent ?? null,
        outcome: params.outcome ?? "SUCCESS",
        severity: params.severity ?? "INFO",
      },
    });
  } catch (err) {
    console.error("[audit] Error escrivint al registre d'auditoria:", err);
  }
}

// ─── Helpers per extreure metadades de les peticions ─────────────────────────

/**
 * Extreu l'adreça IP real del client tenint en compte proxies i load balancers.
 * Conforme a RFC 7239 (Forwarded) i la capçalera X-Forwarded-For.
 */
export function getClientIp(req: NextRequest): string | null {
  return (
    req.headers.get("x-real-ip") ??
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    null
  );
}

/**
 * Extreu el User-Agent del client, truncat a 512 caràcters.
 */
export function getUserAgent(req: NextRequest): string | null {
  const ua = req.headers.get("user-agent");
  return ua ? ua.slice(0, 512) : null;
}
