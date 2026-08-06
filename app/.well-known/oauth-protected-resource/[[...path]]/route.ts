/**
 * RFC 9728 — OAuth 2.0 Protected Resource Metadata.
 * Catch-all: alguns clients consulten `/.well-known/oauth-protected-resource`
 * (arrel) i d'altres el sufixen amb el path del recurs
 * (`/.well-known/oauth-protected-resource/api/mcp`) — ambdues formes retornen
 * la mateixa metadada, ja que Clio només exposa un recurs MCP (`/api/mcp`).
 */
import { NextResponse } from "next/server";
import { getPublicOrigin } from "@/lib/api-utils";

export async function GET(req: Request) {
  const origin = getPublicOrigin(req);

  return NextResponse.json({
    resource: `${origin}/api/mcp`,
    authorization_servers: [origin],
    bearer_methods_supported: ["header"],
    resource_name: "Clio — Corpus d'intervencions i Base de Coneixement",
    resource_documentation: `${origin}/compte/mcp`,
  });
}
