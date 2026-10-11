/**
 * Altaveu v2 — consultes i serialització per a l'API `/api/altaveu/**` (paquet A).
 * NOMÉS servidor. DTO: lib/altaveu/api.ts · Accés: lib/altaveu/acces.ts.
 *
 * Exporta, a més de les consultes de projectes, peces que fan servir B i D:
 *   - `hashRenderV2` (edicioHash de VideoExport: sha1 de clauRenderV2),
 *   - `exportResum`, `recursResum`, `recursDetall` (serialització comuna),
 *   - `encuaExportarEnLlest` (crea i encua les exportacions pendents quan tots
 *     els recursos d'un projecte són LLEST),
 *   - `urlProjecte` (enllaç per a notificacions segons el compte del destinatari),
 *   - `auditAltaveuParams` (auditoria amb l'espai del projecte quan en té).
 */

import crypto from "crypto";
import { ZodError } from "zod";
import fs from "fs/promises";
import type { Session } from "next-auth";
import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { getClientIp, getUserAgent, type AuditAction, type AuditLogParams } from "../audit-logger";
import { resolvePhysicalPath } from "../drive-storage";
import { getEffectivePermissions } from "../permissions";
import { rolPermisos } from "../municipi-db";
import { municipiLevelAtLeast } from "../municipi-permissions";
import {
  ENQUADRE_DEFECTE,
  esFormat,
  nomFitxerExport,
  nouId,
  recursActiu,
  exportActiu,
  type ExportEstat,
  type ExportTipus,
  type FormatClip,
  type OrigenProjecteTipus,
  type OrigenRecursTipus,
  type ProjecteEstat,
  type RecursEstat,
  type RegidorRetol,
  type RolMembre,
  type SegmentContext,
  type SpriteMeta,
  type TipusRecurs,
  type VisibilitatAltaveu,
} from "./base";
import { PLANTILLA_SISTEMA_IDS, PLANTILLES_SISTEMA, esPresetExportId, type PlantillaSistemaId, type PresetExportId } from "./cataleg";
import {
  audioDeClipDefecte,
  clauRenderV2,
  edicioDePlantillaSistema,
  edicioPerDefecte,
  marcaV2Defecte,
  marcaV2Schema,
  normalitzaEdicio,
  nouClipVideo,
  parseEdicioV2,
  recursDeClip,
  recursosDe,
  SEQUENCIA_PRINCIPAL,
  transformDefecte,
  trobaSequencia,
  vistaSequencia,
  type Clip,
  type ClipAudio,
  type ClipImatge,
  type Edicio,
  type MarcaV2,
  type PistaVideo,
} from "./edicio";
import { duradaProjecte } from "./temps";
import type {
  AmbitResum,
  ExportResum,
  MarcaResum,
  MediaTipus,
  MembreProjecte,
  PlantillaResum,
  ProjecteDetall,
  ProjecteResum,
  RecursDetall,
  RecursResum,
  RegidorContext,
  SortidaExport,
  UsuariResum,
} from "./api";
import { contextAltaveu, filtreProjectesVisibles, filtreRecursosVisibles, nivellProjecte, transcripcioVisible, potCompartir, potEliminarProjecte, potGestionarMarca, type ContextAltaveu, type ProjecteAcces } from "./acces";
import { encuarRender, posicionsCua } from "./cua";
import { exportPermesaPerAprovacio } from "./colaboracio/regles";
import { carregarConsistori, dataPleDe, regidorsContext, regidorsRetol, segmentsContext } from "./fonts/ple-municipal";

// ─── Utilitats ────────────────────────────────────────────────────────────────

const iso = (d: Date | null | undefined): string | null => (d ? d.toISOString() : null);
const usuari = (u: { id: string; name: string | null } | null | undefined): UsuariResum | null => (u ? { id: u.id, name: u.name ?? "" } : null);
const ambitDe = (e: { id: string; slug: string; nom: string } | null | undefined): AmbitResum | null => (e ? { espaiId: e.id, slug: e.slug, nom: e.nom } : null);

/** Hash (sha1) de la part de l'edició que afecta el render d'un format: és VideoExport.edicioHash. */
export function hashRenderV2(e: Edicio, format: FormatClip, recursosRevisio: Record<string, number>): string {
  return crypto.createHash("sha1").update(clauRenderV2(e, format, recursosRevisio)).digest("hex");
}

/** Edicio desada (o una de buida si no és vàlida: no ha de passar mai, però no es trenca la llista). */
export function edicioDe(raw: unknown, format: FormatClip = "9:16"): Edicio {
  try {
    return parseEdicioV2(raw);
  } catch {
    return edicioPerDefecte({ tipus: "buit", format });
  }
}

export function marcaDe(raw: unknown): MarcaV2 {
  const r = marcaV2Schema.safeParse(raw);
  return r.success ? (r.data as MarcaV2) : marcaV2Defecte();
}

function formatDe(v: string): FormatClip {
  return esFormat(v) ? v : "9:16";
}

function sortidesDe(raw: unknown): SortidaExport[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((s): s is SortidaExport => !!s && typeof s === "object" && esFormat((s as SortidaExport).format) && esPresetExportId((s as SortidaExport).preset));
}

/** Espai municipal accessible per slug (només si és dins del context de l'usuari). */
export function espaiPerSlug(ctx: ContextAltaveu, slug: string | null | undefined): string | null {
  if (!slug) return null;
  for (const [id, e] of Array.from(ctx.espais.entries())) if (e.slug === slug) return id;
  return null;
}

/** Context d'Altaveu d'un altre usuari (compartir, transferir): mateixes regles en viu. */
export async function contextAltaveuUsuari(userId: string): Promise<ContextAltaveu | null> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, municipiOnly: true, active: true } });
  if (!u || !u.active) return null;
  return contextAltaveu({ user: { id: u.id, role: u.role, municipiOnly: u.municipiOnly } } as unknown as Session);
}

// ─── Auditoria ────────────────────────────────────────────────────────────────

/**
 * Paràmetres d'auditoria d'Altaveu: `await audit(auditAltaveuParams(session, req, { action, ... }))`.
 * Amb `espaiId` (projecte o recurs amb àmbit), l'event també apareix a
 * l'auditoria de l'espai municipal (columna AuditLog.espaiId).
 */
export function auditAltaveuParams(
  session: Pick<Session, "user">,
  req: Pick<Request, "headers"> | null,
  ev: { action: AuditAction; resource: string; resourceId?: string | null; espaiId?: string | null; details?: Record<string, unknown> },
): AuditLogParams {
  return {
    userId: session.user.id,
    userEmail: session.user.email,
    action: ev.action,
    resource: ev.resource,
    resourceId: ev.resourceId ?? null,
    details: { ...(ev.details ?? {}), ...(ev.espaiId ? { espaiId: ev.espaiId } : {}) },
    espaiId: ev.espaiId ?? null,
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: req ? getClientIp(req as never) : null,
    userAgent: req ? getUserAgent(req as never) : null,
  };
}

