/**
 * Endpoint de token OAuth (POST, application/x-www-form-urlencoded). Gestiona
 * grant_type=authorization_code (amb PKCE) i grant_type=refresh_token (amb rotació).
 */
import { NextRequest, NextResponse } from "next/server";
import { exchangeAuthorizationCode, exchangeRefreshToken, oauthErrorResponse, OAuthError } from "@/lib/mcp-oauth";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/audit-logger";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req) ?? "unknown";
  const rl = checkRateLimit(`mcp-oauth-token:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return oauthErrorResponse(new OAuthError("invalid_request", "Massa peticions de token. Torna-ho a provar més tard.", 429));
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return oauthErrorResponse(new OAuthError("invalid_request", "Cos invàlid — cal application/x-www-form-urlencoded."));
  }

  const grantType = String(form.get("grant_type") ?? "");
  const clientId = String(form.get("client_id") ?? "");
  const clientSecret = form.get("client_secret") ? String(form.get("client_secret")) : undefined;

  try {
    if (grantType === "authorization_code") {
      const tokens = await exchangeAuthorizationCode({
        clientId,
        clientSecret,
        code: String(form.get("code") ?? ""),
        codeVerifier: form.get("code_verifier") ? String(form.get("code_verifier")) : undefined,
        redirectUri: form.get("redirect_uri") ? String(form.get("redirect_uri")) : undefined,
      });
      return NextResponse.json(tokens, { headers: { "Cache-Control": "no-store", Pragma: "no-cache" } });
    }

    if (grantType === "refresh_token") {
      const tokens = await exchangeRefreshToken({
        clientId,
        clientSecret,
        refreshToken: String(form.get("refresh_token") ?? ""),
      });
      return NextResponse.json(tokens, { headers: { "Cache-Control": "no-store", Pragma: "no-cache" } });
    }

    return oauthErrorResponse(new OAuthError("unsupported_grant_type", `grant_type '${grantType}' no suportat.`));
  } catch (e) {
    return oauthErrorResponse(e);
  }
}
