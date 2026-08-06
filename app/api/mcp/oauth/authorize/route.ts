/**
 * Endpoint d'autorització OAuth (GET). Valida els paràmetres i, si el client i
 * el redirect_uri són de confiança (registrats), delega a la sessió NextAuth
 * existent: sense sessió → /login (que hi torna via callbackUrl); amb sessió →
 * pantalla de consentiment (/oauth/consent).
 *
 * Seguretat: si client_id o redirect_uri NO són vàlids, mai redirigim (evita
 * open-redirect) — es respon amb un error pla. Per a la resta d'errors, un cop
 * el redirect_uri és de confiança, es reporten via redirect amb `error=...`
 * tal com exigeix OAuth 2.1.
 */
import { NextRequest, NextResponse } from "next/server";
import { getClient } from "@/lib/mcp-oauth";
import { errorResponse, getPublicOrigin } from "@/lib/api-utils";

export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const clientId = params.get("client_id");
  const redirectUri = params.get("redirect_uri");

  if (!clientId) return errorResponse("Falta client_id", "invalid_request", 400);

  const client = await getClient(clientId);
  if (!client) return errorResponse("Client desconegut", "invalid_client", 400);

  if (!redirectUri || !client.redirectUris.includes(redirectUri)) {
    return errorResponse("redirect_uri no registrat per a aquest client", "invalid_request", 400);
  }

  // A partir d'aquí redirectUri és de confiança: errors posteriors es reporten allà.
  function redirectWithError(error: string, description: string): NextResponse {
    const url = new URL(redirectUri!);
    url.searchParams.set("error", error);
    url.searchParams.set("error_description", description);
    const state = params.get("state");
    if (state) url.searchParams.set("state", state);
    return NextResponse.redirect(url);
  }

  if (params.get("response_type") !== "code") {
    return redirectWithError("unsupported_response_type", "Només s'admet response_type=code");
  }
  if (!params.get("code_challenge") || params.get("code_challenge_method") !== "S256") {
    return redirectWithError("invalid_request", "Cal PKCE amb code_challenge_method=S256");
  }

  // IMPORTANT: mai req.nextUrl.origin — darrere del reverse proxy de Docker reflecteix
  // l'adreça interna (p.ex. 0.0.0.0:3000), no el domini públic (ac-clio.cat).
  const consentUrl = new URL("/oauth/consent", getPublicOrigin(req));
  consentUrl.search = params.toString();

  return NextResponse.redirect(consentUrl);
}
