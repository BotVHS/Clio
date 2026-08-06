/**
 * RFC 8414 — OAuth 2.0 Authorization Server Metadata.
 * Permet a clients OAuth (claude.ai, etc.) descobrir automàticament els
 * endpoints d'autorització, token, registre i revocació de l'MCP de Clio.
 */
import { NextResponse } from "next/server";
import { getPublicOrigin } from "@/lib/api-utils";

export async function GET(req: Request) {
  const origin = getPublicOrigin(req);

  return NextResponse.json({
    issuer: origin,
    authorization_endpoint: `${origin}/api/mcp/oauth/authorize`,
    token_endpoint: `${origin}/api/mcp/oauth/token`,
    registration_endpoint: `${origin}/api/mcp/oauth/register`,
    revocation_endpoint: `${origin}/api/mcp/oauth/revoke`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["client_secret_post"],
    scopes_supported: ["mcp"],
    service_documentation: `${origin}/compte/mcp`,
  });
}
