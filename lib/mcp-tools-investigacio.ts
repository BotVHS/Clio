/**
 * Eines MCP del mòdul Investigació (mapa de vinculacions societàries de datoscif.es):
 * consultar i crear investigacions, rastrejar, llegir fitxes i càrrecs, analitzar el
 * graf (camins, consellers comuns, centralitat, comunitats, senyals de risc), gestionar
 * duplicats, marques i llistes de referència, i exportar. Documentació: docs/investigacio/README.md.
 *
 * Permisos (recalculats a cada crida): `investigacio` VIEW per llegir i EDIT per
 * escriure; `investigacio.llistes` per importar llistes; `investigacio.eliminar` no
 * s'exposa (eliminar només des de la UI). Auditoria: `MCP_TOOL_CALL` (ids, mai contingut).
 */

import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { audit } from "./audit-logger";
import { checkRateLimit } from "./rate-limit";
import { hasPermission } from "./permissions";
import { checkMcpToolRateLimit, type McpAuthUser } from "./mcp-auth";
import { DatoscifBloquejat } from "./investigacio/datoscif-parse";
import { estatClient } from "./investigacio/datoscif";
import { estatPont } from "./investigacio/pont";
import { zParametres } from "./investigacio/parametres";
import { aturaRastreig, iniciaRastreig, recalculaDuplicatsInvestigacio } from "./investigacio/rastreig";
import { fusiona, rebutjaSuggeriment, separa } from "./investigacio/identitats";
import { camiMesCurt, centralitat, comunitats, consellersComuns, senyalsDeRisc, type Graf, type NodeGraf } from "./investigacio/graf";
import {
  ErrorInvestigacio, TIPUS_MARCA, actualitzaInvestigacio, afegeixEntitats, afegeixMarca, cercaDatoscif, cercaEntitats, creaInvestigacio, cronologia,
  detallEntitat, encreuaLlistes, enriqueixEntitat, estatRastreig, grafACsv, grafAGexf, importaLlista, llistaInvestigacions, llistaLlistes, llistaMarques,
  llistaSuggeriments, marcaCoincidencies, obtenirGraf, obtenirInvestigacio, ocultaEntitats, treuMarca,
} from "./investigacio/servei";