// ─── Fitxers ──────────────────────────────────────────────────────────────────

export function dirProjecte(projecteId: string): string {
  return `altaveu/projectes/${projecteId}`;
}

export async function esborrarFitxersProjecte(projecteId: string): Promise<void> {
  try {
    await fs.rm(resolvePhysicalPath(dirProjecte(projecteId)), { recursive: true, force: true });
  } catch {
    /* sense DRIVE_ROOT_PATH o ja esborrat */
  }
}

// ─── Recursos ─────────────────────────────────────────────────────────────────

export const RECURS_INCLUDE = {
  propietari: { select: { id: true, name: true } },
  espaiMunicipal: { select: { id: true, slug: true, nom: true } },
  _count: { select: { projectes: true } },
} satisfies Prisma.VideoRecursInclude;

export type RecursRow = Prisma.VideoRecursGetPayload<{ include: typeof RECURS_INCLUDE }>;

/**
 * URL d'un fitxer d'un recurs. Rendiment: amb `versio` (= `fitxerRevisio`) la
 * resposta es pot desar a la memòria cau del navegador com a immutable (vegeu
 * la ruta media/[tipus]): els proxys, sprites i ones no es tornen a validar.
 */
function mediaUrl(recursId: string, tipus: MediaTipus, projecteId?: string | null, versio?: number | null): string {
  const q = new URLSearchParams();
  if (projecteId) q.set("projecte", projecteId);
  if (versio != null) q.set("v", String(versio));
  const qs = q.toString();
  return `/api/altaveu/recursos/${encodeURIComponent(recursId)}/media/${tipus}${qs ? `?${qs}` : ""}`;
}

