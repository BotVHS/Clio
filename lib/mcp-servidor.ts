/**
 * Servidor MCP de Clio: definició de les eines, recursos i prompts. NOMÉS servidor.
 * La ruta (app/api/mcp/route.ts) autentica la petició i crida `buildServer`.
 *
 * Totes les eines (les d'aquí i les de lib/mcp-tools-{programa,mocions,altaveu,
 * investigacio}.ts) passen per l'embolcall comú (lib/mcp-registre.ts), que aplica
 * l'abast de la clau (lib/mcp-permisos.ts), les anotacions del catàleg
 * (lib/mcp-cataleg.ts), els límits, els errors amb codi i les mètriques. Cada eina
 * continua comprovant els permisos exactes de l'usuari a Clio i auditant la crida.
 *
 * Recursos: `clio://municipi/{slug}` i els documents d'un ple, més els de
 * lib/mcp-recursos.ts. Prompts: lib/mcp-prompts.ts.
 */

import { z } from "zod";
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { McpAuthResult } from "./mcp-auth";
import type { CapacitatsMcp } from "./mcp-capacitats";
import { instalarRegistre, type EstatRegistre } from "./mcp-registre";
import { filtrarMunicipis, permetLectura, type PermisosMcp } from "./mcp-permisos";
import { registrarPrompts } from "./mcp-prompts";
import { registrarRecursos } from "./mcp-recursos";
import {
  cercaIntervencions, cercaBaseConeixement, obtenirDocument, llistarTemes, cercaArxius, llistarCarpeta, McpToolError,
} from "./mcp-tools";
import { DESC_PUJADA_PARTS, PART_MAX_BYTES, PUJADA_MAX_BYTES, estatPujada, iniciarPujada, pujarPart } from "./mcp-pujades";
import { registrarEinesPrograma, type ContextMcpPrograma } from "./mcp-tools-programa";
import { registrarEinesMocions } from "./mcp-tools-mocions";
import { registrarEinesAltaveu } from "./mcp-tools-altaveu";
import { registrarEinesInvestigacio } from "./mcp-tools-investigacio";
import { registrarEinesReunions } from "./mcp-tools-reunions";
import { DESC_ENVIAMENT_PARTS, zPartText } from "./mcp-enviaments";
import { TIPUS_DOCUMENT_PREPARACIO } from "./municipi-preparacio-api";
import {
  llistarMunicipis, obtenirMunicipi, obtenirPle, obtenirAnalisis, cercaPlensMcp, llistarCompromisos, llistarDecrets, obtenirDecret, enviarAnalisi,
  obtenirDocumentPle,
} from "./mcp-municipis";
import {
  llistarJuntesMcp, obtenirJuntaMcp, cercaMunicipalMcp, llistarPreparacionsMcp, obtenirPreparacioMcp, enviarPreparacioMcp,
  afegirMaterialsPreparacioMcp, obtenirConclusionsMcp, enviarConclusionsMcp,
} from "./mcp-municipis-preparacio";
import {
  crearDecretMcp, actualitzarDecretMcp, enviarAnalisiDecretMcp, penjarJuntaMcp, actualitzarJuntaMcp, enviarAnalisiJuntaMcp, analitzarIaClioMcp,
  GUIA_ANALISI_DECRET, GUIA_ANALISI_JUNTA,
} from "./mcp-municipis-escriptura";
import {
  actualitzarPerfilRegidorMcp, enviarPerfilRegidorMcp, llancarPerfilRegidorMcp, obtenirContextPerfilRegidorMcp, obtenirPerfilsRegidorMcp,
} from "./mcp-municipis-perfils";
import {
  llistarEspaisParlament, llistarSessionsTranscrites, obtenirSessioAnalisi, obtenirAnalisisParlament, obtenirTransversal, obtenirSeguiment, enviarAnalisiParlament,
} from "./mcp-parlament";

export interface OpcionsServidorMcp {
  auth: McpAuthResult;
  /** null = no s'han pogut calcular: no s'amaga cap eina per permisos de Clio */
  capacitats: CapacitatsMcp | null;
  peticio: Pick<ContextMcpPrograma, "origin" | "ipAddress" | "userAgent">;
}

/** Servidor MCP d'una petició: totes les eines passen per l'embolcall comú (lib/mcp-registre.ts). */
export function buildServer({ auth, capacitats, peticio }: OpcionsServidorMcp): { server: McpServer; estat: EstatRegistre } {
  const { user, apiKeyId, permisos } = auth;
  const server = new McpServer({ name: "clio", version: "2.0.0" }, { instructions: INSTRUCCIONS_SERVIDOR });
  const estat = instalarRegistre(server, { user, apiKeyId, permisos, capacitats });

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
    async ({ query, docType, limit }) => eina(async () => (await cercaIntervencions(user, apiKeyId, { query, docType, limit })).hits)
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
    async ({ query, tipus, limit }) => eina(async () => (await cercaBaseConeixement(user, apiKeyId, { query, tipus, limit })).hits)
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
    async ({ id, docType, offset }) => eina(async () => (await obtenirDocument(user, apiKeyId, { id, docType, offset })))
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
    async ({ query, carpetaId, limit }) => eina(async () => (await cercaArxius(user, apiKeyId, { query, carpetaId, limit })).hits)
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
    async ({ carpetaId }) => eina(async () => (await llistarCarpeta(user, apiKeyId, { carpetaId })))
  );

  server.registerTool(
    "llistar_temes",
    {
      title: "Llistar temes del corpus",
      description: "Retorna la llista de temes principals que apareixen a les intervencions i propostes, útil per explorar l'abast del corpus abans de cercar.",
      inputSchema: {},
    },
    async () => eina(async () => (await llistarTemes(user, apiKeyId)).temes)
  );

  registrarMunicipis(server, user, apiKeyId, permisos);
  // Programa electoral dels espais municipals: cada eina rep `slug` i
  // comprova a cada crida que l'usuari n'és membre amb el permís `programa`.
  registrarEinesPrograma(server, { user, apiKeyId, ...peticio });
  // Base de Coneixement del municipi i preparador de mocions (permisos
  // `coneixement` i `preparacio` de l'espai, comprovats a cada crida).
  registrarEinesMocions(server, { user, apiKeyId, ...peticio });
  // Reunions del grup (permís `reunions` de l'espai i nivell sobre cada reunió)
  registrarEinesReunions(server, { user, apiKeyId, ...peticio });
  registrarParlament(server, user, apiKeyId);
  // Altaveu (editor de vídeo): lectura, edició, exportació i propostes de vídeos
  // (permís `altaveu` global o de l'espai, comprovat a cada crida).
  registrarEinesAltaveu(server, { user, apiKeyId, ...peticio });
  // Investigació (vinculacions societàries de datoscif): lectura, rastreig, anàlisis,
  // duplicats, marques i llistes (permís `investigacio`, comprovat a cada crida).
  registrarEinesInvestigacio(server, { user, apiKeyId, ...peticio });
  registrarPrompts(server);
  registrarRecursos(server, { user, apiKeyId, permisos });

  return { server, estat };
}

type McpUser = { id: string; email: string; name: string; role: "MASTER" | "ADMIN" | "ASSESSOR" | "COLLABORADOR" };

/**
 * Resposta JSON d'una eina. Els errors (McpToolError o inesperats) els converteix
 * l'embolcall comú (lib/mcp-registre.ts) en un resultat amb codi i pista.
 */
async function eina(fn: () => Promise<unknown>) {
  return { content: [{ type: "text" as const, text: JSON.stringify(await fn(), null, 2) }] };
}

