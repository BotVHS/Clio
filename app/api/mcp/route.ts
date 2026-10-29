/**
 * Endpoint MCP (Streamable HTTP, sense estat): autentica la petició (clau API o
 * token OAuth, lib/mcp-auth.ts), calcula què pot fer l'usuari i crea el servidor
 * amb les eines (lib/mcp-servidor.ts). Totes les eines passen per l'embolcall
 * comú (lib/mcp-registre.ts): abast de la clau, límits, errors i mètriques.
 */

import { NextRequest, NextResponse } from "next/server";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authenticateMcpRequest } from "@/lib/mcp-auth";
import { capacitatsUsuari } from "@/lib/mcp-capacitats";
import { buildServer } from "@/lib/mcp-servidor";
import { getPublicOrigin } from "@/lib/api-utils";
import { getClientIp, getUserAgent } from "@/lib/audit-logger";
import { logger } from "@/lib/logger";

function jsonRpcError(status: number, message: string, headers?: Record<string, string>) {
  return NextResponse.json(
    { jsonrpc: "2.0", error: { code: -32000, message }, id: null },
    { status, headers }
  );
}

async function handle(req: NextRequest): Promise<Response> {
  const auth = await authenticateMcpRequest(req);
  if (!auth) {
    // RFC 9728 §5.1: apunta els clients OAuth compatibles cap a les metadades
    // del recurs protegit perquè puguin descobrir l'Authorization Server automàticament.
    const resourceMetadataUrl = `${getPublicOrigin(req)}/.well-known/oauth-protected-resource`;
    return jsonRpcError(
      401,
      "Autenticació absent, invàlida o revocada. Genera una clau des de 'El meu compte → MCP' o connecta amb OAuth.",
      { "WWW-Authenticate": `Bearer resource_metadata="${resourceMetadataUrl}"` }
    );
  }

  // Optimització de context: si falla, no s'amaga cap eina (cada eina comprova els permisos igualment)
  const capacitats = await capacitatsUsuari(auth.user).catch((err) => {
    logger.warn({ err: err instanceof Error ? err.message : String(err) }, "[mcp] no s'han pogut calcular les capacitats de l'usuari");
    return null;
  });
  const { server } = buildServer({
    auth,
    capacitats,
    peticio: { origin: getPublicOrigin(req), ipAddress: getClientIp(req), userAgent: getUserAgent(req) },
  });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  await server.connect(transport);
  return transport.handleRequest(req);
}

export async function POST(req: NextRequest) {
  return handle(req);
}

export async function GET(req: NextRequest) {
  return handle(req);
}

export async function DELETE(req: NextRequest) {
  return handle(req);
}