export interface ContextMcpInvestigacio {
  user: McpAuthUser;
  apiKeyId: string;
  origin: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

const LECTURA = { readOnlyHint: true, openWorldHint: false } as const;
const LECTURA_EXTERNA = { readOnlyHint: true, openWorldHint: true } as const;
const ESCRIPTURA = { readOnlyHint: false, destructiveHint: false, openWorldHint: true } as const;
const zId = z.string().min(1).max(300);
const zInv = zId.describe("Id de la investigació (de investigacio_llistar)");
const zRef = zId.describe("Entitat: id intern, slug de datoscif (p.ex. «curtidos-codina-sa») o id de node del graf («i:...» per a identitats fusionades)");

/** Node del graf a partir d'un id de node, id d'entitat o slug */
function resolNode(g: Graf, ref: string): NodeGraf {
  const n = g.nodes.find((x) => x.id === ref || x.entitatIds.includes(ref) || x.slugs.includes(ref));
  if (!n) throw new ErrorInvestigacio(`«${ref}» no és al graf d'aquesta investigació`, 404);
  return n;
}

const nodeCompacte = (n: NodeGraf) => ({
  id: n.id, nom: n.nom, tipus: n.tipus, nivell: n.nivell, grau: n.grau,
  ...(n.origen ? { origen: true } : {}), ...(n.variants.length ? { variants: n.variants } : {}), ...(n.marques.length ? { marques: n.marques } : {}),
  ...(n.cif ? { cif: n.cif } : {}), ...(n.municipi ? { municipi: n.municipi } : {}), ...(n.estatEmpresa && n.estatEmpresa !== "activa" ? { estat: n.estatEmpresa } : {}),
  ...(n.robinson ? { robinson: true } : {}), ...(n.ocult ? { ocult: true } : {}), slugs: n.slugs,
});

export function registrarEinesInvestigacio(server: McpServer, ctx: ContextMcpInvestigacio): void {
  const { user, apiKeyId } = ctx;

  async function executa(tool: string, nivell: "VIEW" | "EDIT", args: Record<string, unknown>, fn: () => Promise<unknown>, clau = "investigacio"): Promise<CallToolResult> {
    if (!checkMcpToolRateLimit(apiKeyId)) return { content: [{ type: "text", text: "Límit de peticions superat. Torna-ho a provar d'aquí una estona." }], isError: true };
    if (nivell === "EDIT" && !checkRateLimit(`mcp-write:${apiKeyId}`, 30, 60_000).allowed) {
      return { content: [{ type: "text", text: "Límit d'escriptures superat (30 per minut). Torna-ho a provar d'aquí una estona." }], isError: true };
    }
    if (!(await hasPermission(user.id, user.role, clau, nivell))) {
      return { content: [{ type: "text", text: `Cal el permís «${clau === "investigacio" ? "Investigació" : clau}» (${nivell === "EDIT" ? "edició" : "lectura"}). Demana-ho a un administrador de Clio.` }], isError: true };
    }
    const ids: Record<string, unknown> = {};
    for (const k of ["investigacioId", "entitat", "a", "b", "slug"]) if (typeof args[k] === "string") ids[k] = String(args[k]).slice(0, 120);
    let outcome: "SUCCESS" | "FAILURE" = "SUCCESS";
    try {
      const r = await fn();
      return { content: [{ type: "text", text: JSON.stringify(r, null, 2) }] };
    } catch (e) {
      outcome = "FAILURE";
      const msg = e instanceof ErrorInvestigacio || e instanceof DatoscifBloquejat || e instanceof z.ZodError
        ? e.message
        : `Error inesperat: ${(e as Error)?.message ?? e}`;
      return { content: [{ type: "text", text: msg }], isError: true };
    } finally {
      await audit({
        userId: user.id, userEmail: user.email, action: "MCP_TOOL_CALL", resource: "McpApiKey", resourceId: apiKeyId,
        details: { tool, write: nivell === "EDIT", ...ids }, ipAddress: ctx.ipAddress ?? null, userAgent: ctx.userAgent ?? null, outcome, severity: "INFO",
      }).catch(() => null);
    }
  }

  const eina = <S extends z.ZodRawShape>(
    nom: string, titol: string, descripcio: string, schema: S, nivell: "VIEW" | "EDIT",
    fn: (a: z.infer<z.ZodObject<S>>) => Promise<unknown>,
    opts: { externa?: boolean; clau?: string } = {}
  ) => {
    server.registerTool(
      nom,
      { title: titol, description: descripcio, inputSchema: schema, annotations: nivell === "EDIT" ? ESCRIPTURA : opts.externa ? LECTURA_EXTERNA : LECTURA },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (async (a: any) => executa(nom, nivell, a, () => fn(a), opts.clau)) as never
    );
  };

  // ─── Lectura ────────────────────────────────────────────────────────────────

  eina("investigacio_llistar", "Llistar investigacions",
    "Investigacions de vinculacions societàries (empreses, càrrecs i persones, dades de datoscif.es/BORME) amb l'entitat d'origen, el nombre de nodes i l'estat de l'últim rastreig.",
    { arxivades: z.boolean().optional() }, "VIEW", (a) => llistaInvestigacions({ arxivades: a.arxivades }));

  eina("investigacio_obtenir", "Obtenir investigació", "Metadades, paràmetres (vigència, tipus de vinculació, profunditat, màxim de nodes) i estat del rastreig d'una investigació.",
    { investigacioId: zInv }, "VIEW", (a) => obtenirInvestigacio(a.investigacioId));

  eina("investigacio_estat_rastreig", "Estat del rastreig", "Progrés del rastreig en segon pla: estat (EN_CURS, COMPLETAT, ATURAT, BLOQUEJAT...), nodes, pendents, errors i motiu de finalització. També l'estat de la connexió amb datoscif i del pont local.",
    { investigacioId: zInv }, "VIEW", async (a) => ({ ...(await estatRastreig(a.investigacioId)), connexio: { ...estatClient(), pont: estatPont() } }));

  eina("investigacio_obtenir_graf", "Obtenir graf",
    "Nodes i vincles d'una investigació. Les persones amb el nom escrit de maneres diferents ja surten fusionades en un sol node (camp «variants»). Cada vincle va de qui ocupa el càrrec (source) a l'empresa (target), amb els càrrecs, vigents o no i dates. Paginat: per a grafs grans, filtra per tipus, marca o grau mínim.",
    {
      investigacioId: zInv,
      tipus: z.enum(["EMPRESA", "PERSONA"]).optional(),
      marca: z.enum(TIPUS_MARCA).optional().describe("Només nodes amb aquesta marca"),
      minGrau: z.number().int().min(0).optional().describe("Només nodes amb almenys aquests vincles"),
      ambArestes: z.boolean().optional().describe("Inclou els vincles entre els nodes retornats (per defecte sí)"),
      nomesVigents: z.boolean().optional().describe("Només vincles vigents"),
      fusionar: z.boolean().optional().describe("Agrupa identitats fusionades (per defecte sí)"),
      limit: z.number().int().min(1).max(2000).optional().describe("Per defecte 300"),
      offset: z.number().int().min(0).optional(),
    }, "VIEW", async (a) => {
      const g = await obtenirGraf(a.investigacioId, { fusionar: a.fusionar });
      let nodes = g.nodes.filter((n) => (!a.tipus || n.tipus === a.tipus) && (!a.marca || n.marques.includes(a.marca)) && n.grau >= (a.minGrau ?? 0));
      nodes.sort((x, y) => Number(y.origen) - Number(x.origen) || y.grau - x.grau);
      const total = nodes.length;
      nodes = nodes.slice(a.offset ?? 0, (a.offset ?? 0) + (a.limit ?? 300));
      const dins = new Set(nodes.map((n) => n.id));
      const arestes = a.ambArestes === false ? [] : g.arestes
        .filter((e) => dins.has(e.source) && dins.has(e.target) && (!a.nomesVigents || e.actiu))
        .map((e) => ({ source: e.source, target: e.target, actiu: e.actiu, carrecs: e.carrecs.map((c) => `${c.carrec}${c.actiu ? "" : ` (fins ${c.fins ?? "?"})`}${c.desde ? ` des de ${c.desde}` : ""}`) }));
      return { totalNodes: g.nodes.length, totalArestes: g.arestes.length, nodesFiltrats: total, offset: a.offset ?? 0, nodes: nodes.map(nodeCompacte), arestes };
    });

  eina("investigacio_cercar_datoscif", "Cercar a datoscif",
    "Cerca empreses i persones a datoscif.es pel nom (mínim 3 caràcters). Retorna el slug que fan servir la resta d'eines. Fa una petició externa.",
    { text: z.string().min(3).max(120) }, "VIEW", (a) => cercaDatoscif(a.text), { externa: true });

  eina("investigacio_cercar_entitats", "Cercar entitats desades",
    "Cerca entre les entitats ja descarregades (de totes les investigacions o d'una) per nom, CIF, municipi o adreça. No fa peticions externes.",
    { text: z.string().min(2).max(200), investigacioId: zInv.optional(), limit: z.number().int().min(1).max(200).optional() }, "VIEW",
    (a) => cercaEntitats(a.text, { investigacioId: a.investigacioId, limit: a.limit }));

  eina("investigacio_obtenir_entitat", "Fitxa d'una entitat",
    "Fitxa completa d'una empresa o persona: CIF, domicili, capital, objecte social, òrgan d'administració, càrrecs que ocupa i qui ocupa càrrecs a l'empresa (amb historial de mandats i dates), actes del BORME, marques, variants del nom (identitat fusionada) i possibles duplicats.",
    { entitat: zRef, investigacioId: zInv.optional() }, "VIEW", async (a) => {
      const d = await detallEntitat(a.entitat, a.investigacioId);
      return { ...d, actes: d.actes.slice(0, 50) };
    });

  eina("investigacio_cronologia", "Cronologia d'una entitat", "Nomenaments, cessaments i actes del BORME d'una empresa o persona, del més recent al més antic.",
    { entitat: zRef }, "VIEW", (a) => cronologia(a.entitat));

  eina("investigacio_cami_mes_curt", "Camí més curt entre dues entitats",
    "Troba com estan connectades dues entitats del graf (cadena de persones i empreses), p.ex. un regidor i un adjudicatari. Retorna la cadena amb els càrrecs de cada salt, o null si no hi ha connexió.",
    { investigacioId: zInv, a: zRef, b: zRef, nomesVigents: z.boolean().optional() }, "VIEW", async (a) => {
      const g = await obtenirGraf(a.investigacioId);
      const na = resolNode(g, a.a);
      const nb = resolNode(g, a.b);
      const c = camiMesCurt(g, na.id, nb.id, { nomesActius: a.nomesVigents });
      if (!c) return { connectats: false };
      const perId = new Map(g.nodes.map((n) => [n.id, n]));
      const perAresta = new Map(g.arestes.map((e) => [e.id, e]));
      return {
        connectats: true, salts: c.arestes.length,
        cami: c.nodes.map((id, i) => ({
          node: nodeCompacte(perId.get(id)!),
          ...(i < c.arestes.length ? { vincleSeguent: perAresta.get(c.arestes[i])!.carrecs.map((x) => `${x.carrec}${x.actiu ? "" : " (finalitzat)"}`) } : {}),
        })),
      };
    });

  eina("investigacio_consellers_comuns", "Consellers comuns entre empreses",
    "Parells d'empreses que comparteixen administradors o càrrecs (interlocking directorates): indici de grups empresarials o de control comú.",
    { investigacioId: zInv, minComuns: z.number().int().min(1).max(50).optional(), nomesVigents: z.boolean().optional(), nomesAdministracio: z.boolean().optional(), limit: z.number().int().min(1).max(200).optional() },
    "VIEW", async (a) => {
      const g = await obtenirGraf(a.investigacioId);
      const perId = new Map(g.nodes.map((n) => [n.id, n]));
      return consellersComuns(g, a).map((p) => ({ a: nodeCompacte(perId.get(p.a)!), b: nodeCompacte(perId.get(p.b)!), comuns: p.comuns }));
    });

  eina("investigacio_centralitat", "Nodes centrals",
    "Rànquing de les entitats més connectades (grau) i de les que fan de pont entre parts del graf (intermediació). Útil per trobar persones clau i testaferros.",
    { investigacioId: zInv, tipus: z.enum(["EMPRESA", "PERSONA"]).optional(), nomesVigents: z.boolean().optional(), limit: z.number().int().min(1).max(100).optional() },
    "VIEW", async (a) => {
      const g = await obtenirGraf(a.investigacioId);
      const perId = new Map(g.nodes.map((n) => [n.id, n]));
      return centralitat(g, { nomesActius: a.nomesVigents })
        .filter((c) => !a.tipus || perId.get(c.id)!.tipus === a.tipus)
        .slice(0, a.limit ?? 20)
        .map((c) => ({ ...nodeCompacte(perId.get(c.id)!), grau: c.grau, intermediacio: Number(c.intermediacio.toFixed(4)) }));
    });

  eina("investigacio_comunitats", "Comunitats del graf", "Agrupa el graf en comunitats (grups d'empreses i persones molt connectats entre si) i en retorna la mida i els membres principals.",
    { investigacioId: zInv, limit: z.number().int().min(1).max(50).optional() }, "VIEW", async (a) => {
      const g = await obtenirGraf(a.investigacioId);
      const c = comunitats(g);
      const grups = new Map<number, NodeGraf[]>();
      for (const n of g.nodes) {
        const k = c.get(n.id);
        if (k !== undefined) (grups.get(k) ?? grups.set(k, []).get(k)!).push(n);
      }
      return [...grups.entries()].slice(0, a.limit ?? 15).map(([k, ns]) => ({
        comunitat: k, mida: ns.length, empreses: ns.filter((n) => n.tipus === "EMPRESA").length,
        principals: ns.sort((x, y) => y.grau - x.grau).slice(0, 10).map((n) => ({ id: n.id, nom: n.nom, tipus: n.tipus, grau: n.grau })),
      }));
    });

  eina("investigacio_senyals_risc", "Senyals de risc",
    "Indicis que mereixen investigar-se (no són proves): persones que administren moltes empreses, diverses empreses al mateix domicili, capital mínim, societats que administren societats, concursos, empreses amb el mateix consell i intermediaris.",
    { investigacioId: zInv, gravetatMinima: z.number().int().min(1).max(3).optional() }, "VIEW", async (a) => {
      const g = await obtenirGraf(a.investigacioId);
      const perId = new Map(g.nodes.map((n) => [n.id, n]));
      return senyalsDeRisc(g).filter((s) => s.gravetat >= (a.gravetatMinima ?? 1)).map((s) => ({ ...s, nodes: s.nodes.slice(0, 30).map((id) => ({ id, nom: perId.get(id)?.nom })) }));
    });

  eina("investigacio_llistar_duplicats", "Possibles duplicats", "Suggeriments de fusió pendents: entitats que podrien ser la mateixa persona o empresa (noms en un altre ordre, variants, errors d'escriptura) amb la puntuació i els motius.",
    { investigacioId: zInv.optional(), limit: z.number().int().min(1).max(500).optional() }, "VIEW", (a) => llistaSuggeriments(a.investigacioId, a.limit));

  eina("investigacio_llistar_marques", "Marques i notes", "Entitats marcades (sospitós, contrincant, adjudicatari, càrrec públic, interès, descartat, fixat) i notes d'una investigació.",
    { investigacioId: zInv, tipus: z.enum(TIPUS_MARCA).optional() }, "VIEW", (a) => llistaMarques(a.investigacioId, a.tipus));

  eina("investigacio_llistes_referencia", "Llistes de referència", "Llistes importades de càrrecs públics, polítics o adjudicataris de contractes, per encreuar-les amb les investigacions.",
    {}, "VIEW", () => llistaLlistes());

  eina("investigacio_encreuar_llistes", "Encreuar amb llistes de referència",
    "Busca a la investigació persones que coincideixen amb càrrecs públics/polítics i empreses que coincideixen amb adjudicataris (per CIF o nom). Possibles conflictes d'interessos o portes giratòries.",
    { investigacioId: zInv, llistaIds: z.array(zId).optional() }, "VIEW", (a) => encreuaLlistes(a.investigacioId, a.llistaIds));

  eina("investigacio_exportar", "Exportar graf", "Exporta el graf en CSV (nodes o vincles) o GEXF (Gephi). Retorna el text (fins a 2 MB).",
    { investigacioId: zInv, format: z.enum(["csv-nodes", "csv-arestes", "gexf"]) }, "VIEW", async (a) => {
      const g = await obtenirGraf(a.investigacioId);
      const inv = await obtenirInvestigacio(a.investigacioId);
      const text = a.format === "gexf" ? grafAGexf(g, inv.nom) : grafACsv(g)[a.format === "csv-nodes" ? "nodes" : "arestes"];
      return { format: a.format, truncat: text.length > 2_000_000, text: text.slice(0, 2_000_000) };
    });

  // ─── Escriptura ─────────────────────────────────────────────────────────────

  eina("investigacio_crear", "Crear investigació",
    "Crea una investigació a partir d'una empresa o persona de datoscif (slug de investigacio_cercar_datoscif) i comença el rastreig recursiu en segon pla. profunditat null = il·limitada (s'atura al màxim de nodes).",
    {
      origen: z.object({ slug: z.string().min(1), nom: z.string().min(1), tipus: z.enum(["EMPRESA", "PERSONA"]) }),
      nom: z.string().max(200).optional(), descripcio: z.string().max(4000).optional(),
      parametres: zParametres.partial().optional().describe("activo (1 actuals, 0 antigues, 2 totes), vinculacion (1 consellers, 2 qualsevol, 0 apoderats), profunditat, maxNodes (fins a 5000), fitxes, fitxesPersones, carrecsComplets"),
      iniciar: z.boolean().optional(),
    }, "EDIT", (a) => creaInvestigacio({ ...a, userId: user.id }));

  eina("investigacio_editar", "Editar investigació", "Canvia el nom, la descripció, els paràmetres per defecte o l'arxivat d'una investigació.",
    { investigacioId: zInv, nom: z.string().max(200).optional(), descripcio: z.string().max(4000).nullable().optional(), parametres: zParametres.partial().optional(), arxivada: z.boolean().optional() },
    "EDIT", ({ investigacioId, ...d }) => actualitzaInvestigacio(investigacioId, d));

  eina("investigacio_iniciar_rastreig", "Iniciar o ampliar el rastreig",
    "Reprèn el rastreig o l'amplia des de nodes concrets («expandir des d'aquí»). Sense arrels, continua des de l'origen. profunditat null = il·limitada.",
    { investigacioId: zInv, arrels: z.array(zRef).max(200).optional(), profunditat: z.number().int().min(1).max(50).nullable().optional(), parametres: zParametres.partial().optional() },
    "EDIT", async (a) => {
      let arrels: string[] | undefined;
      if (a.arrels?.length) {
        const g = await obtenirGraf(a.investigacioId);
        arrels = a.arrels.flatMap((r: string) => resolNode(g, r).entitatIds);
      }
      return { rastreigId: await iniciaRastreig(a.investigacioId, { arrels, profunditat: a.profunditat, parametres: a.parametres, userId: user.id }) };
    });

  eina("investigacio_aturar_rastreig", "Aturar rastreig", "Atura el rastreig en curs (el que s'ha descarregat es conserva i es pot reprendre).",
    { investigacioId: zInv }, "EDIT", async (a) => (await aturaRastreig(a.investigacioId), { ok: true }));

  eina("investigacio_afegir_entitats", "Afegir entitats", "Afegeix empreses o persones de datoscif a la investigació i, si explorar no és false, n'explora els vincles (profunditat 1 per defecte).",
    { investigacioId: zInv, entitats: z.array(z.object({ slug: z.string().min(1), nom: z.string().min(1), tipus: z.enum(["EMPRESA", "PERSONA"]) })).min(1).max(100), profunditat: z.number().int().min(1).max(50).nullable().optional(), explorar: z.boolean().optional() },
    "EDIT", (a) => afegeixEntitats(a.investigacioId, a.entitats, { ...a, userId: user.id }));

  eina("investigacio_enriquir_entitat", "Descarregar fitxa completa",
    "Descarrega ara mateix de datoscif la fitxa (CIF, domicili, capital...), l'historial complet de càrrecs (amb dates d'inici) i tots els actes del BORME d'una entitat.",
    { entitat: zRef, carrecs: z.boolean().optional(), actes: z.boolean().optional(), pagines: z.number().int().min(1).max(20).optional() },
    "EDIT", (a) => enriqueixEntitat(a.entitat, a));

  eina("investigacio_fusionar", "Fusionar entitats",
    "Indica que diverses entitats són la mateixa persona o empresa (p.ex. «Codina Satorras Elisabet» i «Codina Satorras Elisabeth»): passen a ser un sol node.",
    { entitats: z.array(zRef).min(2).max(50) }, "EDIT", async (a) => {
      const ids = await Promise.all(a.entitats.map(async (r) => (await detallEntitat(r)).id));
      return { identitatId: await fusiona(ids, { metode: "MANUAL", confianca: 1, userId: user.id }) };
    });

  eina("investigacio_separar", "Separar entitat", "Treu una entitat de la seva identitat fusionada; no es tornarà a fusionar automàticament.",
    { entitat: zRef }, "EDIT", async (a) => (await separa((await detallEntitat(a.entitat)).id, user.id), { ok: true }));

  eina("investigacio_rebutjar_duplicat", "Rebutjar duplicat", "Marca un suggeriment de fusió com a incorrecte (són entitats diferents).",
    { suggerimentId: zId }, "EDIT", async (a) => (await rebutjaSuggeriment(a.suggerimentId, user.id), { ok: true }));

  eina("investigacio_recalcular_duplicats", "Recalcular duplicats", "Torna a buscar duplicats entre les entitats de la investigació (aplica les fusions segures i crea suggeriments).",
    { investigacioId: zInv }, "EDIT", (a) => recalculaDuplicatsInvestigacio(a.investigacioId));

  eina("investigacio_marcar", "Marcar entitats",
    "Marca entitats com a SOSPITOS, CONTRINCANT, ADJUDICATARI, CARREC_PUBLIC, INTERES, DESCARTAT o FIXAT, o hi afegeix una NOTA. global: true la fa visible a totes les investigacions.",
    { investigacioId: zInv, entitats: z.array(zRef).min(1).max(200), tipus: z.enum(TIPUS_MARCA), nota: z.string().max(4000).optional(), global: z.boolean().optional() },
    "EDIT", async (a) => {
      for (const r of a.entitats as string[]) await afegeixMarca({ entitatId: (await detallEntitat(r)).id, investigacioId: a.global ? null : a.investigacioId, tipus: a.tipus, nota: a.nota, userId: user.id });
      return { ok: true, marcades: a.entitats.length };
    });

  eina("investigacio_treure_marca", "Treure marca", "Treu una marca (per id de marca, o per entitat i tipus).",
    { investigacioId: zInv, marcaId: zId.optional(), entitat: zRef.optional(), tipus: z.enum(TIPUS_MARCA).optional(), global: z.boolean().optional() },
    "EDIT", async (a) => ({
      esborrades: a.marcaId ? await treuMarca({ id: a.marcaId }) : a.entitat ? await treuMarca({ entitatId: (await detallEntitat(a.entitat)).id, investigacioId: a.global ? null : a.investigacioId, tipus: a.tipus }) : 0,
    }));

  eina("investigacio_ocultar", "Amagar o mostrar nodes", "Amaga (o torna a mostrar) entitats del graf d'una investigació sense esborrar-les.",
    { investigacioId: zInv, entitats: z.array(zRef).min(1).max(2000), ocult: z.boolean() }, "EDIT", async (a) => {
      const g = await obtenirGraf(a.investigacioId);
      return { canvis: await ocultaEntitats(a.investigacioId, a.entitats.flatMap((r: string) => resolNode(g, r).entitatIds), a.ocult) };
    });

  eina("investigacio_importar_llista", "Importar llista de referència",
    "Importa una llista de càrrecs públics/polítics (POLITICS) o d'adjudicataris de contractes (ADJUDICATARIS) per encreuar-la amb les investigacions. Elements: nom, cif, detall (càrrec, contracte...), organisme, importEur, desde, fins.",
    {
      nom: z.string().min(1).max(200), tipus: z.enum(["POLITICS", "ADJUDICATARIS", "ALTRES"]), font: z.string().max(500).optional(),
      elements: z.array(z.object({ nom: z.string().min(1).max(300), cif: z.string().max(20).optional(), detall: z.string().max(1000).optional(), organisme: z.string().max(300).optional(), importEur: z.number().optional(), desde: z.string().max(20).optional(), fins: z.string().max(20).optional() })).min(1).max(5000),
    }, "EDIT", (a) => importaLlista({ ...a, userId: user.id }), { clau: "investigacio.llistes" });

  eina("investigacio_marcar_coincidencies", "Marcar coincidències amb llistes",
    "Marca automàticament com a ADJUDICATARI o CARREC_PUBLIC les entitats de la investigació que coincideixen amb seguretat amb les llistes de referència.",
    { investigacioId: zInv, llistaIds: z.array(zId).optional() }, "EDIT", (a) => marcaCoincidencies(a.investigacioId, a.llistaIds, user.id));
}