/** Espais municipals: recursos + eines de lectura i l'enviament d'anàlisis a quarantena. */
/** Esquemes de sortida (structuredContent) de les eines de pujada per parts */
const SORTIDA_ESTAT_PUJADA = {
  pujadaId: z.string(),
  nomFitxer: z.string(),
  mida: z.number().int(),
  rebuts: z.number().int(),
  partsRebudes: z.array(z.number().int()),
  completa: z.boolean(),
  caducaAt: z.string(),
};
const SORTIDA_INICI_PUJADA = {
  pujadaId: z.string(),
  nomFitxer: z.string(),
  mida: z.number().int(),
  midaPartRecomanada: z.number().int(),
  midaPartMaxima: z.number().int(),
  partsRecomanades: z.number().int(),
  caducaAt: z.string(),
  seguent: z.string(),
};

const INSTRUCCIONS_SERVIDOR = [
  "Servidor MCP de Clio (Aliança Catalana): corpus del partit, espais municipals (plens, decrets, Junta de Govern, preparació del ple, Base de Coneixement, mocions, programa electoral), Parlament, Altaveu i Investigació.",
  "Comença per `llistar_municipis` (o `parlament_llistar_espais`) per obtenir els `slug`. Les eines de llistat retornen els ids que demanen les de detall.",
  "Només veus les eines que permeten la clau i els teus permisos. Els errors porten un codi entre claudàtors ([SCOPE], [FORBIDDEN], [NOT_FOUND], [BAD_INPUT], [RATE_LIMITED], [INTERNAL]) i una pista.",
  "Per a fitxers grans, fes servir `iniciar_pujada` + `pujar_part` i passa el `pujadaId` a l'eina que rep el fitxer.",
].join("\n");

