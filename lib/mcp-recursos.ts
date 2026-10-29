/**
 * Recursos MCP (`clio://...`) que la IA (o l'usuari, des del client) pot adjuntar
 * com a context. NOMÉS servidor. Cada lectura comprova l'abast de la clau
 * (àmbit i municipi) i, a través de les funcions de les eines, els permisos de
 * l'usuari a Clio. Els URI surten a les respostes de les eines de llistat.
 *
 *   clio://municipi/{slug}/ple/{pleId}                 dades i anàlisi d'un ple (sense transcripció)
 *   clio://municipi/{slug}/decret/{decretId}           decret complet amb l'anàlisi
 *   clio://municipi/{slug}/junta/{juntaId}             sessió de la JGL amb tots els acords
 *   clio://municipi/{slug}/coneixement/text/{textId}   text de la Base de Coneixement
 */

import { ResourceTemplate, type McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { prisma } from "./prisma";
import { McpToolError } from "./mcp-tools";
import { obtenirDecret, obtenirPle } from "./mcp-municipis";
import { obtenirJuntaMcp } from "./mcp-municipis-preparacio";
import { obtenirText } from "./municipi-coneixement-server";
import { canEnterMunicipi, canMunicipi } from "./municipi-access";
import { getMunicipiAccess } from "./mcp-acces";
import { permetLectura, type PermisosMcp } from "./mcp-permisos";
import type { AmbitMcp } from "./mcp-cataleg";
import type { McpAuthUser } from "./mcp-auth";

export interface ContextRecursos {
  user: McpAuthUser;
  apiKeyId: string;
  permisos: PermisosMcp;
}

const JSON_MIME = "application/json";

export function registrarRecursos(server: McpServer, ctx: ContextRecursos): void {
  const { user, apiKeyId, permisos } = ctx;

  function recurs(
    nom: string,
    plantilla: string,
    ambit: AmbitMcp,
    titol: string,
    descripcio: string,
    llegir: (v: Record<string, string>) => Promise<unknown>
  ) {
    // Sense lectura a l'àmbit, el recurs ni es publica
    if (!permisos.ambits[ambit]) return;
    server.registerResource(nom, new ResourceTemplate(plantilla, { list: undefined }), { title: titol, description: descripcio, mimeType: JSON_MIME }, async (uri, variables) => {
      const v = Object.fromEntries(Object.entries(variables).map(([k, x]) => [k, String(Array.isArray(x) ? x[0] : x)]));
      if (!permetLectura(permisos, ambit, v.slug)) throw new McpToolError("L'abast d'aquesta clau no permet llegir aquest recurs", "FORBIDDEN");
      const dades = await llegir(v);
      return { contents: [{ uri: uri.href, mimeType: JSON_MIME, text: JSON.stringify(dades, null, 2) }] };
    });
  }

  recurs("ple", "clio://municipi/{slug}/ple/{pleId}", "plens", "Ple municipal", "Dades, ordre del dia, composició i anàlisi vigent d'un ple (sense la transcripció: per a la transcripció, l'eina obtenir_ple).", (v) =>
    obtenirPle(user, apiKeyId, { slug: v.slug, pleId: v.pleId, nomesAnalisi: true })
  );

  recurs("decret", "clio://municipi/{slug}/decret/{decretId}", "decrets", "Decret d'alcaldia", "Text íntegre, metadades i fitxa d'anàlisi d'un decret.", (v) =>
    obtenirDecret(user, apiKeyId, { slug: v.slug, decretId: v.decretId })
  );

  recurs("junta", "clio://municipi/{slug}/junta/{juntaId}", "juntes", "Sessió de la Junta de Govern", "Sessió de la JGL amb assistents i tots els acords (textos retallats a 3.000 caràcters).", (v) =>
    obtenirJuntaMcp(user, apiKeyId, { slug: v.slug, juntaId: v.juntaId })
  );

  recurs("text-coneixement", "clio://municipi/{slug}/coneixement/text/{textId}", "coneixement", "Text de la Base de Coneixement", "Text de referència del municipi amb les metadades.", async (v) => {
    const u = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true, municipiOnly: true } });
    const a = await getMunicipiAccess({ id: user.id, role: u?.role ?? user.role, municipiOnly: u?.municipiOnly ?? false }, v.slug);
    if (!a || !canEnterMunicipi(a) || !a.membre) throw new McpToolError("Municipi no trobat o sense accés", "NOT_FOUND");
    if (!canMunicipi(a, "coneixement", "VIEW")) throw new McpToolError("No tens accés a la Base de Coneixement d'aquest municipi", "FORBIDDEN");
    const t = await obtenirText(a.espai.id, v.textId);
    if (!t) throw new McpToolError("Text no trobat", "NOT_FOUND");
    return t;
  });
}
