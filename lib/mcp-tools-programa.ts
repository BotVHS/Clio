/**
 * Eines MCP del Programa electoral d'un espai municipal (lectura i escriptura).
 *
 * Convencions dels espais municipals (lib/mcp-municipis*.ts): cada eina rep
 * `slug` (de l'espai, de llistar_municipis) i a cada crida es resol
 * l'accés amb getMunicipiAccess: cal ser MEMBRE de l'espai i tenir el permís
 * `programa` (VIEW per llegir, EDIT per escriure, com enviar_preparacio). Les
 * denegacions s'auditen (MUNICIPI_ACCESS_DENIED via MCP). El control fi
 * (aprovar, coordinar, IA, programa tancat...) el fa lib/programa/servei.ts amb
 * un Actor `via: "MCP"` i comprova que cada programa/punt/element és de l'espai.
 * Per disseny, via MCP:
 *  - mai s'envien elements confidencials ni camps personals (redactaDades);
 *  - el contingut creat queda pendent de revisió humana a Clio (origen MCP);
 *  - no es pot eliminar res, ni aprovar punts, ni acceptar compromisos.
 * Cada crida queda auditada (MCP_TOOL_CALL) sense contingut, només ids i tipus.
 */

import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { prisma } from "./prisma";
import { audit } from "./audit-logger";
import { logger } from "./logger";
import { checkRateLimit } from "./rate-limit";
import { checkMcpToolRateLimit, type McpAuthUser } from "./mcp-auth";
import { canEnterMunicipi, canMunicipi, getMunicipiAccess } from "./municipi-access";
import { municipiLevelAtLeast } from "./municipi-permissions";
import { auditDenegacioMcp } from "./mcp-municipis";
import {
  AMBITS_MUNICIPALS,
  ELEMENT_ESTATS,
  PRIORITATS,
  PUNT_ESTATS,
  PUNT_ESTAT_LABEL,
  VINCLE_TIPUS,
  type VincleTipusT,
} from "./programa/constants";
import {
  TIPUS_CATALEG,
  TIPUS_ELEMENT,
  CANALS_IDEA,
  TIPUS_REUNIO,
  TIPUS_COST,
  FONTS_FINANCAMENT,
  COMPETENCIES,
  RELLEVANCIES,
  documentacioTipusPerMcp,
  redactaDades,
  type TipusElementT,
} from "./programa/tipus";
import { ProgramaError, type Actor } from "./programa/acces";
import {
  llistarProgrames,
  obtenirPrograma,
  llistarPunts,
  carregarDossierPunt,
  crearPunt,
  actualitzarPunt,
  crearElement,
  crearElementsLot,
  actualitzarElement,
  crearComentari,
  desarTextDefinitiu,
  canviarEstatPunt,
  snapshotVincle,
  registrarIA,
  resolAcces,
  programaDelPunt,
  type CrearElementInput,
} from "./programa/servei";
import { generarDocumentPunt, generarDocumentPrograma, DOCUMENTS_PUNT, type DocumentPuntTipus, type DocumentProgramaTipus } from "./programa/documents";
import { processarActa, resumResultatIA } from "./programa/ia";

export interface ContextMcpPrograma {
  user: McpAuthUser;
  apiKeyId: string;
  /** Origen públic (https://host) per construir enllaços profunds */
  origin: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

const LECTURA = { readOnlyHint: true, openWorldHint: false } as const;
const ESCRIPTURA = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;

const NOTA_ESCRIPTURA =
  "Requereix el permís d'edició del programa electoral a l'espai municipal. El contingut creat via MCP queda marcat amb origen MCP i, si és un compromís (mesura, objectiu, indicador, dada) o una aportació (idea, demanda, argument...), en estat PENDENT perquè l'equip el revisi a Clio. Via MCP no es pot eliminar res, ni aprovar punts, ni acceptar compromisos.";

const vals = (o: { value: string }[]) => o.map((x) => x.value) as [string, ...string[]];
const zMunicipi = z.string().min(1).describe("Slug del municipi (de llistar_municipis)");
const MAX_TEXT = 1500;

function retalla(s: string | null | undefined, max: number): string | null {
  if (s == null) return null;
  return s.length > max ? `${s.slice(0, max)}… [retallat: ${s.length} caràcters; fes servir textComplet: true]` : s;
}

function textResultat(text: string): CallToolResult {
  return { content: [{ type: "text", text }] };
}

function errorResultat(text: string): CallToolResult {
  return { content: [{ type: "text", text }], isError: true };
}

async function nomClient(apiKeyId: string): Promise<string> {
  const k = await prisma.mcpApiKey.findUnique({ where: { id: apiKeyId }, select: { name: true } }).catch(() => null);
  if (k) return `clau '${k.name}'`;
  const t = await prisma.mcpOAuthToken.findUnique({ where: { id: apiKeyId }, select: { client: { select: { clientName: true } } } }).catch(() => null);
  if (t) return t.client.clientName ? `OAuth · ${t.client.clientName}` : "OAuth";
  return "MCP";
}

/** Extreu ids i tipus dels arguments per a l'auditoria (mai contingut). */
function idsAuditables(args: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of ["slug", "programaId", "puntId", "elementId", "tipus", "document", "estat", "font"]) {
    const v = args[k];
    if (typeof v === "string") out[k] = v.slice(0, 60);
    else if (Array.isArray(v)) out[k] = v.slice(0, 10).map(String).join(",");
  }
  return out;
}

interface Sortida {
  /** Objecte a serialitzar com a JSON */
  dades?: unknown;
  /** Text literal (Markdown) en lloc de JSON */
  text?: string;
  /** Detalls addicionals d'auditoria (ids, comptadors; mai contingut) */
  audit?: Record<string, unknown>;
}