function registrarMunicipis(server: McpServer, user: McpUser, apiKeyId: string, permisos: PermisosMcp) {
  const llistaPermesa = async () => filtrarMunicipis(permisos, await llistarMunicipis(user, apiKeyId));
  server.registerResource(
    "municipi",
    new ResourceTemplate("clio://municipi/{slug}", {
      list: async () => {
        const municipis = permisos.ambits.plens ? await llistaPermesa().catch(() => []) : [];
        return {
          resources: municipis.map((m) => ({
            uri: m.uri,
            name: m.nom,
            description: `Espai municipal ${m.nom}: ${m.plensTranscrits} plens transcrits, grups i regidors${m.permisos.decrets ? ", decrets" : ""} i la guia per retornar anàlisis IA.`,
            mimeType: "application/json",
          })),
        };
      },
    }),
    {
      title: "Espai municipal",
      description: "Grups municipals, regidors (amb historial), llista de plens, compromisos pendents i la guia (amb esquemes JSON) per retornar anàlisis IA dels plens.",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const slug = String(Array.isArray(variables.slug) ? variables.slug[0] : variables.slug);
      if (!permetLectura(permisos, "plens", slug)) throw new McpToolError("L'abast d'aquesta clau no permet llegir aquest municipi", "FORBIDDEN");
      const data = await obtenirMunicipi(user, apiKeyId, slug);
      return { contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(data, null, 2) }] };
    }
  );

  server.registerResource(
    "document-ple",
    new ResourceTemplate("clio://municipi/{slug}/ple/{pleId}/document/{docId}", { list: undefined }),
    {
      title: "Acta o document d'un ple",
      description: "Fitxer original (PDF/DOCX) d'una acta o document adjunt a un ple. Els URI surten a `obtenir_ple` → documents.",
    },
    async (uri, variables) => {
      const v = (k: string) => String(Array.isArray(variables[k]) ? variables[k][0] : variables[k]);
      if (!permetLectura(permisos, "plens", v("slug"))) throw new McpToolError("L'abast d'aquesta clau no permet llegir aquest municipi", "FORBIDDEN");
      const r = await obtenirDocumentPle(user, apiKeyId, { slug: v("slug"), pleId: v("pleId"), docId: v("docId"), fitxer: true });
      if (!r.fitxer) {
        return { contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(r.dades, null, 2) }] };
      }
      return { contents: [{ uri: uri.href, mimeType: r.fitxer.mimeType, blob: r.fitxer.base64 }] };
    }
  );

  server.registerTool(
    "llistar_municipis",
    {
      title: "Llistar els meus municipis",
      outputSchema: {
        items: z.array(z.object({ slug: z.string(), nom: z.string() }).passthrough()).describe("Espais municipals (només els de l'abast de la clau)"),
      },
      description: "Llista els espais municipals on l'usuari és membre, amb els seus permisos (plens, decrets, juntes, preparació, programa electoral) i el nombre de plens transcrits. Fes-la servir primer per obtenir el `slug` del municipi (paràmetre `slug` de totes les eines del municipi, incloses les del programa electoral: llistar_programes, obtenir_punt...).",
      inputSchema: {},
    },
    async () => eina(llistaPermesa)
  );

  server.registerTool(
    "obtenir_municipi",
    {
      title: "Informació completa d'un municipi",
      description: "Retorna els grups municipals, els regidors (amb historial de grups i relleus), la llista de plens (amb període, ordre del dia i estat de l'anàlisi), els compromisos pendents de verificació i la GUIA D'ANÀLISI amb els esquemes JSON que cal seguir per retornar anàlisis a Clio amb `enviar_analisi`.",
      inputSchema: { slug: z.string().min(1).describe("Slug del municipi (de llistar_municipis)") },
    },
    async ({ slug }) => eina(() => obtenirMunicipi(user, apiKeyId, slug))
  );

  server.registerTool(
    "obtenir_ple",
    {
      title: "Ple complet",
      description: "Retorna un ple complet: dates i període, descripció, ordre del dia, documents adjunts (ACTA oficial: mira `avisActa`), composició del consistori el dia del ple (escons i regidors amb el grup d'aquella data), anàlisi vigent, compromisos i la TRANSCRIPCIÓ amb cada torn atribuït ([hh:mm:ss] Nom (Grup) {regidorId}). La transcripció va paginada: demana les pàgines següents fins a `paginesTranscripcio`.",
      inputSchema: {
        slug: z.string().min(1),
        pleId: z.string().min(1),
        pagina: z.number().int().min(1).optional().describe("Pàgina de la transcripció (per defecte 1)"),
        nomesAnalisi: z.boolean().optional().describe("true = sense transcripció (només dades, composició i anàlisi vigent), per a l'anàlisi de diversos plens"),
        perSegments: z.boolean().optional().describe("true = una línia per segment amb el número #N (per proposar correccions de la transcripció amb la fase TRANSCRIPCIO)"),
      },
    },
    async (input) => eina(() => obtenirPle(user, apiKeyId, input))
  );

  server.registerTool(
    "obtenir_document_ple",
    {
      title: "Acta o document adjunt d'un ple",
      description: "Retorna l'acta oficial (o un altre document adjunt) d'un ple: el text extret, paginat, i opcionalment el FITXER ORIGINAL (PDF/DOCX) com a recurs adjunt. L'acta és la font oficial de les votacions (resultat i vot de cada grup), els acords i l'assistència. Sense `docId` retorna l'acta. Si el document no té text (PDF escanejat), el fitxer s'adjunta automàticament.",
      inputSchema: {
        slug: z.string().min(1),
        pleId: z.string().min(1),
        docId: z.string().optional().describe("Document concret (de `documents` a obtenir_ple); per defecte, l'acta"),
        pagina: z.number().int().min(1).optional().describe("Pàgina del text (per defecte 1)"),
        fitxer: z.boolean().optional().describe("true = adjunta també el fitxer original (PDF/DOCX, màx. 15 MB)"),
      },
    },
    async (input) => {
      const r = await obtenirDocumentPle(user, apiKeyId, input);
      return {
        content: [
          { type: "text" as const, text: JSON.stringify(r.dades, null, 2) },
          ...(r.fitxer ? [{ type: "resource" as const, resource: { uri: r.uri, mimeType: r.fitxer.mimeType, blob: r.fitxer.base64 } }] : []),
        ],
      };
    }
  );

  server.registerTool(
    "obtenir_analisis",
    {
      title: "Anàlisis acceptades i transversal vigent d'un municipi (fase 2)",
      description: "Per a l'anàlisi TRANSVERSAL (fase MULTI): retorna les anàlisis de fase 1 acceptades del municipi, en ordre cronològic, amb l'ordre del dia, la composició del consistori de cada ple i el temps de paraula exacte per grup i per regidor calculat per Clio. La primera pàgina inclou també la transversal vigent (`transversalVigent`, per actualitzar-la de manera incremental), els plens que encara no hi són (`plensNoInclosos`), els compromisos pendents de verificar (`compromisosPerVerificar`), el grup propi (`grupPropiId`) i els indicadors objectius calculats per Clio (`calcul`: no els recalculis). Amb `nomesNous: true` només retorna els plens nous o reanalitzats des de la transversal vigent. Paginat: demana les pàgines següents fins a `pagines`. Filtre opcional per període (YYYY-MM).",
      inputSchema: {
        slug: z.string().min(1),
        pagina: z.number().int().min(1).optional(),
        desde: z.string().regex(/^\d{4}-\d{2}$/).optional(),
        fins: z.string().regex(/^\d{4}-\d{2}$/).optional(),
        nomesNous: z.boolean().optional().describe("true = només els plens que la transversal vigent no inclou o que s'han reanalitzat després (actualització incremental)"),
      },
    },
    async (input) => eina(() => obtenirAnalisis(user, apiKeyId, input))
  );

  server.registerTool(
    "cerca_plens",
    {
      title: "Cerca dins dels plens d'un municipi",
      description: "Cerca semàntica i literal sobre les transcripcions, els ordres del dia i (amb permís) els decrets d'un municipi. Retorna fragments amb qui parla, el ple i el segon del vídeo. Útil per verificar compromisos en plens posteriors.",
      inputSchema: {
        slug: z.string().min(1),
        query: z.string().min(1),
        pleId: z.string().optional().describe("Limita la cerca a un ple"),
        limit: z.number().int().min(1).max(50).optional(),
      },
    },
    async (input) => eina(() => cercaPlensMcp(user, apiKeyId, input))
  );

  server.registerTool(
    "llistar_compromisos",
    {
      title: "Compromisos detectats en els plens",
      description: "Llista els compromisos i anuncis registrats al municipi (COMPROMÍS #NNN) amb autor, grup, data prevista, evidència i historial de verificacions. Filtra per estat (PENDENT_VERIFICACIO, EN_CURS, COMPLERT, PARCIAL, INCOMPLERT, DESCARTAT).",
      inputSchema: { slug: z.string().min(1), estat: z.string().optional() },
    },
    async (input) => eina(() => llistarCompromisos(user, apiKeyId, input))
  );

  server.registerTool(
    "llistar_decrets",
    {
      title: "Decrets d'alcaldia d'un municipi",
      description: "Llista els decrets d'alcaldia del municipi (requereix permís de decrets), opcionalment filtrats per text.",
      inputSchema: { slug: z.string().min(1), query: z.string().optional(), limit: z.number().int().min(1).max(200).optional() },
    },
    async (input) => eina(() => llistarDecrets(user, apiKeyId, input))
  );

  server.registerTool(
    "obtenir_decret",
    {
      title: "Decret complet",
      description: "Retorna el text complet i les dades d'un decret d'alcaldia (requereix permís de decrets): metadades, `contingut` (text íntegre), l'anàlisi IA vigent (`ia`, `iaEstat`, categoria, rellevància, alertes) i els teus permisos d'edició. Amb ambGuia: true inclou la GUIA per analitzar-lo tu i desar la fitxa amb `enviar_analisi_decret`.",
      inputSchema: { slug: z.string().min(1), decretId: z.string().min(1), ambGuia: z.boolean().optional() },
    },
    async ({ ambGuia, ...input }) =>
      eina(async () => {
        const d = await obtenirDecret(user, apiKeyId, input);
        return ambGuia ? { ...d, guiaAnalisi: GUIA_ANALISI_DECRET } : d;
      })
  );

  const campsDecret = {
    titol: z.string().max(300).optional(),
    data: z.string().max(40).optional().describe("Data de signatura YYYY-MM-DD"),
    ajuntament: z.string().max(200).nullable().optional(),
    alcalde: z.string().max(200).nullable().optional().describe("Qui signa"),
    resum: z.string().max(5_000).nullable().optional(),
    tags: z.array(z.string().max(60)).max(20).optional(),
  };

  server.registerTool(
    "iniciar_pujada",
    {
      title: "Iniciar una pujada de fitxer per parts",
      description: `Inicia la pujada d'un fitxer GRAN per parts (fins a ${PUJADA_MAX_BYTES / 1024 / 1024} MB), per quan no el pots enviar sencer en base64 en una sola petició. Retorna el \`pujadaId\` i la mida de part recomanada. Després: \`pujar_part\` per a cada tros (index 0, 1, 2...) i, quan estigui completa, passa el \`pujadaId\` a l'eina que rep el fitxer (crear_decret, penjar_junta, afegir_text_coneixement, afegir_mocio_arxiu, adjuntar_original_coneixement). La pujada caduca en 24 h i només la pots fer servir tu.`,
      outputSchema: SORTIDA_INICI_PUJADA,
      inputSchema: {
        nomFitxer: z.string().trim().min(1).max(200).describe("Nom del fitxer amb extensió (p. ex. pressupost-2027.pdf)"),
        mida: z.number().int().min(1).max(PUJADA_MAX_BYTES).describe("Mida EXACTA del fitxer en bytes (abans del base64)"),
        sha256: z.string().max(64).optional().describe("Empremta SHA-256 en hexadecimal (opcional; es comprova en acabar)"),
      },
    },
    async (input) => eina(() => iniciarPujada(user.id, input))
  );

  server.registerTool(
    "pujar_part",
    {
      title: "Pujar una part d'un fitxer",
      description: `Envia una part d'una pujada iniciada amb \`iniciar_pujada\`: \`index\` (0, 1, 2... en ordre del fitxer) i les dades en base64 (màx. ${PART_MAX_BYTES / 1024 / 1024} MB per part abans del base64; recomanat 2 MB). Pots reenviar una part (substitueix l'anterior). Retorna l'estat: bytes rebuts, parts rebudes i si ja és completa.`,
      outputSchema: { ...SORTIDA_ESTAT_PUJADA, partRebuda: z.number().int(), bytesPart: z.number().int() },
      inputSchema: {
        pujadaId: z.string().min(1).max(64),
        index: z.number().int().min(0).max(999),
        dadesBase64: z.string().min(1).max(11_500_000),
      },
    },
    async (input) => eina(() => pujarPart(user.id, input))
  );

  server.registerTool(
    "estat_pujada",
    {
      title: "Estat d'una pujada per parts",
      description: "Retorna l'estat d'una pujada per parts: mida declarada, bytes rebuts, parts rebudes, si és completa i quan caduca.",
      inputSchema: { pujadaId: z.string().min(1).max(64) },
      outputSchema: SORTIDA_ESTAT_PUJADA,
    },
    async (input) => eina(() => estatPujada(user.id, input))
  );

  server.registerTool(
    "crear_decret",
    {
      title: "Crear un decret d'alcaldia",
      description: "Crea (importa) un decret d'alcaldia al municipi (requereix permís d'edició de decrets). Envia el `text` íntegre o el fitxer original (`fitxerBase64` + `nomFitxer` .pdf/.docx/.txt, màx. 15 MB). El número i la data es dedueixen del text si no els indiques. Si el contingut ja hi és, no es duplica i et retorna el decret existent. Per defecte s'encua l'anàlisi amb el model de Clio (si n'hi ha); amb analitzarAmbIaClio: false el pots analitzar tu i desar la fitxa amb `enviar_analisi_decret`. " + DESC_PUJADA_PARTS,
      inputSchema: {
        slug: z.string().min(1),
        text: z.string().max(300_000).optional().describe("Text íntegre del decret"),
        fitxerBase64: z.string().max(21_000_000).optional().describe("Fitxer original en base64 (si no envies `text`)"),
        nomFitxer: z.string().max(200).optional().describe("Nom del fitxer amb extensió (.pdf, .docx, .txt)"),
        pujadaId: z.string().max(64).optional().describe("Fitxer pujat per parts (iniciar_pujada + pujar_part)"),
        numero: z.string().max(60).optional().describe("Número del decret (p. ex. 2026/245)"),
        ...campsDecret,
        ajuntament: z.string().max(200).optional(),
        alcalde: z.string().max(200).optional(),
        resum: z.string().max(5_000).optional(),
        analitzarAmbIaClio: z.boolean().optional().describe("Per defecte true"),
      },
    },
    async (input) => eina(() => crearDecretMcp(user, apiKeyId, input))
  );

  server.registerTool(
    "actualitzar_decret",
    {
      title: "Modificar un decret d'alcaldia",
      description: "Modifica les dades d'un decret (requereix permís d'edició de decrets): títol, número, data, ajuntament, signant, resum, etiquetes, temes o el text íntegre (`contingut`). Només canvien els camps que indiquis (null buida un camp opcional). Amb reanalitzarAmbIaClio: true es torna a encuar l'anàlisi amb el model de Clio. Per corregir la fitxa IA (categoria, imports, beneficiaris, alertes...) fes servir `enviar_analisi_decret`.",
      inputSchema: {
        slug: z.string().min(1),
        decretId: z.string().min(1),
        numero: z.string().max(60).nullable().optional(),
        ...campsDecret,
        temesPrincipals: z.array(z.string().max(60)).max(10).optional(),
        contingut: z.string().max(300_000).optional().describe("Text íntegre (substitueix l'actual)"),
        reanalitzarAmbIaClio: z.boolean().optional(),
      },
    },
    async (input) => eina(() => actualitzarDecretMcp(user, apiKeyId, input))
  );

  server.registerTool(
    "enviar_analisi_decret",
    {
      title: "Desar l'anàlisi IA d'un decret",
      description: "Desa la FITXA D'ANÀLISI d'un decret feta per tu (requereix permís «Analitzar decrets»). El `contingut` (objecte JSON o text JSON) ha de seguir l'esquema de `guiaAnalisi.instruccions` d'`obtenir_decret` amb ambGuia: true (títol, resum, categoria, imports, beneficiaris, procediment, alertes, rellevància, preguntes de fiscalització...). Es normalitza amb el mateix esquema que l'anàlisi del model de Clio i SUBSTITUEIX l'anàlisi vigent: s'aplica de seguida a la fitxa, les estadístiques i el cercador.",
      inputSchema: {
        slug: z.string().min(1),
        decretId: z.string().min(1),
        contingut: z.union([z.record(z.string(), z.unknown()), z.string().max(200_000)]),
        model: z.string().max(80).optional().describe("Model que ha fet l'anàlisi (per a la traçabilitat)"),
      },
    },
    async (input) => eina(() => enviarAnalisiDecretMcp(user, apiKeyId, input))
  );

  server.registerTool(
    "llistar_juntes",
    {
      title: "Sessions de la Junta de Govern Local",
      description: "Llista les actes de la Junta de Govern Local (JGL) importades al municipi (requereix permís de juntes): número de sessió (JGL/2026/33), data, nombre d'acords, import total, resum IA i acords per categoria. Filtre opcional per dates (YYYY-MM-DD).",
      inputSchema: { slug: z.string().min(1), desde: z.string().optional(), fins: z.string().optional() },
    },
    async (input) => eina(() => llistarJuntesMcp(user, apiKeyId, input))
  );

  server.registerTool(
    "obtenir_junta",
    {
      title: "Acta completa d'una Junta de Govern",
      description: "Retorna una sessió de la JGL amb assistents, excusats i TOTS els acords: expedient, títol, resultat i vots, resolució, import, beneficiaris, categoria, resum, rellevància i alertes IA. Els textos llargs es retallen a 3.000 caràcters si no demanes textComplet.",
      inputSchema: { slug: z.string().min(1), juntaId: z.string().min(1), textComplet: z.boolean().optional(), ambGuia: z.boolean().optional().describe("Inclou la GUIA per analitzar la sessió i desar-ho amb `enviar_analisi_junta`") },
    },
    async ({ ambGuia, ...input }) =>
      eina(async () => {
        const j = await obtenirJuntaMcp(user, apiKeyId, input);
        return ambGuia ? { ...j, guiaAnalisi: GUIA_ANALISI_JUNTA } : j;
      })
  );

  const persona = z.object({ nom: z.string().min(1).max(200), carrec: z.string().max(200).nullable().optional(), grup: z.string().max(200).nullable().optional() });
  const campsAcord = {
    seccio: z.string().max(20).nullable().optional(),
    seccioTitol: z.string().max(300).nullable().optional(),
    expedient: z.string().max(100).nullable().optional(),
    resultat: z.string().max(100).nullable().optional().describe("Favorable, Desfavorable, Retirat..."),
    tipusVotacio: z.string().max(100).nullable().optional(),
    tipusMajoria: z.string().max(100).nullable().optional(),
    vots: z.object({ aFavor: z.number().int().min(0), enContra: z.number().int().min(0), abstencions: z.number().int().min(0), absents: z.number().int().min(0) }).partial().nullable().optional(),
    resolucio: z.string().max(200_000).nullable().optional(),
    importTotal: z.number().min(0).nullable().optional().describe("Euros"),
    beneficiaris: z.array(z.string().max(300)).max(20).optional(),
    categoria: z.string().max(40).optional().describe("ACTA | CONTRACTACIO | CONVENI | SUBVENCIO | AJUTS_SOCIALS | DESPESA | LLICENCIA | URBANISME | PATRIMONI | PERSONAL | TRIBUTS | SEGURETAT | ALTRE"),
    resum: z.string().max(5_000).nullable().optional(),
    rellevancia: z.number().int().min(1).max(5).nullable().optional(),
  };

  server.registerTool(
    "penjar_junta",
    {
      title: "Penjar una acta de la Junta de Govern",
      description: "Penja (importa) l'acta d'una sessió de la Junta de Govern Local (requereix permís d'edició de juntes): el fitxer original (`fitxerBase64` + `nomFitxer` .pdf/.docx/.txt, màx. 25 MB) o el `text` íntegre de l'acta. Clio n'extreu el número de sessió, la data, assistents i excusats i la descompon en ACORDS. No es duplica si ja hi és (mateix contingut o mateix número de sessió). Per defecte s'encua l'anàlisi amb el model de Clio (si n'hi ha); amb analitzarAmbIaClio: false la pots analitzar tu amb `enviar_analisi_junta`. " + DESC_PUJADA_PARTS,
      inputSchema: {
        slug: z.string().min(1),
        fitxerBase64: z.string().max(35_000_000).optional(),
        nomFitxer: z.string().max(200).optional(),
        pujadaId: z.string().max(64).optional().describe("Fitxer pujat per parts (iniciar_pujada + pujar_part)"),
        text: z.string().max(1_000_000).optional().describe("Text íntegre de l'acta (si no envies el fitxer)"),
        analitzarAmbIaClio: z.boolean().optional().describe("Per defecte true"),
      },
    },
    async (input) => eina(() => penjarJuntaMcp(user, apiKeyId, input))
  );

  server.registerTool(
    "actualitzar_junta",
    {
      title: "Modificar una sessió de la Junta de Govern",
      description: "Modifica una sessió de la JGL (requereix permís d'edició de juntes): dades de la sessió (número, data, convocatòria, durada, lloc, resum, assistents, excusats), canvis en acords existents (`acords`, per `acordId` d'`obtenir_junta`: títol, expedient, resultat, vots, text, resolució, import, beneficiaris, categoria, resum, rellevància) i acords que el parser no hagi detectat (`nousAcords`, s'afegeixen al final). Només canvien els camps indicats; null buida un camp opcional. No elimina res.",
      inputSchema: {
        slug: z.string().min(1),
        juntaId: z.string().min(1),
        numero: z.string().max(60).nullable().optional().describe("Expedient de la sessió (JGL/2026/33)"),
        data: z.string().max(40).optional().describe("YYYY-MM-DD"),
        tipusConvocatoria: z.string().max(100).nullable().optional(),
        durada: z.string().max(100).nullable().optional(),
        lloc: z.string().max(300).nullable().optional(),
        resum: z.string().max(10_000).nullable().optional(),
        assistents: z.array(persona).max(100).optional().describe("Substitueix la llista"),
        excusats: z.array(persona).max(100).optional().describe("Substitueix la llista"),
        acords: z
          .array(z.object({ acordId: z.string().min(1), titol: z.string().max(1000).optional(), text: z.string().max(400_000).optional(), ...campsAcord }))
          .max(300)
          .optional(),
        nousAcords: z
          .array(z.object({ titol: z.string().min(1).max(1000), text: z.string().min(1).max(400_000), ...campsAcord }))
          .max(100)
          .optional(),
      },
    },
    async (input) => eina(() => actualitzarJuntaMcp(user, apiKeyId, input))
  );

  server.registerTool(
    "enviar_analisi_junta",
    {
      title: "Desar l'anàlisi IA d'una Junta de Govern",
      description: "Desa l'ANÀLISI d'una sessió de la JGL feta per tu (requereix permís d'edició de juntes): `contingut` = { resum, acords: [{ ordre, resum, categoria, rellevancia (1-5), importTotal, beneficiaris, alertes: [{ tipus, text }], temes }] }, amb el número d'`ordre` de cada acord d'`obtenir_junta`. Esquema i instruccions a `obtenir_junta` amb ambGuia: true. S'aplica de seguida (substitueix la fitxa dels acords inclosos; els altres es conserven).",
      inputSchema: {
        slug: z.string().min(1),
        juntaId: z.string().min(1),
        contingut: z.union([z.record(z.string(), z.unknown()), z.string().max(400_000)]),
        model: z.string().max(80).optional().describe("Model que ha fet l'anàlisi (per a la traçabilitat)"),
      },
    },
    async (input) => eina(() => enviarAnalisiJuntaMcp(user, apiKeyId, input))
  );

  server.registerTool(
    "analitzar_ia_clio",
    {
      title: "Analitzar amb el model de Clio",
      description: "Encua l'anàlisi amb el MODEL PROPI de Clio (el configurat a l'espai) de decrets (tipus DECRET; també els ja analitzats) o de sessions de la Junta de Govern (tipus JUNTA). Requereix permís d'edició de decrets o de juntes. L'anàlisi es fa en segon pla: consulta'n l'estat (iaEstat) amb `obtenir_decret` o `obtenir_junta`.",
      inputSchema: {
        slug: z.string().min(1),
        tipus: z.enum(["DECRET", "JUNTA"]),
        ids: z.array(z.string().min(1).max(64)).min(1).max(500),
      },
    },
    async (input) => eina(() => analitzarIaClioMcp(user, apiKeyId, input))
  );

  server.registerTool(
    "obtenir_perfils_regidor",
    {
      title: "Anàlisi de personalitat d'un regidor",
      description: "Retorna l'anàlisi de PERSONALITAT amb IA d'un regidor (la de la fitxa del regidor → Personalitat): perfil polític públic (Big Five, estil comunicatiu i de debat, eixos ideològics, punts forts i febles, àrees de millora, pla per ser el millor regidor del ple, estratègia d'atac dialèctic i de defensa, relacions, fonts citades) de la darrera anàlisi completada (o de `perfilId`), l'historial (estat de cada anàlisi: PENDENT, PROCESSANT, COMPLETAT, ERROR), si n'hi ha cap en curs i si en pots llançar una de nova. Requereix el permís «plens.personalitat» o ser administrador del municipi. El `regidorId` és el d'`obtenir_municipi`.",
      inputSchema: {
        slug: z.string().min(1),
        regidorId: z.string().min(1).max(64).describe("Id del regidor (d'obtenir_municipi)"),
        perfilId: z.string().min(1).max(64).optional().describe("Anàlisi concreta de l'historial; per defecte, la darrera completada"),
      },
    },
    async (input) => eina(() => obtenirPerfilsRegidorMcp(user, apiKeyId, input))
  );

  server.registerTool(
    "llancar_perfil_regidor",
    {
      title: "Llançar l'anàlisi de personalitat d'un regidor",
      description: "Encua una anàlisi NOVA de personalitat d'un regidor amb el MODEL PROPI de Clio (configurat a l'espai per a PERFILS), a partir de les seves intervencions als plens transcrits, les anàlisis, els compromisos i els documents adjunts a la fitxa. NOMÉS per a administradors del municipi. Una sola anàlisi en curs per regidor i màxim 6 per hora (compartit amb l'app). Es fa en segon pla: consulta'n l'estat i el resultat amb `obtenir_perfils_regidor`.",
      inputSchema: {
        slug: z.string().min(1),
        regidorId: z.string().min(1).max(64).describe("Id del regidor (d'obtenir_municipi)"),
      },
    },
    async (input) => eina(() => llancarPerfilRegidorMcp(user, apiKeyId, input))
  );

  server.registerTool(
    "obtenir_context_perfil_regidor",
    {
      title: "Material per fer l'anàlisi de personalitat d'un regidor",
      description: "Per fer TU (la IA del client) l'anàlisi de personalitat d'un regidor en lloc del model de Clio: retorna les INSTRUCCIONS, el FORMAT JSON i tot el MATERIAL que rep el model de Clio (identitat i trajectòria, activitat calculada, vots, posicions, preguntes, interaccions, compromisos, contradiccions, transversal, documents adjunts i una mostra de les seves intervencions als plens, amb codis P de ple i R de regidor). Paginat: demana les pàgines següents fins a `pagines`. Després desa l'anàlisi amb `enviar_perfil_regidor`. NOMÉS per a administradors del municipi.",
      inputSchema: {
        slug: z.string().min(1),
        regidorId: z.string().min(1).max(64).describe("Id del regidor (d'obtenir_municipi)"),
        pagina: z.number().int().min(1).optional().describe("Pàgina del material (per defecte 1)"),
      },
    },
    async (input) => eina(() => obtenirContextPerfilRegidorMcp(user, apiKeyId, input))
  );

  server.registerTool(
    "enviar_perfil_regidor",
    {
      title: "Desar una anàlisi de personalitat d'un regidor",
      description: "Desa com a VERSIÓ NOVA (completada) una anàlisi de personalitat feta per la IA del client, amb el format de `obtenir_context_perfil_regidor` (resum, confiança, limitacions, Big Five, estil comunicatiu i de debat, temes, ideologia, punts forts i febles, àrees de millora, pla per ser el millor regidor del ple, estratègia d'atac dialèctic i de defensa, patrons, relacions, coherència, recomanacions i frases). Clio la normalitza (valors fora de rang, codis P/R, referències desconegudes) i retorna els avisos. Es veu a la fitxa del regidor. NOMÉS per a administradors del municipi.",
      inputSchema: {
        slug: z.string().min(1),
        regidorId: z.string().min(1).max(64),
        contingut: z.union([z.record(z.string(), z.unknown()), z.string().max(400_000)]).describe("Objecte JSON de l'anàlisi (o el text JSON)"),
        model: z.string().max(80).optional().describe("Model que l'ha feta (es mostra com «MCP: <model>»)"),
      },
    },
    async (input) => eina(() => enviarPerfilRegidorMcp(user, apiKeyId, input))
  );

  server.registerTool(
    "actualitzar_perfil_regidor",
    {
      title: "Editar una anàlisi de personalitat d'un regidor",
      description: "Edita una anàlisi de personalitat COMPLETADA (de Clio o de MCP): substitueix SENCERES les seccions de primer nivell que indiquis a `canvis` (p. ex. { \"estrategiaAtac\": {...}, \"aMillorar\": [...] }) amb el mateix format que `enviar_perfil_regidor`; la resta es conserva. Per afegir un element a una llista, envia la llista completa (llegeix-la abans amb `obtenir_perfils_regidor`). Queda registrat qui i quan l'ha editada. NOMÉS per a administradors del municipi.",
      inputSchema: {
        slug: z.string().min(1),
        regidorId: z.string().min(1).max(64),
        perfilId: z.string().min(1).max(64).describe("Anàlisi a editar (de obtenir_perfils_regidor)"),
        canvis: z.union([z.record(z.string(), z.unknown()), z.string().max(400_000)]).describe("Seccions a substituir"),
        model: z.string().max(80).optional(),
      },
    },
    async (input) => eina(() => actualitzarPerfilRegidorMcp(user, apiKeyId, input))
  );

  server.registerTool(
    "cerca_municipal",
    {
      title: "Cercador universal del municipi",
      description: "Cerca (semàntica + literal) a TOTES les fonts del municipi a les quals tens accés: transcripcions i ordres del dia dels plens (TRANSCRIPCIO, PLE), decrets d'alcaldia (DECRET), acords de la Junta de Govern Local (JUNTA) i compromisos (COMPROMIS). Retorna resultats ordenats per rellevància amb el tipus de font, l'id, la data i un extracte.",
      inputSchema: {
        slug: z.string().min(1),
        query: z.string().min(1),
        fonts: z.array(z.enum(["TRANSCRIPCIO", "PLE", "DECRET", "JUNTA", "COMPROMIS"])).optional().describe("Per defecte, totes les permeses"),
        desde: z.string().optional().describe("YYYY-MM-DD"),
        fins: z.string().optional().describe("YYYY-MM-DD"),
        limit: z.number().int().min(1).max(100).optional(),
      },
    },
    async (input) => eina(() => cercaMunicipalMcp(user, apiKeyId, input))
  );

  server.registerTool(
    "llistar_preparacions",
    {
      title: "Projectes de preparació del ple",
      description: "Llista els projectes de «Preparar el ple» del municipi (requereix permís de preparació): títol, tipus de sessió (PLE o COMISSIO_INFORMATIVA, amb el nom de la comissió), data de la sessió, documents, decrets i acords seleccionats, estat de l'informe i, un cop celebrat el ple, el ple de Clio vinculat i les versions de les conclusions. Inclou la guia del flux de treball (preparació i conclusions).",
      inputSchema: { slug: z.string().min(1) },
    },
    async (input) => eina(() => llistarPreparacionsMcp(user, apiKeyId, input))
  );

  server.registerTool(
    "obtenir_preparacio",
    {
      title: "Dossier complet per preparar un ple",
      description: "Retorna el DOSSIER d'un projecte de preparació d'un ple o d'una COMISSIÓ INFORMATIVA (dossier.sessio: tipus, comissió, membres i vot ponderat; per a les comissions la guia inclou `comissions` amb el marc i com omplir la secció `comissio` de l'informe): qui som (Aliança Catalana: grup i regidors propis), grups i regidors, ordre del dia, mocions d'altres grups i documents adjunts (text), decrets i acords de la JGL seleccionats, compromisos del municipi (validats: complerts, parcials, incomplerts; i pendents), l'anàlisi transversal vigent dels plens, el posicionament del partit (corpus de Clio, si hi tens accés), l'informe vigent i la GUIA amb l'ESQUEMA JSON de l'informe estructurat que pots retornar amb `enviar_preparacio`.",
      inputSchema: {
        slug: z.string().min(1),
        preparacioId: z.string().min(1),
        ambEsquema: z.boolean().optional().describe("false per no rebre l'esquema JSON (si ja el tens)"),
      },
    },
    async (input) => eina(() => obtenirPreparacioMcp(user, apiKeyId, input))
  );

  server.registerTool(
    "afegir_materials_preparacio",
    {
      title: "Afegir materials a la preparació del ple",
      description: "Afegeix MATERIALS al dossier d'un projecte de preparació del ple (requereix permís d'edició de la preparació): documents de text (mocions d'altres grups amb el grup que la presenta, propostes de dictamen, informes...), textos i mocions de l'arxiu de la BASE DE CONEIXEMENT del municipi (ids de `cerca_coneixement_municipi` / `llistar_textos_coneixement` / `llistar_mocions_arxiu`; se'n copia el text; requereix permís de la Base de Coneixement), REUNIONS del grup (`reunioIds`; se'n copia un resum), decrets (ids de `llistar_decrets` / `cerca_municipal`) i acords de la JGL (ids de `obtenir_junta`), que s'afegeixen als ja seleccionats. `ordreDia` (un punt per línia) i `instruccions` per a la IA SUBSTITUEIXEN el text actual. No elimina res: les eliminacions es fan a Clio.",
      inputSchema: {
        slug: z.string().min(1),
        preparacioId: z.string().min(1),
        documents: z
          .array(
            z.object({
              nom: z.string().trim().min(1).max(200),
              text: z.string().min(1).max(400_000),
              tipus: z.enum(TIPUS_DOCUMENT_PREPARACIO).optional().describe("ORDRE_DIA | MOCIO | PROPOSTA | INFORME | ALTRE (per defecte ALTRE)"),
              grupId: z.string().max(64).nullable().optional().describe("Grup municipal que el presenta (ids de grups a obtenir_preparacio)"),
            })
          )
          .max(30)
          .optional(),
        textIds: z.array(z.string().max(64)).max(100).optional().describe("Textos de la Base de Coneixement del municipi"),
        mocioArxiuIds: z.array(z.string().max(64)).max(100).optional().describe("Mocions de l'arxiu de la Base de Coneixement"),
        reunioIds: z.array(z.string().max(64)).max(30).optional().describe("Reunions del grup (ids de `llistar_reunions`): se'n copia un resum de la fitxa i de les conclusions (o l'anàlisi prèvia). Cal permís de reunions"),
        reunionsConfidencial: z.boolean().optional().describe("Incloure les contradiccions i els perfils de les reunions (cal permís «reunions.confidencial»)"),
        decretIds: z.array(z.string().max(64)).max(500).optional(),
        acordIds: z.array(z.string().max(64)).max(500).optional().describe("Acords de la Junta de Govern Local"),
        ordreDia: z.string().max(50_000).optional().describe("Text de l'ordre del dia (substitueix l'actual)"),
        instruccions: z.string().max(20_000).optional().describe("Instruccions per a la IA (substitueixen les actuals)"),
      },
    },
    async (input) => eina(() => afegirMaterialsPreparacioMcp(user, apiKeyId, input))
  );

  server.registerTool(
    "enviar_preparacio",
    {
      title: "Enviar l'informe de preparació del ple",
      description: "Desa un INFORME ESTRUCTURAT de preparació del ple o de la comissió informativa com a versió nova del projecte (requereix permís d'edició de la preparació). El `contingut` ha de seguir l'esquema `guia.esquema` de `obtenir_preparacio` (versio: 1): resum executiu, punts de l'ordre del dia amb recomanació de vot, mocions, fiscalització, preguntes, precs, sol·licituds d'informació, argumentari, contradiccions, promeses incomplertes, aprofitament de la transversal, comunicació, riscos, agenda... Cita les fonts amb els ids del dossier. El `contingut` pot ser un objecte JSON, el text d'un arxiu JSON estructurat o, si no pots estructurar-lo, un informe en TEXT LLIURE (Markdown o text pla) de fins a 2000000 caràcters, que es desa al camp `textLliure`. Els errors menors es corregeixen sols i es retornen com a avisos; si l'informe no és vàlid, reps la llista d'errors. " + DESC_ENVIAMENT_PARTS + " També pots pujar-lo com a fitxer (.json, .md o .txt) amb `iniciar_pujada` + `pujar_part` i passar el `pujadaId`.",
      inputSchema: {
        slug: z.string().min(1),
        preparacioId: z.string().min(1),
        contingut: z
          .union([z.record(z.string(), z.unknown()), z.string()])
          .optional()
          .describe("Informe JSON segons guia.esquema (objecte o text JSON), o text lliure (Markdown o text pla, fins a 2000000 caràcters). Omet-lo si fas servir `part` o `pujadaId`"),
        part: zPartText.optional(),
        pujadaId: z.string().max(64).optional().describe("Informe pujat com a fitxer (.json, .md o .txt) amb iniciar_pujada + pujar_part"),
        model: z.string().max(100).optional().describe("Model d'IA que ha fet l'informe (informatiu)"),
      },
    },
    async (input) => eina(() => enviarPreparacioMcp(user, apiKeyId, input))
  );

  server.registerTool(
    "obtenir_conclusions",
    {
      title: "Dossier de conclusions d'un ple celebrat",
      description: "Per a un ple JA CELEBRAT, retorna el DOSSIER DE CONCLUSIONS del projecte de preparació: les PREVISIONS (informe de preparació vigent: vots recomanats, previsió de vot de cada grup, preguntes i precs preparats, argumentari, riscos), l'ordre del dia, el material del ple adjuntat (acta, transcripció, resultat de les votacions, notes de l'equip, premsa), la transcripció del ple de Clio vinculat amb minuts (segons) i parlants atribuïts als regidors (★ = els nostres) i el temps de paraula per regidor, la composició (govern, grup propi d'Aliança Catalana i regidors propis), els compromisos del municipi, les conclusions vigents i la GUIA amb l'ESQUEMA JSON de l'informe de conclusions que pots retornar amb `enviar_conclusions`. Amb `documentId` retorna el text complet d'un document del projecte (si el dossier l'ha retallat).",
      inputSchema: {
        slug: z.string().min(1),
        preparacioId: z.string().min(1),
        documentId: z.string().min(1).optional().describe("Id d'un document del projecte per llegir-ne el text complet"),
        ambEsquema: z.boolean().optional().describe("false per no rebre l'esquema JSON (si ja el tens)"),
      },
    },
    async (input) => eina(() => obtenirConclusionsMcp(user, apiKeyId, input))
  );

  server.registerTool(
    "enviar_conclusions",
    {
      title: "Enviar les conclusions d'un ple celebrat",
      description: "Desa un INFORME DE CONCLUSIONS d'un ple celebrat com a versió nova del projecte (requereix permís d'edició de la preparació). El `contingut` ha de seguir l'esquema `guia.esquema` de `obtenir_conclusions` (versio: 1): resum executiu amb nota i balanç, dades del ple, punt per punt (resultat real, vots per grup vs previsió, el nostre vot vs recomanat, esmenes, cites amb minut), precisió de les previsions, actuació dels nostres regidors (intervencions, missatges, arguments usats i no usats, rèpliques, notes 0-10 per dimensions, recomanacions), preguntes i precs (formulades? resposta?), mocions, altres grups, aliances, contradiccions del govern, atacs rebuts, compromisos nous del govern, riscos previstos, comunicació post-ple, seguiment, lliçons i limitacions. Cita les fonts amb els ids del dossier. Els errors menors es corregeixen sols i es retornen com a avisos; si no és vàlid, reps la llista d'errors.",
      inputSchema: {
        slug: z.string().min(1),
        preparacioId: z.string().min(1),
        contingut: z.union([z.record(z.string(), z.unknown()), z.string()]).describe("Conclusions JSON segons guia.esquema"),
        model: z.string().max(100).optional().describe("Model d'IA que ha fet les conclusions (informatiu)"),
      },
    },
    async (input) => eina(() => enviarConclusionsMcp(user, apiKeyId, input))
  );

  server.registerTool(
    "enviar_analisi",
    {
      title: "Enviar una anàlisi IA a Clio (quarantena)",
      description: "NOMÉS administradors de Clio. Envia el resultat d'una anàlisi IA perquè quedi en QUARANTENA fins que un administrador l'accepti. Fases: PLE (anàlisi d'un ple, requereix pleId), MULTI (transversal de diversos plens, `versio: 2`: actualització incremental de la vigent; en acceptar-la, les `verificacionsCompromisos` actualitzen l'estat dels compromisos), SEGUIMENT (verificació de compromisos), TRANSCRIPCIO (correccions de la transcripció d'un ple: noms mal reconeguts, torns mal atribuïts o que barregen dues persones; requereix pleId i els números de segment de obtenir_ple amb perSegments: true). El `contingut` ha de complir exactament l'esquema JSON de la fase que retorna `obtenir_municipi` (guiaAnalisi.esquemes). Si no el compleix, rebràs la llista d'errors per corregir-lo.",
      inputSchema: {
        slug: z.string().min(1),
        fase: z.enum(["PLE", "MULTI", "SEGUIMENT", "TRANSCRIPCIO"]),
        pleId: z.string().optional().describe("Obligatori per a les fases PLE i TRANSCRIPCIO"),
        contingut: z.union([z.record(z.string(), z.unknown()), z.string()]).describe("Objecte JSON segons l'esquema de la fase"),
        model: z.string().max(100).optional().describe("Model d'IA que ha fet l'anàlisi (informatiu)"),
        notes: z.string().max(4000).optional().describe("Notes per a l'administrador que la revisarà"),
      },
    },
    async (input) => eina(() => enviarAnalisi(user, apiKeyId, input))
  );
}

