/**
 * Embolcall de les rutes /api/investigacio/*: permís, lectura del cos, auditoria de
 * les escriptures i errors llegibles (ErrorInvestigacio, bloqueig de datoscif, zod).
 */

import { NextRequest, NextResponse } from "next/server";
import type { Session } from "next-auth";
import { ZodError } from "zod";
import { errorResponse, zodErrorResponse } from "../api-utils";
import { checkPermission } from "../api-permissions";
import { audit, getClientIp, getUserAgent, type AuditAction } from "../audit-logger";
import type { PermLevel } from "../permissions-catalog";
import { DatoscifBloquejat } from "./datoscif-parse";
import { ErrorInvestigacio } from "./servei";

export interface CtxRuta {
  req: NextRequest;
  user: Session["user"];
  body: unknown;
  /** Deixa constància a l'auditoria (INVESTIGACIO_<ACCIO>) */
  auditar: (accio: string, resourceId?: string | null, details?: Record<string, unknown>) => Promise<void>;
}

export function ruta(clau: string, nivell: PermLevel, fn: (ctx: CtxRuta) => Promise<unknown>) {
  return async (req: NextRequest) => {
    const perm = await checkPermission(clau, nivell);
    if (!perm.ok) return perm.response;
    const user = perm.session.user;
    let body: unknown = null;
    if (req.method !== "GET" && req.method !== "HEAD") {
      const text = await req.text();
      if (text) {
        try {
          body = JSON.parse(text);
        } catch {
          return errorResponse("Cos de la petició invàlid", "VALIDATION_ERROR", 400);
        }
      }
    }
    const auditar: CtxRuta["auditar"] = (accio, resourceId, details) =>
      audit({
        userId: user.id, userEmail: user.email, action: `INVESTIGACIO_${accio}` as AuditAction, resource: "InvInvestigacio", resourceId: resourceId ?? null,
        details: details ?? null, ipAddress: getClientIp(req), userAgent: getUserAgent(req),
      }).catch(() => undefined);
    try {
      const r = await fn({ req, user, body, auditar });
      return r instanceof Response ? r : NextResponse.json(r ?? { ok: true });
    } catch (e) {
      if (e instanceof ZodError) return zodErrorResponse(e);
      if (e instanceof ErrorInvestigacio) return errorResponse(e.message, "INVESTIGACIO", e.status);
      if (e instanceof DatoscifBloquejat) return errorResponse(e.message, "DATOSCIF_BLOQUEJAT", 503);
      console.error("[investigacio]", e);
      return errorResponse("Error inesperat", "INTERNAL", 500);
    }
  };
}

/** Segment `[id]` de la ruta (les rutes de Next reben `params`, però l'embolcall només rep la petició) */
export function segment(req: NextRequest, despresDe: string): string {
  const parts = req.nextUrl.pathname.split("/");
  const i = parts.indexOf(despresDe);
  return decodeURIComponent(parts[i + 1] ?? "");
}