export function registrarEinesPrograma(server: McpServer, ctx: ContextMcpPrograma): void {
  const { user, apiKeyId, origin } = ctx;

  let clientNomP: Promise<string> | null = null;
  const clientNom = (): Promise<string> => {
    if (!clientNomP) clientNomP = nomClient(apiKeyId);
    return clientNomP;
  };

  const urlPrograma = (actor: Actor, programaId: string) => `${origin}/municipi/${actor.espai.slug}/programa/${programaId}`;
  const urlPunt = (actor: Actor, programaId: string, puntId: string) => `${origin}/municipi/${actor.espai.slug}/programa/${programaId}/punts/${puntId}`;

  async function auditaCrida(tool: string, escriptura: boolean, details: Record<string, unknown>, outcome: "SUCCESS" | "FAILURE"): Promise<void> {
    await audit({
      userId: user.id,
      userEmail: user.email,
      action: "MCP_TOOL_CALL",
      resource: "McpApiKey",
      resourceId: apiKeyId,
      details: { tool, write: escriptura, ...details },
      ipAddress: ctx.ipAddress ?? null,
      userAgent: ctx.userAgent ?? null,
      outcome,
      severity: "INFO",
    }).catch(() => null);
  }

  /**
   * Resol l'accés a l'espai (membre + `programa` VIEW/EDIT, amb auditoria de
   * les denegacions) i construeix l'Actor MCP.
   */
  async function actorEspai(slug: string, escriptura: boolean): Promise<Actor> {
    const u = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true, municipiOnly: true } });
    const usuari = { id: user.id, role: u?.role ?? user.role, municipiOnly: u?.municipiOnly ?? false };
    const a = await getMunicipiAccess(usuari, slug);
    const min = escriptura ? "EDIT" : "VIEW";
    const checks = `programa:${min}`;
    if (!a || !canEnterMunicipi(a) || !a.membre) {
      await auditDenegacioMcp(user, slug, a, checks, a ? "NOT_MEMBER" : "NOT_FOUND");
      throw new ProgramaError("Municipi no trobat o sense accés", "NOT_FOUND");
    }
    if (!canMunicipi(a, "programa", min)) {
      await auditDenegacioMcp(user, slug, a, checks, "PERMISSION");
      throw new ProgramaError(
        escriptura ? "No tens permís d'edició del programa electoral en aquest municipi" : "No tens accés al programa electoral d'aquest municipi",
        "FORBIDDEN"
      );
    }
    return {
      userId: user.id,
      email: user.email,
      nom: user.name,
      role: usuari.role,
      via: "MCP",
      espai: { id: a.espai.id, slug: a.espai.slug, nom: a.espai.nom },
      permisos: a.permisos,
      municipiOnly: usuari.municipiOnly,
      clientNom: await clientNom(),
      apiKeyId,
      ipAddress: ctx.ipAddress ?? null,
      userAgent: ctx.userAgent ?? null,
    };
  }

  /** Embolcall comú: rate limit, accés a l'espai, auditoria i mapatge d'errors. */
  async function executa(tool: string, escriptura: boolean, args: Record<string, unknown> & { slug: string }, fn: (actor: Actor) => Promise<Sortida>): Promise<CallToolResult> {
    if (!checkMcpToolRateLimit(apiKeyId)) return errorResultat("Límit de peticions superat. Torna-ho a provar d'aquí una estona.");
    if (escriptura && !checkRateLimit(`mcp-write:${apiKeyId}`, 30, 60_000).allowed) {
      return errorResultat("Límit d'escriptures superat (30 per minut). Agrupa les aportacions (p.ex. afegir_idees) o torna-ho a provar d'aquí una estona.");
    }
    const ids = idsAuditables(args);
    try {
      const actor = await actorEspai(args.slug, escriptura);
      ids.espaiId = actor.espai.id;
      const r = await fn(actor);
      await auditaCrida(tool, escriptura, { ...ids, ...(r.audit ?? {}) }, "SUCCESS");
      return textResultat(r.text ?? JSON.stringify(r.dades, null, 2));
    } catch (e) {
      if (e instanceof ProgramaError) {
        await auditaCrida(tool, escriptura, { ...ids, error: e.code }, "FAILURE");
        const extra = e.extra && Object.keys(e.extra).length ? ` ${JSON.stringify(e.extra)}` : "";
        return errorResultat(`[${e.code}] ${e.message}${extra}`);
      }
      logger.error({ err: e instanceof Error ? e.message : String(e), tool }, "[mcp-programa] Error inesperat");
      await auditaCrida(tool, escriptura, { ...ids, error: "INTERNAL" }, "FAILURE");
      return errorResultat("Error inesperat executant l'eina.");
    }
  }

  // ─── LECTURA ───────────────────────────────────────────────────────────────

  server.registerTool(
    "llistar_programes",
    {
      title: "Llistar programes electorals",
      description:
        "Llista els programes electorals d'un espai municipal (cal ser-ne membre amb el permís del programa electoral), amb l'estat, el nombre de punts i la completesa mitjana. Punt de partida per treballar el Programa electoral; el `slug` surt de llistar_municipis.",
      inputSchema: { slug: zMunicipi },
      annotations: LECTURA,
    },
    async (args) =>
      executa("llistar_programes", false, args, async (actor) => {
        const { items, potCrear } = await llistarProgrames(actor);
        return {
          dades: {
            municipi: { slug: actor.espai.slug, nom: actor.espai.nom },
            potEditar: municipiLevelAtLeast(actor.permisos.programa, "EDIT"),
            potCrear,
            programes: items.map((p) => ({
              id: p.id,
              titol: p.titol,
              lema: p.lema,
              eleccioAny: p.eleccioAny,
              estat: p.estat,
              totalPunts: p.totalPunts,
              puntsPerEstat: p.puntsPerEstat,
              completesaMitjana: p.completesaMitjana,
              url: urlPrograma(actor, p.id),
            })),
          },
          audit: { n: items.length },
        };
      })
  );

  server.registerTool(
    "obtenir_programa",
    {
      title: "Obtenir un programa electoral",
      description:
        "Retorna l'estructura d'un programa: eixos, punts (id, codi, títol, estat, prioritat, completesa i comptadors) i els vocabularis vàlids (àmbits competencials, tipus d'element, estats) per fer servir a les altres eines.",
      inputSchema: { slug: zMunicipi, programaId: z.string().min(1) },
      annotations: LECTURA,
    },
    async (args) =>
      executa("obtenir_programa", false, args, async (actor) => {
        const [p, punts] = await Promise.all([obtenirPrograma(actor, args.programaId), llistarPunts(actor, args.programaId)]);
        return {
          dades: {
            programa: {
              id: p.id,
              titol: p.titol,
              lema: p.lema,
              municipi: p.espai?.nom ?? actor.espai.nom,
              eleccioAny: p.eleccioAny,
              dataEleccions: p.dataEleccions,
              estat: p.estat,
              capLlistaNom: p.capLlistaNom,
              capacitats: p.capacitats,
              resumExecutiu: retalla(p.resumExecutiu, MAX_TEXT),
              url: urlPrograma(actor, p.id),
            },
            eixos: p.eixos.map((e) => ({ id: e.id, nom: e.nom, descripcio: e.descripcio, totalPunts: e.totalPunts })),
            punts: punts.map((pt) => ({
              id: pt.id,
              codi: pt.codi,
              titol: pt.titol,
              resum: pt.resum,
              estat: pt.estat,
              prioritat: pt.prioritat,
              eixId: pt.eixId,
              completesa: pt.completesa,
              comptadors: pt.comptadors,
              url: urlPunt(actor, p.id, pt.id),
            })),
            vocabularis: {
              ambits: AMBITS_MUNICIPALS,
              tipusElement: TIPUS_ELEMENT.map((t) => ({ tipus: t, label: TIPUS_CATALEG[t].label, nivell: TIPUS_CATALEG[t].nivell, descripcio: TIPUS_CATALEG[t].descripcio })),
              estatsPunt: PUNT_ESTATS.map((e) => ({ estat: e, label: PUNT_ESTAT_LABEL[e] })),
              estatsElement: ELEMENT_ESTATS,
              prioritats: PRIORITATS,
              fontsVincle: VINCLE_TIPUS,
            },
          },
          audit: { n: punts.length },
        };
      })
  );

  server.registerTool(
    "obtenir_punt",
    {
      title: "Obtenir un punt del programa",
      description:
        "Retorna la fitxa completa d'un punt (diagnosi, problema, missatge clau, àmbits, text definitiu), els seus elements (idees, mesures, demandes, actes, dades, objectius, argumentari...) sense els confidencials ni dades personals, què li falta (checklist), els comentaris oberts i els números de versió necessaris per a les eines d'escriptura (`versio` per a actualitzar_punt, `versioDefinitiu` per a desar_text_definitiu). Els textos llargs es retallen a 1500 caràcters si no demanes textComplet.",
      inputSchema: {
        slug: zMunicipi,
        puntId: z.string().min(1),
        tipus: z.array(z.enum(TIPUS_ELEMENT)).optional().describe("Filtra els elements per tipus"),
        format: z.enum(["json", "markdown"]).optional().describe("Per defecte 'json'"),
        textComplet: z.boolean().optional().describe("No retallar els textos llargs"),
      },
      annotations: LECTURA,
    },
    async (args) =>
      executa("obtenir_punt", false, args, async (actor) => {
        const d = await carregarDossierPunt(actor, args.puntId);
        const max = args.textComplet ? 60_000 : MAX_TEXT;
        const p = d.punt;
        const filtre = args.tipus?.length ? new Set<string>(args.tipus) : null;
        const visibles = d.elements.filter((e) => !e.confidencial);
        const idsVisibles = new Set(visibles.map((e) => e.id));
        const elements = visibles
          .filter((e) => !filtre || filtre.has(e.tipus))
          .map((e) => ({
            id: e.id,
            tipus: e.tipus,
            titol: e.titol,
            contingut: retalla(e.contingut, max),
            dades: redactaDades(e.tipus, e.dades),
            estat: e.estat,
            estatLabel: TIPUS_CATALEG[e.tipus].estats[e.estat],
            prioritat: e.prioritat,
            data: e.data,
            vots: e.vots,
            parentId: e.parentId,
            puntIds: e.puntIds.length ? e.puntIds : undefined,
            vincle: e.vincleTipus ? { tipus: e.vincleTipus, id: e.vincleId } : undefined,
            origen: e.origen,
            adjunt: e.fitxer ? e.fitxer.nom : undefined,
            textAdjunt: args.textComplet && e.textExtret ? retalla(e.textExtret, 60_000) : undefined,
          }));
        const comentaris = d.comentaris
          .filter((c) => !c.resolt && (!c.elementId || idsVisibles.has(c.elementId)))
          .map((c) => ({ id: c.id, elementId: c.elementId, autor: c.autor?.name ?? null, text: retalla(c.text, 800), esRevisio: c.esRevisio, data: c.createdAt }));
        const falta = p.checklist.filter((c) => !c.ok).map((c) => ({ key: c.key, label: c.label, ajuda: c.ajuda }));
        const fitxa = {
          id: p.id,
          programaId: p.programaId,
          programa: d.programa?.titol ?? null,
          codi: p.codi,
          titol: p.titol,
          estat: p.estat,
          prioritat: p.prioritat,
          eix: p.eix ? { id: p.eix.id, nom: p.eix.nom } : null,
          resum: p.resum,
          problema: retalla(p.problema, max),
          diagnosi: retalla(p.diagnosi, max),
          missatgeClau: p.missatgeClau,
          ambits: p.ambits,
          transversals: p.transversals,
          ods: p.ods,
          completesa: p.completesa,
          textDefinitiu: retalla(p.textDefinitiu, args.textComplet ? 60_000 : 3000),
          textDesactualitzat: p.textDesactualitzat,
          bloquejat: p.bloquejat,
          versio: p.versio,
          versioDefinitiu: p.versioDefinitiu,
          url: urlPunt(actor, p.programaId, p.id),
        };
        const audit = { programaId: p.programaId, n: elements.length };
        if (args.format === "markdown") return { text: puntAMarkdown(fitxa, elements, falta, comentaris), audit };
        return { dades: { punt: fitxa, falta, elements, comentarisOberts: comentaris }, audit };
      })
  );

  server.registerTool(
    "cerca_programa",
    {
      title: "Cercar dins els programes electorals",
      description:
        "Cerca per text (coincidència literal, no semàntica) dins els punts i els elements no confidencials dels programes electorals del municipi. Útil per trobar on s'ha tractat un tema o una mesura concreta.",
      inputSchema: {
        slug: zMunicipi,
        query: z.string().min(2).describe("Text a cercar"),
        programaId: z.string().optional().describe("Limita la cerca a un programa"),
        tipus: z.array(z.enum(TIPUS_ELEMENT)).optional().describe("Només elements d'aquests tipus (exclou els punts)"),
        limit: z.number().int().min(1).max(50).optional().describe("Per defecte 20"),
      },
      annotations: LECTURA,
    },
    async (args) =>
      executa("cerca_programa", false, args, async (actor) => {
        const q = args.query.trim();
        const limit = args.limit ?? 20;
        let filtreProg: { programaId: string } | { programa: { espaiId: string } };
        if (args.programaId) {
          await resolAcces(actor, args.programaId);
          filtreProg = { programaId: args.programaId };
        } else {
          filtreProg = { programa: { espaiId: actor.espai.id } };
        }
        const ql = q.toLowerCase();
        const extracte = (s: string | null) => {
          if (!s) return null;
          const i = s.toLowerCase().indexOf(ql);
          const ini = Math.max(0, i - 150);
          return `${ini > 0 ? "…" : ""}${s.slice(ini, ini + 400)}${s.length > ini + 400 ? "…" : ""}`;
        };
        const [punts, elements] = await Promise.all([
          args.tipus?.length
            ? Promise.resolve([])
            : prisma.programaPunt.findMany({
                where: {
                  ...filtreProg,
                  OR: [
                    { titol: { contains: q, mode: "insensitive" } },
                    { resum: { contains: q, mode: "insensitive" } },
                    { missatgeClau: { contains: q, mode: "insensitive" } },
                    { diagnosi: { contains: q, mode: "insensitive" } },
                    { textDefinitiu: { contains: q, mode: "insensitive" } },
                  ],
                },
                orderBy: { updatedAt: "desc" },
                take: limit,
                select: { id: true, programaId: true, titol: true, resum: true, diagnosi: true, textDefinitiu: true, estat: true, programa: { select: { titol: true } } },
              }),
          prisma.programaElement.findMany({
            where: {
              ...filtreProg,
              confidencial: false,
              ...(args.tipus?.length ? { tipus: { in: args.tipus } } : {}),
              OR: [{ titol: { contains: q, mode: "insensitive" } }, { contingut: { contains: q, mode: "insensitive" } }],
            },
            orderBy: { updatedAt: "desc" },
            take: limit,
            select: { id: true, programaId: true, puntId: true, puntIds: true, tipus: true, titol: true, contingut: true, estat: true },
          }),
        ]);
        return {
          dades: {
            punts: punts.map((p) => ({
              id: p.id,
              programaId: p.programaId,
              programa: p.programa.titol,
              titol: p.titol,
              estat: p.estat,
              extracte: extracte(p.resum?.toLowerCase().includes(ql) ? p.resum : p.diagnosi?.toLowerCase().includes(ql) ? p.diagnosi : p.textDefinitiu ?? p.resum),
              url: urlPunt(actor, p.programaId, p.id),
            })),
            elements: elements.map((e) => ({
              id: e.id,
              tipus: e.tipus as TipusElementT,
              programaId: e.programaId,
              puntId: e.puntId ?? e.puntIds[0] ?? null,
              titol: e.titol,
              estat: e.estat,
              extracte: extracte(e.contingut),
              url: e.puntId ?? e.puntIds[0] ? urlPunt(actor, e.programaId, (e.puntId ?? e.puntIds[0])!) : urlPrograma(actor, e.programaId),
            })),
          },
          audit: { n: punts.length + elements.length },
        };
      })
  );

  server.registerTool(
    "generar_document_programa",
    {
      title: "Generar un document del programa (Markdown)",
      description:
        "Genera en Markdown un document del Programa electoral: d'un punt ('informe_treball' intern complet, 'document_definitiu' publicable, 'fitxa_debat' d'1-2 pàgines; cal puntId) o del programa ('programa_complet' o 'argumentari'; cal programaId). El programa complet per defecte només inclou punts aprovats; amb incloureNoAprovats inclou tots els punts vius. Requereix permís d'exportació.",
      inputSchema: {
        slug: zMunicipi,
        document: z.enum(["informe_treball", "document_definitiu", "fitxa_debat", "programa_complet", "argumentari"]),
        puntId: z.string().optional(),
        programaId: z.string().optional(),
        incloureNoAprovats: z.boolean().optional(),
      },
      annotations: LECTURA,
    },
    async (args) =>
      executa("generar_document_programa", false, args, async (actor) => {
        let body: string | Buffer;
        if ((DOCUMENTS_PUNT as string[]).includes(args.document)) {
          if (!args.puntId) throw new ProgramaError(`El document '${args.document}' necessita puntId`, "BAD_INPUT");
          body = (await generarDocumentPunt(actor, args.puntId, args.document as DocumentPuntTipus, "md")).body;
        } else {
          if (!args.programaId) throw new ProgramaError(`El document '${args.document}' necessita programaId`, "BAD_INPUT");
          body = (await generarDocumentPrograma(actor, args.programaId, args.document as DocumentProgramaTipus, "md", args.incloureNoAprovats ? { nomesAprovats: false } : {})).body;
        }
        return { text: typeof body === "string" ? body : body.toString("utf-8") };
      })
  );

  // ─── PROMPTS ───────────────────────────────────────────────────────────────

  server.registerPrompt(
    "desenvolupar_punt",
    {
      title: "Desenvolupar un punt del programa",
      description: "Guia per desenvolupar un punt del Programa electoral: llegir-lo, buscar l'activitat del municipi i el material del partit i aportar-hi diagnosi, mesures i text definitiu.",
      argsSchema: {
        slug: z.string().describe("Slug del municipi (de llistar_municipis)"),
        puntId: z.string().describe("Id del punt (de obtenir_programa)"),
      },
    },
    ({ slug, puntId }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `Ajuda'm a desenvolupar el punt ${puntId} del programa electoral del municipi "${slug}".

1. Llegeix-lo amb obtenir_punt (slug: "${slug}", puntId: "${puntId}", format: "markdown") i fixa't en què li falta (checklist).
2. Busca què s'ha dit i decidit al municipi amb cerca_municipal (slug: "${slug}": plens, compromisos del govern, decrets i Junta de Govern) i, si hi tens accés, la posició del partit amb cerca_intervencions i el programa marc amb cerca_base_coneixement.
3. Proposa una diagnosi, 5-8 mesures concretes (cost estimat, any de mandat, viabilitat, competència municipal) i, si n'hi ha, respostes a demandes veïnals.
4. Si tens permís d'edició del programa al municipi, quan t'ho confirmi desa-ho a Clio: actualitzar_punt (fitxa, amb la 'versio' actual), afegir_mesura / afegir_element / afegir_idees, vincular_contingut (plens, decrets, juntes o compromisos rellevants) i finalment desar_text_definitiu (amb 'versioBase' = versioDefinitiu actual). Tot el que creïs quedarà pendent de revisió de l'equip a Clio. Si no en tens, presenta-ho en Markdown perquè ho puguin copiar a Clio.

Regles: català normatiu; no inventis xifres ni fets (escriu [PENDENT: …]); dins les competències municipals (si no ho són, "instarem/exigirem a…"); text definitiu en primera persona del plural i futur.`,
          },
        },
      ],
    })
  );

  server.registerPrompt(
    "preparar_debat",
    {
      title: "Preparar el debat d'un punt",
      description: "Prepara l'argumentari d'un punt: crítiques previsibles, preguntes de debat, respostes curtes i llargues, riscos i missatges.",
      argsSchema: {
        slug: z.string().describe("Slug del municipi (de llistar_municipis)"),
        puntId: z.string().describe("Id del punt"),
      },
    },
    ({ slug, puntId }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `Prepara'm el debat del punt ${puntId} del programa electoral del municipi "${slug}".

1. Llegeix el punt amb obtenir_punt (slug: "${slug}", puntId: "${puntId}") i, si vols, generar_document_programa amb document "fitxa_debat".
2. Revisa què han dit els altres grups i el govern als plens i quins compromisos ha incomplert amb cerca_municipal (slug: "${slug}") i llistar_compromisos; si hi tens accés, revisa què hem dit en el passat amb cerca_intervencions (per no contradir-nos).
3. Prepara: 5 crítiques previsibles dels rivals i 3 preguntes de debat difícils, cadascuna amb resposta curta (≤280 caràcters) i resposta desenvolupada; 2-3 riscos amb mitigació; 3 missatges clau.
4. Si tens permís d'edició del programa al municipi, quan t'ho confirmi desa-ho amb afegir_element (tipus ARGUMENT amb dades.tipusArgument CRITICA o PREGUNTA_DEBAT i dades.respostaCurta; RISC; MISSATGE; POSICIO_RIVAL). Quedarà pendent de revisió a Clio. Si no en tens, presenta-ho en Markdown.

No inventis fets ni xifres: si en falten, escriu [PENDENT: …].`,
          },
        },
      ],
    })
  );

  // ─── ESCRIPTURA ────────────────────────────────────────────────────────────

  /** Idempotència: clientRef propi de cada clau per evitar col·lisions entre clients. */
  const refClient = (ref: string | undefined, sufix?: string | number) =>
    ref ? `mcp:${apiKeyId.slice(-8)}:${ref}${sufix !== undefined ? `:${sufix}` : ""}`.slice(0, 100) : undefined;

  const resumElement = (actor: Actor, e: { id: string; tipus: string; titol: string; estat: string; origen: string; programaId: string; puntId: string | null; puntIds: string[] }) => ({
    id: e.id,
    tipus: e.tipus,
    titol: e.titol,
    estat: e.estat,
    origen: e.origen,
    puntId: e.puntId,
    url: e.puntId ?? e.puntIds[0] ? urlPunt(actor, e.programaId, (e.puntId ?? e.puntIds[0])!) : urlPrograma(actor, e.programaId),
  });

  async function programaDe(actor: Actor, puntId: string | undefined, programaId: string | undefined): Promise<string> {
    if (puntId) {
      const pid = await programaDelPunt(puntId, actor);
      if (programaId && programaId !== pid) throw new ProgramaError("El punt no pertany al programa indicat", "BAD_INPUT");
      return pid;
    }
    if (!programaId) throw new ProgramaError("Cal indicar puntId o programaId", "BAD_INPUT");
    return programaId;
  }

  const zPrioritat = z.enum(PRIORITATS);

  server.registerTool(
    "crear_punt",
    {
      title: "Crear un punt del programa",
      description: `Crea un punt nou en un programa electoral (estat Esborrany). 'eix' pot ser l'id o el nom exacte d'un eix (vegeu obtenir_programa); 'ambits' són claus dels àmbits competencials. ${NOTA_ESCRIPTURA}`,
      inputSchema: {
        slug: zMunicipi,
        programaId: z.string().min(1),
        titol: z.string().min(2).max(200),
        eix: z.string().optional().describe("Id o nom exacte de l'eix"),
        resum: z.string().max(500).optional(),
        diagnosi: z.string().max(20_000).optional(),
        problema: z.string().max(5000).optional(),
        missatgeClau: z.string().max(300).optional(),
        prioritat: zPrioritat.optional(),
        ambits: z.array(z.string()).max(10).optional(),
        transversals: z.array(z.string()).max(20).optional(),
        clientRef: z.string().max(60).optional().describe("Referència per evitar duplicats si reintentes"),
      },
      annotations: ESCRIPTURA,
    },
    async (args) =>
      executa("crear_punt", true, args, async (actor) => {
        const p = await crearPunt(
          actor,
          args.programaId,
          {
            titol: args.titol,
            eixId: args.eix || undefined,
            resum: args.resum,
            diagnosi: args.diagnosi,
            problema: args.problema,
            missatgeClau: args.missatgeClau,
            prioritat: args.prioritat,
            ambits: args.ambits,
            transversals: args.transversals,
          },
          { clientRef: refClient(args.clientRef) ?? null }
        );
        return {
          dades: { punt: { id: p.id, codi: p.codi, titol: p.titol, estat: p.estat, eixId: p.eixId }, url: urlPunt(actor, p.programaId, p.id), nota: "Fes servir obtenir_punt per obtenir la 'versio' abans d'actualitzar-lo." },
          audit: { puntId: p.id },
        };
      })
  );

  server.registerTool(
    "actualitzar_punt",
    {
      title: "Actualitzar la fitxa d'un punt",
      description: `Actualitza camps de la fitxa d'un punt. Cal passar 'versio' (de obtenir_punt): si algú l'ha modificat mentrestant, retorna CONFLICTE i cal tornar-lo a llegir. Un punt aprovat no es pot modificar. ${NOTA_ESCRIPTURA}`,
      inputSchema: {
        slug: zMunicipi,
        puntId: z.string().min(1),
        versio: z.number().int().min(1),
        titol: z.string().min(2).max(200).optional(),
        resum: z.string().max(500).nullable().optional(),
        diagnosi: z.string().max(20_000).nullable().optional(),
        problema: z.string().max(5000).nullable().optional(),
        missatgeClau: z.string().max(300).nullable().optional(),
        prioritat: zPrioritat.optional(),
        eix: z.string().nullable().optional().describe("Id o nom exacte de l'eix (null per treure'l)"),
        ambits: z.array(z.string()).max(10).optional(),
        transversals: z.array(z.string()).max(20).optional(),
        ods: z.array(z.number().int().min(1).max(17)).max(17).optional(),
      },
      annotations: ESCRIPTURA,
    },
    async (args) =>
      executa("actualitzar_punt", true, args, async (actor) => {
        const p = await actualitzarPunt(actor, args.puntId, {
          versio: args.versio,
          titol: args.titol,
          resum: args.resum,
          diagnosi: args.diagnosi,
          problema: args.problema,
          missatgeClau: args.missatgeClau,
          prioritat: args.prioritat,
          eixId: args.eix === undefined ? undefined : args.eix,
          ambits: args.ambits,
          transversals: args.transversals,
          ods: args.ods,
        });
        return { dades: { puntId: p.id, versio: p.versio, completesa: p.completesa, falta: p.checklist.filter((c) => !c.ok).map((c) => c.label), url: urlPunt(actor, p.programaId, p.id) }, audit: { programaId: p.programaId } };
      })
  );

  server.registerTool(
    "afegir_element",
    {
      title: "Afegir un element a un punt o programa",
      description: `Afegeix un element (idea, mesura, demanda, dada, objectiu, indicador, argument, risc, missatge, tasca, nota, entitat...) a un punt (puntId) o, per als tipus de nivell programa (ACTA, ENTITAT, NOTA, IDEA a la safata), al programa (programaId). 'derivaDe' = id de la idea/demanda/acta d'origen (traçabilitat). ${NOTA_ESCRIPTURA}

Tipus i camps vàlids de 'dades':
${documentacioTipusPerMcp()}`,
      inputSchema: {
        slug: zMunicipi,
        tipus: z.enum(TIPUS_ELEMENT),
        puntId: z.string().optional(),
        programaId: z.string().optional(),
        titol: z.string().min(1).max(300),
        contingut: z.string().max(20_000).optional(),
        dades: z.record(z.string(), z.unknown()).optional().describe("Camps propis del tipus (vegeu la descripció)"),
        prioritat: zPrioritat.optional(),
        data: z.string().optional().describe("Data del fet (ISO 8601)"),
        puntIds: z.array(z.string()).max(50).optional().describe("Punts relacionats (actes i entitats)"),
        derivaDe: z.string().optional(),
        clientRef: z.string().max(60).optional(),
      },
      annotations: ESCRIPTURA,
    },
    async (args) =>
      executa("afegir_element", true, args, async (actor) => {
        const programaId = await programaDe(actor, args.puntId, args.programaId);
        const e = await crearElement(actor, programaId, {
          tipus: args.tipus,
          puntId: args.puntId ?? null,
          puntIds: args.puntIds,
          titol: args.titol,
          contingut: args.contingut,
          dades: args.dades ?? null,
          prioritat: args.prioritat,
          data: args.data,
          parentId: args.derivaDe ?? null,
          clientRef: refClient(args.clientRef) ?? null,
        });
        return { dades: { element: resumElement(actor, e) }, audit: { programaId, elementId: e.id } };
      })
  );

  server.registerTool(
    "afegir_idees",
    {
      title: "Afegir idees (pluja d'idees)",
      description: `Afegeix d'1 a 50 idees d'un sol cop a un punt (puntId) o a la safata d'idees del programa (programaId, sense punt). ${NOTA_ESCRIPTURA}`,
      inputSchema: {
        slug: zMunicipi,
        puntId: z.string().optional(),
        programaId: z.string().optional(),
        idees: z
          .array(
            z.object({
              titol: z.string().min(1).max(300),
              contingut: z.string().max(5000).optional(),
              canal: z.enum(vals(CANALS_IDEA)).optional().describe("Per defecte MCP"),
              proposatPer: z.string().max(150).optional().describe("Col·lectiu o persona que la proposa"),
            })
          )
          .min(1)
          .max(50),
        clientRef: z.string().max(60).optional().describe("Es sufixa amb :índex per a cada idea"),
      },
      annotations: ESCRIPTURA,
    },
    async (args) =>
      executa("afegir_idees", true, args, async (actor) => {
        const programaId = await programaDe(actor, args.puntId, args.programaId);
        const r = await crearElementsLot(
          actor,
          programaId,
          args.idees.map((i, idx) => ({
            tipus: "IDEA" as const,
            puntId: args.puntId ?? null,
            titol: i.titol,
            contingut: i.contingut,
            dades: { canal: i.canal ?? "MCP", proposatPer: i.proposatPer },
            clientRef: refClient(args.clientRef, idx) ?? null,
          }))
        );
        return {
          dades: { creades: r.creats.length, ids: r.creats.map((e) => e.id), errors: r.errors, url: args.puntId ? urlPunt(actor, programaId, args.puntId) : urlPrograma(actor, programaId) },
          audit: { programaId, n: r.creats.length, errors: r.errors.length },
        };
      })
  );

  server.registerTool(
    "afegir_mesura",
    {
      title: "Afegir una mesura a un punt",
      description: `Afegeix una mesura (proposta concreta) a un punt, amb cost, calendari (any de mandat 1-4) i viabilitat. Queda en estat PENDENT (proposada) fins que l'equip l'accepti a Clio. 'derivaDe' = id de la idea o demanda que la motiva. ${NOTA_ESCRIPTURA}`,
      inputSchema: {
        slug: zMunicipi,
        puntId: z.string().min(1),
        titol: z.string().min(1).max(300),
        descripcio: z.string().min(1).max(20_000),
        justificacio: z.string().max(5000).optional(),
        cost: z
          .object({
            tipus: z.enum(vals(TIPUS_COST)).optional(),
            importMin: z.number().optional(),
            importMax: z.number().optional(),
            periodicitat: z.enum(["UNIC", "ANUAL"]).optional(),
            font: z.enum(vals(FONTS_FINANCAMENT)).optional(),
            notes: z.string().max(1000).optional(),
          })
          .optional(),
        calendari: z
          .object({
            anyInici: z.number().int().min(1).max(4).optional(),
            anyFi: z.number().int().min(1).max(4).optional(),
            fita: z.string().max(300).optional(),
          })
          .optional(),
        viabilitat: z
          .object({
            competencia: z.enum(vals(COMPETENCIES)).optional(),
            juridica: zPrioritat.optional(),
            tecnica: zPrioritat.optional(),
            economica: zPrioritat.optional(),
            politica: zPrioritat.optional(),
            notes: z.string().max(1000).optional(),
          })
          .optional(),
        responsableExecucio: z.string().max(200).optional(),
        prioritat: zPrioritat.optional(),
        derivaDe: z.string().optional(),
        clientRef: z.string().max(60).optional(),
      },
      annotations: ESCRIPTURA,
    },
    async (args) =>
      executa("afegir_mesura", true, args, async (actor) => {
        const programaId = await programaDelPunt(args.puntId, actor);
        const e = await crearElement(actor, programaId, {
          tipus: "MESURA",
          puntId: args.puntId,
          titol: args.titol,
          contingut: args.descripcio,
          dades: { justificacio: args.justificacio, cost: args.cost, calendari: args.calendari, viabilitat: args.viabilitat, responsableExecucio: args.responsableExecucio },
          prioritat: args.prioritat,
          parentId: args.derivaDe ?? null,
          clientRef: refClient(args.clientRef) ?? null,
        });
        return { dades: { element: resumElement(actor, e) }, audit: { programaId, elementId: e.id } };
      })
  );

  server.registerTool(
    "afegir_acta",
    {
      title: "Afegir l'acta d'una reunió",
      description: `Afegeix l'acta d'una reunió (amb entitats, veïns, sectors...) al programa i la relaciona amb els punts afectats (puntIds). Amb processarAmbIA: true (cal permís d'assistent IA del programa), l'assistent n'extreu el resum, els acords i les demandes/tasques, que es creen com a elements PENDENTS vinculats a l'acta. No hi incloguis dades personals innecessàries (telèfons, correus). ${NOTA_ESCRIPTURA}`,
      inputSchema: {
        slug: zMunicipi,
        programaId: z.string().min(1),
        titol: z.string().min(1).max(300),
        data: z.string().min(4).describe("Data de la reunió (ISO 8601)"),
        text: z.string().min(1).max(60_000).describe("Acta o notes de la reunió"),
        tipusReunio: z.enum(vals(TIPUS_REUNIO)).optional(),
        lloc: z.string().max(200).optional(),
        puntIds: z.array(z.string()).max(50).optional(),
        clientRef: z.string().max(60).optional(),
        processarAmbIA: z.boolean().optional(),
      },
      annotations: ESCRIPTURA,
    },
    async (args) =>
      executa("afegir_acta", true, args, async (actor) => {
        const acta = await crearElement(actor, args.programaId, {
          tipus: "ACTA",
          puntIds: args.puntIds,
          titol: args.titol,
          contingut: args.text,
          data: args.data,
          dades: { tipusReunio: args.tipusReunio, lloc: args.lloc },
          clientRef: refClient(args.clientRef) ?? null,
        });
        const sortida: Record<string, unknown> = { acta: resumElement(actor, acta) };
        const audit: Record<string, unknown> = { programaId: args.programaId, elementId: acta.id };
        if (args.processarAmbIA) {
          if (!municipiLevelAtLeast(actor.permisos["programa.ia"], "EDIT")) {
            sortida.processament = { fet: false, motiu: "No tens permís per fer servir l'assistent IA del programa." };
          } else if (!checkRateLimit(`programa-ia:${actor.userId}`, 20, 10 * 60_000).allowed) {
            sortida.processament = { fet: false, motiu: "Límit d'operacions de l'assistent IA superat (20 cada 10 minuts). Processa-la més tard des de Clio." };
          } else {
            try {
              const r = await processarActa(actor, args.programaId, acta.id, args.puntIds?.[0] ?? null);
              const items: CrearElementInput[] = r.suggeriments.map((s) => ({
                tipus: s.tipus,
                puntId: s.puntId ?? null,
                puntIds: s.puntIds,
                titol: s.titol,
                contingut: s.contingut,
                dades: s.dades ?? null,
                estat: "PENDENT",
                prioritat: s.prioritat ?? null,
                data: s.data ?? null,
                parentId: s.parentId ?? null,
                vincle: s.vincle ? { tipus: s.vincle.tipus as VincleTipusT, id: s.vincle.id } : null,
                origenDetall: `MCP · ${actor.clientNom ?? "client"} · IA processar_acta`,
              }));
              const lot = items.length ? await crearElementsLot(actor, args.programaId, items) : { creats: [], errors: [] };
              await registrarIA(actor, args.programaId, { operacio: "processar_acta", resultat: { ...resumResultatIA(r), via: "MCP" } }).catch(() => null);
              sortida.processament = { fet: true, resum: r.resum, acords: r.acords, creats: lot.creats.map((x) => resumElement(actor, x)), errors: lot.errors };
              audit.processat = true;
              audit.n = lot.creats.length;
            } catch (e) {
              if (!(e instanceof ProgramaError)) throw e;
              sortida.processament = { fet: false, motiu: e.message };
            }
          }
        }
        return { dades: sortida, audit };
      })
  );

  server.registerTool(
    "vincular_contingut",
    {
      title: "Vincular contingut a un punt",
      description: `Vincula a un punt contingut del municipi — un ple ('municipi_ple', id del ple: pleId de cerca_municipal/obtenir_ple), un decret ('municipi_decret'), una sessió de la Junta de Govern ('municipi_junta', id de la junta de llistar_juntes) o un compromís del govern ('municipi_compromis', de llistar_compromisos) —, contingut de Clio si hi tens accés (notícia, intervenció, proposta de resolució, document de la Base de Coneixement, post o arxiu; font + id, p.ex. ids retornats per cerca_intervencions), o una notícia externa (font 'url' + url + titol). Les notícies es desen com a NOTICIA i la resta com a material vinculat (VINCLE), amb una fotografia del contingut. Cal tenir accés al contingut vinculat. ${NOTA_ESCRIPTURA}`,
      inputSchema: {
        slug: zMunicipi,
        puntId: z.string().min(1),
        font: z.enum([...VINCLE_TIPUS, "url"] as [string, ...string[]]),
        id: z.string().optional().describe("Id del contingut de Clio (si font ≠ 'url')"),
        url: z.string().url().optional().describe("URL (si font = 'url')"),
        titol: z.string().max(300).optional().describe("Obligatori si font = 'url'"),
        mitja: z.string().max(200).optional(),
        data: z.string().optional().describe("Data de publicació (ISO 8601)"),
        nota: z.string().max(5000).optional().describe("Per què és rellevant"),
        rellevancia: z.enum(vals(RELLEVANCIES)).optional().describe("Per a notícies"),
      },
      annotations: ESCRIPTURA,
    },
    async (args) =>
      executa("vincular_contingut", true, args, async (actor) => {
        const programaId = await programaDelPunt(args.puntId, actor);
        let input: CrearElementInput;
        if (args.font === "url") {
          if (!args.url) throw new ProgramaError("Cal la 'url' de la notícia", "BAD_INPUT");
          if (!args.titol?.trim()) throw new ProgramaError("Cal el 'titol' (titular) de la notícia", "BAD_INPUT");
          input = {
            tipus: "NOTICIA",
            puntId: args.puntId,
            titol: args.titol,
            contingut: args.nota,
            data: args.data,
            dades: { url: args.url, mitja: args.mitja, dataPublicacio: args.data, rellevancia: args.rellevancia },
          };
        } else {
          if (!args.id) throw new ProgramaError("Cal l''id' del contingut a vincular", "BAD_INPUT");
          const font = args.font as VincleTipusT;
          const snap = await snapshotVincle(actor, font, args.id);
          const titol = (args.titol?.trim() || snap.titol).slice(0, 300);
          input =
            font === "noticia"
              ? { tipus: "NOTICIA", puntId: args.puntId, titol, contingut: args.nota, data: args.data ?? snap.data, dades: { mitja: args.mitja, rellevancia: args.rellevancia }, vincle: { tipus: font, id: args.id } }
              : { tipus: "VINCLE", puntId: args.puntId, titol, contingut: args.nota, dades: {}, vincle: { tipus: font, id: args.id } };
        }
        const e = await crearElement(actor, programaId, input);
        return { dades: { element: resumElement(actor, e) }, audit: { programaId, elementId: e.id, tipus: e.tipus } };
      })
  );

  server.registerTool(
    "actualitzar_element",
    {
      title: "Actualitzar un element",
      description: `Actualitza un element existent (títol, contingut, dades — es fusionen amb les existents —, prioritat, estat, data o punt). Via MCP no es pot ACCEPTAR un compromís (mesura, objectiu, indicador, dada) ni modificar compromisos d'un punt aprovat; per retirar un element, posa estat DESCARTAT (no es pot eliminar). ${NOTA_ESCRIPTURA}`,
      inputSchema: {
        slug: zMunicipi,
        elementId: z.string().min(1),
        titol: z.string().min(1).max(300).optional(),
        contingut: z.string().max(60_000).nullable().optional(),
        dades: z.record(z.string(), z.unknown()).optional().describe("Camps a fusionar amb les dades existents"),
        prioritat: zPrioritat.nullable().optional(),
        estat: z.enum(ELEMENT_ESTATS).optional(),
        data: z.string().nullable().optional(),
        puntId: z.string().optional().describe("Moure l'element a un altre punt del mateix programa"),
      },
      annotations: ESCRIPTURA,
    },
    async (args) =>
      executa("actualitzar_element", true, args, async (actor) => {
        const ex = await prisma.programaElement.findUnique({ where: { id: args.elementId }, select: { confidencial: true } });
        // Els confidencials no existeixen per a l'MCP
        if (!ex || ex.confidencial) throw new ProgramaError("Element no trobat", "NOT_FOUND");
        const e = await actualitzarElement(actor, args.elementId, {
          titol: args.titol,
          contingut: args.contingut,
          dades: args.dades,
          mergeDades: true,
          prioritat: args.prioritat,
          estat: args.estat,
          data: args.data,
          puntId: args.puntId,
        });
        return { dades: { element: resumElement(actor, e) }, audit: { programaId: e.programaId, tipus: e.tipus } };
      })
  );

  server.registerTool(
    "afegir_comentari",
    {
      title: "Afegir un comentari a un punt",
      description: `Afegeix un comentari a un punt (o a un element concret del punt amb elementId), visible per a l'equip a Clio. ${NOTA_ESCRIPTURA}`,
      inputSchema: {
        slug: zMunicipi,
        puntId: z.string().min(1),
        elementId: z.string().optional(),
        text: z.string().min(1).max(5000),
      },
      annotations: ESCRIPTURA,
    },
    async (args) =>
      executa("afegir_comentari", true, args, async (actor) => {
        if (args.elementId) {
          const ex = await prisma.programaElement.findUnique({ where: { id: args.elementId }, select: { confidencial: true } });
          if (!ex || ex.confidencial) throw new ProgramaError("Element no trobat", "NOT_FOUND");
        }
        const c = await crearComentari(actor, args.puntId, { text: args.text, elementId: args.elementId ?? null });
        const programaId = await programaDelPunt(args.puntId, actor);
        return { dades: { comentari: { id: c.id, puntId: c.puntId, elementId: c.elementId }, url: urlPunt(actor, programaId, args.puntId) }, audit: { programaId } };
      })
  );

  server.registerTool(
    "desar_text_definitiu",
    {
      title: "Desar el text definitiu d'un punt",
      description: `Desa una nova versió del text definitiu (Markdown) d'un punt, que és el text que anirà al programa publicat. Cal 'versioBase' = versioDefinitiu actual (de obtenir_punt): si ha canviat, retorna CONFLICTE. Les versions anteriors es conserven a Clio. No es pot fer si el punt està aprovat. Estructura recomanada: "## On som", "## Què volem", "## Què farem" (mesures numerades), "## Com ho mesurarem". ${NOTA_ESCRIPTURA}`,
      inputSchema: {
        slug: zMunicipi,
        puntId: z.string().min(1),
        text: z.string().min(50).max(60_000),
        motiu: z.string().max(200).optional(),
        versioBase: z.number().int().min(0),
      },
      annotations: ESCRIPTURA,
    },
    async (args) =>
      executa("desar_text_definitiu", true, args, async (actor) => {
        const p = await desarTextDefinitiu(actor, args.puntId, { text: args.text, motiu: args.motiu, versioBase: args.versioBase });
        return { dades: { puntId: p.id, versioDefinitiu: p.versioDefinitiu, versio: p.versio, url: urlPunt(actor, p.programaId, p.id) }, audit: { programaId: p.programaId, versio: p.versioDefinitiu } };
      })
  );

  server.registerTool(
    "canviar_estat_punt",
    {
      title: "Canviar l'estat d'un punt",
      description: `Via MCP només es pot començar a desenvolupar un punt (de ESBORRANY a EN_DESENVOLUPAMENT) o enviar-lo a revisió (EN_REVISIO). Aprovar, descartar o reobrir només es pot fer a Clio. ${NOTA_ESCRIPTURA}`,
      inputSchema: {
        slug: zMunicipi,
        puntId: z.string().min(1),
        estat: z.enum(["EN_DESENVOLUPAMENT", "EN_REVISIO"]),
        comentari: z.string().max(5000).optional(),
      },
      annotations: ESCRIPTURA,
    },
    async (args) =>
      executa("canviar_estat_punt", true, args, async (actor) => {
        const p = await canviarEstatPunt(actor, args.puntId, { estat: args.estat, comentari: args.comentari });
        return { dades: { puntId: p.id, estat: p.estat, versio: p.versio, url: urlPunt(actor, p.programaId, p.id) }, audit: { programaId: p.programaId } };
      })
  );
}

