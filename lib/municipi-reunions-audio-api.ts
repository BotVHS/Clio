/**
 * Reunions — utilitats de les rutes d'àudio i transcripció: respostes JSON
 * sempre amb `Cache-Control: private, no-store` i traducció de ReunioError.
 * NOMÉS servidor.
 */

import { NextResponse } from "next/server";
import { NO_STORE } from "./municipi-reunions-access";
import { ReunioError } from "./municipi-reunions-server";
import { logger } from "./logger";

export function jsonNoStore(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: NO_STORE });
}

export function errorNoStore(message: string, code: string, status: number): NextResponse {
  return NextResponse.json({ error: message, code }, { status, headers: NO_STORE });
}

/** ReunioError → resposta JSON; la resta, 500 genèric (registrat). */
export function respostaError(err: unknown, context: string): NextResponse {
  if (err instanceof ReunioError) return errorNoStore(err.message, err.code, err.status);
  logger.error({ err }, `[reunions] ${context}`);
  return errorNoStore("Error intern del servidor", "INTERNAL_ERROR", 500);
}

