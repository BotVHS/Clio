/**
 * RFC 7591 — Dynamic Client Registration.
 * Endpoint públic (sense sessió): qualsevol client OAuth (claude.ai, etc.) es
 * registra automàticament la primera vegada que es connecta.
 */
import { NextRequest, NextResponse } from "next/server";
import { registerClient, oauthErrorResponse, OAuthError } from "@/lib/mcp-oauth";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/audit-logger";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req) ?? "unknown";
  const rl = checkRateLimit(`mcp-oauth-register:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return oauthErrorResponse(new OAuthError("invalid_request", "Massa peticions de registre. Torna-ho a provar més tard.", 429));
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return oauthErrorResponse(new OAuthError("invalid_client_metadata", "Cos JSON invàlid."));
  }

  try {
    const client = await registerClient(body);
    return NextResponse.json(client, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return oauthErrorResponse(e);
  }
}
