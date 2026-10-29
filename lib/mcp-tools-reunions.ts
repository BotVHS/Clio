/**
 * Eines MCP de les REUNIONS del grup municipal.
 *
 * Cada eina rep `slug` (de llistar_municipis) i, a cada crida, es comprova que
 * l'usuari és membre de l'espai amb el permís `reunions` i, si hi ha reunioId,
 * el nivell sobre aquella reunió (les restringides responen NOT_FOUND). Les
 * crides s'auditen (MCP_TOOL_CALL) només amb ids i comptadors.
 *
 * Aïllament: res del que s'envia aquí (compromisos, contradiccions) s'escriu a
 * cap altre mòdul de Clio. Via MCP no s'elimina cap reunió.
 */

import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { prisma } from "./prisma";
import { audit } from "./audit-logger";
import { logger } from "./logger";
import type { McpAuthUser } from "./mcp-auth";
import { DESC_PUJADA_PARTS, fitxerEinaMcp } from "./mcp-pujades";
import { McpToolError } from "./mcp-tools";
import { META_CODI } from "./mcp-registre";
import { canEnterMunicipi, canMunicipi, type MunicipiAccess } from "./municipi-access";
import { getMunicipiAccess } from "./mcp-acces";
import { auditDenegacioMcp } from "./mcp-municipis";
import { accesCorpus } from "./municipi-preparacio-corpus";
import { municipiLevelAtLeast, type PermLevel } from "./municipi-permissions";
import { nivellReunio } from "./municipi-reunions-access";
import {
  ReunioError,
  actualitzarReunio,
  afegirParticipant,
  afegirRecursFitxer,
  afegirRecursText,
  afegirRecursosRef,
  crearReunio,
  desarGrups,
  detallReunio,
  llistarReunions,
} from "./municipi-reunions-server";
import { accesDossierDe, construirDossierReunio, dossierReunioPerModel, idsDossierReunio, type DossierReunio } from "./municipi-reunions-dossier";
import { desarInformeReunio, llegirInforme } from "./municipi-reunions-generacio";
import {
  esquemaConclusionsReunioJSON,
  esquemaPreviaJSON,
  GUIA_CONCLUSIONS_REUNIO_MCP,
  GUIA_PREVIA_MCP,
  normalitzarConclusionsReunio,
  normalitzarPrevia,
} from "./municipi-reunions-ia";
import {
  calcularEstadistiques,
  CONVOCANTS,
  ESTAT_GRAVACIO_LABEL,
  ESTATS_REUNIO,
  FORMATS_REUNIO,
  IDIOMES_REUNIO,
  nouIdTema,
  PRIORITATS_TEMA,
  ROLS_EXTERN,
  TIPUS_PARTICIPANT,
  TIPUS_REUNIO,
  tornsReunio,
  VISIBILITATS,
  type FitxaReunioInput,
} from "./municipi-reunions";
import type { PleTranscripcio } from "./municipi-plens";
import os from "os";
import path from "path";
import fs from "fs/promises";
import crypto from "crypto";
import { adjuntarFitxerAudio, iniciarTranscripcio } from "./municipi-reunions-pipeline";
import { corregirTranscripcio } from "./municipi-reunions-transcripcio";
import { correccioSchema } from "./municipi-plens-ia";

