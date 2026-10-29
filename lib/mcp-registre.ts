/**
 * Embolcall COMÚ de totes les eines MCP de Clio. NOMÉS servidor.
 *
 * `instalarRegistre(server, ctx)` substitueix `server.registerTool` abans que
 * els mòduls (app/api/mcp/route.ts i lib/mcp-tools-*.ts) hi registrin les
 * eines, de manera que TOTES passen per aquí:
 *
 *  - anotacions MCP (readOnlyHint, destructiveHint, openWorldHint) a partir del
 *    catàleg (lib/mcp-cataleg.ts), la font única;
 *  - visibilitat: s'amaguen (disable) les eines que l'abast de la clau no permet
 *    i les que l'usuari no podria fer servir amb els seus permisos de Clio;
 *  - control de l'abast a cada crida (àmbit, nivell i municipi);
 *  - límits de peticions per clau (Redis, compartits entre instàncies);
 *  - errors uniformes amb codi i pista per a la IA; cap excepció surt cap al client;
 *  - `structuredContent` automàtic quan la resposta és JSON;
 *  - mètriques per eina (crides, errors per codi i latència).
 *
 * Els mòduls continuen comprovant els permisos exactes de Clio (espai, recurs,
 * nivell) i auditant les crides: això hi afegeix una capa, no la substitueix.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { logger } from "./logger";
import { checkMcpToolRateLimit, type McpAuthUser } from "./mcp-auth";
import { CATALEG_EINES, CATALEG_PROMPTS, anotacionsEina, type InfoEina } from "./mcp-cataleg";
import { esComplet, motiuRebuig, permetEina, teAlgunaEscriptura, type PermisosMcp } from "./mcp-permisos";
import { usuariPotEina, type CapacitatsMcp } from "./mcp-capacitats";
import { registrarCrida } from "./mcp-metriques";
import { McpToolError } from "./mcp-tools";

export const CODIS_ERROR_MCP = ["RATE_LIMITED", "FORBIDDEN", "SCOPE", "NOT_FOUND", "BAD_INPUT", "CONFLICT", "INTERNAL"] as const;
export type CodiErrorMcp = (typeof CODIS_ERROR_MCP)[number];

const PISTES: Record<CodiErrorMcp, string> = {
  RATE_LIMITED: "Espera uns segons i torna-ho a provar; agrupa operacions quan l'eina ho permeti (p. ex. afegir_idees).",
  FORBIDDEN: "L'usuari no té aquest permís a Clio: comprova el municipi o el recurs, o demana el permís a un administrador.",
  SCOPE: "L'abast d'aquesta clau MCP no ho permet: l'usuari el pot ampliar a Clio, a «El meu compte → MCP».",
  NOT_FOUND: "Comprova l'identificador o el slug amb l'eina de llistat corresponent (p. ex. llistar_municipis).",
  BAD_INPUT: "Revisa els paràmetres segons la descripció i l'esquema de l'eina.",
  CONFLICT: "Les dades han canviat mentrestant: torna a llegir-les i repeteix l'operació.",
  INTERNAL: "Error intern de Clio. Torna-ho a provar més tard; si persisteix, avisa un administrador.",
};

/** Clau de `_meta` amb què els mòduls poden indicar el codi d'un error. */
export const META_CODI = "clio/codi";

/** Codis propis dels mòduls → codis comuns */
const EQUIVALENCIES: Record<string, CodiErrorMcp> = {
  VALIDATION: "BAD_INPUT", AMBIT_INCOMPATIBLE: "BAD_INPUT", NOT_IMPLEMENTED: "BAD_INPUT", TRANSICIO_INVALIDA: "BAD_INPUT",
  CONFLICTE: "CONFLICT", VERSIO: "CONFLICT", PUNT_BLOQUEJAT: "CONFLICT", INTERNAL_ERROR: "INTERNAL",
};

function codiNormalitzat(raw: unknown, text: string): CodiErrorMcp {
  if (typeof raw === "string") {
    if ((CODIS_ERROR_MCP as readonly string[]).includes(raw)) return raw as CodiErrorMcp;
    if (EQUIVALENCIES[raw]) return EQUIVALENCIES[raw];
  }
  return classificar(text);
}