/** Espais parlamentaris: anàlisi IA de les sessions (plens i comissions) a partir de la transcripció pròpia. */
function registrarParlament(server: McpServer, user: McpUser, apiKeyId: string) {
  server.registerTool(
    "parlament_llistar_espais",
    {
      title: "Llistar els meus espais parlamentaris",
      description: "Llista els espais parlamentaris (grups del Parlament de Catalunya) on l'usuari és membre, amb la legislatura, el grup propi i els permisos: veure plens i comissions i «Analitzar amb IA» (necessari per enviar anàlisis). Fes-la servir primer per obtenir el `slug` de l'espai.",
      inputSchema: {},
    },
    async () => eina(() => llistarEspaisParlament(user, apiKeyId))
  );

  server.registerTool(
    "parlament_llistar_sessions_transcrites",
    {
      title: "Sessions del Parlament amb transcripció pròpia",
      description: "Llista les sessions (Ple i comissions) que tenen transcripció PRÒPIA de Clio (WhisperX, revisada amb Qwen quan n'hi ha), de la més recent a la més antiga, amb l'estat de la transcripció de cada vídeo, si ja tenen anàlisi IA acceptada o propostes pendents, l'enllaç al visor i si pots enviar-ne l'anàlisi. Filtres: àmbit (PLE / COMISSIONS), dates (YYYY-MM-DD) i només les que encara no tenen anàlisi.",
      inputSchema: {
        slug: z.string().min(1).describe("Slug de l'espai (de parlament_llistar_espais)"),
        ambit: z.enum(["PLE", "COMISSIONS"]).optional(),
        desde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        fins: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        nomesSenseAnalisi: z.boolean().optional().describe("true = només les sessions sense anàlisi acceptada ni proposta pendent"),
        limit: z.number().int().min(1).max(500).optional(),
      },
    },
    async (input) => eina(() => llistarSessionsTranscrites(user, apiKeyId, input))
  );

  server.registerTool(
    "parlament_obtenir_sessio_analisi",
    {
      title: "Dossier d'una sessió del Parlament per analitzar-la",
      description: "Retorna el DOSSIER d'una sessió (Ple o comissió) per fer-ne l'anàlisi IA: font de la transcripció (`font.principal`: WHISPERX_QWEN, WHISPERX o, només si no n'hi ha cap de pròpia, OFICIAL amb avís), grup propi, grups parlamentaris (grupCodi), persones que intervenen (personaId; ★ = el nostre grup; diputats, Govern, presidència), ordre del dia (puntId P<n>, amb el resultat i els vots publicats), acords, iniciatives, compromisos anteriors del Govern pendents, temps de paraula calculat per Clio i la TRANSCRIPCIÓ per intervencions (id S<n>, segon `t` dins de la font de vídeo `font`, orador, grup, punt i text). Paginat: demana les pàgines següents fins a `pagines`. La primera pàgina inclou la GUIA D'ANÀLISI amb els esquemes JSON (SESSIO, MULTI, SEGUIMENT) per retornar el resultat amb `parlament_enviar_analisi`.",
      inputSchema: {
        slug: z.string().min(1),
        sessioId: z.string().min(1),
        pagina: z.number().int().min(1).optional().describe("Pàgina de la transcripció (per defecte 1)"),
        ambEsquema: z.boolean().optional().describe("false per no rebre els esquemes JSON (si ja els tens)"),
      },
    },
    async (input) => eina(() => obtenirSessioAnalisi(user, apiKeyId, input))
  );

  server.registerTool(
    "parlament_obtenir_analisis",
    {
      title: "Anàlisis IA existents de sessions del Parlament",
      description: "Retorna les anàlisis IA d'una sessió o de l'espai: l'acceptada (vigent) i les propostes pendents de revisar (per defecte), amb el contingut complet, l'origen (AUTO = pipeline automàtic amb el model de l'espai, MANUAL, MCP), el model, la font de la transcripció, els avisos de validació i les mètriques de temps de paraula. Filtres: sessioId, estat (PENDENT, ACCEPTADA, REBUTJADA, SUBSTITUIDA) i fase (SESSIO, MULTI, SEGUIMENT).",
      inputSchema: {
        slug: z.string().min(1),
        sessioId: z.string().optional(),
        estat: z.enum(["PENDENT", "ACCEPTADA", "REBUTJADA", "SUBSTITUIDA"]).optional(),
        fase: z.enum(["SESSIO", "MULTI", "SEGUIMENT"]).optional(),
        limit: z.number().int().min(1).max(100).optional(),
      },
    },
    async (input) => eina(() => obtenirAnalisisParlament(user, apiKeyId, input))
  );

  server.registerTool(
    "parlament_obtenir_transversal",
    {
      title: "Dossier per a l'anàlisi transversal (MULTI) del Parlament",
      description: "Per a l'anàlisi TRANSVERSAL de diverses sessions: retorna les anàlisis acceptades (resum, punts amb vots per grup, posicionaments, compromisos, intervencions clau, atacs i contradiccions) de la més antiga a la més recent, els compromisos del Govern pendents, la transversal vigent (`transversalVigent`, per actualitzar-la) i els indicadors objectius calculats per Clio (`calcul`: temps de paraula, vots i coincidència entre grups, atacs, balanç de compromisos; no els recalculis). Inclou la guia i l'esquema MULTI per enviar-la amb `parlament_enviar_analisi` (fase MULTI): evolució de posicions, aliances, compromisos incomplerts, temes recurrents, contradiccions, oportunitats, alertes i verificacions de compromisos.",
      inputSchema: { slug: z.string().min(1), ambEsquema: z.boolean().optional() },
    },
    async (input) => eina(() => obtenirTransversal(user, apiKeyId, input))
  );

  server.registerTool(
    "parlament_obtenir_seguiment",
    {
      title: "Compromisos del Govern per verificar (SEGUIMENT)",
      description: "Retorna els compromisos i anuncis del Govern registrats a l'espai encara pendents de verificar (COMPROMÍS #NNN: text, conseller/a, departament, termini, data prevista, cita i moment del vídeo, historial) i el que s'ha dit a les sessions posteriors (anàlisis acceptades), amb la guia i l'esquema SEGUIMENT. Envia les verificacions amb `parlament_enviar_analisi` (fase SEGUIMENT) només quan hi hagi evidència nova.",
      inputSchema: { slug: z.string().min(1), ambEsquema: z.boolean().optional() },
    },
    async (input) => eina(() => obtenirSeguiment(user, apiKeyId, input))
  );

  server.registerTool(
    "parlament_enviar_analisi",
    {
      title: "Enviar una anàlisi IA d'una sessió del Parlament (quarantena)",
      description: "Desa una anàlisi IA en QUARANTENA fins que algú amb el permís «Analitzar amb IA» (plens.analitzar per al Ple, la transversal i el seguiment; comissions.analitzar per a les comissions del seu àmbit) l'accepti. Fases: SESSIO (requereix sessioId: resum, punts amb el que s'ha debatut i decidit i el vot de cada grup, intervencions clau amb cites, posicionament per grup, atacs i al·lusions al nostre grup, compromisos del Govern amb conseller/a i termini, contradiccions, oportunitats —preguntes, mocions, iniciatives a registrar—, alertes i temes), MULTI (transversal) i SEGUIMENT (verificació de compromisos). El `contingut` ha de seguir l'esquema de la fase (guia de `parlament_obtenir_sessio_analisi`). Els errors menors es corregeixen sols i es retornen com a `avisos` (també les referències desconegudes); si l'estructura no és vàlida, reps la llista d'errors per corregir-la.",
      inputSchema: {
        slug: z.string().min(1),
        fase: z.enum(["SESSIO", "MULTI", "SEGUIMENT"]),
        sessioId: z.string().optional().describe("Obligatori per a la fase SESSIO"),
        contingut: z.union([z.record(z.string(), z.unknown()), z.string()]).describe("Objecte JSON segons l'esquema de la fase"),
        model: z.string().max(100).optional().describe("Model d'IA que ha fet l'anàlisi (informatiu)"),
        notes: z.string().max(4000).optional().describe("Notes per a qui la revisarà"),
      },
    },
    async (input) => eina(() => enviarAnalisiParlament(user, apiKeyId, input))
  );
}

