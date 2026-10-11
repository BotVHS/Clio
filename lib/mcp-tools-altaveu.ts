/**
 * Eines MCP d'Altaveu (editor de vídeo, /altaveu): lectura completa dels
 * projectes, edició per operacions tipades o amb l'edició JSON sencera,
 * creació de projectes, mitjans i exportacions, i PROPOSTES de vídeos que una
 * persona revisa (accepta o descarta) a la UI. Documentació: docs/altaveu/mcp.md.
 *
 * Permisos (lib/altaveu/acces.ts, recalculats a cada crida): global `altaveu`
 * o municipal `altaveu` de l'espai — VIEW per llegir, EDIT per editar, crear,
 * exportar i proposar. Els comptes `mcpOnly` i `municipiOnly` segueixen les
 * mateixes regles. Res d'un municipi és visible per a qui no n'és membre i una
 * edició no pot barrejar mitjans de dos municipis.
 *
 * Auditoria: cada crida queda a `MCP_TOOL_CALL` (ids i comptadors, mai
 * contingut) i les escriptures, a més, a `ALTAVEU_MCP_*` amb l'espai.
 * Lògica: lib/altaveu/mcp/{operacions,propostes,servidor}.ts.
 */

import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { prisma } from "./prisma";
import { audit } from "./audit-logger";
import { logger } from "./logger";
import { checkRateLimit } from "./rate-limit";
import { checkMcpToolRateLimit, type McpAuthUser } from "./mcp-auth";
import { FONTS, FORMATS, FORMAT_LIST, PLANTILLA_SUBTITOLS_LIST, PLANTILLES_SUBTITOLS, type FormatClip, type PlantillaSubtitolsId } from "./altaveu/base";
import {
  ADHESIUS,
  ANIMACIONS,
  ANIMACIONS_CONTINUES,
  DISPOSICIONS,
  EFECTES,
  INTERPOLACIONS,
  LUTS,
  PLANTILLES_SISTEMA,
  PRESETS_EXPORT,
  PRESET_EXPORT_IDS,
  SONS,
  TRANSICIONS,
  type ParamDef,
  type PresetExportId,
} from "./altaveu/cataleg";
import { llistaBiblioteca } from "./altaveu/cataleg/biblioteca";
import { ANIMACIONS_LLETRA } from "./altaveu/cataleg/grafics";
import { NORMALITZACIO_PLATAFORMES } from "./altaveu/cataleg/audio";
import { tipusCapes } from "./altaveu/capes";
import { MODES_FUSIO } from "./altaveu/edicio";
import { RAMPES_PREDEFINIDES } from "./altaveu/muntatge/rampa";
import { CROSSES_DEFECTE } from "./altaveu/text/crosses";
import { SILENCIS_DEFECTE } from "./altaveu/text/silencis";
import { PLANTILLA_INCLUDE, filtreVisiblesMarcaPlantilla, plantillesSistema } from "./altaveu/db";
import { NOMS_OPERACIONS, guiaOperacions } from "./altaveu/mcp/operacions";
import { zProposta } from "./altaveu/mcp/propostes";
import {
  ErrorAltaveuMcp,
  afegeixRecursMcp,
  aplicaEdicioCompleta,
  cercaMomentsPle,
  cercaParaulaMcp,
  contextMcp,
  creaProjecteMcp,
  editaProjecte,
  estatExportacions,
  exportaProjecteMcp,
  llistaProjectes,
  llistaPropostes,
  llistaRecursos,
  obtenirProjecte,
  proposaVideos,
  suggereixClipsPle,
  transcripcioDePle,
  transcripcioDeRecurs,
  type PeticioMcp,
} from "./altaveu/mcp/servidor";