export interface ContextRegistre {
  user: McpAuthUser;
  apiKeyId: string;
  permisos: PermisosMcp;
  /** null si no s'han pogut calcular (llavors no s'amaga cap eina per permisos de Clio) */
  capacitats: CapacitatsMcp | null;
}

export interface MetadadesEina {
  nom: string;
  titol: string;
  descripcio: string;
  visible: boolean;
  info: InfoEina | null;
}

export interface EstatRegistre {
  /** Totes les eines registrades, amb títol i descripció (catàleg de la UI i documentació) */
  eines: MetadadesEina[];
  /** Eines registrades i visibles */
  visibles: string[];
  /** Eines amagades (abast de la clau o permisos de l'usuari) */
  amagades: string[];
  /** Eines registrades que no són al catàleg (només haurien d'aparèixer en desenvolupament) */
  senseCataleg: string[];
}

function classificar(text: string): CodiErrorMcp {
  if (/límit|massa peticions/i.test(text)) return "RATE_LIMITED";
  if (/no trobat|no trobada|no existeix|not found|no s'ha trobat/i.test(text)) return "NOT_FOUND";
  if (/permís|permis|sense accés|no tens accés|no pots|només els administradors|forbidden/i.test(text)) return "FORBIDDEN";
  if (/versió|ha canviat|conflict/i.test(text)) return "CONFLICT";
  if (/error inesperat|error intern/i.test(text)) return "INTERNAL";
  return "BAD_INPUT";
}

function codiDeMcpToolError(e: McpToolError): CodiErrorMcp {
  return e.code === "NOT_FOUND" ? "NOT_FOUND" : e.code === "FORBIDDEN" ? "FORBIDDEN" : "BAD_INPUT";
}

export function resultatError(codi: CodiErrorMcp, missatge: string, extra: Record<string, unknown> = {}): CallToolResult {
  const error = { codi, missatge, pista: PISTES[codi], ...extra };
  return {
    content: [{ type: "text", text: `[${codi}] ${missatge}\nPista: ${PISTES[codi]}` }],
    structuredContent: { error },
    isError: true,
    _meta: { [META_CODI]: codi },
  };
}

/** Text de la primera part de la resposta */
function textDe(r: CallToolResult): string {
  const c = r.content?.[0];
  return c && c.type === "text" ? c.text : "";
}

/** Normalitza la resposta d'una eina: errors amb codi i structuredContent si és JSON. */
function normalitzar(r: CallToolResult): { r: CallToolResult; codi: CodiErrorMcp | null } {
  if (r.isError) {
    const text = textDe(r);
    if (r.structuredContent && (r.structuredContent as { error?: unknown }).error) {
      return { r, codi: codiNormalitzat(r._meta?.[META_CODI], text) };
    }
    const codi = codiNormalitzat(r._meta?.[META_CODI], text);
    return { r: resultatError(codi, text || "Error"), codi };
  }
  if (!r.structuredContent && r.content?.length === 1) {
    const text = textDe(r);
    const t = text.trimStart();
    if ((t.startsWith("{") || t.startsWith("[")) && text.length < 2_000_000) {
      try {
        const v: unknown = JSON.parse(text);
        if (v && typeof v === "object") r = { ...r, structuredContent: Array.isArray(v) ? { items: v } : (v as Record<string, unknown>) };
      } catch {
        /* no és JSON: es deixa com a text */
      }
    }
  }
  return { r, codi: null };
}

function visible(ctx: ContextRegistre, info: InfoEina): boolean {
  if (!permetEina(ctx.permisos, info)) return false;
  if (!ctx.capacitats) return true;
  if (info.pujada) {
    // Calen per a qualsevol eina d'escriptura amb fitxer
    return teAlgunaEscriptura(ctx.permisos);
  }
  const ambits = info.ambitSegons ? Array.from(new Set(Object.values(info.ambitSegons.valors))) : [info.ambit];
  return ambits.some((a) => usuariPotEina(ctx.capacitats!, info, a));
}

type Callback = (...args: unknown[]) => unknown;
type RegisterTool = (nom: string, config: Record<string, unknown>, cb: Callback) => { disable(): void };

export function instalarRegistre(server: McpServer, ctx: ContextRegistre): EstatRegistre {
  const estat: EstatRegistre = { eines: [], visibles: [], amagades: [], senseCataleg: [] };
  const original = (server.registerTool as unknown as RegisterTool).bind(server);

  const embolcall: RegisterTool = (nom, config, cb) => {
    const info = CATALEG_EINES[nom];
    if (!info) {
      // Sense catàleg no es pot controlar l'abast: només per a claus amb accés complet
      estat.senseCataleg.push(nom);
      logger.error({ eina: nom }, "[mcp] eina sense entrada al catàleg (lib/mcp-cataleg.ts)");
    }
    const escriptura = !info || info.acces === "ESCRIPTURA";
    const annotations = { ...((config.annotations as object | undefined) ?? {}), ...(info ? anotacionsEina(info) : { readOnlyHint: false, openWorldHint: false }) };

    async function executa(args: Record<string, unknown>, crida: () => unknown): Promise<CallToolResult> {
      const t0 = performance.now();
      let codi: CodiErrorMcp | null = null;
      try {
        const rebuig = info ? motiuRebuig(ctx.permisos, nom, args) : "Eina sense control de permisos: no disponible";
        if (rebuig) {
          codi = "SCOPE";
          return resultatError("SCOPE", rebuig);
        }
        const rl = await checkMcpToolRateLimit(ctx.apiKeyId, escriptura);
        if (!rl.ok) {
          codi = "RATE_LIMITED";
          return resultatError("RATE_LIMITED", `${rl.motiu}. Torna-ho a provar d'aquí ${Math.max(1, Math.ceil(((rl.resetAt ?? Date.now()) - Date.now()) / 1000))} s.`, {
            reintentaA: rl.resetAt ? new Date(rl.resetAt).toISOString() : undefined,
          });
        }
        const n = normalitzar((await crida()) as CallToolResult);
        codi = n.codi;
        return n.r;
      } catch (e) {
        if (e instanceof McpToolError) {
          codi = codiDeMcpToolError(e);
          return resultatError(codi, e.message);
        }
        codi = "INTERNAL";
        logger.error({ err: e instanceof Error ? e.message : String(e), eina: nom }, "[mcp] error inesperat a l'eina");
        return resultatError("INTERNAL", "Error inesperat executant l'eina.");
      } finally {
        registrarCrida(nom, performance.now() - t0, codi);
      }
    }

    const ambArguments = config.inputSchema !== undefined;
    const cbEmbolcallat: Callback = ambArguments
      ? (args, extra) => executa((args ?? {}) as Record<string, unknown>, () => cb(args, extra))
      : (extra) => executa({}, () => cb(extra));

    const t = original(nom, { ...config, annotations }, cbEmbolcallat);
    const esVisible = info ? visible(ctx, info) : esComplet(ctx.permisos);
    estat.eines.push({ nom, titol: String(config.title ?? nom), descripcio: String(config.description ?? ""), visible: esVisible, info: info ?? null });
    if (esVisible) estat.visibles.push(nom);
    else {
      estat.amagades.push(nom);
      t.disable();
    }
    return t;
  };

  (server as unknown as { registerTool: RegisterTool }).registerTool = embolcall;

  // Prompts: visibles si l'abast i els permisos de l'usuari permeten llegir l'àmbit
  const originalPrompt = (server.registerPrompt as unknown as RegisterTool).bind(server);
  (server as unknown as { registerPrompt: RegisterTool }).registerPrompt = (nom, config, cb) => {
    const p = originalPrompt(nom, config, cb);
    const ambit = CATALEG_PROMPTS[nom];
    const permes = ambit
      ? !!ctx.permisos.ambits[ambit] && (!ctx.capacitats || usuariPotEina(ctx.capacitats, { ambit, acces: "LECTURA" }))
      : esComplet(ctx.permisos);
    if (!permes) p.disable();
    return p;
  };
  return estat;
}
