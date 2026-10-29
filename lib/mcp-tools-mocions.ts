/**
 * Eines MCP de la Base de Coneixement del municipi i del preparador de mocions.
 *
 * Convencions dels espais municipals (lib/mcp-municipis*.ts): cada eina rep
 * `slug` (de llistar_municipis) i a cada crida es comprova que l'usuari és
 * MEMBRE de l'espai i té el permís de la funcionalitat:
 *  - Base de Coneixement: `coneixement` (VIEW per llegir, EDIT per afegir/editar).
 *  - Mocions en preparació: `preparacio` (VIEW per llegir, EDIT per escriure i IA).
 * Les denegacions s'auditen (MUNICIPI_ACCESS_DENIED) i cada crida queda
 * auditada (MCP_TOOL_CALL) només amb ids i comptadors, mai contingut.
 * Per disseny, via MCP no s'elimina res (com al Programa electoral): les
 * eliminacions es fan a Clio.
 */

import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { prisma } from "./prisma";
import { audit } from "./audit-logger";
import { logger } from "./logger";
import type { McpAuthUser } from "./mcp-auth";
import path from "path";
import { DESC_PUJADA_PARTS, fitxerEinaMcp } from "./mcp-pujades";
import { DescarregaError, descarregaUrl, nomAmbExtensio } from "./descarrega-url";
import { McpToolError } from "./mcp-tools";
import { META_CODI } from "./mcp-registre";
import { canEnterMunicipi, canMunicipi, type MunicipiAccess } from "./municipi-access";
import { getMunicipiAccess } from "./mcp-acces";
import { auditDenegacioMcp } from "./mcp-municipis";
import { accesCorpus } from "./municipi-preparacio-corpus";
import { accesMocioEspai } from "./municipi-mocions-access";
import {
  CONEIXEMENT_MAX_BYTES,
  ConeixementError,
  EXT_PERMESES,
  adjuntarFitxerMocioArxiu,
  adjuntarFitxerText,
  actualitzarMocioArxiu,
  actualitzarText,
  cercaConeixement,
  crearMocioArxiu,
  crearText,
  extreureMetadadesMocio,
  llistarMocionsArxiu,
  llistarTextos,
  obtenirMocioArxiu,
  obtenirText,
  resumConeixement,
} from "./municipi-coneixement-server";
import {
  MocioError,
  actualitzarMocio,
  afegirAdjunt,
  arxivarMocio,
  construirDossierMocio,
  crearMocio,
  desarConfig,
  desarRedaccio,
  desarResultatIA,
  exportarMocio,
  iniciarIA,
  llistarMocions,
  obtenirConfig,
  obtenirMocio,
} from "./municipi-mocions-server";
import { GUIA_MOCIONS_MCP, normalitzarRedaccio } from "./municipi-mocions-ia";
import {
  COMPLIMENT_MOCIO_LABEL,
  ORIGEN_MOCIO_LABEL,
  RESULTAT_MOCIO_LABEL,
  TIPUS_MOCIO_LABEL,
  TIPUS_TEXT_CONEIXEMENT,
  TIPUS_TEXT_CONEIXEMENT_LABEL,
} from "./municipi-coneixement-api";
import { ESTAT_MOCIO_LABEL, ESTATS_MOCIO, OPERACIO_IA_INFO, TIPUS_ADJUNT_MOCIO } from "./municipi-mocions-api";
import { zConfigMocions, zMocioArxiu, zMocioCrear, zMocioPatch, zOperacioIA, zTextConeixement } from "./municipi-mocions-schemas";