export interface ContextMcpAltaveu {
  user: McpAuthUser;
  apiKeyId: string;
  /** Origen públic (https://host) per construir enllaços */
  origin: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

const LECTURA = { readOnlyHint: true, openWorldHint: false } as const;
const ESCRIPTURA = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;
const zId = z.string().min(1).max(64);
const zSlug = z.string().regex(/^[a-z0-9-]{1,80}$/).describe("Slug del municipi (de llistar_municipis)");
const zT = z.number().finite().min(0).max(24 * 3600);
const zFormat = z.enum(FORMAT_LIST as [FormatClip, ...FormatClip[]]);
const zOperacions = z
  .array(z.object({ op: z.enum(NOMS_OPERACIONS as [string, ...string[]]) }).passthrough())
  .max(200)
  .describe("Operacions en ordre: { op: \"<tipus>\", ...camps }. Camps de cada tipus: cataleg_altaveu amb seccio «operacions».");

/** Paràmetres d'un efecte, compactes: id(tipus min..max =defecte) */
function params(ps: ParamDef[] | undefined): string {
  return (ps ?? [])
    .map((p) => `${p.id}(${p.tipus}${p.min !== undefined ? ` ${p.min}..${p.max}` : ""}${p.opcions ? ` ${p.opcions.map((o) => o.id).join("|")}` : ""} =${String(p.defecte)}${p.animable ? " anim" : ""})`)
    .join(", ");
}

const SECCIONS = ["efectes", "transicions", "animacions", "grafics", "plantilles", "formats", "presets", "subtitols", "audio", "operacions", "altres"] as const;
type Seccio = (typeof SECCIONS)[number];

async function cataleg(userId: string, seccions: Seccio[]) {
  const vol = (s: Seccio) => !seccions.length || seccions.includes(s);
  const out: Record<string, unknown> = {};
  if (vol("efectes")) {
    out.efectes = Object.values(EFECTES)
      .filter((e) => e.fase !== "3")
      .map((e) => ({ id: e.id, nom: e.nom, cat: e.categoria, a: e.aplicaA.join("|"), params: params(e.params), ...(e.nomesRender ? { nomesRender: true } : {}) }));
    out.efectesBiblioteca = llistaBiblioteca("efecte").map((e) => ({ id: `bib:${e.id}`, nom: e.nom, params: params(e.uniforms) }));
    out.luts = Object.keys(LUTS);
    out.modesFusio = MODES_FUSIO;
  }
  if (vol("transicions")) {
    out.transicions = Object.values(TRANSICIONS)
      .filter((t) => t.fase !== "3")
      .map((t) => ({ id: t.id, nom: t.nom, durada: [t.duradaMin, t.duradaDefecte, t.duradaMax] }));
    out.transicionsBiblioteca = llistaBiblioteca("transicio").map((e) => ({ id: `bib:${e.id}`, nom: e.nom, categoria: e.categoria ?? null, fotosensibilitat: e.fotosensibilitat.risc }));
  }
  if (vol("animacions")) {
    out.animacions = Object.values(ANIMACIONS).map((a) => ({ id: a.id, nom: a.nom }));
    out.animacionsContinues = Object.keys(ANIMACIONS_CONTINUES);
    out.animacionsLletra = ANIMACIONS_LLETRA.map((a) => a.id);
    out.interpolacions = Object.keys(INTERPOLACIONS);
    out.rampesVelocitat = RAMPES_PREDEFINIDES.map((r) => ({ id: r.id, nom: r.nom }));
    out.propietatsAnimables = "x, y, escala, rotacio, opacitat, volum (dB), fx:<instancia>:<param>, mask:<id>:cx|cy|w|h|rotacio, ext:<clau>:<prop>";
  }
  if (vol("grafics")) {
    out.capes = tipusCapes()
      .filter((t) => t.fase !== "3")
      .map((t) => ({ id: t.id, nom: t.nom, funcio: t.funcio, durada: t.duradaDefecte, propsDefecte: t.defecte("9:16") }));
    out.adhesius = ADHESIUS.filter((a) => a.tipus === "emoji").map((a) => a.emoji).join(" ");
    out.fonts = Object.keys(FONTS);
    out.disposicions = Object.values(DISPOSICIONS).map((d) => ({ id: d.id, nom: d.nom, formats: d.formats }));
  }
  if (vol("plantilles")) {
    const ctx = await contextMcp(userId);
    const bd = await prisma.videoPlantilla.findMany({ where: filtreVisiblesMarcaPlantilla(ctx), include: PLANTILLA_INCLUDE, orderBy: { updatedAt: "desc" }, take: 50 });
    const marques = await prisma.videoMarca.findMany({ where: filtreVisiblesMarcaPlantilla(ctx), select: { id: true, nom: true, global: true, espaiMunicipal: { select: { slug: true } } }, take: 50 });
    out.plantilles = [
      ...plantillesSistema().map((p) => ({ id: p.id, nom: p.nom, descripcio: p.descripcio, ranures: p.ranures.map((r) => `${r.id}:${r.tipus}`), sistema: true })),
      ...bd.map((p) => ({ id: p.id, nom: p.nom, descripcio: p.descripcio, municipi: p.espaiMunicipal?.slug ?? null, format: p.formatPrincipal })),
    ];
    out.plantillesSistema = Object.values(PLANTILLES_SISTEMA).map((p) => ({ id: `sistema-${p.id}`, formats: p.formats }));
    out.marques = marques.map((m) => ({ id: m.id, nom: m.nom, global: m.global, municipi: m.espaiMunicipal?.slug ?? null }));
  }
  if (vol("formats")) out.formats = FORMAT_LIST.map((f) => ({ id: f, nom: FORMATS[f].label, mida: `${FORMATS[f].w}x${FORMATS[f].h}`, us: FORMATS[f].us, caracters: FORMATS[f].caracters }));
  if (vol("presets")) out.presets = PRESET_EXPORT_IDS.map((id) => ({ id, nom: PRESETS_EXPORT[id].nom, format: PRESETS_EXPORT[id].format, admesos: PRESETS_EXPORT[id].formatsAdmesos, maxDurada: PRESETS_EXPORT[id].maxDurada }));
  if (vol("subtitols")) out.plantillesSubtitols = PLANTILLA_SUBTITOLS_LIST.map((id) => ({ id, nom: PLANTILLES_SUBTITOLS[id].label }));
  if (vol("audio")) {
    out.plataformesSonoritat = NORMALITZACIO_PLATAFORMES;
    out.sons = SONS.map((s) => ({ clau: s.clau, nom: s.nom, tipus: s.tipus, llicencia: s.llicencia }));
    out.notaSons = "Per fer servir un so: afegir_recurs_altaveu amb origen { tipus: \"BIBLIOTECA\", clau } i després l'operació afegir_musica amb el recursId.";
    out.silencisDefecte = SILENCIS_DEFECTE;
    out.crossesDefecte = CROSSES_DEFECTE;
  }
  if (vol("operacions")) {
    out.operacions = guiaOperacions();
    out.notesOperacions = [
      "Temps: t/inici/durada = segons de la línia de temps; entrada/sortida/trams/cites = segons del recurs (= temps del ple).",
      "pista: «principal» (la magnètica, per defecte per a vídeo i imatge), «nova» o l'id d'una pista.",
      "fotograma_clau.t és relatiu a l'inici del clip.",
      "eliminar_paraules: `indexs` de la llista `paraules` d'obtenir_projecte_altaveu (paraules: true) o `text` literal.",
      "inserir_tram_ple crea (o reutilitza i amplia) el tros del ple i l'insereix amb subtítols.",
      "activar_sequencia canvia la seqüència on s'apliquen les operacions següents.",
    ];
  }
  if (vol("altres")) out.estatsProjecte = ["ESBORRANY", "EN_REVISIO", "CANVIS_DEMANATS", "APROVAT", "ARXIVAT"];
  return out;
}

export function registrarEinesAltaveu(server: McpServer, ctx: ContextMcpAltaveu): void {
  const { user, apiKeyId, origin } = ctx;
  const peticio: PeticioMcp = { user: { id: user.id, email: user.email }, apiKeyId, origin, ipAddress: ctx.ipAddress, userAgent: ctx.userAgent };

  async function auditaCrida(tool: string, escriptura: boolean, details: Record<string, unknown>, outcome: "SUCCESS" | "FAILURE") {
    await audit({
      userId: user.id, userEmail: user.email, action: "MCP_TOOL_CALL", resource: "McpApiKey", resourceId: apiKeyId,
      details: { tool, write: escriptura, ...details }, ipAddress: ctx.ipAddress ?? null, userAgent: ctx.userAgent ?? null, outcome, severity: "INFO",
    }).catch(() => null);
  }

  /** Embolcall comú: rate limit, auditoria i errors llegibles per a la IA. */
  async function executa(tool: string, escriptura: boolean, args: Record<string, unknown>, fn: () => Promise<unknown>): Promise<CallToolResult> {
    if (!checkMcpToolRateLimit(apiKeyId)) return { content: [{ type: "text", text: "Límit de peticions superat. Torna-ho a provar d'aquí una estona." }], isError: true };
    if (escriptura && !checkRateLimit(`mcp-write:${apiKeyId}`, 30, 60_000).allowed) {
      return { content: [{ type: "text", text: "Límit d'escriptures superat (30 per minut). Torna-ho a provar d'aquí una estona." }], isError: true };
    }
    const ids: Record<string, unknown> = {};
    for (const k of ["projecteId", "recursId", "exportId", "slug", "pleId", "sequenciaId"]) if (typeof args[k] === "string") ids[k] = String(args[k]).slice(0, 80);
    if (Array.isArray(args.operacions)) ids.operacions = args.operacions.length;
    if (Array.isArray(args.propostes)) ids.propostes = args.propostes.length;
    try {
      const r = await fn();
      await auditaCrida(tool, escriptura, ids, "SUCCESS");
      return { content: [{ type: "text", text: JSON.stringify(r, null, 2) }] };
    } catch (e) {
      const conegut = e instanceof ErrorAltaveuMcp;
      await auditaCrida(tool, escriptura, { ...ids, error: conegut ? (e as ErrorAltaveuMcp).codi : "INTERNAL" }, "FAILURE");
      if (conegut) {
        const err = e as ErrorAltaveuMcp;
        const extra = Object.keys(err.extra).length ? `\n${JSON.stringify(err.extra)}` : "";
        return { content: [{ type: "text", text: `${err.message} [${err.codi}]${extra}` }], isError: true };
      }
      logger.error({ err: e instanceof Error ? e.message : String(e), tool }, "[mcp-altaveu] error inesperat");
      return { content: [{ type: "text", text: "Error inesperat executant l'eina." }], isError: true };
    }
  }

  // ═══ LECTURA ═══════════════════════════════════════════════════════════════

  server.registerTool(
    "llistar_projectes_altaveu",
    {
      title: "Altaveu: llistar projectes de vídeo",
      description:
        "Projectes d'Altaveu (editor de vídeo) que pots veure: id, títol, estat (ESBORRANY, EN_REVISIO, CANVIS_DEMANATS, APROVAT, ARXIVAT), si és una proposta MCP, municipi, durada, mitjans llestos i darrera exportació. Filtra per municipi (`slug`), àmbit, estat, propostes o text. Fes servir obtenir_projecte_altaveu per veure'n l'edició.",
      inputSchema: {
        slug: zSlug.optional(),
        ambit: z.enum(["meus", "compartits", "organitzacio"]).optional(),
        estat: z.enum(["actius", "arxivats", "en_revisio", "aprovats"]).optional().describe("Per defecte, tots els no arxivats"),
        propostes: z.enum(["pendents", "totes", "cap"]).optional(),
        q: z.string().max(120).optional(),
        limit: z.number().int().min(1).max(100).optional(),
      },
      annotations: LECTURA,
    },
    async (args) => executa("llistar_projectes_altaveu", false, args, async () => llistaProjectes(await contextMcp(user.id), args, origin))
  );

  server.registerTool(
    "obtenir_projecte_altaveu",
    {
      title: "Altaveu: obtenir un projecte (edició llegible)",
      description:
        "Detall d'un projecte: `revisio` (necessària per editar), permisos, mitjans (amb interval descarregat i transcripció), regidors per als rètols, avisos de manipulació (A8) i un RESUM de l'edició de la seqüència indicada: pistes amb clips (inici/fi a la línia de temps i tram del recurs), textos, rètols, capes, efectes, fotogrames clau, transicions, subtítols (amb temps a la línia de temps), àudio, marcadors, marca i text de publicació. `paraules: true` afegeix les paraules numerades dels clips de la pista principal (per a l'operació eliminar_paraules). `json: true` afegeix l'edició JSON completa (per a aplicar_edicio_altaveu).",
      inputSchema: {
        projecteId: zId,
        sequenciaId: z.string().max(64).optional().describe("«principal» (defecte) o l'id d'una seqüència"),
        paraules: z.boolean().optional(),
        json: z.boolean().optional(),
        maxLinies: z.number().int().min(0).max(2000).optional().describe("Línies de subtítol al resum (defecte 60)"),
      },
      annotations: LECTURA,
    },
    async (args) => executa("obtenir_projecte_altaveu", false, args, async () => obtenirProjecte(await contextMcp(user.id), args.projecteId, args, origin))
  );

  server.registerTool(
    "llistar_recursos_altaveu",
    {
      title: "Altaveu: llistar mitjans",
      description:
        "Mitjans (vídeo, àudio, imatge) que pots fer servir: els d'un projecte (`projecteId`) o la teva biblioteca visible, filtrables per municipi, tipus, origen (PLE_MUNICIPAL, PLE_PARLAMENT, DRIVE, PUJADA, YOUTUBE, GRAVACIO, BIBLIOTECA…) i nom. Inclou l'estat de preparació (LLEST, PENDENT…), l'interval descarregat (temps del recurs) i si té transcripció.",
      inputSchema: {
        projecteId: zId.optional(),
        slug: zSlug.optional(),
        q: z.string().max(120).optional(),
        tipus: z.enum(["VIDEO", "AUDIO", "IMATGE"]).optional(),
        origen: z.string().max(20).optional(),
        limit: z.number().int().min(1).max(200).optional(),
      },
      annotations: LECTURA,
    },
    async (args) => executa("llistar_recursos_altaveu", false, args, async () => llistaRecursos(await contextMcp(user.id), args))
  );

  server.registerTool(
    "cataleg_altaveu",
    {
      title: "Altaveu: catàleg (efectes, transicions, gràfics, plantilles, operacions…)",
      description:
        "Catàleg compacte d'Altaveu: efectes (amb paràmetres), transicions (també les de la biblioteca `bib:<id>`), animacions, capes gràfiques (formes, gràfics de dades, targetes…) amb les props per defecte, plantilles (de sistema i de la BD visibles) i marques, formats, presets d'exportació, plantilles de subtítols, àudio (plataformes de sonoritat, sons lliures) i la GUIA DE LES OPERACIONS d'editar_projecte_altaveu. Demana només les seccions que necessitis.",
      inputSchema: { seccions: z.array(z.enum(SECCIONS)).max(SECCIONS.length).optional().describe("Per defecte, totes") },
      annotations: LECTURA,
    },
    async (args) => executa("cataleg_altaveu", false, args, async () => {
      await contextMcp(user.id);
      return cataleg(user.id, args.seccions ?? []);
    })
  );

  server.registerTool(
    "transcripcio_altaveu",
    {
      title: "Altaveu: transcripció d'un mitjà o d'un tros de ple",
      description:
        "Transcripció amb temps (segons del recurs = segons del ple) i qui parla. Dues maneres: (a) `recursId` (i `projecteId` si el mitjà només és visible a través del projecte), opcionalment amb `inici`/`fi`; (b) `slug` + `pleId` + `inici`/`fi` per llegir directament un rang d'un ple municipal (màxim 1 h per crida; cal accés als plens i a Altaveu del municipi). Els temps són els que cal fer servir a entrada/sortida, trams del ple i cites.",
      inputSchema: {
        recursId: zId.optional(),
        projecteId: zId.optional(),
        slug: zSlug.optional(),
        pleId: zId.optional(),
        inici: zT.optional(),
        fi: zT.optional(),
      },
      annotations: LECTURA,
    },
    async (args) =>
      executa("transcripcio_altaveu", false, args, async () => {
        const c = await contextMcp(user.id);
        if (args.recursId) return transcripcioDeRecurs(c, { recursId: args.recursId, projecteId: args.projecteId, inici: args.inici, fi: args.fi });
        if (args.slug && args.pleId) return transcripcioDePle(c, user, { slug: args.slug, pleId: args.pleId, inici: args.inici, fi: args.fi });
        throw new ErrorAltaveuMcp("Cal `recursId` o bé `slug` i `pleId`", "VALIDATION");
      })
  );

  server.registerTool(
    "cercar_paraula_altaveu",
    {
      title: "Altaveu: cercar moments per paraula dita",
      description:
        "Cerca literal (sense accents ni majúscules) de paraules o frases dites a les transcripcions dels mitjans que pots veure (A6). Amb `projecteId`, només als mitjans del mateix àmbit municipal que el projecte (per poder-los inserir). Retorna el mitjà, l'interval (temps del recurs), el context i qui parla.",
      inputSchema: { q: z.string().min(2).max(200), projecteId: zId.optional(), limit: z.number().int().min(1).max(200).optional() },
      annotations: LECTURA,
    },
    async (args) => executa("cercar_paraula_altaveu", false, args, async () => cercaParaulaMcp(await contextMcp(user.id), args))
  );

  server.registerTool(
    "cercar_moments_plens_altaveu",
    {
      title: "Altaveu: cercar moments als plens (semàntica)",
      description:
        "Cerca semàntica i literal a les transcripcions i anàlisis dels plens d'un municipi per trobar moments per a vídeos: retorna el ple, el segon (inici/fi), qui parla i el fragment. Cal accés a Altaveu i als plens del municipi.",
      inputSchema: { slug: zSlug, query: z.string().min(2).max(300), pleId: zId.optional(), limit: z.number().int().min(1).max(50).optional() },
      annotations: LECTURA,
    },
    async (args) => executa("cercar_moments_plens_altaveu", false, args, async () => cercaMomentsPle(await contextMcp(user.id), user, args))
  );

  server.registerTool(
    "suggerir_clips_ple",
    {
      title: "Altaveu: suggerir clips d'un ple",
      description:
        "Llegeix l'anàlisi IA acceptada d'un ple (moments clau, confrontacions, votacions, preguntes sense resposta, contradiccions, compromisos…) i la transcripció, i retorna candidats de clips amb temps ajustats a frases senceres (inici/fi en segons del ple), qui parla, la cita i per què. NO crea res: per fer-ne vídeos, proposar_video_altaveu.",
      inputSchema: {
        slug: zSlug,
        pleId: zId,
        duradaMin: z.number().min(3).max(300).optional().describe("Segons (defecte 15)"),
        duradaMax: z.number().min(5).max(600).optional().describe("Segons (defecte 75)"),
        max: z.number().int().min(1).max(40).optional(),
      },
      annotations: LECTURA,
    },
    async (args) => executa("suggerir_clips_ple", false, args, async () => suggereixClipsPle(await contextMcp(user.id), user, args))
  );

  server.registerTool(
    "estat_exportacions_altaveu",
    {
      title: "Altaveu: estat de les exportacions i enllaç de descàrrega",
      description: "Exportacions d'un projecte (o una de sola amb `exportId`): estat, progrés, posició a la cua, si ha quedat desactualitzada i l'enllaç de descàrrega quan és COMPLETAT (s'obre amb la sessió de Clio de l'usuari).",
      inputSchema: { projecteId: zId.optional(), exportId: zId.optional() },
      annotations: LECTURA,
    },
    async (args) => executa("estat_exportacions_altaveu", false, args, async () => estatExportacions(await contextMcp(user.id), args, origin))
  );

  server.registerTool(
    "llistar_propostes_altaveu",
    {
      title: "Altaveu: llistar propostes de vídeo",
      description: "Propostes de vídeo fetes via MCP (pendents per defecte): títol, justificació, públic, xarxes, text de publicació suggerit, estat (PENDENT, ACCEPTADA, DESCARTADA) i enllaç per revisar-les a Altaveu.",
      inputSchema: { slug: zSlug.optional(), estat: z.enum(["PENDENT", "ACCEPTADA", "DESCARTADA", "totes"]).optional(), limit: z.number().int().min(1).max(100).optional() },
      annotations: LECTURA,
    },
    async (args) => executa("llistar_propostes_altaveu", false, args, async () => llistaPropostes(await contextMcp(user.id), { ...args, estat: args.estat ?? "PENDENT" }, origin))
  );

  // ═══ EDICIÓ ════════════════════════════════════════════════════════════════

  server.registerTool(
    "editar_projecte_altaveu",
    {
      title: "Altaveu: editar un projecte amb operacions",
      description:
        "Aplica una llista d'OPERACIONS en ordre i desa amb concurrència optimista (`revisio` d'obtenir_projecte_altaveu; si algú ha desat abans, error CONFLICT). Si una operació és invàlida no es desa res. Operacions: clips (inserir_clip, inserir_tram_ple, moure_clip, retallar_clip, dividir_clip, eliminar_clips, duplicar_clips, velocitat_clip, rampa_velocitat, revers_clip, congelar_fotograma, slip/roll, reordenar_principal, propietats_clip, enquadrament, transform_format, disposicio, separar_audio, enllaçar…), transicions, efectes i fotogrames clau, textos/rètols/text ric/capes gràfiques/adhesius/color, subtítols (subtitols, regenerar_subtitols, editar/afegir/eliminar línies, importar_subtitols SRT/VTT), edició per text (eliminar_paraules, treure_trams, treure_silencis, treure_crosses, muntar_cites, transparencia), àudio (pista_audio, ducking, ajust_ducking, sonoritat, afegir_musica, efecte_audio), color (color_clip, capa_ajust, fusio), projecte (formats, marca, publicacio, propietats_edicio, marcadors, pistes) i seqüències (activar/crear/renomenar/duplicar/eliminar, niar_clips, desniar). Camps de cada operació: cataleg_altaveu seccio «operacions». `simula: true` ho prova sense desar. Respon amb els ids creats, avisos, avisos de manipulació (talls enmig de frase, ordre alterat, velocitat) i el resum de l'edició nova.",
      inputSchema: {
        projecteId: zId,
        revisio: z.number().int().min(0),
        operacions: zOperacions,
        sequenciaId: z.string().max(64).optional().describe("Seqüència inicial (defecte «principal»)"),
        simula: z.boolean().optional(),
        titol: z.string().trim().min(1).max(200).optional(),
        descripcio: z.string().trim().max(2000).nullable().optional(),
      },
      annotations: ESCRIPTURA,
    },
    async (args) => executa("editar_projecte_altaveu", !args.simula, args, () => editaProjecte(peticio, args))
  );

  server.registerTool(
    "aplicar_edicio_altaveu",
    {
      title: "Altaveu: desar l'edició JSON completa",
      description:
        "Via de baix nivell: substitueix l'edició sencera (format `Edicio` v3, el que retorna obtenir_projecte_altaveu amb json: true) després de validar-la (esquema, mitjans accessibles, interval descarregat i no barrejar municipis). Concurrència optimista amb `revisio`. Preferible editar_projecte_altaveu per a canvis concrets.",
      inputSchema: {
        projecteId: zId,
        revisio: z.number().int().min(0),
        edicio: z.record(z.string(), z.unknown()),
        titol: z.string().trim().min(1).max(200).optional(),
        descripcio: z.string().trim().max(2000).nullable().optional(),
      },
      annotations: { ...ESCRIPTURA, destructiveHint: true },
    },
    async (args) => executa("aplicar_edicio_altaveu", true, args, () => aplicaEdicioCompleta(peticio, args))
  );

  server.registerTool(
    "crear_projecte_altaveu",
    {
      title: "Altaveu: crear un projecte",
      description:
        "Crea un projecte (ESBORRANY): buit, des d'una plantilla (`plantillaId`, de cataleg_altaveu), amb mitjans (`recursos`) o amb trams d'un ple (`slug` + `ple`: subtítols i rètols automàtics, ganxo opcional). `operacions` (com a editar_projecte_altaveu) s'apliquen abans de desar. Per a vídeos que una persona ha de revisar abans, fes servir proposar_video_altaveu.",
      inputSchema: {
        titol: z.string().trim().max(200).optional(),
        descripcio: z.string().trim().max(2000).optional(),
        slug: zSlug.optional().describe("Municipi del projecte (obligatori amb `ple`)"),
        format: zFormat.optional(),
        visibilitat: z.enum(["PRIVAT", "ESPAI", "ORGANITZACIO"]).optional(),
        plantillaId: zId.optional(),
        recursos: z.array(zId).min(1).max(50).optional(),
        ple: z
          .object({
            pleId: zId,
            trams: z.array(z.object({ inici: zT, fi: zT })).min(1).max(12),
            ganxo: z.string().trim().max(200).optional(),
            plantillaSubtitols: z.enum(PLANTILLA_SUBTITOLS_LIST as [PlantillaSubtitolsId, ...PlantillaSubtitolsId[]]).optional(),
            subtitols: z.boolean().optional(),
            retols: z.boolean().optional(),
          })
          .optional(),
        operacions: zOperacions.optional(),
      },
      annotations: ESCRIPTURA,
    },
    async (args) => executa("crear_projecte_altaveu", true, args, () => creaProjecteMcp(peticio, args))
  );

  server.registerTool(
    "afegir_recurs_altaveu",
    {
      title: "Altaveu: afegir un mitjà",
      description:
        "Crea (o reutilitza) un mitjà i, amb `projecteId`, l'afegeix al projecte: tros d'un ple municipal (PLE_MUNICIPAL: slug, pleId, inici, fi), d'una sessió del Parlament (PLE_PARLAMENT: slug de l'espai, videoId, inici, fi), un fitxer del Drive (DRIVE: nodeId; permís d'exportar del Drive), YouTube (YOUTUBE: url; permís específic) o un so lliure (BIBLIOTECA: clau). El mitjà es prepara en segon pla; ja es pot inserir a l'edició (inserir_clip, afegir_musica).",
      inputSchema: {
        origen: z.discriminatedUnion("tipus", [
          z.object({ tipus: z.literal("PLE_MUNICIPAL"), slug: zSlug, pleId: zId, inici: zT, fi: zT }),
          z.object({ tipus: z.literal("PLE_PARLAMENT"), slug: z.string().min(1).max(80), videoId: zId, inici: zT, fi: zT }),
          z.object({ tipus: z.literal("DRIVE"), nodeId: zId }),
          z.object({ tipus: z.literal("YOUTUBE"), url: z.string().url().max(500), inici: zT.optional(), fi: zT.optional() }),
          z.object({ tipus: z.literal("BIBLIOTECA"), clau: z.string().min(1).max(80) }),
        ]),
        projecteId: zId.optional(),
        slug: zSlug.optional().describe("Municipi del mitjà quan l'origen no el fixa (Drive, YouTube)"),
        nom: z.string().trim().max(200).optional(),
      },
      annotations: { ...ESCRIPTURA, openWorldHint: true },
    },
    async (args) => executa("afegir_recurs_altaveu", true, args, () => afegeixRecursMcp(peticio, args))
  );

  server.registerTool(
    "exportar_projecte_altaveu",
    {
      title: "Altaveu: exportar un projecte",
      description:
        "Encua el render de l'edició desada (`revisio`) en els formats i presets indicats (cataleg_altaveu seccio «presets»). Respecta el flux d'aprovació: si el municipi exigeix aprovació i el projecte no és APROVAT a la revisió actual, o si és una proposta MCP pendent, NO exporta (error APROVACIO_REQUERIDA o PROPOSTA_PENDENT). Si algun mitjà encara es prepara, queda en espera i començarà sol. Consulta l'estat i l'enllaç amb estat_exportacions_altaveu.",
      inputSchema: {
        projecteId: zId,
        revisio: z.number().int().min(0),
        sortides: z.array(z.object({ format: zFormat, preset: z.enum(PRESET_EXPORT_IDS as unknown as [PresetExportId, ...PresetExportId[]]) })).min(1).max(8),
        sequenciaId: z.string().max(64).nullable().optional(),
      },
      annotations: ESCRIPTURA,
    },
    async (args) => executa("exportar_projecte_altaveu", true, args, () => exportaProjecteMcp(peticio, args))
  );

  // ═══ PROPOSTES ═════════════════════════════════════════════════════════════

  server.registerTool(
    "proposar_video_altaveu",
    {
      title: "Altaveu: proposar vídeos",
      description:
        "Proposa un o més vídeos (màxim 5 per crida) a partir de trams de plens d'un municipi (p. ex. els candidats de suggerir_clips_ple): cada proposta crea un projecte ja muntat (trams en ordre, subtítols, rètols de qui parla, ganxo, títols, text de publicació i operacions addicionals) en estat de PROPOSTA pendent, visible per a l'equip del municipi a Altaveu amb la insígnia «Proposta (MCP)». Una persona l'accepta (passa a esborrany editable) o la descarta; mentre és pendent no es pot exportar. Inclou sempre la justificació, el públic i les xarxes objectiu.",
      inputSchema: { slug: zSlug, propostes: z.array(zProposta).min(1).max(5) },
      annotations: ESCRIPTURA,
    },
    async (args) => executa("proposar_video_altaveu", true, args, () => proposaVideos(peticio, args))
  );
}
