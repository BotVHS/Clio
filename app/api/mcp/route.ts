/**
 * Servidor MCP (Model Context Protocol) remot, de només lectura, sobre el
 * corpus d'intervencions parlamentàries i propostes de resolució, la Base de
 * Coneixement i els fitxers del Drive accessibles per a l'usuari.
 *
 * Pensat perquè un client extern (Claude Desktop/Code via `mcp-remote`, o
 * qualsevol altre client MCP compatible amb Streamable HTTP) pugui cercar i
 * llegir documents "en nom de" un usuari de Clio, respectant exactament els
 * seus permisos granulars i deixant traça a l'auditoria (vegeu lib/mcp-auth.ts
 * i lib/mcp-tools.ts).
 *
 * Cap eina d'aquest servidor escriu a la base de dades.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authenticateMcpRequest, checkMcpToolRateLimit } from "@/lib/mcp-auth";
import {
  cercaIntervencions, cercaBaseConeixement, obtenirDocument, llistarTemes, cercaArxius, llistarCarpeta, McpToolError,
} from "@/lib/mcp-tools";
import { getPublicOrigin } from "@/lib/api-utils";

function jsonRpcError(status: number, message: string, headers?: Record<string, string>) {
  return NextResponse.json(
    { jsonrpc: "2.0", error: { code: -32000, message }, id: null },
    { status, headers }
  );
}

function buildServer(user: { id: string; email: string; name: string; role: "ADMIN" | "ASSESSOR" | "COLLABORADOR" }, apiKeyId: string) {
  const server = new McpServer({ name: "clio-corpus", version: "1.0.0" });

  server.registerTool(
    "cerca_intervencions",
    {
      title: "Cerca semàntica d'intervencions i propostes",
      description:
        "Cerca semàntica (per significat, no per paraula exacta) sobre les intervencions parlamentàries i propostes de resolució del partit. Retorna els documents més rellevants amb un extracte curt; fes servir 'obtenir_document' per llegir el text complet d'un resultat concret.",
      inputSchema: {
        query: z.string().min(1).describe("Consulta en llenguatge natural (p.ex. 'habitatge de lloguer social')"),
        docType: z.enum(["intervencio", "proposta_resolucio", "totes"]).optional()
          .describe("Filtra per tipus de document. Per defecte 'totes'."),
        limit: z.number().int().min(1).max(30).optional().describe("Nombre màxim de resultats (per defecte 15, màxim 30)"),
      },
    },
    async ({ query, docType, limit }) => {
      if (!checkMcpToolRateLimit(apiKeyId)) {
        return { content: [{ type: "text", text: "Límit de peticions superat. Torna-ho a provar d'aquí una estona." }], isError: true };
      }
      try {
        const { hits } = await cercaIntervencions(user, apiKeyId, { query, docType, limit });
        return { content: [{ type: "text", text: JSON.stringify(hits, null, 2) }] };
      } catch (e) {
        return { content: [{ type: "text", text: e instanceof McpToolError ? e.message : "Error inesperat cercant." }], isError: true };
      }
    }
  );

  server.registerTool(
    "cerca_base_coneixement",
    {
      title: "Cerca semàntica a la Base de Coneixement",
      description:
        "Cerca semàntica sobre documents de referència pujats manualment (programa electoral, programa marc, notes de premsa i altres) i posts de xarxes socials marcats manualment per a la Base de Coneixement. Complementa 'cerca_intervencions' amb context addicional per redactar programes electorals o mocions. Retorna un extracte curt; fes servir 'obtenir_document' amb docType 'document_coneixement' o 'post_social' per llegir el text complet.",
      inputSchema: {
        query: z.string().min(1).describe("Consulta en llenguatge natural"),
        tipus: z.enum(["PROGRAMA_ELECTORAL", "PROGRAMA_MARC", "NOTA_PREMSA", "ALTRE", "tots"]).optional()
          .describe("Filtra per tipus de document. Per defecte 'tots'."),
        limit: z.number().int().min(1).max(30).optional().describe("Nombre màxim de resultats (per defecte 15, màxim 30)"),
      },
    },
    async ({ query, tipus, limit }) => {
      if (!checkMcpToolRateLimit(apiKeyId)) {
        return { content: [{ type: "text", text: "Límit de peticions superat. Torna-ho a provar d'aquí una estona." }], isError: true };
      }
      try {
        const { hits } = await cercaBaseConeixement(user, apiKeyId, { query, tipus, limit });
        return { content: [{ type: "text", text: JSON.stringify(hits, null, 2) }] };
      } catch (e) {
        return { content: [{ type: "text", text: e instanceof McpToolError ? e.message : "Error inesperat cercant." }], isError: true };
      }
    }
  );

  server.registerTool(
    "obtenir_document",
    {
      title: "Obtenir document complet",
      description: "Retorna el text complet i les metadades d'una intervenció, proposta de resolució, document de la Base de Coneixement, post de xarxes socials o fitxer del Drive ('drive_node'), a partir de l'id retornat per 'cerca_intervencions', 'cerca_base_coneixement', 'cerca_arxius' o 'llistar_carpeta'. Per a 'drive_node' el text extret es retorna per pàgines de 20.000 caràcters: si 'textSeguentOffset' no és null, torna a cridar amb 'offset' igual a aquest valor per llegir-ne la continuació.",
      inputSchema: {
        id: z.string().min(1),
        docType: z.enum(["intervencio", "proposta_resolucio", "document_coneixement", "post_social", "drive_node"]),
        offset: z.number().int().min(0).optional()
          .describe("Només per a docType 'drive_node': desplaçament en caràcters dins del text extret (per defecte 0)."),
      },
    },
    async ({ id, docType, offset }) => {
      if (!checkMcpToolRateLimit(apiKeyId)) {
        return { content: [{ type: "text", text: "Límit de peticions superat. Torna-ho a provar d'aquí una estona." }], isError: true };
      }
      try {
        const doc = await obtenirDocument(user, apiKeyId, { id, docType, offset });
        return { content: [{ type: "text", text: JSON.stringify(doc, null, 2) }] };
      } catch (e) {
        return { content: [{ type: "text", text: e instanceof McpToolError ? e.message : "Error inesperat obtenint el document." }], isError: true };
      }
    }
  );

  server.registerTool(
    "cerca_arxius",
    {
      title: "Cerca de fitxers al Drive",
      description:
        "Cerca fitxers i carpetes del Drive als quals l'usuari té accés (el seu Drive, l'Espai Comú i, per a administradors, tot). Combina cerca per paraula exacta (títols, números d'expedient, text literal) i cerca semàntica (per significat). Retorna la ruta de carpetes, el resum IA i un fragment on apareix la coincidència; fes servir 'obtenir_document' amb docType 'drive_node' per llegir el text extret complet.",
      inputSchema: {
        query: z.string().min(1).max(500).describe("Text a cercar (paraules exactes o consulta en llenguatge natural)"),
        carpetaId: z.string().min(1).optional()
          .describe("Restringeix la cerca al subarbre d'aquesta carpeta (id retornat per 'llistar_carpeta' o 'cerca_arxius')"),
        limit: z.number().int().min(1).max(30).optional().describe("Nombre màxim de resultats (per defecte 15, màxim 30)"),
      },
    },
    async ({ query, carpetaId, limit }) => {
      if (!checkMcpToolRateLimit(apiKeyId)) {
        return { content: [{ type: "text", text: "Límit de peticions superat. Torna-ho a provar d'aquí una estona." }], isError: true };
      }
      try {
        const { hits } = await cercaArxius(user, apiKeyId, { query, carpetaId, limit });
        return { content: [{ type: "text", text: JSON.stringify(hits, null, 2) }] };
      } catch (e) {
        return { content: [{ type: "text", text: e instanceof McpToolError ? e.message : "Error inesperat cercant al Drive." }], isError: true };
      }
    }
  );

  server.registerTool(
    "llistar_carpeta",
    {
      title: "Llistar una carpeta del Drive",
      description:
        "Llista el contingut d'una carpeta del Drive. Sense 'carpetaId' retorna l'arrel: les carpetes i fitxers del Drive propi ('privat'), de l'Espai Comú ('comu') i els elements compartits amb l'usuari ('compartit_amb_mi'). Útil per navegar abans de llegir fitxers amb 'obtenir_document' (docType 'drive_node').",
      inputSchema: {
        carpetaId: z.string().min(1).optional().describe("Id de la carpeta a llistar. Omet-lo per llistar l'arrel."),
      },
    },
    async ({ carpetaId }) => {
      if (!checkMcpToolRateLimit(apiKeyId)) {
        return { content: [{ type: "text", text: "Límit de peticions superat. Torna-ho a provar d'aquí una estona." }], isError: true };
      }
      try {
        const result = await llistarCarpeta(user, apiKeyId, { carpetaId });
        return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
      } catch (e) {
        return { content: [{ type: "text", text: e instanceof McpToolError ? e.message : "Error inesperat llistant la carpeta." }], isError: true };
      }
    }
  );

  server.registerTool(
    "llistar_temes",
    {
      title: "Llistar temes del corpus",
      description: "Retorna la llista de temes principals que apareixen a les intervencions i propostes, útil per explorar l'abast del corpus abans de cercar.",
      inputSchema: {},
    },
    async () => {
      if (!checkMcpToolRateLimit(apiKeyId)) {
        return { content: [{ type: "text", text: "Límit de peticions superat. Torna-ho a provar d'aquí una estona." }], isError: true };
      }
      try {
        const { temes } = await llistarTemes(user, apiKeyId);
        return { content: [{ type: "text", text: JSON.stringify(temes, null, 2) }] };
      } catch (e) {
        return { content: [{ type: "text", text: e instanceof McpToolError ? e.message : "Error inesperat llistant temes." }], isError: true };
      }
    }
  );

  return server;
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

  const server = buildServer(auth.user, auth.apiKeyId);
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