// ─── Format Markdown d'obtenir_punt ──────────────────────────────────────────

function puntAMarkdown(
  f: Record<string, unknown> & { titol: string; codi: string; url: string },
  elements: { id: string; tipus: TipusElementT; titol: string; contingut: string | null; dades: Record<string, unknown>; estat: string; estatLabel: string; prioritat: string | null; data: string | null }[],
  falta: { label: string; ajuda: string }[],
  comentaris: { autor: string | null; text: string | null; data: string }[]
): string {
  const l: string[] = [];
  const v = (x: unknown) => (x == null || x === "" ? null : String(x));
  l.push(`# ${f.codi} ${f.titol}`);
  l.push("");
  l.push(`- **id**: ${f.id} · **estat**: ${f.estat} · **prioritat**: ${f.prioritat} · **completesa**: ${f.completesa}%`);
  l.push(`- **versio**: ${f.versio} · **versioDefinitiu**: ${f.versioDefinitiu}${f.bloquejat ? " · **aprovat (bloquejat)**" : ""}`);
  const eix = f.eix as { nom: string } | null;
  if (eix) l.push(`- **eix**: ${eix.nom}`);
  if (Array.isArray(f.ambits) && f.ambits.length) l.push(`- **àmbits**: ${(f.ambits as string[]).join(", ")}`);
  l.push(`- ${f.url}`);
  for (const [k, t] of [["resum", "Resum"], ["problema", "Problema"], ["diagnosi", "Diagnosi"], ["missatgeClau", "Missatge clau"]] as const) {
    if (v(f[k])) { l.push("", `## ${t}`, String(f[k])); }
  }
  if (falta.length) {
    l.push("", "## Què li falta");
    for (const c of falta) l.push(`- ${c.label} — ${c.ajuda}`);
  }
  const perTipus = new Map<TipusElementT, typeof elements>();
  for (const e of elements) perTipus.set(e.tipus, [...(perTipus.get(e.tipus) ?? []), e]);
  if (elements.length) l.push("", "## Elements");
  TIPUS_ELEMENT.forEach((t) => {
    const ll = perTipus.get(t);
    if (!ll?.length) return;
    l.push("", `### ${TIPUS_CATALEG[t].plural} (${ll.length})`);
    for (const e of ll) {
      l.push(`- [${e.id}] (${e.estatLabel}${e.prioritat ? ` · ${e.prioritat}` : ""}${e.data ? ` · ${e.data.slice(0, 10)}` : ""}) **${e.titol}**`);
      if (e.contingut) l.push(`  ${e.contingut.replace(/\n+/g, "\n  ")}`);
      const d = Object.entries(e.dades).filter(([, x]) => x != null && x !== "");
      if (d.length) l.push(`  _dades_: ${d.map(([k, x]) => `${k}=${typeof x === "object" ? JSON.stringify(x) : String(x)}`).join("; ")}`);
    }
  });
  if (comentaris.length) {
    l.push("", "## Comentaris oberts");
    for (const c of comentaris) l.push(`- ${c.autor ?? "?"} (${c.data.slice(0, 10)}): ${c.text ?? ""}`);
  }
  if (v(f.textDefinitiu)) l.push("", `## Text definitiu (v${f.versioDefinitiu}${f.textDesactualitzat ? ", desactualitzat" : ""})`, String(f.textDefinitiu));
  return l.join("\n");
}