export interface ContextMcpMocions {
  user: McpAuthUser;
  apiKeyId: string;
  /** Origen públic (https://host) per construir enllaços */
  origin: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

const LECTURA = { readOnlyHint: true, openWorldHint: false } as const;
const ESCRIPTURA = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;
const zSlug = z.string().min(1).describe("Slug del municipi (de llistar_municipis)");
const PAGINA = 20_000;

class EinaError extends Error {
  constructor(message: string, public code: string) {
    super(message);
  }
}

interface Sortida {
  dades: unknown;
  audit?: Record<string, unknown>;
}

/** Camps per enviar el fitxer ORIGINAL (PDF, DOCX, TXT o MD) amb una eina MCP. */
const zFitxerOriginal = {
  fitxerBase64: z.string().max(35_000_000).optional().describe("Fitxer ORIGINAL en base64 (PDF, DOCX, TXT o MD; màx. 25 MB): es desa i es pot descarregar des de Clio"),
  nomFitxer: z.string().trim().min(1).max(200).optional().describe("Nom del fitxer amb extensió (obligatori amb fitxerBase64)"),
  pujadaId: z.string().max(64).optional().describe("Fitxer pujat per parts (`iniciar_pujada` + `pujar_part`), en lloc de `fitxerBase64`"),
};

/** Fitxer original descarregat d'un enllaç públic (amb protecció SSRF). */
async function fitxerDesDeUrl(url: string, nomFitxer?: string): Promise<{ nom: string; buffer: Buffer; finalitza: () => Promise<void> }> {
  try {
    const d = await descarregaUrl(url, CONEIXEMENT_MAX_BYTES);
    const nom = nomFitxer?.trim() ? path.basename(nomFitxer.trim()) : nomAmbExtensio(d.nom, d.contentType ?? undefined, EXT_PERMESES);
    return { nom, buffer: d.buffer, finalitza: async () => undefined };
  } catch (e) {
    if (e instanceof DescarregaError) throw new EinaError(e.message, "BAD_INPUT");
    throw e;
  }
}

function pagina(text: string, offset = 0) {
  const o = Math.max(0, Math.min(offset, text.length));
  const tros = text.slice(o, o + PAGINA);
  return { text: tros, offset: o, total: text.length, textSeguentOffset: o + PAGINA < text.length ? o + PAGINA : null };
}

export function registrarEinesMocions(server: McpServer, ctx: ContextMcpMocions): void {
  const { user, apiKeyId, origin } = ctx;

  async function usuari() {
    const u = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true, municipiOnly: true } });
    return { id: user.id, role: u?.role ?? user.role, municipiOnly: u?.municipiOnly ?? false };
  }

  async function accesEspai(slug: string, claus: Array<[string, "VIEW" | "EDIT"]>): Promise<MunicipiAccess> {
    const a = await getMunicipiAccess(await usuari(), slug);
    const checks = claus.map(([k, n]) => `${k}:${n}`).join("&");
    if (!a || !canEnterMunicipi(a) || !a.membre) {
      await auditDenegacioMcp(user, slug, a, checks, a ? "NOT_MEMBER" : "NOT_FOUND");
      throw new EinaError("Municipi no trobat o sense accés", "NOT_FOUND");
    }
    for (const [k, n] of claus) {
      if (!canMunicipi(a, k, n)) {
        await auditDenegacioMcp(user, slug, a, checks, "PERMISSION");
        throw new EinaError(
          k === "coneixement"
            ? n === "EDIT" ? "No tens permís d'edició de la Base de Coneixement d'aquest municipi" : "No tens accés a la Base de Coneixement d'aquest municipi"
            : n === "EDIT" ? "No tens permís d'edició de la preparació del ple (mocions) d'aquest municipi" : "No tens accés a la preparació del ple (mocions) d'aquest municipi",
          "FORBIDDEN"
        );
      }
    }
    return a;
  }

  async function auditaCrida(tool: string, escriptura: boolean, details: Record<string, unknown>, outcome: "SUCCESS" | "FAILURE") {
    await audit({
      userId: user.id, userEmail: user.email, action: "MCP_TOOL_CALL", resource: "McpApiKey", resourceId: apiKeyId,
      details: { tool, write: escriptura, ...details }, ipAddress: ctx.ipAddress ?? null, userAgent: ctx.userAgent ?? null, outcome, severity: "INFO",
    }).catch(() => null);
  }

  /** Embolcall comú: rate limit, accés, auditoria i errors llegibles per a la IA. */
  async function executa(
    tool: string,
    claus: Array<[string, "VIEW" | "EDIT"]>,
    args: { slug: string } & Record<string, unknown>,
    fn: (a: MunicipiAccess) => Promise<Sortida>
  ): Promise<CallToolResult> {
    const escriptura = claus.some(([, n]) => n === "EDIT");
    // Límits de peticions: els aplica l'embolcall comú (lib/mcp-registre.ts)
    const ids: Record<string, unknown> = { slug: args.slug.slice(0, 60) };
    for (const k of ["textId", "mocioId", "preparacioId", "tipus", "operacio", "estat"]) if (typeof args[k] === "string") ids[k] = String(args[k]).slice(0, 64);
    try {
      const a = await accesEspai(args.slug, claus);
      ids.espaiId = a.espai.id;
      const r = await fn(a);
      await auditaCrida(tool, escriptura, { ...ids, ...(r.audit ?? {}) }, "SUCCESS");
      return { content: [{ type: "text", text: JSON.stringify(r.dades, null, 2) }] };
    } catch (e) {
      const coneguda = e instanceof EinaError || e instanceof MocioError || e instanceof ConeixementError || e instanceof McpToolError;
      await auditaCrida(tool, escriptura, { ...ids, error: e instanceof EinaError ? e.code : coneguda ? "VALIDATION" : "INTERNAL" }, "FAILURE");
      if (coneguda) {
        const codi = e instanceof EinaError || e instanceof McpToolError ? e.code : "BAD_INPUT";
        return { content: [{ type: "text", text: (e as Error).message }], isError: true, _meta: { [META_CODI]: codi } };
      }
      logger.error({ err: e instanceof Error ? e.message : String(e), tool }, "[mcp-mocions] error inesperat");
      return { content: [{ type: "text", text: "Error inesperat executant l'eina." }], isError: true, _meta: { [META_CODI]: "INTERNAL" } };
    }
  }

  const urlMocio = (slug: string, id: string) => `${origin}/municipi/${slug}/preparacio/mocions/${id}`;
  const urlConeixement = (slug: string) => `${origin}/municipi/${slug}/coneixement`;

  // ═══ BASE DE CONEIXEMENT ═══════════════════════════════════════════════════

  server.registerTool(
    "resum_coneixement_municipi",
    {
      title: "Base de Coneixement del municipi: resum",
      description:
        "Resum de la Base de Coneixement d'un espai municipal (NO és la base global de Clio de `cerca_base_coneixement`): nombre de textos de referència i de mocions arxivades, mocions per resultat, temes freqüents, darrers elements i grups municipals. Punt de partida per treballar-hi; inclou els catàlegs de valors (tipus de text, tipus de moció, resultats, origens, compliment).",
      inputSchema: { slug: zSlug },
      annotations: LECTURA,
    },
    async (args) =>
      executa("resum_coneixement_municipi", [["coneixement", "VIEW"]], args, async (a) => ({
        dades: {
          municipi: { slug: a.espai.slug, nom: a.espai.nom },
          potEditar: canMunicipi(a, "coneixement", "EDIT"),
          url: urlConeixement(a.espai.slug),
          ...(await resumConeixement(a.espai.id)),
          catalegs: {
            tipusText: TIPUS_TEXT_CONEIXEMENT_LABEL,
            tipusMocio: TIPUS_MOCIO_LABEL,
            resultats: RESULTAT_MOCIO_LABEL,
            origens: ORIGEN_MOCIO_LABEL,
            compliment: COMPLIMENT_MOCIO_LABEL,
          },
        },
      }))
  );

  server.registerTool(
    "cerca_coneixement_municipi",
    {
      title: "Cercar a la Base de Coneixement del municipi",
      description:
        "Cerca per paraules clau als textos de referència i a l'arxiu de mocions del municipi (títol, tema, etiquetes, resum, acords i text). Retorna ids per llegir amb `obtenir_text_coneixement` / `obtenir_mocio_arxiu` o vincular a una moció amb `vincular_context_mocio`.",
      inputSchema: {
        slug: zSlug,
        query: z.string().min(2).max(500),
        textos: z.boolean().optional().describe("Incloure textos (per defecte sí)"),
        mocions: z.boolean().optional().describe("Incloure mocions de l'arxiu (per defecte sí)"),
        limit: z.number().int().min(1).max(50).optional(),
      },
      annotations: LECTURA,
    },
    async (args) =>
      executa("cerca_coneixement_municipi", [["coneixement", "VIEW"]], args, async (a) => {
        const hits = await cercaConeixement(a.espai.id, args.query, { limit: args.limit ?? 15, textos: args.textos, mocions: args.mocions });
        return { dades: { hits }, audit: { n: hits.length } };
      })
  );

  server.registerTool(
    "llistar_textos_coneixement",
    {
      title: "Llistar textos de la Base de Coneixement",
      description: "Llista els textos de referència del municipi (ordenances, pressupost, informes, plans, argumentaris, notes de premsa, dades...) amb metadades i un extracte. Filtres opcionals.",
      inputSchema: {
        slug: zSlug,
        q: z.string().max(200).optional().describe("Text a cercar (títol, tema, descripció, contingut)"),
        tipus: z.enum(TIPUS_TEXT_CONEIXEMENT).optional(),
        tema: z.string().max(120).optional(),
        etiqueta: z.string().max(60).optional(),
      },
      annotations: LECTURA,
    },
    async (args) =>
      executa("llistar_textos_coneixement", [["coneixement", "VIEW"]], args, async (a) => {
        const r = await llistarTextos(a.espai.id, args);
        return { dades: r, audit: { n: r.items.length } };
      })
  );

  server.registerTool(
    "obtenir_text_coneixement",
    {
      title: "Llegir un text de la Base de Coneixement",
      description: "Retorna les metadades i el text complet d'un text de referència, per pàgines de 20.000 caràcters (si `textSeguentOffset` no és null, torna a cridar amb aquest `offset`).",
      inputSchema: { slug: zSlug, textId: z.string().min(1), offset: z.number().int().min(0).optional() },
      annotations: LECTURA,
    },
    async (args) =>
      executa("obtenir_text_coneixement", [["coneixement", "VIEW"]], args, async (a) => {
        const t = await obtenirText(a.espai.id, args.textId);
        if (!t) throw new EinaError("Text no trobat", "NOT_FOUND");
        const { text, ...resta } = t;
        return { dades: { ...resta, ...pagina(text, args.offset) } };
      })
  );

  server.registerTool(
    "afegir_text_coneixement",
    {
      title: "Afegir un text a la Base de Coneixement",
      description: "Afegeix un text de referència a la Base de Coneixement del municipi (requereix permís d'edició). Fes-lo servir per desar context reutilitzable: normativa, ordenances, dades, informes, articles, argumentaris... Si el contingut ve d'un document (PDF, DOCX...), envia'n també el FITXER ORIGINAL (`fitxerBase64` + `nomFitxer`): es desa i es pot descarregar des de Clio. Cal `text`, el fitxer o tots dos; si envies tots dos, es desa el teu `text` (si no, s'extreu del fitxer). " + DESC_PUJADA_PARTS + " Retorna l'id.",
      inputSchema: { slug: zSlug, ...zTextConeixement.shape, text: z.string().min(1).max(600_000).optional().describe("Contingut complet"), ...zFitxerOriginal },
      annotations: ESCRIPTURA,
    },
    async ({ slug, fitxerBase64, nomFitxer, pujadaId, ...input }) =>
      executa("afegir_text_coneixement", [["coneixement", "EDIT"]], { slug, tipus: input.tipus }, async (a) => {
        const fitxer = await fitxerEinaMcp(user.id, { fitxerBase64, nomFitxer, pujadaId }, CONEIXEMENT_MAX_BYTES);
        if (!fitxer && !input.text?.trim()) throw new EinaError("Cal `text` o el fitxer original (`fitxerBase64` + `nomFitxer`, o `pujadaId`)", "BAD_INPUT");
        const t = await crearText({ espaiId: a.espai.id, autorId: user.id, origen: "MCP", input, fitxer: fitxer ?? undefined, prefereixText: true });
        await fitxer?.finalitza();
        return {
          dades: { id: t.id, titol: t.titol, tipus: t.tipus, caracters: t.caracters, teFitxer: t.teFitxer, url: urlConeixement(a.espai.slug) },
          audit: { textId: t.id, caracters: t.caracters, fitxer: !!fitxer },
        };
      })
  );

  server.registerTool(
    "actualitzar_text_coneixement",
    {
      title: "Actualitzar un text de la Base de Coneixement",
      description: "Modifica les metadades (títol, tipus, tema, etiquetes, descripció, font, data) o el contingut d'un text de referència (requereix permís d'edició). Només s'actualitzen els camps enviats.",
      inputSchema: { slug: zSlug, textId: z.string().min(1), ...zTextConeixement.partial().shape },
      annotations: ESCRIPTURA,
    },
    async ({ slug, textId, ...input }) =>
      executa("actualitzar_text_coneixement", [["coneixement", "EDIT"]], { slug, textId }, async (a) => {
        const t = await actualitzarText(a.espai.id, textId, input);
        if (!t) throw new EinaError("Text no trobat", "NOT_FOUND");
        return { dades: { id: t.id, titol: t.titol, actualitzat: Object.keys(input) } };
      })
  );

  server.registerTool(
    "llistar_mocions_arxiu",
    {
      title: "Llistar l'arxiu de mocions del municipi",
      description:
        "Llista les mocions arxivades a la Base de Coneixement del municipi (de qualsevol grup, d'altres municipis o plantilles del partit) amb presentant, dates, tema, tipus, origen, resultat i votació per grup. Filtres opcionals. Inclou les facetes (temes, presentants, anys) i els grups municipals.",
      inputSchema: {
        slug: zSlug,
        q: z.string().max(200).optional(),
        presentant: z.string().max(200).optional(),
        grupId: z.string().max(64).optional(),
        tema: z.string().max(120).optional(),
        tipus: zMocioArxiu.shape.tipus,
        resultat: zMocioArxiu.shape.resultat,
        origen: zMocioArxiu.shape.origen,
        desde: z.string().optional().describe("YYYY-MM-DD"),
        fins: z.string().optional().describe("YYYY-MM-DD"),
        limit: z.number().int().min(1).max(500).optional(),
      },
      annotations: LECTURA,
    },
    async (args) =>
      executa("llistar_mocions_arxiu", [["coneixement", "VIEW"]], args, async (a) => {
        const r = await llistarMocionsArxiu(a.espai.id, args);
        return { dades: r, audit: { n: r.items.length } };
      })
  );

  server.registerTool(
    "obtenir_mocio_arxiu",
    {
      title: "Llegir una moció de l'arxiu",
      description: "Retorna una moció de l'arxiu amb totes les metadades (votació, esmenes, debat, posicions dels grups, seguiment) i el text complet per pàgines de 20.000 caràcters.",
      inputSchema: { slug: zSlug, mocioId: z.string().min(1), offset: z.number().int().min(0).optional() },
      annotations: LECTURA,
    },
    async (args) =>
      executa("obtenir_mocio_arxiu", [["coneixement", "VIEW"]], args, async (a) => {
        const m = await obtenirMocioArxiu(a.espai.id, args.mocioId);
        if (!m) throw new EinaError("Moció no trobada a l'arxiu", "NOT_FOUND");
        const { text, ...resta } = m;
        return { dades: { ...resta, ...pagina(text, args.offset) } };
      })
  );

  server.registerTool(
    "afegir_mocio_arxiu",
    {
      title: "Afegir una moció a l'arxiu",
      description:
        "Afegeix una moció a l'arxiu de la Base de Coneixement del municipi (requereix permís d'edició): títol, presentant (grup o partit; grupId si és un grup del municipi), text complet, i opcionalment signants, adherits, dates (YYYY-MM-DD), tema, etiquetes, tipus, origen (pròpia, altre grup, altre municipi, plantilla del partit, entitat), resultat, votació per grup, esmenes, resum del debat, posicions dels grups, acords, compliment i seguiment. Si només tens el text, `extreure_metadades_mocio` en proposa les metadades.",
      inputSchema: { slug: zSlug, ...zMocioArxiu.shape, text: z.string().min(1).max(600_000).optional().describe("Text complet de la moció"), ...zFitxerOriginal },
      annotations: ESCRIPTURA,
    },
    async ({ slug, fitxerBase64, nomFitxer, pujadaId, ...input }) =>
      executa("afegir_mocio_arxiu", [["coneixement", "EDIT"]], { slug }, async (a) => {
        const fitxer = await fitxerEinaMcp(user.id, { fitxerBase64, nomFitxer, pujadaId }, CONEIXEMENT_MAX_BYTES);
        if (!fitxer && !input.text?.trim()) throw new EinaError("Cal `text` o el fitxer original (`fitxerBase64` + `nomFitxer`, o `pujadaId`)", "BAD_INPUT");
        const m = await crearMocioArxiu({ espaiId: a.espai.id, autorId: user.id, origen: "MCP", input, fitxer: fitxer ?? undefined, prefereixText: true });
        await fitxer?.finalitza();
        return {
          dades: { id: m.id, titol: m.titol, presentant: m.presentant, resultat: m.resultat, teFitxer: m.teFitxer, url: urlConeixement(a.espai.slug) },
          audit: { mocioId: m.id, fitxer: !!fitxer },
        };
      })
  );

  server.registerTool(
    "adjuntar_original_coneixement",
    {
      title: "Adjuntar el document original a la Base de Coneixement",
      description: "Adjunta el FITXER ORIGINAL (PDF, DOCX, TXT o MD; màx. 25 MB) en base64, per parts (`pujadaId`) o des d'un ENLLAÇ públic (`url`: Clio el descarrega) a un text (`tipus` TEXT, `id` de llistar_textos_coneixement) o a una moció de l'arxiu (`tipus` MOCIO, `id` de llistar_mocions_arxiu) que ja existeix, p. ex. els afegits només amb text. Requereix permís d'edició. A partir d'ara es pot descarregar des de Clio («Original»). No modifica el text ni les metadades, llevat que demanis `substituirText: true` (llavors el text es torna a extreure del fitxer). Si ja tenia un original, el substitueix. " + DESC_PUJADA_PARTS,
      inputSchema: {
        slug: zSlug,
        tipus: z.enum(["TEXT", "MOCIO"]),
        id: z.string().min(1).max(64),
        ...zFitxerOriginal,
        url: z.string().trim().url().max(2000).optional().describe("Enllaç públic (http/https) al fitxer original: Clio el descarrega. En lloc de `fitxerBase64`/`pujadaId`. Amb `nomFitxer` pots forçar-ne el nom"),
        substituirText: z.boolean().optional().describe("Per defecte false: es conserva el text actual"),
      },
      annotations: ESCRIPTURA,
    },
    async ({ slug, tipus, id, fitxerBase64, nomFitxer, pujadaId, url, substituirText }) =>
      executa("adjuntar_original_coneixement", [["coneixement", "EDIT"]], { slug, tipus, ...(tipus === "TEXT" ? { textId: id } : { mocioId: id }) }, async (a) => {
        if (url && (fitxerBase64 || pujadaId)) throw new EinaError("Envia `url`, `fitxerBase64` o `pujadaId`, només un", "BAD_INPUT");
        const fitxer = url ? await fitxerDesDeUrl(url, nomFitxer) : await fitxerEinaMcp(user.id, { fitxerBase64, nomFitxer, pujadaId }, CONEIXEMENT_MAX_BYTES);
        if (!fitxer) throw new EinaError("Cal el fitxer original: `url`, `fitxerBase64` + `nomFitxer`, o `pujadaId`", "BAD_INPUT");
        const r = tipus === "TEXT"
          ? await adjuntarFitxerText(a.espai.id, id, fitxer, { substituirText })
          : await adjuntarFitxerMocioArxiu(a.espai.id, id, fitxer, { substituirText });
        if (!r) throw new EinaError(tipus === "TEXT" ? "Text no trobat" : "Moció no trobada a l'arxiu", "NOT_FOUND");
        await fitxer.finalitza();
        return { dades: { id, tipus, teFitxer: true, ...r, url: urlConeixement(a.espai.slug) }, audit: { mida: r.mida, substituit: r.substituit, textSubstituit: r.textSubstituit, desDeUrl: !!url } };
      })
  );

  server.registerTool(
    "actualitzar_mocio_arxiu",
    {
      title: "Actualitzar una moció de l'arxiu",
      description: "Modifica una moció de l'arxiu (requereix permís d'edició): p.ex. registrar el resultat i la votació després del ple, afegir esmenes o el resum del debat, o actualitzar el compliment i el seguiment. Només s'actualitzen els camps enviats.",
      inputSchema: { slug: zSlug, mocioId: z.string().min(1), ...zMocioArxiu.partial().shape },
      annotations: ESCRIPTURA,
    },
    async ({ slug, mocioId, ...input }) =>
      executa("actualitzar_mocio_arxiu", [["coneixement", "EDIT"]], { slug, mocioId }, async (a) => {
        const m = await actualitzarMocioArxiu(a.espai.id, mocioId, input);
        if (!m) throw new EinaError("Moció no trobada a l'arxiu", "NOT_FOUND");
        return { dades: { id: m.id, titol: m.titol, resultat: m.resultat, actualitzat: Object.keys(input) } };
      })
  );

  server.registerTool(
    "extreure_metadades_mocio",
    {
      title: "Proposar metadades d'una moció",
      description: "A partir del text d'una moció, en proposa les metadades (títol, presentant, dates, tema, etiquetes, acords, resultat, votació...) amb el model d'IA de l'espai (o heurística si no n'hi ha). NO desa res: revisa-les i fes servir `afegir_mocio_arxiu`.",
      inputSchema: { slug: zSlug, text: z.string().min(20).max(200_000) },
      annotations: LECTURA,
    },
    async (args) =>
      executa("extreure_metadades_mocio", [["coneixement", "EDIT"]], { slug: args.slug }, async (a) => {
        const r = await extreureMetadadesMocio(a.espai.id, args.text);
        const { text: _t, ...proposta } = r.proposta;
        void _t;
        return { dades: { ...r, proposta }, audit: { metode: r.metode } };
      })
  );

  // ═══ MOCIONS EN PREPARACIÓ ═════════════════════════════════════════════════

  const accesMocio = async (a: MunicipiAccess) => accesMocioEspai(a, await accesCorpus(await usuari()));

  server.registerTool(
    "llistar_mocions",
    {
      title: "Llistar les mocions en preparació",
      description:
        "Llista les mocions PRÒPIES en preparació del municipi («Preparar el ple» → Mocions): títol, tipus, estat, data del ple i data límit de registre, preparació del ple vinculada, probabilitat d'aprovació (si s'ha analitzat) i resultat. Inclou la configuració del ROM (terminis, minuts d'intervenció) i la GUIA del flux de treball amb els esquemes JSON.",
      inputSchema: { slug: zSlug, preparacioId: z.string().optional(), estat: z.enum(ESTATS_MOCIO).optional() },
      annotations: LECTURA,
    },
    async (args) =>
      executa("llistar_mocions", [["preparacio", "VIEW"]], args, async (a) => {
        const [items, config] = await Promise.all([llistarMocions(a.espai.id, args), obtenirConfig(a.espai.id)]);
        return {
          dades: {
            municipi: { slug: a.espai.slug, nom: a.espai.nom },
            potEditar: canMunicipi(a, "preparacio", "EDIT"),
            mocions: items.map((m) => ({ ...m, url: urlMocio(a.espai.slug, m.id) })),
            config,
            estats: ESTAT_MOCIO_LABEL,
            operacionsIA: OPERACIO_IA_INFO,
            guia: { proposit: GUIA_MOCIONS_MCP.proposit, flux: GUIA_MOCIONS_MCP.flux },
          },
          audit: { n: items.length },
        };
      })
  );

  server.registerTool(
    "obtenir_mocio",
    {
      title: "Obtenir una moció en preparació (i el dossier)",
      description:
        "Retorna una moció en preparació: idea, instruccions, text vigent (títol, exposició de motius, acords, trasllats), text complet compost, avisos de forma i terminis, context vinculat, anàlisi, argumentari, comunicació, esmenes previstes, resultat i versions. Amb `ambDossier: true` inclou el DOSSIER complet que fa servir la IA (adjunts, Base de Coneixement vinculada i similar, historial de vots dels grups, ordre del dia, cerca municipal, programa electoral, corpus del partit) i la GUIA amb el marc normatiu i els ESQUEMES JSON per a `desar_redaccio_mocio` i `desar_analisi_mocio`.",
      inputSchema: {
        slug: zSlug,
        mocioId: z.string().min(1),
        ambDossier: z.boolean().optional(),
        ambVersions: z.boolean().optional().describe("Incloure el text de totes les versions (per defecte només la llista)"),
      },
      annotations: LECTURA,
    },
    async (args) =>
      executa("obtenir_mocio", [["preparacio", "VIEW"]], args, async (a) => {
        const acc = await accesMocio(a);
        const m = await obtenirMocio(a.espai.id, args.mocioId, { potCorpus: acc.corpus.intervencions || acc.corpus.coneixement });
        if (!m) throw new EinaError("Moció no trobada", "NOT_FOUND");
        const { grups: _g, ...resta } = m;
        void _g;
        const versions = args.ambVersions ? m.versions : m.versions.map((v) => ({ id: v.id, numero: v.numero, origen: v.origen, nota: v.nota, autorNom: v.autorNom, createdAt: v.createdAt }));
        const dossier = args.ambDossier ? await construirDossierMocio(a.espai.id, args.mocioId, acc) : undefined;
        return {
          dades: { ...resta, versions, url: urlMocio(a.espai.slug, m.id), ...(dossier ? { dossier, guia: GUIA_MOCIONS_MCP } : {}) },
          audit: { ambDossier: !!args.ambDossier },
        };
      })
  );

  server.registerTool(
    "crear_mocio",
    {
      title: "Crear una moció en preparació",
      description:
        "Crea una moció NOSTRA en preparació (requereix permís d'edició de la preparació del ple): títol i idea/objectiu; opcionalment tipus, preparació del ple vinculada (de `llistar_preparacions`), data del ple, tema, context de la Base de Coneixement (ids de textos i mocions) o partir d'una moció de l'arxiu (`desDeMocioArxiuId`, en copia el text: ideal per adaptar plantilles del partit o mocions d'altres municipis).",
      inputSchema: { slug: zSlug, ...zMocioCrear.shape },
      annotations: ESCRIPTURA,
    },
    async ({ slug, ...input }) =>
      executa("crear_mocio", [["preparacio", "EDIT"]], { slug }, async (a) => {
        const id = await crearMocio({ espaiId: a.espai.id, autorId: user.id, origen: "MCP", input });
        return { dades: { id, url: urlMocio(a.espai.slug, id), seguent: "Afegeix context (adjuntar_context_mocio / vincular_context_mocio) i llegeix el dossier amb obtenir_mocio (ambDossier: true)." }, audit: { mocioId: id } };
      })
  );

  server.registerTool(
    "actualitzar_mocio",
    {
      title: "Actualitzar una moció en preparació",
      description:
        "Modifica qualsevol camp d'una moció en preparació (requereix permís d'edició): idea, instruccions, tipus, ESTAT (IDEA → ESBORRANY → EN_REVISIO → LLESTA → PRESENTADA → DEBATUDA, o RETIRADA/DESCARTADA), tema, àmbits, signants, grups conjunts, número de registre, dates (ple, límit, presentació), text (exposicioMotius, acords, trasllats: es desa una versió nova amb `notaVersio`), resultat, votació per grup, esmenes rebudes, notes del debat, context vinculat (llistes completes) o marcar el checklist de l'anàlisi. Només s'actualitzen els camps enviats.",
      inputSchema: { slug: zSlug, mocioId: z.string().min(1), ...zMocioPatch.shape },
      annotations: ESCRIPTURA,
    },
    async ({ slug, mocioId, ...input }) =>
      executa("actualitzar_mocio", [["preparacio", "EDIT"]], { slug, mocioId, estat: input.estat }, async (a) => {
        const r = await actualitzarMocio(a.espai.id, mocioId, input, { autorId: user.id, origen: "MCP" });
        if (!r) throw new EinaError("Moció no trobada", "NOT_FOUND");
        return { dades: { id: mocioId, actualitzat: r.camps, novaVersio: r.novaVersio, url: urlMocio(a.espai.slug, mocioId) } };
      })
  );

  server.registerTool(
    "adjuntar_context_mocio",
    {
      title: "Adjuntar context a una moció",
      description: "Adjunta un text de context a una moció en preparació (requereix permís d'edició): dades, normativa, una notícia, una moció de referència, notes de l'equip... La IA el tindrà al dossier. Per a context reutilitzable en altres mocions, millor `afegir_text_coneixement` + `vincular_context_mocio`.",
      inputSchema: { slug: zSlug, mocioId: z.string().min(1), nom: z.string().trim().min(1).max(200), text: z.string().min(1).max(400_000), tipus: z.enum(TIPUS_ADJUNT_MOCIO).optional() },
      annotations: ESCRIPTURA,
    },
    async ({ slug, mocioId, ...input }) =>
      executa("adjuntar_context_mocio", [["preparacio", "EDIT"]], { slug, mocioId }, async (a) => {
        const ad = await afegirAdjunt({ espaiId: a.espai.id, mocioId, autorId: user.id, ...input });
        return { dades: ad, audit: { adjuntId: ad.id, caracters: ad.caracters } };
      })
  );

  server.registerTool(
    "vincular_context_mocio",
    {
      title: "Vincular context de la Base de Coneixement",
      description: "Afegeix o treu textos i mocions de l'arxiu de la Base de Coneixement com a context d'una moció en preparació (requereix permís d'edició). Troba'ls amb `cerca_coneixement_municipi`.",
      inputSchema: {
        slug: zSlug,
        mocioId: z.string().min(1),
        textIds: z.array(z.string().max(64)).max(100).optional(),
        mocioArxiuIds: z.array(z.string().max(64)).max(100).optional(),
        accio: z.enum(["afegir", "treure"]).default("afegir"),
      },
      annotations: ESCRIPTURA,
    },
    async ({ slug, mocioId, textIds, mocioArxiuIds, accio }) =>
      executa("vincular_context_mocio", [["preparacio", "EDIT"]], { slug, mocioId }, async (a) => {
        const m = await prisma.municipiMocio.findFirst({ where: { id: mocioId, espaiId: a.espai.id }, select: { contextTextIds: true, contextMocioIds: true } });
        if (!m) throw new EinaError("Moció no trobada", "NOT_FOUND");
        const combina = (actual: string[], nous: string[] | undefined) =>
          !nous ? undefined : accio === "treure" ? actual.filter((x) => !nous.includes(x)) : Array.from(new Set([...actual, ...nous]));
        await actualitzarMocio(a.espai.id, mocioId, { contextTextIds: combina(m.contextTextIds, textIds), contextMocioIds: combina(m.contextMocioIds, mocioArxiuIds) }, { autorId: user.id, origen: "MCP" });
        const r = await prisma.municipiMocio.findUnique({ where: { id: mocioId }, select: { contextTextIds: true, contextMocioIds: true } });
        return { dades: { contextTextIds: r?.contextTextIds ?? [], contextMocioIds: r?.contextMocioIds ?? [] }, audit: { accio, n: (textIds?.length ?? 0) + (mocioArxiuIds?.length ?? 0) } };
      })
  );

  server.registerTool(
    "desar_redaccio_mocio",
    {
      title: "Desar la redacció d'una moció",
      description:
        "Desa una REDACCIÓ de la moció com a text vigent i VERSIÓ nova (requereix permís d'edició): títol, exposició de motius (Markdown), acords (llista SENSE numerar, cadascun començant amb un infinitiu: instar, demanar, rebutjar...), trasllats (destinataris) i, si és d'urgència, la justificació. Segueix el marc i l'esquema de `obtenir_mocio` (guia.esquemes.REDACCIO).",
      inputSchema: {
        slug: zSlug,
        mocioId: z.string().min(1),
        titol: z.string().trim().min(1).max(400),
        exposicioMotius: z.string().min(1).max(60_000),
        acords: z.array(z.string().min(1).max(6000)).min(1).max(30),
        trasllats: z.array(z.string().max(400)).max(20).optional(),
        justificacioUrgencia: z.string().max(8000).nullable().optional(),
        nota: z.string().max(2000).nullable().optional().describe("Què has fet i què cal revisar"),
        model: z.string().max(100).optional().describe("Model d'IA que l'ha redactada (informatiu)"),
      },
      annotations: ESCRIPTURA,
    },
    async ({ slug, mocioId, model, ...raw }) =>
      executa("desar_redaccio_mocio", [["preparacio", "EDIT"]], { slug, mocioId }, async (a) => {
        const { redaccio, errors } = normalitzarRedaccio(raw);
        if (!redaccio) throw new MocioError(`Redacció no vàlida: ${errors.join("; ")}`);
        const n = await desarRedaccio(a.espai.id, mocioId, redaccio, { origen: "MCP", model: model ?? null, autorId: user.id });
        const m = await obtenirMocio(a.espai.id, mocioId, { potCorpus: false });
        return { dades: { id: mocioId, versio: n, avisos: m?.avisos ?? [], url: urlMocio(a.espai.slug, mocioId) }, audit: { versio: n, acords: redaccio.acords.length } };
      })
  );

  server.registerTool(
    "desar_analisi_mocio",
    {
      title: "Desar una anàlisi, argumentari, comunicació o esmenes previstes",
      description:
        "Desa un resultat estructurat d'una moció en preparació (requereix permís d'edició). `tipus`: ANALISI (competència, viabilitat jurídica, impacte econòmic, informes, coherència, previsió de vots per grup, riscos, millores, checklist), ARGUMENTARI (missatge clau, arguments, intervenció oral cronometrada, rèpliques per grup, preguntes difícils), COMUNICACIO (nota de premsa i xarxes) o ESMENES (esmenes previstes i resposta). El `contingut` ha de seguir guia.esquemes de `obtenir_mocio` (ambDossier: true). Si no és vàlid, reps la llista d'errors.",
      inputSchema: {
        slug: zSlug,
        mocioId: z.string().min(1),
        tipus: z.enum(["ANALISI", "ARGUMENTARI", "COMUNICACIO", "ESMENES"]),
        contingut: z.union([z.record(z.string(), z.unknown()), z.string()]).describe("JSON segons l'esquema del tipus"),
      },
      annotations: ESCRIPTURA,
    },
    async ({ slug, mocioId, tipus, contingut }) =>
      executa("desar_analisi_mocio", [["preparacio", "EDIT"]], { slug, mocioId, tipus }, async (a) => {
        let raw: unknown = contingut;
        if (typeof contingut === "string") {
          try {
            raw = JSON.parse(contingut);
          } catch {
            throw new MocioError("El contingut no és un JSON vàlid");
          }
        }
        const { errors } = await desarResultatIA(a.espai.id, mocioId, tipus, raw);
        if (errors.length) throw new MocioError(`Contingut no vàlid: ${errors.join("; ")}`);
        return { dades: { ok: true, tipus, url: urlMocio(a.espai.slug, mocioId) } };
      })
  );

  server.registerTool(
    "generar_mocio_ia",
    {
      title: "Fer treballar la IA de l'espai en una moció",
      description:
        "Llança una operació amb el model d'IA configurat a l'espai (requereix permís d'edició), en segon pla: REDACTAR, MILLORAR (cal `instruccions`), ANALITZAR, ARGUMENTARI (opcional `minuts`), COMUNICACIO o ESMENES. Consulta el resultat amb `obtenir_mocio` (iaEstat: PROCESSANT → COMPLETAT / ERROR). Alternativa: redacta tu mateix i desa amb `desar_redaccio_mocio` / `desar_analisi_mocio`.",
      inputSchema: { slug: zSlug, mocioId: z.string().min(1), ...zOperacioIA.shape },
      annotations: ESCRIPTURA,
    },
    async ({ slug, mocioId, ...op }) =>
      executa("generar_mocio_ia", [["preparacio", "EDIT"]], { slug, mocioId, operacio: op.operacio }, async (a) => {
        const estat = await iniciarIA(a.espai.id, mocioId, user.id, op.operacio, op, await accesMocio(a));
        return { dades: { estat, operacio: op.operacio, consulta: "obtenir_mocio d'aquí a un o dos minuts" } };
      })
  );

  server.registerTool(
    "exportar_mocio",
    {
      title: "Text final d'una moció",
      description: "Retorna el text complet de la moció en Markdown amb el format institucional (capçalera, fórmula de presentació, exposició de motius, acords numerats Primer.–, Segon.–..., trasllats i signatura), llest per registrar. A Clio també es pot descarregar en DOCX.",
      inputSchema: { slug: zSlug, mocioId: z.string().min(1) },
      annotations: LECTURA,
    },
    async (args) =>
      executa("exportar_mocio", [["preparacio", "VIEW"]], args, async (a) => {
        const f = await exportarMocio(a.espai.id, args.mocioId, "md");
        if (!f) throw new EinaError("Moció no trobada", "NOT_FOUND");
        return { dades: { nom: f.nom, markdown: f.buffer.toString("utf-8"), docx: `${urlMocio(a.espai.slug, args.mocioId)}` } };
      })
  );

  server.registerTool(
    "arxivar_mocio",
    {
      title: "Passar una moció a l'arxiu",
      description: "Copia (o actualitza) la moció en preparació, amb el resultat, la votació i les esmenes, a l'arxiu de mocions de la Base de Coneixement (requereix permís d'edició de la preparació i de la Base de Coneixement). Fes-ho després del ple.",
      inputSchema: { slug: zSlug, mocioId: z.string().min(1) },
      annotations: ESCRIPTURA,
    },
    async (args) =>
      executa("arxivar_mocio", [["preparacio", "EDIT"], ["coneixement", "EDIT"]], args, async (a) => {
        const r = await arxivarMocio(a.espai.id, args.mocioId, user.id, "MCP");
        return { dades: r, audit: { mocioArxiuId: r.mocioArxiuId } };
      })
  );

  server.registerTool(
    "configurar_mocions",
    {
      title: "Configurar les mocions del municipi (ROM)",
      description: "Desa els paràmetres del Reglament orgànic municipal per a les mocions (requereix permís d'edició): nom oficial de l'Ajuntament, dies d'antelació per registrar-les, hores per a esmenes, límit de mocions per grup, minuts d'intervenció, fórmula de presentació, destinataris habituals dels trasllats i notes del ROM que la IA ha de respectar.",
      inputSchema: { slug: zSlug, ...zConfigMocions.shape },
      annotations: ESCRIPTURA,
    },
    async ({ slug, ...input }) =>
      executa("configurar_mocions", [["preparacio", "EDIT"]], { slug }, async (a) => ({ dades: await desarConfig(a.espai.id, input) }))
  );
}
