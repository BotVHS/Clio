/**
 * RFC 7009 — Token Revocation. Sempre respon 200 si l'autenticació del client
 * és correcta, independentment que el token existeixi o ja estigués revocat.
 */
import { NextRequest, NextResponse } from "next/server";
import { revokeOAuthToken, oauthErrorResponse, OAuthError } from "@/lib/mcp-oauth";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/audit-logger";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req) ?? "unknown";
  const rl = checkRateLimit(`mcp-oauth-revoke:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return oauthErrorResponse(new OAuthError("invalid_request", "Massa peticions de revocació. Torna-ho a provar més tard.", 429));
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return oauthErrorResponse(new OAuthError("invalid_request", "Cos invàlid — cal application/x-www-form-urlencoded."));
  }

  const clientId = String(form.get("client_id") ?? "");
  const clientSecret = form.get("client_secret") ? String(form.get("client_secret")) : undefined;
  const token = String(form.get("token") ?? "");

  try {
    await revokeOAuthToken(clientId, clientSecret, token);
    return new NextResponse(null, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return oauthErrorResponse(e);
  }
}
