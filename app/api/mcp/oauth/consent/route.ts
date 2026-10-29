/**
 * Processa la decisió de l'usuari a /oauth/consent. Requereix sessió NextAuth
 * (el middleware ja ho garanteix per a aquesta ruta, no és a PUBLIC_PATHS).
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { getClient, createAuthorizationCode } from "@/lib/mcp-oauth";
import { audit } from "@/lib/audit-logger";
import { ClauMcpError, scopeAmbPermisos, validarPermisosUsuari } from "@/lib/mcp-claus";
import { PLANTILLES_PERMISOS, permisosAScope } from "@/lib/mcp-permisos";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  // Concedir accés OAuth MCP en nom d'un altre: mai mentre un MASTER impersona
  // (aquesta ruta queda fora del bloqueig del middleware perquè /api/mcp és pública)
  if (session.user.impersonador) return errorResponse("Acció no permesa mentre impersones un usuari", "FORBIDDEN", 403);

  const form = await req.formData();
  const clientId = String(form.get("client_id") ?? "");
  const redirectUri = String(form.get("redirect_uri") ?? "");
  const codeChallenge = String(form.get("code_challenge") ?? "");
  const state = String(form.get("state") ?? "") || undefined;
  const scope = String(form.get("scope") ?? "") || undefined;
  const resource = String(form.get("resource") ?? "") || undefined;
  const decision = String(form.get("decision") ?? "");

  const client = await getClient(clientId);
  if (!client || !redirectUri || !client.redirectUris.includes(redirectUri)) {
    return errorResponse("Sol·licitud invàlida", "invalid_request", 400);
  }

  if (decision !== "allow") {
    const url = new URL(redirectUri);
    url.searchParams.set("error", "access_denied");
    if (state) url.searchParams.set("state", state);
    return NextResponse.redirect(url, 303);
  }

  // Permisos triats per l'usuari a la pantalla de consentiment (sense JS: només lectura)
  const u = session.user;
  let permisos;
  try {
    const raw = form.get("permisos");
    permisos = await validarPermisosUsuari(
      { id: u.id, email: u.email, name: u.name ?? "", role: u.role },
      typeof raw === "string" && raw ? JSON.parse(raw) : PLANTILLES_PERMISOS.find((p) => p.id === "lectura")!.permisos
    );
  } catch (e) {
    if (e instanceof ClauMcpError || e instanceof SyntaxError) return errorResponse(e instanceof ClauMcpError ? e.message : "Permisos no vàlids", "invalid_request", 400);
    throw e;
  }
  const scopeFinal = scopeAmbPermisos(scope, permisos);

  const code = await createAuthorizationCode({
    clientId, userId: session.user.id, redirectUri, codeChallenge, scope: scopeFinal, resource,
  });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "MCP_OAUTH_AUTHORIZE",
    resource: "McpOAuthClient",
    resourceId: clientId,
    details: { clientName: client.clientName, abast: permisosAScope(permisos) },
    outcome: "SUCCESS",
    severity: "INFO",
  }).catch(() => null);

  const url = new URL(redirectUri);
  url.searchParams.set("code", code);
  if (state) url.searchParams.set("state", state);
  return NextResponse.redirect(url, 303);
}