export interface ContextMcpReunions {
  user: McpAuthUser;
  apiKeyId: string;
  origin: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

const LECTURA = { readOnlyHint: true, openWorldHint: false } as const;
const ESCRIPTURA = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;
const DESTRUCTIVA = { readOnlyHint: false, destructiveHint: true, openWorldHint: false } as const;
const zSlug = z.string().min(1).describe("Slug del municipi (de llistar_municipis)");
const zReunioId = z.string().min(1).max(64).describe("Id de la reunió (de llistar_reunions)");
const MAX_DOSSIER_REUNIO = 400_000;

class EinaError extends Error {
  constructor(message: string, public code: string) {
    super(message);
  }
}

interface Sortida {
  dades: unknown;
  audit?: Record<string, unknown>;
}

const zTema = z.object({
  id: z.string().max(40).optional().describe("Id existent (per editar-lo); omet-lo per a un tema nou"),
  titol: z.string().trim().min(1).max(400),
  descripcio: z.string().max(4000).optional(),
  prioritat: z.enum(PRIORITATS_TEMA).optional(),
  objectiu: z.string().max(1000).optional(),
  preguntes: z.array(z.string().max(800)).max(20).optional(),
});
const zParticipant = z.object({
  tipus: z.enum(TIPUS_PARTICIPANT).describe("REGIDOR (del consistori, amb regidorId), EXTERN (nom, càrrec, entitat) o EQUIP (el nostre equip)"),
  regidorId: z.string().max(64).optional().describe("REGIDOR: id del regidor (de obtenir_municipi)"),
  nom: z.string().trim().max(200).optional(),
  carrec: z.string().trim().max(200).optional(),
  entitat: z.string().trim().max(200).optional(),
  rolExtern: z.enum(ROLS_EXTERN).optional(),
});
const zFitxa = {
  titol: z.string().trim().min(1).max(300).optional(),
  data: z.string().datetime({ offset: true }).optional().describe("Data i hora ISO (2027-01-20T10:00:00+01:00)"),
  tipus: z.enum(TIPUS_REUNIO).optional(),
  estat: z.enum(ESTATS_REUNIO).optional(),
  format: z.enum(FORMATS_REUNIO).optional(),
  lloc: z.string().trim().max(300).optional(),
  convocant: z.enum(CONVOCANTS).optional(),
  objectiu: z.string().max(4000).optional().describe("Per què hi anem"),
  context: z.string().max(20_000).optional().describe("De què anirà la reunió"),
  resultatDesitjat: z.string().max(4000).optional(),
  liniesVermelles: z.string().max(4000).optional(),
  instruccionsIA: z.string().max(20_000).optional(),
  notesResultat: z.string().max(50_000).optional().describe("Impressions de l'equip després de la reunió"),
  idioma: z.enum(IDIOMES_REUNIO).optional(),
  temes: z.array(zTema).max(40).optional().describe("Punts a tractar (substitueixen la llista actual)"),
  pleId: z.string().max(64).optional(),
  preparacioId: z.string().max(64).optional(),
  puntOrdreDia: z.string().max(300).optional(),
};

function fitxaDe(a: Record<string, unknown>): Partial<FitxaReunioInput> {
  const d: Record<string, unknown> = {};
  for (const k of ["titol", "tipus", "estat", "format", "lloc", "convocant", "objectiu", "context", "resultatDesitjat", "liniesVermelles", "instruccionsIA", "notesResultat", "idioma", "pleId", "preparacioId", "puntOrdreDia"]) {
    if (a[k] !== undefined) d[k] = a[k];
  }
  if (a.data !== undefined) d.dataInici = a.data;
  if (Array.isArray(a.temes)) {
    d.temes = (a.temes as Array<z.infer<typeof zTema>>).map((t) => ({
      id: t.id || nouIdTema(), titol: t.titol, descripcio: t.descripcio ?? null, prioritat: t.prioritat ?? "MITJANA", objectiu: t.objectiu ?? null, preguntes: t.preguntes ?? [],
    }));
  }
  return d as Partial<FitxaReunioInput>;
}

export function registrarEinesReunions(server: McpServer, ctx: ContextMcpReunions): void {
  const { user, apiKeyId, origin } = ctx;

  async function usuari() {
    const u = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true, municipiOnly: true } });
    return { id: user.id, role: u?.role ?? user.role, municipiOnly: u?.municipiOnly ?? false };
  }

  async function accesEspai(slug: string, nivell: PermLevel): Promise<MunicipiAccess> {
    const a = await getMunicipiAccess(await usuari(), slug);
    const checks = `reunions:${nivell}`;
    if (!a || !canEnterMunicipi(a) || !a.membre) {
      await auditDenegacioMcp(user, slug, a, checks, a ? "NOT_MEMBER" : "NOT_FOUND");
      throw new EinaError("Municipi no trobat o sense accés", "NOT_FOUND");
    }
    if (!canMunicipi(a, "reunions", nivell)) {
      await auditDenegacioMcp(user, slug, a, checks, "PERMISSION");
      throw new EinaError(nivell === "EDIT" ? "No tens permís d'edició de les reunions d'aquest municipi" : "No tens accés a les reunions d'aquest municipi", "FORBIDDEN");
    }
    return a;
  }

  async function accesReunio(a: MunicipiAccess, reunioId: string, nivell: PermLevel) {
    const r = await prisma.municipiReunio.findFirst({ where: { id: reunioId, espaiId: a.espai.id }, select: { id: true, visibilitat: true, autorId: true } });
    if (!r || !municipiLevelAtLeast(await nivellReunio(a, user.id, r), nivell)) {
      if (r) await auditDenegacioMcp(user, a.espai.slug, a, `reunio:${nivell}`, "REUNIO_RESTRINGIDA");
      throw new EinaError("Reunió no trobada", "NOT_FOUND");
    }
    return r;
  }

  async function auditaCrida(tool: string, escriptura: boolean, details: Record<string, unknown>, outcome: "SUCCESS" | "FAILURE") {
    await audit({
      userId: user.id, userEmail: user.email, action: "MCP_TOOL_CALL", resource: "McpApiKey", resourceId: apiKeyId,
      details: { tool, write: escriptura, ...details }, ipAddress: ctx.ipAddress ?? null, userAgent: ctx.userAgent ?? null, outcome, severity: "INFO",
    }).catch(() => null);
  }

  /** Embolcall comú: accés a l'espai i, si cal, a la reunió; auditoria i errors llegibles. */
  async function executa(
    tool: string,
    nivell: PermLevel,
    args: { slug: string; reunioId?: string } & Record<string, unknown>,
    fn: (a: MunicipiAccess) => Promise<Sortida>
  ): Promise<CallToolResult> {
    const escriptura = nivell === "EDIT";
    const ids: Record<string, unknown> = { slug: args.slug.slice(0, 60), ...(args.reunioId ? { reunioId: String(args.reunioId).slice(0, 64) } : {}) };
    try {
      const a = await accesEspai(args.slug, nivell);
      ids.espaiId = a.espai.id;
      if (args.reunioId) await accesReunio(a, args.reunioId, nivell);
      const r = await fn(a);
      await auditaCrida(tool, escriptura, { ...ids, ...(r.audit ?? {}) }, "SUCCESS");
      return { content: [{ type: "text", text: JSON.stringify(r.dades, null, 2) }] };
    } catch (e) {
      const coneguda = e instanceof EinaError || e instanceof ReunioError || e instanceof McpToolError;
      await auditaCrida(tool, escriptura, { ...ids, error: e instanceof EinaError ? e.code : coneguda ? "VALIDATION" : "INTERNAL" }, "FAILURE");
      if (coneguda) {
        const codi = e instanceof EinaError || e instanceof McpToolError ? e.code : e instanceof ReunioError && e.status === 404 ? "NOT_FOUND" : "BAD_INPUT";
        return { content: [{ type: "text", text: (e as Error).message }], isError: true, _meta: { [META_CODI]: codi } };
      }
      logger.error({ err: e instanceof Error ? e.message : String(e), tool }, "[mcp-reunions] error inesperat");
      return { content: [{ type: "text", text: "Error inesperat executant l'eina." }], isError: true, _meta: { [META_CODI]: "INTERNAL" } };
    }
  }

  const urlReunio = (slug: string, id: string, vista?: string) => `${origin}/municipi/${slug}/reunions/${id}${vista ? `?vista=${vista}` : ""}`;

  async function dossierDe(a: MunicipiAccess, reunioId: string, tipus: "PREVIA" | "CONCLUSIONS"): Promise<DossierReunio> {
    const corpus = await accesCorpus(await usuari());
    const d = await construirDossierReunio(a.espai.id, reunioId, tipus, accesDossierDe(a, user.id, corpus));
    if (!d) throw new EinaError("Reunió no trobada", "NOT_FOUND");
    return d;
  }

  /** Ids citables d'un enviament: el dossier + entitats existents de l'espai visibles per a l'usuari. */
  async function idsEnviament(a: MunicipiAccess, d: DossierReunio, contingut: unknown): Promise<Set<string>> {
    const ids = idsDossierReunio(d);
    const candidats = new Set<string>();
    const recorre = (v: unknown) => {
      if (Array.isArray(v)) v.forEach(recorre);
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) {
        if (/^(id|pleId|reunioId|compromisId|recursId)$/.test(k) && typeof x === "string" && !ids.has(x)) candidats.add(x);
        else recorre(x);
      }
    };
    recorre(contingut);
    const llista = [...candidats].slice(0, 500);
    if (!llista.length) return ids;
    const espaiId = a.espai.id;
    const pot = (k: string) => canMunicipi(a, k, "VIEW");
    const [plens, decrets, acords, compromisos, reunions] = await Promise.all([
      pot("plens") ? prisma.municipiPle.findMany({ where: { espaiId, id: { in: llista } }, select: { id: true } }) : [],
      pot("decrets") ? prisma.municipiDecret.findMany({ where: { espaiId, id: { in: llista } }, select: { id: true } }) : [],
      pot("juntes") ? prisma.municipiJuntaAcord.findMany({ where: { espaiId, id: { in: llista } }, select: { id: true } }) : [],
      pot("plens") ? prisma.municipiCompromis.findMany({ where: { espaiId, id: { in: llista } }, select: { id: true } }) : [],
      prisma.municipiReunio.findMany({ where: { espaiId, id: { in: llista } }, select: { id: true, visibilitat: true, autorId: true } }),
    ]);
    for (const x of [...plens, ...decrets, ...acords, ...compromisos]) ids.add(x.id);
    for (const r of reunions) if (municipiLevelAtLeast(await nivellReunio(a, user.id, r), "VIEW")) ids.add(r.id);
    return ids;
  }

  // ═══ LECTURA ═══════════════════════════════════════════════════════════════

  server.registerTool(
    "llistar_reunions",
    {
      title: "Reunions: llistar",
      description:
        "Reunions del grup municipal (amb el govern, tècnics, entitats...) que l'usuari pot veure: fitxa breu, participants, estat de la transcripció i si tenen anàlisi prèvia i conclusions. Flux: crear_reunio → afegir_recursos_reunio → obtenir_dossier_reunio(PREVIA) → enviar_analisi_previa; després de la reunió: adjuntar_audio_reunio → transcriure_reunio → assignar_parlants_reunio → obtenir_dossier_reunio(CONCLUSIONS) → enviar_conclusions_reunio.",
      inputSchema: {
        slug: zSlug,
        q: z.string().max(200).optional().describe("Text a cercar al títol, objectiu o participants"),
        estat: z.enum(ESTATS_REUNIO).optional(),
        regidorId: z.string().max(64).optional().describe("Només les reunions amb aquest regidor"),
        desde: z.string().max(40).optional().describe("Data mínima (YYYY-MM-DD)"),
        fins: z.string().max(40).optional().describe("Data màxima (YYYY-MM-DD)"),
        limit: z.number().int().min(1).max(200).optional(),
      },
      annotations: LECTURA,
    },
    async (args) =>
      executa("llistar_reunions", "VIEW", args, async (a) => {
        const d = (s?: string) => (s && !isNaN(Date.parse(s)) ? new Date(s) : null);
        const items = await llistarReunions(a, user.id, { q: args.q, estat: args.estat, regidorId: args.regidorId, desde: d(args.desde), fins: d(args.fins), limit: args.limit ?? 50 });
        return {
          dades: {
            reunions: items.map((r) => ({
              id: r.id, titol: r.titol, tipus: r.tipus, estat: r.estat, data: r.dataInici, visibilitat: r.visibilitat,
              participants: r.participants.map((p) => ({ nom: p.nom, bandol: p.bandol, regidorId: p.regidorId })),
              transcripcio: r.gravacio ? ESTAT_GRAVACIO_LABEL[r.gravacio.estat] : "Sense àudio",
              teAnalisiPrevia: !!r.analisi.at, teConclusions: !!r.conclusions.at, url: urlReunio(a.espai.slug, r.id),
            })),
            potCrear: canMunicipi(a, "reunions", "EDIT"),
          },
          audit: { resultats: items.length },
        };
      })
  );

  server.registerTool(
    "obtenir_reunio",
    {
      title: "Reunions: obtenir una reunió",
      description: "Fitxa completa d'una reunió: temes, participants (amb participantId), blocs de parlants, recursos (metadades), estat de la gravació i de la transcripció, i versions de l'anàlisi prèvia i de les conclusions.",
      inputSchema: { slug: zSlug, reunioId: zReunioId },
      annotations: LECTURA,
    },
    async (args) =>
      executa("obtenir_reunio", "VIEW", args, async (a) => {
        const d = await detallReunio(a, user.id, args.reunioId);
        if (!d) throw new EinaError("Reunió no trobada", "NOT_FOUND");
        const { enllac: _e, potEliminar: _pe, potGestionarAcces: _pg, autorId: _a, ...resta } = d;
        void [_e, _pe, _pg, _a];
        return { dades: { ...resta, url: urlReunio(a.espai.slug, d.id) } };
      })
  );

  server.registerTool(
    "obtenir_dossier_reunio",
    {
      title: "Reunions: dossier per a l'anàlisi prèvia o les conclusions",
      description:
        "Dossier per redactar l'ANÀLISI PRÈVIA (tipus PREVIA) o les CONCLUSIONS (tipus CONCLUSIONS) d'una reunió: fitxa, temes, participants, recursos (text), què han dit abans els interlocutors als plens, compromisos, context municipal i, a les conclusions, la transcripció amb parlants, les estadístiques de temps de paraula (calculades per Clio), l'acta, les notes i l'anàlisi prèvia. Amb `recursId` retorna el text complet d'un recurs. Amb `ambEsquema: true`, l'esquema JSON a seguir.",
      inputSchema: {
        slug: zSlug,
        reunioId: zReunioId,
        tipus: z.enum(["PREVIA", "CONCLUSIONS"]),
        recursId: z.string().max(64).optional(),
        ambEsquema: z.boolean().optional(),
      },
      annotations: LECTURA,
    },
    async (args) =>
      executa("obtenir_dossier_reunio", "VIEW", args, async (a) => {
        if (args.recursId) {
          const r = await prisma.municipiReunioRecurs.findFirst({ where: { id: args.recursId, reunioId: args.reunioId }, select: { id: true, tipus: true, nom: true, text: true } });
          if (!r) throw new EinaError("Recurs no trobat", "NOT_FOUND");
          return { dades: { recurs: r }, audit: { recursId: r.id } };
        }
        const d = await dossierDe(a, args.reunioId, args.tipus);
        const vigent = await llegirInforme(args.reunioId, args.tipus);
        const guia = args.tipus === "PREVIA" ? GUIA_PREVIA_MCP : GUIA_CONCLUSIONS_REUNIO_MCP;
        const text = dossierReunioPerModel(d, MAX_DOSSIER_REUNIO);
        return {
          dades: {
            dossier: JSON.parse(text.endsWith("}") ? text : JSON.stringify({ retallat: true, text })),
            informeVigent: vigent ? { id: vigent.id, createdAt: vigent.createdAt, origen: vigent.origen } : null,
            potsEnviar: canMunicipi(a, "reunions", "EDIT"),
            guia: { ...guia, ...(args.ambEsquema ? { esquema: args.tipus === "PREVIA" ? esquemaPreviaJSON() : esquemaConclusionsReunioJSON() } : {}) },
          },
          audit: { tipus: args.tipus, recursos: d.recursos.length, restringides: d.fonts.restringides.join(",") },
        };
      })
  );

  server.registerTool(
    "obtenir_transcripcio_reunio",
    {
      title: "Reunions: transcripció",
      description:
        "Transcripció d'una reunió amb els parlants identificats: per torns `[inici, fi, participantId, nom, bloc, text]` o, amb `perSegments: true`, per segments numerats (per fer correccions). Inclou les estadístiques de temps de paraula i la `versio` (cal per a assignar_parlants_reunio i corregir_transcripcio_reunio). `desde`/`fins` en segons.",
      inputSchema: {
        slug: zSlug,
        reunioId: zReunioId,
        perSegments: z.boolean().optional(),
        desde: z.number().min(0).optional(),
        fins: z.number().min(0).optional(),
        participantId: z.string().max(64).optional(),
      },
      annotations: LECTURA,
    },
    async (args) =>
      executa("obtenir_transcripcio_reunio", "VIEW", args, async () => {
        const [g, ps, grups] = await Promise.all([
          prisma.municipiReunioGravacio.findUnique({ where: { reunioId: args.reunioId }, select: { estat: true, versio: true, transcripcio: true, parlantsParticipants: true, segmentsParticipants: true } }),
          prisma.municipiReunioParticipant.findMany({ where: { reunioId: args.reunioId }, select: { id: true, nom: true, bandol: true, grupParlantsId: true } }),
          prisma.municipiReunioGrupParlants.findMany({ where: { reunioId: args.reunioId }, select: { id: true, nom: true } }),
        ]);
        const t = g?.transcripcio as PleTranscripcio | null;
        if (!g || g.estat !== "COMPLETAT" || !t?.segments?.length) {
          return { dades: { estat: g ? ESTAT_GRAVACIO_LABEL[g.estat as keyof typeof ESTAT_GRAVACIO_LABEL] ?? g.estat : "Sense àudio", transcripcio: null } };
        }
        const dins = (s: number, e: number) => (args.desde == null || e >= args.desde) && (args.fins == null || s <= args.fins);
        const nom = new Map(ps.map((p) => [p.id, p]));
        const bloc = new Map(grups.map((x) => [x.id, x.nom]));
        const estadistiques = calcularEstadistiques(t, g.parlantsParticipants, g.segmentsParticipants, ps);
        if (args.perSegments) {
          const pp = (g.parlantsParticipants ?? {}) as Record<string, string>;
          const sp = (g.segmentsParticipants ?? {}) as Record<string, string>;
          const segments = t.segments
            .map((s, i) => ({ i, s }))
            .filter(({ s }) => dins(s.start, s.end))
            .map(({ i, s }) => {
              const pid = sp[String(i)] !== undefined ? sp[String(i)] || null : (s.speaker ? pp[s.speaker] : null) ?? null;
              return { segment: i, inici: Math.round(s.start * 10) / 10, fi: Math.round(s.end * 10) / 10, veu: s.speaker ?? null, participantId: pid, text: s.text };
            })
            .filter((x) => !args.participantId || x.participantId === args.participantId)
            .slice(0, 3000);
          return { dades: { versio: g.versio, segments, estadistiques }, audit: { segments: segments.length } };
        }
        const torns = tornsReunio(t, g.parlantsParticipants, g.segmentsParticipants)
          .filter((tr) => dins(tr.start, tr.end) && (!args.participantId || tr.participantId === args.participantId))
          .map((tr) => {
            const p = tr.participantId ? nom.get(tr.participantId) : null;
            return [Math.round(tr.start), Math.round(tr.end), tr.participantId, p?.nom ?? `[veu ${tr.speaker ?? "?"}]`, p?.grupParlantsId ? (bloc.get(p.grupParlantsId) ?? null) : null, tr.text];
          });
        return { dades: { versio: g.versio, format: ["inici", "fi", "participantId", "nom", "bloc", "text"], torns, estadistiques }, audit: { torns: torns.length } };
      })
  );

  // ═══ ESCRIPTURA ════════════════════════════════════════════════════════════

  server.registerTool(
    "crear_reunio",
    {
      title: "Reunions: crear una reunió",
      description:
        "Crea una reunió del grup (p. ex. amb la regidora d'Economia sobre el pressupost). Indica de què anirà (`context`), per què hi anem (`objectiu`), els temes amb les preguntes i els participants: regidors del consistori (tipus REGIDOR + regidorId), persones externes (EXTERN: només nom, càrrec i entitat; cap altra dada personal) o el nostre equip (EQUIP).",
      inputSchema: {
        slug: zSlug,
        ...zFitxa,
        titol: z.string().trim().min(1).max(300),
        visibilitat: z.enum(VISIBILITATS).optional().describe("EQUIP (per defecte) o RESTRINGIDA (només l'autor i qui s'hi afegeixi a Clio)"),
        participants: z.array(zParticipant).max(40).optional(),
      },
      annotations: ESCRIPTURA,
    },
    async (args) =>
      executa("crear_reunio", "EDIT", args, async (a) => {
        const f = fitxaDe(args);
        const r = await crearReunio(a, user.id, {
          ...(f as FitxaReunioInput),
          titol: args.titol,
          visibilitat: args.visibilitat,
          participants: (args.participants ?? []).map((p) => ({ ...p, previst: true })),
        });
        const temes = (f.temes ?? []).map((t) => ({ id: t.id, titol: t.titol }));
        return { dades: { reunioId: r.id, participants: r.participants, temes, avisos: r.avisos, url: urlReunio(a.espai.slug, r.id) }, audit: { participants: r.participants.length, temes: temes.length } };
      })
  );

  server.registerTool(
    "actualitzar_reunio",
    {
      title: "Reunions: modificar una reunió",
      description:
        "Modifica la fitxa (només canvien els camps indicats; `temes` substitueix la llista), afegeix participants (`nousParticipants`) i, opcionalment, defineix els blocs de parlants (`grups`: p. ex. 4 persones en dos blocs de 2) amb els participantId.",
      inputSchema: {
        slug: zSlug,
        reunioId: zReunioId,
        ...zFitxa,
        nousParticipants: z.array(zParticipant).max(20).optional(),
        grups: z.array(z.object({ nom: z.string().trim().min(1).max(120), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), participantIds: z.array(z.string().max(64)).max(40) })).max(12).optional(),
      },
      annotations: DESTRUCTIVA,
    },
    async (args) =>
      executa("actualitzar_reunio", "EDIT", args, async (a) => {
        const avisos: string[] = [];
        const f = fitxaDe(args);
        if (Object.keys(f).length) await actualitzarReunio(a.espai.id, args.reunioId, f);
        const nous: string[] = [];
        for (const p of args.nousParticipants ?? []) {
          try {
            nous.push((await afegirParticipant(a.espai.id, args.reunioId, { ...p, previst: true })).id);
          } catch (e) {
            avisos.push(e instanceof Error ? e.message : String(e));
          }
        }
        if (args.grups) {
          const existents = new Set((await prisma.municipiReunioParticipant.findMany({ where: { reunioId: args.reunioId }, select: { id: true } })).map((p) => p.id));
          const assignacio: Record<string, string | null> = Object.fromEntries([...existents].map((id) => [id, null]));
          const grups = args.grups.map((g, i) => {
            for (const pid of g.participantIds) {
              if (existents.has(pid)) assignacio[pid] = `g${i}`;
              else avisos.push(`Bloc «${g.nom}»: el participant ${pid} no és d'aquesta reunió`);
            }
            return { clau: `g${i}`, nom: g.nom, color: g.color };
          });
          await desarGrups(args.reunioId, { grups, assignacio });
        }
        return { dades: { ok: true, nousParticipants: nous, avisos, url: urlReunio(a.espai.slug, args.reunioId) }, audit: { camps: Object.keys(f).length, nous: nous.length, grups: args.grups?.length ?? 0 } };
      })
  );

  server.registerTool(
    "afegir_recursos_reunio",
    {
      title: "Reunions: afegir recursos",
      description: `Adjunta recursos a una reunió (es fan servir per a l'anàlisi prèvia o les conclusions): textos (documents[]), un fitxer (PDF, DOCX, TXT, MD o CSV), decrets, acords de la Junta de Govern, textos de la Base de Coneixement, fragments de plens (pleId + inici/fi en segons o regidorId) i altres reunions. fase: PREPARACIO (abans) o RESULTAT (acta, notes). ${DESC_PUJADA_PARTS}`,
      inputSchema: {
        slug: zSlug,
        reunioId: zReunioId,
        fase: z.enum(["PREPARACIO", "RESULTAT"]).optional(),
        documents: z.array(z.object({ nom: z.string().trim().min(1).max(200), text: z.string().min(1).max(2_000_000), tipus: z.enum(["TEXT", "ACTA", "NOTES"]).optional() })).max(10).optional(),
        fitxerBase64: z.string().max(35_000_000).optional(),
        nomFitxer: z.string().trim().max(200).optional(),
        pujadaId: z.string().max(64).optional(),
        tipusFitxer: z.enum(["FITXER", "ACTA", "NOTES"]).optional(),
        decretIds: z.array(z.string().max(64)).max(50).optional(),
        acordIds: z.array(z.string().max(64)).max(50).optional(),
        textIds: z.array(z.string().max(64)).max(50).optional().describe("Textos de la Base de Coneixement del municipi"),
        plens: z.array(z.object({ pleId: z.string().max(64), inici: z.number().min(0).optional(), fi: z.number().min(0).optional(), regidorId: z.string().max(64).optional() })).max(20).optional(),
        reunioIds: z.array(z.string().max(64)).max(20).optional(),
      },
      annotations: ESCRIPTURA,
    },
    async (args) =>
      executa("afegir_recursos_reunio", "EDIT", args, async (a) => {
        const afegits: Array<{ id: string; tipus: string; nom: string; caracters: number }> = [];
        const omesos: string[] = [];
        const fase = args.fase;
        const curt = (r: { id: string; tipus: string; nom: string; caracters: number }) => afegits.push({ id: r.id, tipus: r.tipus, nom: r.nom, caracters: r.caracters });
        for (const d of args.documents ?? []) curt(await afegirRecursText({ espaiId: a.espai.id, reunioId: args.reunioId, autorId: user.id, tipus: d.tipus ?? "TEXT", nom: d.nom, text: d.text, fase }));
        const f = await fitxerEinaMcp(user.id, args, 40 * 1024 * 1024);
        if (f) {
          try {
            curt(await afegirRecursFitxer({ espaiId: a.espai.id, reunioId: args.reunioId, autorId: user.id, nom: f.nom, buffer: f.buffer, tipus: args.tipusFitxer, fase }));
            await f.finalitza();
          } catch (e) {
            omesos.push(`${f.nom}: ${e instanceof Error ? e.message : String(e)}`);
          }
        }
        const refs: Array<[ "DECRET" | "JUNTA_ACORD" | "CONEIXEMENT" | "REUNIO", string[] | undefined]> = [["DECRET", args.decretIds], ["JUNTA_ACORD", args.acordIds], ["CONEIXEMENT", args.textIds], ["REUNIO", args.reunioIds]];
        for (const [tipus, ids] of refs) {
          if (!ids?.length) continue;
          try {
            const r = await afegirRecursosRef(a, user.id, args.reunioId, { tipus, refIds: ids }, fase);
            r.afegits.forEach(curt);
            omesos.push(...r.omesos);
          } catch (e) {
            omesos.push(`${tipus}: ${e instanceof Error ? e.message : String(e)}`);
          }
        }
        for (const p of args.plens ?? []) {
          try {
            const r = await afegirRecursosRef(a, user.id, args.reunioId, { tipus: "PLE", refIds: [p.pleId], rang: { inici: p.inici, fi: p.fi, regidorId: p.regidorId } }, fase);
            r.afegits.forEach(curt);
            omesos.push(...r.omesos);
          } catch (e) {
            omesos.push(`PLE: ${e instanceof Error ? e.message : String(e)}`);
          }
        }
        return { dades: { afegits, omesos }, audit: { afegits: afegits.length, omesos: omesos.length } };
      })
  );


  // ═══ ÀUDIO I TRANSCRIPCIÓ ══════════════════════════════════════════════════

  server.registerTool(
    "adjuntar_audio_reunio",
    {
      title: "Reunions: adjuntar l'àudio",
      description: `Adjunta un fitxer d'àudio (mp3, m4a, wav, ogg, opus, webm, flac...) o de vídeo (se n'extreu l'àudio) a una reunió. Si n'hi ha diversos, s'ajunten per ordre. Cal \`consentiment: true\`: les persones assistents saben que la reunió s'enregistra i per a què. Via MCP, fins a 30 MB (fitxers més grans: puja'ls des de Clio). Amb \`transcriure: true\` es llança la transcripció. ${DESC_PUJADA_PARTS}`,
      inputSchema: {
        slug: zSlug,
        reunioId: zReunioId,
        fitxerBase64: z.string().max(42_000_000).optional(),
        nomFitxer: z.string().trim().max(200).optional(),
        pujadaId: z.string().max(64).optional(),
        consentiment: z.literal(true).describe("Confirmo que les persones assistents saben que la reunió s'enregistra i per a què"),
        transcriure: z.boolean().optional(),
        idioma: z.enum(IDIOMES_REUNIO).optional(),
        parlantsMin: z.number().int().min(1).max(30).optional(),
        parlantsMax: z.number().int().min(1).max(30).optional(),
      },
      annotations: ESCRIPTURA,
    },
    async (args) =>
      executa("adjuntar_audio_reunio", "EDIT", args, async (a) => {
        const f = await fitxerEinaMcp(user.id, args, 30 * 1024 * 1024);
        if (!f) throw new EinaError("Cal `fitxerBase64` + `nomFitxer` o `pujadaId`", "BAD_INPUT");
        const tmp = path.join(os.tmpdir(), `clio-reunio-${crypto.randomUUID()}${path.extname(f.nom).toLowerCase()}`);
        await fs.writeFile(tmp, f.buffer);
        let fitxer;
        try {
          fitxer = await adjuntarFitxerAudio(a.espai.id, args.reunioId, user.id, { absPathTemporal: tmp, nom: f.nom, mida: f.buffer.length }, { consentiment: true });
        } finally {
          await fs.unlink(tmp).catch(() => null);
        }
        await f.finalitza();
        let transcripcio: unknown = null;
        if (args.transcriure) {
          transcripcio = await iniciarTranscripcio(args.reunioId, { idioma: args.idioma, parlantsMin: args.parlantsMin, parlantsMax: args.parlantsMax });
        }
        return { dades: { fitxer, transcripcio, seguent: args.transcriure ? "Consulta obtenir_reunio fins que la transcripció sigui «Completada»" : "Crida transcriure_reunio quan hi hagi tots els fitxers" }, audit: { mida: f.buffer.length, transcriure: !!args.transcriure } };
      })
  );

  server.registerTool(
    "transcriure_reunio",
    {
      title: "Reunions: transcriure l'àudio",
      description: "Transcriu l'àudio d'una reunió amb detecció de parlants (RunPod). Substitueix la transcripció anterior (s'arxiva) i esborra les assignacions de veus. `parlantsMin`/`parlantsMax` ajuden la diarització; `retallInici`/`retallFi` (segons) eviten transcriure el que no és la reunió. Després: obtenir_reunio fins a «Completada» i assignar_parlants_reunio.",
      inputSchema: {
        slug: zSlug,
        reunioId: zReunioId,
        idioma: z.enum(IDIOMES_REUNIO).optional(),
        parlantsMin: z.number().int().min(1).max(30).optional(),
        parlantsMax: z.number().int().min(1).max(30).optional(),
        retallInici: z.number().min(0).optional(),
        retallFi: z.number().min(0).optional(),
        gravacioIniciAt: z.string().datetime({ offset: true }).optional().describe("Hora real a què comença l'àudio"),
      },
      annotations: DESTRUCTIVA,
    },
    async (args) =>
      executa("transcriure_reunio", "EDIT", args, async () => {
        const r = await iniciarTranscripcio(args.reunioId, { idioma: args.idioma, parlantsMin: args.parlantsMin, parlantsMax: args.parlantsMax, retallInici: args.retallInici, retallFi: args.retallFi, gravacioIniciAt: args.gravacioIniciAt });
        return { dades: { estat: "PENDENT", ...r, seguent: "Consulta obtenir_reunio fins que la transcripció sigui «Completada»" } };
      })
  );

  server.registerTool(
    "assignar_parlants_reunio",
    {
      title: "Reunions: assignar parlants",
      description: "Assigna les veus detectades (SPEAKER_00...) a participants de la reunió, i opcionalment segments concrets. Es poden crear participants nous a `nousParticipants` amb una `clau` i fer-la servir com a valor a `parlants`/`segments`. \"\" = no identificat. Cal la `versio` actual (obtenir_transcripcio_reunio).",
      inputSchema: {
        slug: zSlug,
        reunioId: zReunioId,
        versio: z.number().int().min(0),
        parlants: z.record(z.string().regex(/^SPEAKER_\d{1,3}$/), z.string().max(64)).describe("SPEAKER_xx → participantId, clau d'un participant nou o \"\""),
        segments: z.record(z.string().regex(/^\d{1,6}$/), z.string().max(64)).optional(),
        nousParticipants: z.array(zParticipant.extend({ clau: z.string().min(1).max(40) })).max(20).optional(),
      },
      annotations: DESTRUCTIVA,
    },
    async (args) =>
      executa("assignar_parlants_reunio", "EDIT", args, async (a) => {
        const claus = new Map<string, string>();
        for (const p of args.nousParticipants ?? []) {
          const { clau, ...dades } = p;
          claus.set(clau, (await afegirParticipant(a.espai.id, args.reunioId, { ...dades, previst: true })).id);
        }
        const res = (v: string) => (v === "" ? "" : (claus.get(v) ?? v));
        const parlants = Object.fromEntries(Object.entries(args.parlants).map(([k, v]) => [k, v === "" ? null : res(v)]));
        const segments = args.segments ? Object.fromEntries(Object.entries(args.segments).map(([k, v]) => [k, res(v)])) : undefined;
        const r = await corregirTranscripcio(args.reunioId, user.id, { versio: args.versio, parlants, segments, motiu: "Assignació de parlants (MCP)" });
        return { dades: { ok: true, versio: r.versio, nousParticipants: Object.fromEntries(claus), avisos: r.avisos }, audit: { parlants: r.parlants, segments: r.segments } };
      })
  );

  server.registerTool(
    "corregir_transcripcio_reunio",
    {
      title: "Reunions: corregir la transcripció",
      description: "Aplica correccions a la transcripció d'una reunió (com als plens, però `regidorId` és l'id del PARTICIPANT): TEXT, SUBSTITUIR (noms propis, termes), ATRIBUCIO, DIVIDIR i PARLANT. Es desa directament (amb historial). Cal la `versio` actual (obtenir_transcripcio_reunio amb perSegments).",
      inputSchema: {
        slug: zSlug,
        reunioId: zReunioId,
        versio: z.number().int().min(0),
        correccions: z.array(correccioSchema).min(1).max(500),
        motiu: z.string().max(300).optional(),
      },
      annotations: DESTRUCTIVA,
    },
    async (args) =>
      executa("corregir_transcripcio_reunio", "EDIT", args, async () => {
        const r = await corregirTranscripcio(args.reunioId, user.id, { versio: args.versio, correccions: args.correccions, motiu: args.motiu ?? "Correcció via MCP" }, { forcarArxiu: true });
        return { dades: { ok: true, versio: r.versio, correccions: r.correccions, perTipus: r.perTipus, canvis: r.avisos.slice(0, 100) }, audit: { correccions: r.correccions } };
      })
  );

  const zEnviament = {
    slug: zSlug,
    reunioId: zReunioId,
    contingut: z.union([z.record(z.string(), z.unknown()), z.string().max(3_000_000)]).describe("Objecte JSON (o text JSON) amb versio: 1"),
    model: z.string().max(120).optional().describe("Model que l'ha generat"),
  };

  /** Valida, neteja les referències i desa una versió d'informe enviada per MCP. */
  function enviaInforme(tipus: "PREVIA" | "CONCLUSIONS", nomEina: string, args: { slug: string; reunioId: string; contingut: unknown; model?: string }) {
    return executa(nomEina, "EDIT", args, async (a) => {
      const n = tipus === "PREVIA" ? normalitzarPrevia(args.contingut) : normalitzarConclusionsReunio(args.contingut);
      const valor = "previa" in n ? n.previa : n.conclusions;
      if (!valor) throw new EinaError(`El contingut no és vàlid: ${n.errors.slice(0, 10).join("; ")}`, "BAD_INPUT");
      const d = await dossierDe(a, args.reunioId, tipus);
      const ids = await idsEnviament(a, d, valor);
      const desat = await desarInformeReunio({ reunioId: args.reunioId, tipus, contingut: valor, origen: "MCP", model: args.model ?? null, autorId: user.id, errors: n.errors, dossier: { ...d, idsExtra: [...ids] } });
      return {
        dades: { ok: true, informeId: desat.id, avisos: desat.avisos.slice(0, 50), missatge: "Desat com a versió nova.", url: urlReunio(a.espai.slug, args.reunioId, tipus === "PREVIA" ? "analisi" : "conclusions") },
        audit: { tipus, avisos: desat.avisos.length },
      };
    });
  }

  server.registerTool(
    "enviar_analisi_previa",
    {
      title: "Reunions: desar l'anàlisi prèvia",
      description: "Desa una versió nova de l'ANÀLISI PRÈVIA d'una reunió (JSON de l'esquema que retorna obtenir_dossier_reunio amb tipus PREVIA i ambEsquema). Els ids que no són al dossier es descarten amb un avís.",
      inputSchema: zEnviament,
      annotations: ESCRIPTURA,
    },
    async (args) => enviaInforme("PREVIA", "enviar_analisi_previa", args)
  );

  server.registerTool(
    "enviar_conclusions_reunio",
    {
      title: "Reunions: desar les conclusions",
      description:
        "Desa una versió nova de les CONCLUSIONS d'una reunió (JSON de l'esquema que retorna obtenir_dossier_reunio amb tipus CONCLUSIONS i ambEsquema). Clio hi afegeix les estadístiques de temps de paraula. Les discrepàncies sense una font anterior del dossier es descarten. Res no s'escriu fora de la reunió.",
      inputSchema: zEnviament,
      annotations: ESCRIPTURA,
    },
    async (args) => enviaInforme("CONCLUSIONS", "enviar_conclusions_reunio", args)
  );
}