export function recursResum(r: RecursRow, posicions: Map<string, number>, opcions: { projecteId?: string | null } = {}): RecursResum {
  const pid = opcions.projecteId ?? null;
  return {
    id: r.id,
    tipus: r.tipus as TipusRecurs,
    nom: r.nom,
    origenTipus: r.origenTipus as OrigenRecursTipus,
    origenRef: r.origenRef,
    estat: r.estat as RecursEstat,
    progres: r.progres,
    fase: r.fase,
    error: r.error,
    posicioCua: r.estat === "PENDENT" ? posicions.get(r.id) ?? null : null,
    durada: r.durada,
    amplada: r.amplada,
    alcada: r.alcada,
    posterUrl: r.posterPath ? mediaUrl(r.id, "poster", pid, r.fitxerRevisio) : null,
    spriteUrl: r.spritePath ? mediaUrl(r.id, "sprite", pid, r.fitxerRevisio) : null,
    ambit: ambitDe(r.espaiMunicipal),
    visibilitat: r.visibilitat as VisibilitatAltaveu,
    propietari: usuari(r.propietari),
    mida: r.mida != null ? Number(r.mida) : null,
    usos: r._count.projectes,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function numeros(raw: unknown): number[] {
  return Array.isArray(raw) ? raw.filter((x): x is number => typeof x === "number" && Number.isFinite(x)) : [];
}

function intervals(raw: unknown): Array<[number, number]> | null {
  if (!Array.isArray(raw)) return null;
  return raw.filter((x): x is [number, number] => Array.isArray(x) && x.length === 2 && typeof x[0] === "number" && typeof x[1] === "number");
}

/**
 * Detall d'un recurs. Amb `projecteId`, les URL de media porten `?projecte=`
 * (accés a través del projecte, §3.4).
 */
export function recursDetall(r: RecursRow, posicions: Map<string, number>, opcions: { projecteId?: string | null } = {}): RecursDetall {
  const pid = opcions.projecteId ?? null;
  const urls: Partial<Record<MediaTipus, string>> = {};
  if (r.tipus === "IMATGE") {
    if (r.fontPath) urls.imatge = mediaUrl(r.id, "imatge", pid, r.fitxerRevisio);
    if (r.proxyPath) urls["proxy-imatge"] = mediaUrl(r.id, "proxy-imatge", pid, r.fitxerRevisio);
  } else {
    if (r.fontPath) urls.font = mediaUrl(r.id, "font", pid, r.fitxerRevisio);
    if (r.proxyPath) urls.proxy = mediaUrl(r.id, "proxy", pid, r.fitxerRevisio);
    if (r.proxyMobilPath) urls["proxy-360"] = mediaUrl(r.id, "proxy-360", pid, r.fitxerRevisio);
  }
  if (r.spritePath) urls.sprite = mediaUrl(r.id, "sprite", pid, r.fitxerRevisio);
  if (r.onaPath) urls.ona = mediaUrl(r.id, "ona", pid, r.fitxerRevisio);
  if (r.posterPath) urls.poster = mediaUrl(r.id, "poster", pid, r.fitxerRevisio);
  if (r.transcripcio != null) urls.transcripcio = mediaUrl(r.id, "transcripcio", pid);
  const meta = r.origenMeta && typeof r.origenMeta === "object" && !Array.isArray(r.origenMeta) ? (r.origenMeta as Record<string, unknown>) : null;
  return {
    ...recursResum(r, posicions, opcions),
    fps: r.fps,
    teVideo: r.teVideo,
    teAudio: r.teAudio,
    origenInici: r.origenInici,
    origenFi: r.origenFi,
    fitxerOffset: r.fitxerOffset,
    fitxerRevisio: r.fitxerRevisio,
    origenMeta: meta,
    pleId: r.pleId,
    espaiParlamentId: r.espaiParlamentId,
    urls,
    spriteMeta: (r.spriteMeta as SpriteMeta | null) ?? null,
    plans: numeros(r.plans),
    parla: intervals(r.parla),
    duradaOrigen: typeof meta?.duradaOrigen === "number" ? (meta.duradaOrigen as number) : null,
  };
}

// ─── Exportacions ─────────────────────────────────────────────────────────────

export const EXPORT_INCLUDE = { autor: { select: { id: true, name: true } } } satisfies Prisma.VideoExportInclude;
export type ExportRow = Prisma.VideoExportGetPayload<{ include: typeof EXPORT_INCLUDE }>;

export interface ContextExport {
  titol: string;
  /** Data del ple (projectes de ple) per al nom del fitxer */
  data?: string | null;
  regidor?: string | null;
  /** Edició i revisions actuals del projecte (per saber si està desactualitzada) */
  edicio?: Edicio | null;
  recursosRevisio?: Record<string, number>;
}

export function exportResum(e: ExportRow, c: ContextExport, posicions: Map<string, number>): ExportResum {
  const format = formatDe(e.format);
  const completat = e.estat === "COMPLETAT" && !!e.path;
  const b = `/api/altaveu/exportacions/${encodeURIComponent(e.id)}`;
  // v3 (C10, P3): l'exportació d'una altra seqüència es compara amb la vista d'aquesta seqüència
  const edRef = e.sequenciaId && c.edicio && trobaSequencia(c.edicio, e.sequenciaId) ? normalitzaEdicio(vistaSequencia(c.edicio, e.sequenciaId)) : c.edicio;
  const desactualitzada =
    !!edRef && !!c.recursosRevisio && (completat || exportActiu(e.estat)) && hashRenderV2(edRef, format, c.recursosRevisio) !== e.edicioHash;
  return {
    id: e.id,
    projecteId: e.projecteId,
    format,
    preset: (esPresetExportId(e.preset) ? e.preset : "web") as PresetExportId,
    tipus: e.tipus as ExportTipus,
    estat: e.estat as ExportEstat,
    progres: e.progres,
    fase: e.fase,
    error: e.error,
    posicioCua: e.estat === "PENDENT" ? posicions.get(e.id) ?? null : null,
    mida: e.mida,
    durada: e.durada,
    amplada: e.amplada,
    alcada: e.alcada,
    desactualitzada,
    url: completat ? `${b}/fitxer` : null,
    descarregaUrl: completat ? `${b}/fitxer?descarrega=1` : null,
    srtUrl: completat && e.srtPath ? `${b}/srt` : null,
    vttUrl: completat && e.srtPath ? `${b}/srt?format=vtt` : null,
    posterUrl: completat && e.posterPath ? `${b}/poster` : null,
    capitolsUrl: completat && e.capitols ? `${b}/capitols` : null,
    // v3 (G6, P7): manifest de procedència
    manifestUrl: completat && (e.manifestPath || e.procedencia) ? `${b}/manifest` : null,
    nomFitxer: nomFitxerExport({ data: c.data ?? e.createdAt.toISOString(), regidor: c.regidor ?? null, titol: c.titol, format }),
    autor: usuari(e.autor),
    createdAt: e.createdAt.toISOString(),
    completatAt: iso(e.completatAt),
    ...(e.sequenciaId ? { sequenciaId: e.sequenciaId } : {}),
  };
}

/** { recursId: fitxerRevisio } dels recursos que fa servir l'edició. */
export function revisionsRecursos(edicio: Edicio, recursos: Array<{ id: string; fitxerRevisio: number }>): Record<string, number> {
  const usats = new Set(recursosDe(edicio));
  const out: Record<string, number> = {};
  for (const r of recursos) if (usats.has(r.id)) out[r.id] = r.fitxerRevisio;
  return out;
}

/**
 * Crea i encua les exportacions de `exportarEnLlest` si tots els recursos del
 * projecte són LLEST (i en buida la llista). Idempotent. La fan servir
 * POST /projectes (si els recursos ja eren llestos) i D en acabar de preparar un recurs.
 */
export async function encuaExportarEnLlest(projecteId: string): Promise<string[]> {
  const p = await prisma.videoProjecte.findUnique({
    where: { id: projecteId },
    select: {
      id: true,
      edicio: true,
      formatPrincipal: true,
      exportarEnLlest: true,
      propietariId: true,
      editorId: true,
      espaiMunicipalId: true,
      estat: true,
      revisio: true,
      aprovatRevisio: true,
      propostaEstat: true,
      recursos: { select: { recurs: { select: { id: true, estat: true, fitxerRevisio: true } } } },
    },
  });
  if (!p) return [];
  const sortides = sortidesDe(p.exportarEnLlest);
  if (!sortides.length) return [];
  const recursos = p.recursos.map((x) => x.recurs);
  if (recursos.some((r) => r.estat !== "LLEST")) return [];
  // Seguretat (revisio-seguretat S2): les exportacions diferides passen pel mateix control G2 que
  // POST /exportacions (una proposta MCP pendent o un projecte sense aprovar no s'exporten).
  // La llista es conserva: s'exportarà quan l'usuari ho torni a demanar un cop aprovat.
  if (p.propostaEstat === "PENDENT") return [];
  const cfg = p.espaiMunicipalId
    ? await prisma.videoConfiguracio.findUnique({ where: { espaiMunicipalId: p.espaiMunicipalId }, select: { exigirAprovacio: true } })
    : await prisma.videoConfiguracio.findFirst({ where: { ambit: "ORGANITZACIO", espaiMunicipalId: null }, select: { exigirAprovacio: true } });
  if (!exportPermesaPerAprovacio(!!cfg?.exigirAprovacio, p)) return [];
  // Reclama la llista (evita duplicats si dos recursos acaben alhora)
  const r = await prisma.videoProjecte.updateMany({ where: { id: p.id, exportarEnLlest: { equals: p.exportarEnLlest as Prisma.InputJsonValue } }, data: { exportarEnLlest: [] } });
  if (!r.count) return [];
  const edicioP = edicioDe(p.edicio, formatDe(p.formatPrincipal));
  const rev = revisionsRecursos(edicioP, recursos);
  const ids: string[] = [];
  for (const s of sortides) {
    // v3 (C10): una sortida d'una altra seqüència congela la vista d'aquesta seqüència (com crearExportacions)
    const seq = s.sequenciaId && s.sequenciaId !== SEQUENCIA_PRINCIPAL && trobaSequencia(edicioP, s.sequenciaId) ? s.sequenciaId : null;
    const edicio = seq ? normalitzaEdicio(vistaSequencia(edicioP, seq)) : edicioP;
    const e = await prisma.videoExport.create({
      data: {
        projecteId: p.id,
        autorId: p.editorId ?? p.propietariId,
        format: s.format,
        preset: s.preset,
        tipus: "FINAL",
        edicioHash: hashRenderV2(edicio, s.format, rev),
        edicio: edicio as unknown as Prisma.InputJsonValue,
        recursosRevisio: rev,
        ...(seq ? { sequenciaId: seq } : {}),
        ...(typeof s.lotId === "string" && s.lotId ? { lotId: s.lotId.slice(0, 64) } : {}),
      },
      select: { id: true },
    });
    ids.push(e.id);
    // intent 0 = el de VideoExport.intents: la represa (recuperarAltaveu) busca el job `exp-<id>-<intents>`
    await encuarRender(e.id, 0).catch(() => null);
  }
  return ids;
}

// ─── Context de ple (regidors, segments: lib/altaveu/fonts/ple-municipal.ts, D) ──

/**
 * Context d'un tros de ple municipal per a l'edició inicial: segments de la
 * transcripció (temps del ple = temps del recurs) i regidors per als rètols.
 */
export async function contextPle(
  espaiId: string,
  pleId: string,
  a: number,
  b: number,
): Promise<{ segments: SegmentContext[]; regidors: RegidorRetol[]; ple: { titol: string | null; dataPle: Date | null } | null }> {
  const ple = await prisma.municipiPle.findFirst({
    where: { id: pleId, espaiId },
    select: { id: true, titol: true, dataPle: true, periodeAny: true, periodeMes: true, transcripcio: true, parlantsRegidors: true, segmentsRegidors: true },
  });
  if (!ple) return { segments: [], regidors: [], ple: null };
  const [consistori, { segments }] = await Promise.all([carregarConsistori(espaiId), segmentsContext(ple, a, b)]);
  return { segments, regidors: regidorsRetol(consistori, dataPleDe(ple)), ple: { titol: ple.titol, dataPle: ple.dataPle } };
}

// ─── Projectes ────────────────────────────────────────────────────────────────

export const PROJECTE_RESUM_INCLUDE = {
  propietari: { select: { id: true, name: true } },
  espaiMunicipal: { select: { id: true, slug: true, nom: true } },
  ple: { select: { id: true, titol: true, dataPle: true } },
  membres: { select: { userId: true, rol: true } },
  recursos: { select: { recurs: { select: { id: true, estat: true, fitxerRevisio: true, posterPath: true } } } },
  exportacions: { where: { tipus: "FINAL" }, orderBy: { createdAt: "desc" }, take: 1, include: EXPORT_INCLUDE },
} satisfies Prisma.VideoProjecteInclude;

export type ProjecteResumRow = Prisma.VideoProjecteGetPayload<{ include: typeof PROJECTE_RESUM_INCLUDE }>;

export function rolProjecte(ctx: ContextAltaveu, p: ProjecteAcces): ProjecteResum["rol"] {
  if (p.propietariId === ctx.userId) return "PROPIETARI";
  const m = p.membres.find((x) => x.userId === ctx.userId);
  if (m) return m.rol === "LECTOR" ? "LECTOR" : "EDITOR";
  return p.espaiMunicipalId ? "ESPAI" : "ORGANITZACIO";
}

function preparacioDe(recursos: Array<{ estat: string }>): ProjecteResum["preparacio"] {
  return {
    total: recursos.length,
    llestos: recursos.filter((r) => r.estat === "LLEST").length,
    errors: recursos.filter((r) => r.estat === "ERROR").length,
    actius: recursos.filter((r) => recursActiu(r.estat)).length,
  };
}

export function projecteResum(
  row: ProjecteResumRow,
  ctx: ContextAltaveu,
  posicions: Map<string, number>,
  opcions: { edicio?: Edicio } = {},
): ProjecteResum {
  const recursos = row.recursos.map((x) => x.recurs);
  const darrera = row.exportacions[0] ?? null;
  const edicio = opcions.edicio ?? null;
  const ctxExport: ContextExport = {
    titol: row.titol,
    data: row.ple?.dataPle?.toISOString() ?? null,
    edicio,
    recursosRevisio: edicio ? revisionsRecursos(edicio, recursos) : undefined,
  };
  const darreraResum = darrera ? exportResum(darrera, ctxExport, posicions) : null;
  const posterRecurs = recursos.find((r) => r.posterPath);
  const posterUrl =
    darreraResum?.posterUrl ?? (posterRecurs ? `/api/altaveu/recursos/${encodeURIComponent(posterRecurs.id)}/media/poster?projecte=${encodeURIComponent(row.id)}` : null);
  return {
    id: row.id,
    titol: row.titol,
    descripcio: row.descripcio,
    estat: row.estat as ProjecteEstat,
    visibilitat: row.visibilitat as VisibilitatAltaveu,
    origenTipus: row.origenTipus as OrigenProjecteTipus,
    formatPrincipal: formatDe(row.formatPrincipal),
    duradaSegons: row.duradaSegons,
    posterUrl,
    ambit: ambitDe(row.espaiMunicipal),
    propietari: usuari(row.propietari),
    rol: rolProjecte(ctx, row),
    ple: row.ple ? { id: row.ple.id, titol: row.ple.titol, dataPle: iso(row.ple.dataPle) } : null,
    regidorId: row.regidorId,
    preparacio: preparacioDe(recursos),
    darreraExportacio: darreraResum,
    editatAt: iso(row.editatAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    // v3 (G2, P7): aprovació vigent
    aprovacio: row.estat === "APROVAT" && row.aprovatAt ? { per: null, at: row.aprovatAt.toISOString(), revisio: row.aprovatRevisio ?? 0 } : null,
    // MCP: proposta de vídeo
    proposta: propostaResum(row.propostaEstat, row.proposta),
  };
}

/** MCP: resum de la proposta d'un projecte (null si no ho és) */
export function propostaResum(estat: string | null, raw: unknown): ProjecteResum["proposta"] {
  if (estat !== "PENDENT" && estat !== "ACCEPTADA" && estat !== "DESCARTADA") return null;
  const d = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const s = (v: unknown) => (typeof v === "string" && v ? v : null);
  return {
    estat,
    justificacio: s(d.justificacio) ?? "",
    public: s(d.public),
    xarxes: Array.isArray(d.xarxes) ? d.xarxes.filter((x): x is string => typeof x === "string") : [],
    textPublicacio: s(d.textPublicacio),
    creadaAt: s(d.creadaAt),
  };
}

/** Feines actives d'un projecte resumit (recursos en preparació + exportació en curs). */
export function actiusDe(p: ProjecteResum): number {
  return p.preparacio.actius + (p.darreraExportacio && exportActiu(p.darreraExportacio.estat) ? 1 : 0);
}

export const PROJECTE_DETALL_INCLUDE = {
  propietari: { select: { id: true, name: true } },
  espaiMunicipal: { select: { id: true, slug: true, nom: true } },
  ple: { select: { id: true, titol: true, dataPle: true } },
  membres: { select: { userId: true, rol: true, user: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } },
  recursos: { select: { recurs: { include: RECURS_INCLUDE } } },
  exportacions: { where: { tipus: "FINAL" }, orderBy: { createdAt: "desc" }, take: 1, include: EXPORT_INCLUDE },
  marca: { include: { espaiMunicipal: { select: { id: true, slug: true, nom: true } } } },
} satisfies Prisma.VideoProjecteInclude;

export type ProjecteDetallRow = Prisma.VideoProjecteGetPayload<{ include: typeof PROJECTE_DETALL_INCLUDE }>;

export function marcaResum(
  m: { id: string; nom: string; global: boolean; dades: unknown; propietariId: string | null; espaiMunicipalId: string | null; updatedAt: Date; espaiMunicipal: { id: string; slug: string; nom: string } | null },
  ctx: ContextAltaveu,
): MarcaResum {
  const editable = m.espaiMunicipalId || m.global ? potGestionarMarca(ctx, m.espaiMunicipalId, m.global) : m.propietariId === ctx.userId && ctx.global === "EDIT";
  return { id: m.id, nom: m.nom, global: m.global, ambit: ambitDe(m.espaiMunicipal), dades: marcaDe(m.dades), editable, updatedAt: m.updatedAt.toISOString() };
}

/** Transcripció desada al recurs (SegmentContext[] en temps del recurs). */
function transcripcioDe(raw: unknown): { segments: SegmentContext[]; paraulesReals: boolean } | null {
  const segs = Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as { segments?: unknown }).segments) ? (raw as { segments: unknown[] }).segments : null;
  if (!segs) return null;
  const segments = segs.filter((s): s is SegmentContext => !!s && typeof s === "object" && typeof (s as SegmentContext).start === "number" && typeof (s as SegmentContext).end === "number");
  return { segments, paraulesReals: segments.some((s) => !!s.paraules?.length) };
}

export async function projecteDetall(row: ProjecteDetallRow, ctx: ContextAltaveu, nivell: "VIEW" | "EDIT"): Promise<ProjecteDetall> {
  const posicions = await posicionsCua().catch(() => new Map<string, number>());
  const format = formatDe(row.formatPrincipal);
  const edicio = edicioDe(row.edicio, format);
  const recursosRows = row.recursos.map((x) => x.recurs);
  const acces: ProjecteAcces = { propietariId: row.propietariId, espaiMunicipalId: row.espaiMunicipalId, visibilitat: row.visibilitat, membres: row.membres };
  const resumRow: ProjecteResumRow = {
    ...row,
    membres: row.membres.map((m) => ({ userId: m.userId, rol: m.rol })),
    recursos: recursosRows.map((r) => ({ recurs: { id: r.id, estat: r.estat, fitxerRevisio: r.fitxerRevisio, posterPath: r.posterPath } })),
  };
  const resum = projecteResum(resumRow, ctx, posicions, { edicio });

  // Context per als rètols: regidors de l'espai (amb el grup el dia del ple)
  let regidors: RegidorContext[] = [];
  if (row.espaiMunicipalId) {
    const c = await carregarConsistori(row.espaiMunicipalId);
    regidors = regidorsContext(c, row.ple?.dataPle ?? null);
  }
  const transcripcions: NonNullable<ProjecteDetall["transcripcions"]> = {};
  for (const r of recursosRows) {
    // Seguretat (S12): sense el permís municipal `plens`, cap transcripció de ple
    if (!transcripcioVisible(ctx, r)) continue;
    const t = transcripcioDe(r.transcripcio);
    if (t) transcripcions[r.id] = t;
  }
  const membres: MembreProjecte[] = row.membres.map((m) => ({ userId: m.userId, name: m.user.name ?? "", rol: (m.rol === "LECTOR" ? "LECTOR" : "EDITOR") as RolMembre }));
  // El logo de la marca no és a VideoProjecteRecurs (no el referencia l'edició): s'afegeix
  // perquè el visor (escena.ts) el pugui pintar igual que l'exportació (feina.ts)
  const logoId = row.marca ? marcaDe(row.marca.dades).logoRecursId : null;
  const logoRow =
    logoId && !recursosRows.some((r) => r.id === logoId)
      ? // Seguretat (S13): només una imatge sense àmbit o del mateix espai que el projecte
        await prisma.videoRecurs
          .findFirst({ where: { id: logoId, estat: "LLEST", tipus: "IMATGE", OR: [{ espaiMunicipalId: null }, ...(row.espaiMunicipalId ? [{ espaiMunicipalId: row.espaiMunicipalId }] : [])] }, include: RECURS_INCLUDE })
          .catch(() => null)
      : null;
  return {
    ...resum,
    edicio,
    revisio: row.revisio,
    recursos: [...recursosRows, ...(logoRow ? [logoRow] : [])].map((r) => recursDetall(r, posicions, { projecteId: row.id })),
    marca: row.marca ? marcaResum(row.marca, ctx) : null,
    permisos: {
      editar: nivell === "EDIT" && nivellProjecte(ctx, acces) === "EDIT",
      eliminar: potEliminarProjecte(ctx, acces),
      compartir: potCompartir(ctx, acces),
    },
    context: { regidors, diputats: [] },
    transcripcions,
    membres,
    exportarEnLlest: sortidesDe(row.exportarEnLlest),
  };
}

/** Recalcula VideoProjecteRecurs a partir dels recursos referenciats per l'edició. */
export async function sincronitzaRecursos(tx: Prisma.TransactionClient, projecteId: string, recursIds: string[]): Promise<void> {
  await tx.videoProjecteRecurs.deleteMany({ where: { projecteId, recursId: { notIn: recursIds } } });
  if (recursIds.length) await tx.videoProjecteRecurs.createMany({ data: recursIds.map((recursId) => ({ projecteId, recursId })), skipDuplicates: true });
}

// ─── Enllaços ─────────────────────────────────────────────────────────────────

/**
 * Enllaç al projecte per a un destinatari (notificacions): els comptes
 * `municipiOnly` entren pel muntatge acotat de l'espai (§3.6).
 */
export function urlProjecte(projecte: { id: string; espaiMunicipal?: { slug: string } | null }, destinatari: { municipiOnly?: boolean | null }): string {
  const id = encodeURIComponent(projecte.id);
  if (destinatari.municipiOnly && projecte.espaiMunicipal) return `/municipi/${projecte.espaiMunicipal.slug}/altaveu/p/${id}`;
  return `/altaveu/p/${id}`;
}

// ─── Quota ────────────────────────────────────────────────────────────────────

export function quotaMaxGb(espai: boolean): number {
  const v = Number(espai ? process.env.ALTAVEU_MAX_GB_ESPAI : process.env.ALTAVEU_MAX_GB_USUARI);
  return Number.isFinite(v) && v > 0 ? v : espai ? 50 : 20;
}

export async function quotaUsadaGb(where: Prisma.VideoRecursWhereInput): Promise<number> {
  const agg = await prisma.videoRecurs.aggregate({ where: { ...where, origenTipus: { not: "BIBLIOTECA" } }, _sum: { mida: true } });
  const bytes = agg._sum.mida != null ? Number(agg._sum.mida) : 0;
  return Math.round((bytes / 1024 ** 3) * 100) / 100;
}

// ─── Construcció de l'edició inicial (pur; testejable) ────────────────────────

export interface RecursPerEdicio {
  id: string;
  tipus: TipusRecurs | string;
  origenInici: number | null;
  origenFi: number | null;
  fitxerOffset: number;
  durada: number | null;
  espaiMunicipalId?: string | null;
}

/** Durada per defecte d'una imatge afegida a la pista principal (s) */
export const DURADA_IMATGE = 5;
/** Durada provisional d'un vídeo que encara no s'ha analitzat (s) */
const DURADA_PROVISIONAL = 10;

function intervalDe(r: RecursPerEdicio): { a: number; b: number } {
  const a = r.origenInici ?? r.fitxerOffset;
  const b = r.origenFi ?? a + (r.durada ?? DURADA_PROVISIONAL);
  return { a, b: b > a ? b : a + DURADA_PROVISIONAL };
}

function clipImatge(recursId: string | null, durada: number, format: FormatClip): ClipImatge {
  return {
    id: nouId("c"),
    tipus: "imatge",
    inici: 0,
    recursId,
    durada,
    transform: transformDefecte(),
    encaix: { [format]: { ...ENQUADRE_DEFECTE } },
    efectes: [],
    mascares: [],
  };
}

/**
 * Edició inicial a partir d'una llista de recursos: vídeos i imatges en ordre a
 * la pista principal; àudios a una pista de música. Amb `plantilla`, els
 * recursos omplen les ranures en ordre (segons el tipus).
 */
export function edicioDesDeRecursos(recursos: RecursPerEdicio[], format: FormatClip, plantilla?: Edicio | null): Edicio {
  if (plantilla) {
    const ranures: Record<string, { recursId: string; entrada?: number; sortida?: number; durada?: number }> = {};
    const pendents = recursos.slice();
    for (const p of plantilla.pistes) {
      for (const c of p.clips as Clip[]) {
        if (!c.ranura || ranures[c.ranura]) continue;
        const vol: string[] = c.tipus === "imatge" ? ["IMATGE"] : c.tipus === "audio" ? ["AUDIO", "VIDEO"] : ["VIDEO"];
        const i = pendents.findIndex((r) => vol.includes(r.tipus));
        if (i < 0) continue;
        const r = pendents.splice(i, 1)[0];
        const { a, b } = intervalDe(r);
        ranures[c.ranura] = r.tipus === "IMATGE" ? { recursId: r.id } : { recursId: r.id, entrada: a, sortida: b };
      }
    }
    return edicioPerDefecte({ tipus: "plantilla", plantilla, ranures });
  }
  const e = edicioPerDefecte({ tipus: "buit", format });
  const principal = e.pistes.find((p): p is PistaVideo => p.tipus === "video" && p.principal)!;
  const audios: ClipAudio[] = [];
  for (const r of recursos) {
    if (r.tipus === "IMATGE") principal.clips.push(clipImatge(r.id, DURADA_IMATGE, format));
    else if (r.tipus === "AUDIO") {
      const { a, b } = intervalDe(r);
      audios.push({ id: nouId("c"), tipus: "audio", inici: 0, recursId: r.id, entrada: a, sortida: b, velocitat: 1, audio: audioDeClipDefecte("musica") });
    } else {
      const { a, b } = intervalDe(r);
      principal.clips.push(nouClipVideo(r.id, a, b, { encaix: { [format]: { ...ENQUADRE_DEFECTE } } }));
    }
  }
  if (audios.length) {
    let t = 0;
    for (const c of audios) {
      c.inici = t;
      t += c.sortida - c.entrada;
    }
    e.pistes.push({ id: nouId("p"), nom: "Música", tipus: "audio", rol: "musica", volum: 0, clips: audios });
  }
  return normalitzaEdicio(e);
}

/**
 * Concatena edicions d'un sol tros (p. ex. un projecte amb N torns): els clips
 * de la pista principal en ordre, les pistes lliures desplaçades i els subtítols.
 */
export function combinaEdicions(edicions: Edicio[]): Edicio {
  if (!edicions.length) return edicioPerDefecte({ tipus: "buit" });
  const base = JSON.parse(JSON.stringify(edicions[0])) as Edicio;
  const principal = base.pistes.find((p): p is PistaVideo => p.tipus === "video" && p.principal)!;
  let offset = duradaProjecte(base);
  for (const e of edicions.slice(1)) {
    const copia = JSON.parse(JSON.stringify(e)) as Edicio;
    for (const p of copia.pistes) {
      if (p.tipus === "video" && p.principal) {
        principal.clips.push(...p.clips);
        continue;
      }
      for (const c of p.clips as Clip[]) c.inici += offset;
      const desti = base.pistes.find((q) => q.tipus === p.tipus && q.nom === p.nom && !(q.tipus === "video" && q.principal));
      if (desti) (desti.clips as Clip[]).push(...(p.clips as Clip[]));
      else base.pistes.push(p);
    }
    base.subtitols.linies.push(...copia.subtitols.linies);
    offset += duradaProjecte(copia);
  }
  return normalitzaEdicio(base);
}

// ─── Plantilles ───────────────────────────────────────────────────────────────

/** Ids de les plantilles de sistema a l'API: «sistema-<id>» (passa ID_RE). */
export const PREFIX_PLANTILLA_SISTEMA = "sistema-";

export function plantillaSistemaDe(id: string): PlantillaSistemaId | null {
  if (!id.startsWith(PREFIX_PLANTILLA_SISTEMA)) return null;
  const s = id.slice(PREFIX_PLANTILLA_SISTEMA.length);
  return (PLANTILLA_SISTEMA_IDS as readonly string[]).includes(s) ? (s as PlantillaSistemaId) : null;
}

export function plantillesSistema(): PlantillaResum[] {
  return PLANTILLA_SISTEMA_IDS.map((id) => {
    const p = PLANTILLES_SISTEMA[id];
    return {
      id: `${PREFIX_PLANTILLA_SISTEMA}${id}`,
      nom: p.nom,
      descripcio: p.descripcio,
      global: true,
      sistema: true,
      ambit: null,
      formatPrincipal: p.formats[0],
      posterUrl: null,
      ranures: p.ranures.map((r) => ({ id: r.id, nom: r.nom, tipus: r.tipus })),
      editable: false,
      updatedAt: null,
    };
  });
}

export const PLANTILLA_INCLUDE = { espaiMunicipal: { select: { id: true, slug: true, nom: true } } } satisfies Prisma.VideoPlantillaInclude;
export type PlantillaRow = Prisma.VideoPlantillaGetPayload<{ include: typeof PLANTILLA_INCLUDE }>;

/** Ranures (clips sense recurs) d'una edició de plantilla. */
export function ranuresDe(e: Edicio): PlantillaResum["ranures"] {
  const out: PlantillaResum["ranures"] = [];
  for (const p of e.pistes) {
    for (const c of p.clips as Clip[]) {
      if (!c.ranura || out.some((r) => r.id === c.ranura)) continue;
      out.push({ id: c.ranura, nom: c.nom || c.ranura, tipus: c.tipus === "imatge" ? "imatge" : c.tipus === "audio" ? "audio" : "video" });
    }
  }
  return out;
}

export function potEditarPlantillaOMarca(ctx: ContextAltaveu, x: { propietariId: string | null; espaiMunicipalId: string | null; global: boolean }): boolean {
  if (x.espaiMunicipalId || x.global) return potGestionarMarca(ctx, x.espaiMunicipalId, x.global);
  return x.propietariId === ctx.userId && ctx.global === "EDIT";
}

/** Una plantilla o marca de la BD és visible: global, d'un espai accessible o pròpia. */
type CondicioMP = { id?: { in: string[] }; espaiMunicipalId?: string | null | { in: string[] }; global?: boolean; propietariId?: string };

export function filtreVisiblesMarcaPlantilla(ctx: ContextAltaveu): { OR: CondicioMP[] } {
  const espais = Array.from(ctx.espais.keys());
  const or: CondicioMP[] = [];
  if (espais.length) or.push({ espaiMunicipalId: { in: espais } });
  if (ctx.global !== "NONE") {
    or.push({ espaiMunicipalId: null, global: true });
    or.push({ espaiMunicipalId: null, propietariId: ctx.userId });
  }
  if (!or.length) or.push({ id: { in: [] } });
  return { OR: or };
}

export function esVisibleMarcaPlantilla(ctx: ContextAltaveu, x: { propietariId: string | null; espaiMunicipalId: string | null; global: boolean }): boolean {
  if (x.espaiMunicipalId) return ctx.espais.has(x.espaiMunicipalId);
  if (ctx.global === "NONE") return false;
  return x.global || x.propietariId === ctx.userId;
}

export function plantillaResum(row: PlantillaRow, ctx: ContextAltaveu): PlantillaResum {
  const e = edicioDe(row.edicio, formatDe(row.formatPrincipal));
  return {
    id: row.id,
    nom: row.nom,
    descripcio: row.descripcio,
    global: row.global,
    sistema: false,
    ambit: ambitDe(row.espaiMunicipal),
    formatPrincipal: formatDe(row.formatPrincipal),
    posterUrl: null,
    ranures: ranuresDe(e),
    editable: potEditarPlantillaOMarca(ctx, row),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Edicio d'una plantilla (de sistema o de la BD) que l'usuari pot veure, o
 * null. Les plantilles d'un espai només es poden fer servir en projectes del
 * mateix espai (o sense àmbit, que l'adopten).
 */
export async function resolPlantilla(ctx: ContextAltaveu, id: string, format: FormatClip): Promise<{ edicio: Edicio; espaiMunicipalId: string | null } | null> {
  const sis = plantillaSistemaDe(id);
  if (sis) return { edicio: edicioDePlantillaSistema(sis, format), espaiMunicipalId: null };
  const row = await prisma.videoPlantilla.findUnique({ where: { id } });
  if (!row || !esVisibleMarcaPlantilla(ctx, row)) return null;
  return { edicio: edicioDe(row.edicio, formatDe(row.formatPrincipal)), espaiMunicipalId: row.espaiMunicipalId };
}

/**
 * Converteix els clips indicats (o, si no se n'indica cap, tots els que fan
 * servir recursos) en ranures buides: «desa com a plantilla».
 */
export function edicioComPlantilla(e: Edicio, clips?: string[] | null): Edicio {
  const copia = JSON.parse(JSON.stringify(e)) as Edicio;
  const triats = clips && clips.length ? new Set(clips) : null;
  let n = 0;
  for (const p of copia.pistes) {
    for (const c of p.clips as Clip[]) {
      const usaRecurs = c.tipus === "video" || c.tipus === "audio" || c.tipus === "imatge" || c.tipus === "fotograma";
      if (!usaRecurs || (triats && !triats.has(c.id))) continue;
      if (c.tipus === "fotograma") continue;
      n++;
      c.ranura = c.ranura || `ranura-${n}`;
      if (!c.nom) c.nom = `Ranura ${n}`;
      (c as { recursId: string | null }).recursId = null;
    }
  }
  // Subtítols lligats als clips: depenen del recurs concret
  copia.subtitols.linies = copia.subtitols.linies.filter((l) => !l.clipId);
  return copia;
}

// ─── Compartir ────────────────────────────────────────────────────────────────

/**
 * Es pot compartir el projecte amb `userId`? Amb àmbit: membre de l'espai (actiu)
 * amb municipal `altaveu ≥ VIEW`. Sense àmbit: compte de Clio (no `municipiOnly`)
 * actiu amb global `altaveu ≥ VIEW`.
 */
export async function candidatValid(espaiMunicipalId: string | null, userId: string): Promise<boolean> {
  if (espaiMunicipalId) {
    const m = await prisma.municipiMembre.findFirst({
      where: { espaiId: espaiMunicipalId, userId, espai: { actiu: true }, user: { active: true } },
      select: { rol: { select: { sistema: true, permisos: true } } },
    });
    return !!m && municipiLevelAtLeast(rolPermisos(m.rol).altaveu, "VIEW");
  }
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, active: true, municipiOnly: true, mcpOnly: true } });
  if (!u || !u.active || u.municipiOnly || u.mcpOnly) return false;
  const perms = await getEffectivePermissions(u.id, u.role);
  return perms.altaveu === "VIEW" || perms.altaveu === "EDIT";
}


// ─── Validació de plantilles ──────────────────────────────────────────────────

function errorJson(message: string, code: string, status: number): Response {
  return Response.json({ error: message, code }, { status });
}

/**
 * Valida l'edició d'una plantilla: zod + recursos visibles i, si és global,
 * cap recurs amb àmbit municipal (§3.5, regla 5).
 */
/**
 * Seguretat (revisio-seguretat S11): recursos d'una edició que no es poden desar
 * en una plantilla. Plantilla global: tot el que no és de l'usuari (ni de la
 * biblioteca lliure). Plantilla personal o d'un espai: el que l'usuari no veu per
 * ell mateix (els que només veu a través del projecte, p. ex. privats d'un altre membre).
 */
export async function recursosNoCompartibles(ctx: ContextAltaveu, ids: string[], global: boolean): Promise<string[]> {
  if (!ids.length) return [];
  const permesos = global
    ? await prisma.videoRecurs.findMany({ where: { id: { in: ids }, OR: [{ propietariId: ctx.userId }, { origenTipus: "BIBLIOTECA" }] }, select: { id: true } })
    : await prisma.videoRecurs.findMany({ where: { AND: [{ id: { in: ids } }, filtreRecursosVisibles(ctx)] }, select: { id: true } });
  const ok = new Set(permesos.map((r) => r.id));
  return ids.filter((id) => !ok.has(id));
}

/** Converteix en ranures buides els clips (vídeo, àudio, imatge) que fan servir algun dels recursos indicats. */
export function edicioAmbRanures(e: Edicio, recursIds: string[]): Edicio {
  if (!recursIds.length) return e;
  const treure = new Set(recursIds);
  const copia = JSON.parse(JSON.stringify(e)) as Edicio;
  const totes = [copia.pistes, ...(copia.sequencies ?? []).map((q) => q.pistes)];
  let n = 0;
  for (const pistes of totes) for (const p of pistes) for (const c of p.clips as Clip[]) {
    const m = /^ranura-(\d+)$/.exec((c as { ranura?: string | null }).ranura ?? "");
    if (m) n = Math.max(n, Number(m[1]));
  }
  const clipsTrets = new Set<string>();
  for (const pistes of totes) {
    for (const p of pistes) {
      for (const c of p.clips as Clip[]) {
        if (c.tipus !== "video" && c.tipus !== "audio" && c.tipus !== "imatge") continue;
        const r = recursDeClip(c);
        if (!r || !treure.has(r)) continue;
        n++;
        const x = c as { ranura?: string | null; nom?: string | null; recursId: string | null };
        x.ranura = x.ranura || `ranura-${n}`;
        if (!x.nom) x.nom = `Ranura ${n}`;
        x.recursId = null;
        clipsTrets.add(c.id);
      }
    }
  }
  copia.subtitols.linies = copia.subtitols.linies.filter((l) => !l.clipId || !clipsTrets.has(l.clipId));
  return copia;
}

/**
 * Seguretat (revisio-seguretat S13): el logo d'una marca (`dades.logoRecursId`)
 * es pot llegir a través de qualsevol projecte que faci servir la marca
 * (`requireRecurs(..., { projecteId })`). Per això, en desar la marca, ha de ser
 * una imatge que l'usuari pot veure i de l'àmbit de la marca (sense àmbit, o del
 * mateix espai si la marca és d'un espai). Es conserva el logo que ja tenia.
 */
export async function validaLogoMarca(ctx: ContextAltaveu, dades: { logoRecursId?: string | null } | null | undefined, espaiId: string | null, anterior: string | null = null): Promise<string | null> {
  const id = dades?.logoRecursId ?? null;
  if (!id || id === anterior) return null;
  const ok = await prisma.videoRecurs.count({
    where: { AND: [{ id, tipus: "IMATGE" }, filtreRecursosVisibles(ctx), { OR: [{ espaiMunicipalId: null }, ...(espaiId ? [{ espaiMunicipalId: espaiId }] : [])] }] },
  });
  return ok ? null : "El logo ha de ser una imatge teva o d'aquest espai";
}

export async function validaEdicioPlantilla(
  ctx: ContextAltaveu,
  raw: unknown,
  espaiId: string | null,
  global: boolean,
  /** Recursos que ja eren a la plantilla desada (es poden conservar encara que l'editor no els vegi) */
  jaPresents: string[] = [],
): Promise<{ ok: true; edicio: Edicio } | { ok: false; response: Response }> {
  let edicio: Edicio;
  try {
    edicio = parseEdicioV2(raw);
  } catch (err) {
    const issue = err instanceof ZodError ? err.issues[0] : null;
    return { ok: false, response: errorJson(`L'edició no és vàlida${issue ? ` (${issue.path.join(".")}: ${issue.message})` : ""}`, "VALIDATION_ERROR", 400) };
  }
  const ids = recursosDe(edicio);
  if (ids.length) {
    const rows = await prisma.videoRecurs.findMany({ where: { id: { in: ids } }, select: { id: true, espaiMunicipalId: true } });
    if (rows.length !== ids.length) return { ok: false, response: errorJson("Un dels mitjans no existeix", "VALIDATION_ERROR", 422) };
    // Seguretat (revisio-seguretat S1): només mitjans que l'usuari pot veure (per ells mateixos o dins
    // d'un projecte visible) o que ja eren a la plantilla; si no, una plantilla pròpia servia per
    // enganxar recursos aliens a un projecte nou i llegir-los a través seu (IDOR).
    const presents = new Set(jaPresents);
    const nous = ids.filter((id) => !presents.has(id));
    if (nous.length) {
      const visibles = await prisma.videoRecurs.count({
        where: { id: { in: nous }, OR: [filtreRecursosVisibles(ctx), { projectes: { some: { projecte: filtreProjectesVisibles(ctx) } } }] },
      });
      if (visibles !== new Set(nous).size) return { ok: false, response: errorJson("Un dels mitjans no existeix", "VALIDATION_ERROR", 422) };
    }
    const aliens = rows.filter((x) => x.espaiMunicipalId && (global || x.espaiMunicipalId !== espaiId || !ctx.espais.has(x.espaiMunicipalId)));
    if (aliens.length) {
      return { ok: false, response: Response.json({ codi: "AMBIT_INCOMPATIBLE", error: "La plantilla conté mitjans d'un municipi: converteix-los en ranures", code: "AMBIT_INCOMPATIBLE" }, { status: 422 }) };
    }
  }
  return { ok: true, edicio };
}


// ─── Capacitats per a la UI ───────────────────────────────────────────────────

/**
 * Què pot fer l'usuari a la UI d'Altaveu (components/altaveu/AltaveuApp.tsx:
 * PotAltaveu). Amb `espaiId`, dins del muntatge acotat d'aquell espai.
 */
export function potAltaveu(ctx: ContextAltaveu, espaiId: string | null = null): { crear: boolean; marca: boolean; youtube: boolean } {
  if (espaiId) {
    const e = ctx.espais.get(espaiId);
    return { crear: e?.nivell === "EDIT", marca: !!e?.marca, youtube: ctx.globalYoutube };
  }
  const espais = Array.from(ctx.espais.values());
  return {
    crear: ctx.global === "EDIT" || espais.some((e) => e.nivell === "EDIT"),
    marca: ctx.globalMarca || espais.some((e) => e.marca),
    youtube: ctx.globalYoutube,
  };
}
