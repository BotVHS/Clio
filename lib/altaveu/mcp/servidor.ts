/**
 * Altaveu · MCP — capa de servidor de les eines MCP (lib/mcp-tools-altaveu.ts).
 * NOMÉS servidor. Mateixes regles que les rutes /api/altaveu/**:
 *  - context d'accés en viu de l'usuari propietari de la clau (`contextAltaveu`,
 *    també per als comptes `mcpOnly` i `municipiOnly`); sense accés → «no trobat»;
 *  - projectes i recursos filtrats per `nivellProjecte`/`filtreRecursosVisibles`;
 *  - antifiltració: una edició només pot fer servir recursos visibles i del
 *    mateix àmbit municipal que el projecte (`validaEdicio` + filtre previ);
 *  - desat amb concurrència optimista (`revisio`) i reobertura G2;
 *  - exportació amb el flux d'aprovació G2 (`comprovaAprovacioExport`).
 */

import fs from "fs/promises";
import { z } from "zod";
import { Prisma, type VideoRecurs } from "@prisma/client";
import type { Session } from "next-auth";
import { prisma } from "../../prisma";
import { audit, type AuditAction } from "../../audit-logger";
import { resolvePhysicalPath } from "../../drive-storage";
import { canEnterMunicipi, canMunicipi, getMunicipiAccess } from "../../municipi-access";
import { normalitzaAnalisi } from "../../municipi-plens-ia";
import { cercaPlens } from "../../municipi-plens-cerca-server";
import { esFormat, exportActiu, type FormatClip, type PlantillaSubtitolsId, type SegmentContext, type VisibilitatAltaveu } from "../base";
import { PRESET_EXPORT_IDS, type PresetExportId } from "../cataleg";
import {
  SEQUENCIA_PRINCIPAL,
  edicioPerDefecte,
  parseEdicio,
  recursosDe,
  validaEdicio,
  type Edicio,
  type RecursValidacio,
} from "../edicio";
import { duradaProjecte } from "../temps";
import { ID_RE, type OrigenRecursInput, type SortidaExport } from "../api";
import {
  filtreProjectesVisibles,
  filtreRecursosVisibles,
  nivellAlMenys,
  nivellEntrada,
  nivellProjecte,
  nivellRecurs,
  transcripcioVisible,
  potCrear,
  potImportar,
  visibilitatsPermeses,
  type ContextAltaveu,
  type NivellAltaveu,
} from "../acces";
import {
  PROJECTE_DETALL_INCLUDE,
  PROJECTE_RESUM_INCLUDE,
  combinaEdicions,
  contextAltaveuUsuari,
  contextPle,
  edicioDe,
  edicioDesDeRecursos,
  espaiPerSlug,
  hashRenderV2,
  projecteDetall,
  projecteResum,
  resolPlantilla,
  revisionsRecursos,
  sincronitzaRecursos,
  urlProjecte,
  type ProjecteDetallRow,
} from "../db";
import { posicionsCua } from "../cua";
import { crearRecurs, ErrorFont } from "../fonts";
import { carregarConsistori, dataPleDe, regidorsContext, segmentsContext } from "../fonts/ple-municipal";
import { reobreSiAprovat, comprovaAprovacioExport } from "../colaboracio/exportacio";
import { avisosManipulacio } from "../text/manipulacio";
import { cercaParaula } from "../text/cerca-server";
import type { Transcripcions } from "../text/paraules";
import { PROJECTE_EXPORT_SELECT, comprovaRecursos, crearExportacions, quotaDiaria, resumsDe } from "../render/exportacions";
import { ErrorOperacio, aplicaOperacions, parseOperacions, resumEdicio, type ContextOperacions, type Operacio, type RecursOperacio } from "./operacions";
import { candidatsClips, dadesProposta, evidenciesAnalisi, type PropostaInput } from "./propostes";

// ─── Errors i context ─────────────────────────────────────────────────────────

export class ErrorAltaveuMcp extends Error {
  constructor(
    message: string,
    readonly codi: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export interface PeticioMcp {
  user: { id: string; email: string };
  apiKeyId: string;
  origin: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/** Context d'Altaveu de l'usuari de la clau (en viu). Sense accés a Altaveu → NOT_FOUND. */
export async function contextMcp(userId: string, min: NivellAltaveu = "VIEW"): Promise<ContextAltaveu> {
  const ctx = await contextAltaveuUsuari(userId);
  if (!ctx || nivellEntrada(ctx) === "NONE") throw new ErrorAltaveuMcp("Altaveu no està disponible per a aquest usuari", "NOT_FOUND");
  if (!nivellAlMenys(nivellEntrada(ctx), min)) throw new ErrorAltaveuMcp("No tens permís d'edició a Altaveu", "FORBIDDEN");
  return ctx;
}

/** Auditoria d'una escriptura feta via MCP (apareix també a l'auditoria de l'espai) */
export async function auditaMcp(p: PeticioMcp, action: AuditAction, ev: { resourceId?: string | null; espaiId?: string | null; details?: Record<string, unknown> }): Promise<void> {
  await audit({
    userId: p.user.id,
    userEmail: p.user.email,
    action,
    resource: "VideoProjecte",
    resourceId: ev.resourceId ?? null,
    details: { via: "MCP", apiKeyId: p.apiKeyId, ...(ev.details ?? {}), ...(ev.espaiId ? { espaiId: ev.espaiId } : {}) },
    espaiId: ev.espaiId ?? null,
    ipAddress: p.ipAddress ?? null,
    userAgent: p.userAgent ?? null,
    outcome: "SUCCESS",
    severity: "INFO",
  }).catch(() => null);
}

function sessioDe(p: PeticioMcp): Pick<Session, "user"> {
  return { user: { id: p.user.id, email: p.user.email } } as unknown as Pick<Session, "user">;
}

export const hms = (s: number) => {
  const t = Math.max(0, Math.round(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const x = t % 60;
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(x).padStart(2, "0")}`;
};

// ─── Projectes ────────────────────────────────────────────────────────────────

/** Projecte amb l'accés comprovat (NOT_FOUND si no el pot veure; FORBIDDEN si no arriba a `min`). */
export async function projecteAmbAcces(ctx: ContextAltaveu, id: string, min: NivellAltaveu): Promise<{ row: ProjecteDetallRow; nivell: NivellAltaveu }> {
  const noTrobat = new ErrorAltaveuMcp("Projecte no trobat", "NOT_FOUND");
  if (!ID_RE.test(id)) throw noTrobat;
  const row = await prisma.videoProjecte.findUnique({ where: { id }, include: PROJECTE_DETALL_INCLUDE });
  if (!row) throw noTrobat;
  const nivell = nivellProjecte(ctx, { propietariId: row.propietariId, espaiMunicipalId: row.espaiMunicipalId, visibilitat: row.visibilitat, membres: row.membres });
  if (nivell === "NONE") throw noTrobat;
  if (!nivellAlMenys(nivell, min)) throw new ErrorAltaveuMcp("No pots editar aquest projecte", "FORBIDDEN");
  return { row, nivell };
}

export interface FiltresLlista {
  slug?: string;
  ambit?: "meus" | "compartits" | "organitzacio";
  estat?: "actius" | "arxivats" | "en_revisio" | "aprovats";
  propostes?: "pendents" | "totes" | "cap";
  q?: string;
  limit?: number;
}

export async function llistaProjectes(ctx: ContextAltaveu, f: FiltresLlista, origin: string) {
  const and: Prisma.VideoProjecteWhereInput[] = [filtreProjectesVisibles(ctx)];
  if (f.slug) {
    const espaiId = espaiPerSlug(ctx, f.slug);
    if (!espaiId) return { projectes: [], total: 0 };
    and.push({ espaiMunicipalId: espaiId });
  }
  if (f.ambit === "meus") and.push({ propietariId: ctx.userId });
  else if (f.ambit === "compartits") and.push({ membres: { some: { userId: ctx.userId } } });
  else if (f.ambit === "organitzacio") and.push({ espaiMunicipalId: null, visibilitat: "ORGANITZACIO" });
  if (f.estat === "arxivats") and.push({ estat: "ARXIVAT" });
  else if (f.estat === "en_revisio") and.push({ estat: { in: ["EN_REVISIO", "CANVIS_DEMANATS"] } });
  else if (f.estat === "aprovats") and.push({ estat: "APROVAT" });
  else and.push({ estat: { not: "ARXIVAT" } });
  if (f.propostes === "pendents") and.push({ propostaEstat: "PENDENT" });
  else if (f.propostes === "totes") and.push({ propostaEstat: { not: null } });
  else if (f.propostes === "cap") and.push({ propostaEstat: null });
  const q = f.q?.trim().slice(0, 120);
  if (q) and.push({ OR: [{ titol: { contains: q, mode: "insensitive" } }, { descripcio: { contains: q, mode: "insensitive" } }] });
  const limit = Math.min(100, Math.max(1, f.limit ?? 30));
  const rows = await prisma.videoProjecte.findMany({ where: { AND: and }, include: PROJECTE_RESUM_INCLUDE, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take: limit });
  const posicions = await posicionsCua().catch(() => new Map<string, number>());
  const projectes = rows.map((row) => {
    const p = projecteResum(row, ctx, posicions, { edicio: edicioDe(row.edicio) });
    return {
      id: p.id,
      titol: p.titol,
      estat: p.estat,
      ...(p.proposta ? { proposta: { estat: p.proposta.estat, justificacio: p.proposta.justificacio.slice(0, 300) } } : {}),
      municipi: p.ambit ? { slug: p.ambit.slug, nom: p.ambit.nom } : null,
      visibilitat: p.visibilitat,
      rol: p.rol,
      origen: p.origenTipus,
      format: p.formatPrincipal,
      durada: Math.round(p.duradaSegons * 10) / 10,
      mitjans: `${p.preparacio.llestos}/${p.preparacio.total} llestos`,
      darreraExportacio: p.darreraExportacio ? { estat: p.darreraExportacio.estat, format: p.darreraExportacio.format, desactualitzada: p.darreraExportacio.desactualitzada } : null,
      editat: p.editatAt ?? p.updatedAt,
      url: `${origin}${urlProjecte({ id: p.id, espaiMunicipal: p.ambit ? { slug: p.ambit.slug } : null }, { municipiOnly: ctx.municipiOnly })}`,
    };
  });
  return { projectes, total: projectes.length, ...(rows.length === limit ? { avis: "Hi pot haver més projectes: afina la cerca" } : {}) };
}

/** Projecte llegible per a un LLM: metadades, resum de l'edició i (opcional) JSON complet. */
export async function obtenirProjecte(ctx: ContextAltaveu, id: string, op: { json?: boolean; sequenciaId?: string; paraules?: boolean; maxLinies?: number }, origin: string) {
  const { row, nivell } = await projecteAmbAcces(ctx, id, "VIEW");
  const d = await projecteDetall(row, ctx, nivell === "EDIT" ? "EDIT" : "VIEW");
  const trans = d.transcripcions ?? {};
  const noms = new Map(d.recursos.map((r) => [r.id, r.nom]));
  const seq = op.sequenciaId ?? SEQUENCIA_PRINCIPAL;
  return {
    id: d.id,
    titol: d.titol,
    descripcio: d.descripcio,
    revisio: d.revisio,
    estat: d.estat,
    proposta: d.proposta ?? null,
    municipi: d.ambit ? { slug: d.ambit.slug, nom: d.ambit.nom } : null,
    visibilitat: d.visibilitat,
    permisos: d.permisos,
    marca: d.marca ? { id: d.marca.id, nom: d.marca.nom } : null,
    url: `${origin}${urlProjecte({ id: d.id, espaiMunicipal: d.ambit ? { slug: d.ambit.slug } : null }, { municipiOnly: ctx.municipiOnly })}`,
    mitjans: d.recursos.map((r) => ({
      id: r.id,
      nom: r.nom,
      tipus: r.tipus,
      origen: r.origenTipus,
      estat: r.estat,
      interval: r.origenInici != null && r.origenFi != null ? [r.origenInici, r.origenFi] : null,
      durada: r.durada,
      transcripcio: !!trans[r.id]?.segments?.length,
    })),
    regidors: d.context.regidors.map((r) => ({ id: r.id, nom: r.nom, grup: r.grup?.sigles ?? r.grup?.nom ?? null })),
    darreraExportacio: d.darreraExportacio ? { id: d.darreraExportacio.id, estat: d.darreraExportacio.estat, desactualitzada: d.darreraExportacio.desactualitzada } : null,
    avisosManipulacio: avisosManipulacio(d.edicio, trans),
    edicio: resumEdicio(d.edicio, seq, { maxLinies: op.maxLinies, paraules: op.paraules, transcripcions: trans, nomsRecursos: noms }),
    ...(op.json ? { edicioJson: d.edicio } : {}),
  };
}

// ─── Context de les operacions ────────────────────────────────────────────────

const SELECT_RECURS_OP = {
  id: true,
  nom: true,
  tipus: true,
  estat: true,
  origenTipus: true,
  origenInici: true,
  origenFi: true,
  fitxerOffset: true,
  fitxerRevisio: true,
  durada: true,
  amplada: true,
  alcada: true,
  espaiMunicipalId: true,
  pleId: true,
  transcripcio: true,
  parla: true,
  onaPath: true,
} satisfies Prisma.VideoRecursSelect;
type RecursOpRow = Prisma.VideoRecursGetPayload<{ select: typeof SELECT_RECURS_OP }>;

function segmentsDe(raw: unknown): SegmentContext[] {
  const segs = Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as { segments?: unknown }).segments) ? (raw as { segments: unknown[] }).segments : [];
  return segs.filter((s): s is SegmentContext => !!s && typeof s === "object" && typeof (s as SegmentContext).start === "number" && typeof (s as SegmentContext).end === "number");
}

/**
 * Recursos que una edició del projecte pot fer servir: els que ja són al
 * projecte o els visibles per l'usuari, i SEMPRE del mateix àmbit municipal
 * que el projecte (o sense àmbit). Antifiltració: un recurs d'un altre
 * municipi no entra mai al context (l'operació falla com si no existís).
 */
export async function recursosPerProjecte(ctx: ContextAltaveu, projecte: { id: string | null; espaiMunicipalId: string | null }, ids: string[]): Promise<RecursOpRow[]> {
  const unics = Array.from(new Set(ids.filter((x) => ID_RE.test(x))));
  if (!unics.length) return [];
  const acces: Prisma.VideoRecursWhereInput[] = [filtreRecursosVisibles(ctx)];
  if (projecte.id) acces.push({ projectes: { some: { projecteId: projecte.id } } });
  const rows = await prisma.videoRecurs.findMany({ where: { id: { in: unics }, OR: acces }, select: SELECT_RECURS_OP });
  return rows.filter((r) => !r.espaiMunicipalId || !projecte.espaiMunicipalId || r.espaiMunicipalId === projecte.espaiMunicipalId);
}

/** Transcripció (temps del recurs) d'un recurs: la desada o, per als trossos de ple encara sense preparar, la del ple. */
async function transcripcioRecurs(r: RecursOpRow): Promise<SegmentContext[]> {
  const desada = segmentsDe(r.transcripcio);
  if (desada.length || r.origenTipus !== "PLE_MUNICIPAL" || !r.pleId) return desada;
  const ple = await prisma.municipiPle.findUnique({ where: { id: r.pleId }, select: { id: true, transcripcio: true, parlantsRegidors: true, segmentsRegidors: true } });
  if (!ple) return [];
  return (await segmentsContext(ple, r.origenInici ?? 0, r.origenFi ?? Number.MAX_SAFE_INTEGER)).segments;
}

export async function contextOperacions(rows: RecursOpRow[], op: { ones?: boolean; espaiId?: string | null; dataPle?: Date | null; ctx?: ContextAltaveu } = {}): Promise<ContextOperacions> {
  const recursos = new Map<string, RecursOperacio>();
  const transcripcions: Transcripcions = {};
  const parla: Record<string, Array<[number, number]>> = {};
  const ones: Record<string, { hz: number; pics: number[] }> = {};
  for (const r of rows) {
    recursos.set(r.id, {
      id: r.id,
      tipus: (r.tipus === "AUDIO" || r.tipus === "IMATGE" ? r.tipus : "VIDEO") as RecursOperacio["tipus"],
      nom: r.nom,
      durada: r.durada,
      origenInici: r.origenInici,
      origenFi: r.origenFi,
      fitxerOffset: r.fitxerOffset,
      espaiMunicipalId: r.espaiMunicipalId,
      amplada: r.amplada,
      alcada: r.alcada,
    });
    // Seguretat (S12): sense `plens` a l'espai, la IA no rep la transcripció dels seus plens
    const segs = op.ctx && !transcripcioVisible(op.ctx, r) ? [] : await transcripcioRecurs(r);
    if (segs.length) transcripcions[r.id] = { segments: segs, paraulesReals: segs.some((s) => !!s.paraules?.length) };
    if (Array.isArray(r.parla)) parla[r.id] = r.parla as Array<[number, number]>;
    if (op.ones && r.onaPath) {
      try {
        const ona = JSON.parse(await fs.readFile(resolvePhysicalPath(r.onaPath), "utf-8")) as { hz?: unknown; pics?: unknown };
        if (typeof ona.hz === "number" && Array.isArray(ona.pics)) ones[r.id] = { hz: ona.hz, pics: ona.pics as number[] };
      } catch {
        /* sense ona: es fa servir la parla */
      }
    }
  }
  let regidors: ContextOperacions["regidors"];
  if (op.espaiId) {
    const c = await carregarConsistori(op.espaiId);
    regidors = regidorsContext(c, op.dataPle ?? null).map((r) => ({ id: r.id, nom: r.nom, linia2: [r.carrec, r.grup?.sigles || r.grup?.nom].filter(Boolean).join(" · ") || undefined, color: r.grup?.color ?? "#64748B" }));
  }
  return { recursos, transcripcions, parla, ones, regidors };
}

/** Recursos referenciats per les operacions (per carregar-los abans d'aplicar-les) */
function recursosDeOperacions(ops: Operacio[]): string[] {
  const out: string[] = [];
  for (const o of ops) {
    const x = o as Record<string, unknown>;
    if (typeof x.recursId === "string") out.push(x.recursId);
    if (Array.isArray(x.cites)) for (const q of x.cites as Array<{ recursId: string }>) out.push(q.recursId);
  }
  return out;
}

/** Resol les operacions `inserir_tram_ple` (crea o reutilitza el tros del ple) i les converteix en `inserir_clip` */
async function resolTramsPle(ctx: ContextAltaveu, projecte: { id: string | null; espaiMunicipalId: string | null; slug: string | null }, ops: Operacio[], slugDefecte?: string | null): Promise<{ ops: Operacio[]; nous: string[] }> {
  const out: Operacio[] = [];
  const nous: string[] = [];
  for (let i = 0; i < ops.length; i++) {
    const o = ops[i];
    if (o.op !== "inserir_tram_ple") {
      out.push(o);
      continue;
    }
    const slug = o.slug ?? projecte.slug ?? slugDefecte ?? null;
    if (!slug) throw new ErrorAltaveuMcp(`Operació ${i} («inserir_tram_ple»): cal \`slug\` (el projecte no té municipi)`, "VALIDATION");
    const espaiId = espaiPerSlug(ctx, slug);
    if (!espaiId) throw new ErrorAltaveuMcp(`Operació ${i}: municipi no trobat o sense accés`, "NOT_FOUND");
    if (projecte.espaiMunicipalId && espaiId !== projecte.espaiMunicipalId) throw new ErrorAltaveuMcp(`Operació ${i}: no es poden barrejar mitjans de dos municipis en un mateix projecte`, "AMBIT_INCOMPATIBLE");
    if (!(o.fi - o.inici >= 1)) throw new ErrorAltaveuMcp(`Operació ${i}: el tram ha de durar com a mínim 1 s`, "VALIDATION");
    try {
      const { recurs } = await crearRecurs(ctx, { tipus: "PLE_MUNICIPAL", slug, pleId: o.pleId, inici: o.inici, fi: o.fi }, { espaiSlug: slug, ...(projecte.id ? { projecteId: projecte.id } : {}) });
      nous.push(recurs.id);
      out.push({ op: "inserir_clip", recursId: recurs.id, entrada: o.inici, sortida: o.fi, ...(o.pista ? { pista: o.pista } : {}), ...(o.t !== undefined ? { t: o.t } : {}), ...(o.mode ? { mode: o.mode } : {}), ...(o.nom ? { nom: o.nom } : {}), ...(o.subtitols !== undefined ? { subtitols: o.subtitols } : {}) });
    } catch (err) {
      if (err instanceof ErrorFont) throw new ErrorAltaveuMcp(`Operació ${i}: ${err.message}`, err.codi);
      throw err;
    }
  }
  return { ops: out, nous };
}

// ─── Validació i desat ────────────────────────────────────────────────────────

/** Valida (zod + recursos + àmbit) una edició per a un projecte. Retorna l'àmbit resultant. */
export async function validaPerProjecte(ctx: ContextAltaveu, projecte: { id: string | null; espaiMunicipalId: string | null }, raw: unknown): Promise<{ edicio: Edicio; espaiMunicipalId: string | null; recursos: RecursOpRow[] }> {
  let edicio: Edicio;
  try {
    edicio = parseEdicio(JSON.parse(JSON.stringify(raw)));
  } catch (err) {
    const issue = err instanceof z.ZodError ? err.issues[0] : null;
    throw new ErrorAltaveuMcp(`L'edició no és vàlida${issue ? ` (${issue.path.join(".")}: ${issue.message})` : err instanceof Error ? ` (${err.message})` : ""}`, "VALIDATION");
  }
  const ids = recursosDe(edicio);
  const rows = await recursosPerProjecte(ctx, projecte, ids);
  const val = validaEdicio(edicio, rows.map((r) => ({ ...r, tipus: r.tipus as RecursValidacio["tipus"] })), projecte.espaiMunicipalId);
  if (!val.ok) {
    const e = val.error;
    if ("cal" in e) throw new ErrorAltaveuMcp(`L'edició surt del tros descarregat del mitjà ${e.recursId} (cal ${hms(e.inici)}–${hms(e.fi)}): per a un ple, fes servir l'operació inserir_tram_ple, que l'amplia`, "CAL_AMPLIAR", { ...e });
    if (e.codi === "AMBIT_INCOMPATIBLE") throw new ErrorAltaveuMcp("No es poden barrejar mitjans de dos municipis en un mateix projecte", e.codi);
    if (e.codi === "RECURS_INEXISTENT") throw new ErrorAltaveuMcp(`El mitjà ${e.recursId} no existeix, no hi tens accés o és d'un altre municipi`, e.codi);
    throw new ErrorAltaveuMcp(`El clip ${e.clipId} fa servir un mitjà d'un tipus incompatible`, e.codi);
  }
  if (val.espaiMunicipalId && !projecte.espaiMunicipalId && !potCrear(ctx, val.espaiMunicipalId)) throw new ErrorAltaveuMcp("No pots afegir mitjans d'aquest municipi", "FORBIDDEN");
  return { edicio, espaiMunicipalId: val.espaiMunicipalId, recursos: rows };
}

interface Desat {
  revisio: number;
  duradaSegons: number;
  exportsDesactualitzats: FormatClip[];
  adoptaAmbit: boolean;
}

async function desaEdicio(p: PeticioMcp, row: ProjecteDetallRow, revisio: number, edicio: Edicio, espaiFinal: string | null, recursos: RecursOpRow[], meta: { titol?: string; descripcio?: string | null }): Promise<Desat> {
  const data: Prisma.VideoProjecteUncheckedUpdateManyInput = {
    revisio: { increment: 1 },
    editorId: p.user.id,
    editatAt: new Date(),
    edicio: edicio as unknown as Prisma.InputJsonValue,
    formatPrincipal: edicio.formatPrincipal,
    duradaSegons: duradaProjecte(edicio),
  };
  if (meta.titol !== undefined) data.titol = meta.titol;
  if (meta.descripcio !== undefined) data.descripcio = meta.descripcio || null;
  const adoptaAmbit = espaiFinal !== row.espaiMunicipalId;
  if (adoptaAmbit) {
    data.espaiMunicipalId = espaiFinal;
    if (row.visibilitat === "ORGANITZACIO") data.visibilitat = "ESPAI";
  }
  const ids = recursosDe(edicio);
  const ok = await prisma.$transaction(async (tx) => {
    const u = await tx.videoProjecte.updateMany({ where: { id: row.id, revisio }, data });
    if (!u.count) return false;
    await sincronitzaRecursos(tx, row.id, ids);
    await reobreSiAprovat(tx, row.id, p.user.id, revisio + 1, true);
    return true;
  });
  if (!ok) {
    const ara = await prisma.videoProjecte.findUnique({ where: { id: row.id }, select: { revisio: true } });
    throw new ErrorAltaveuMcp(`Algú altre ha desat el projecte mentrestant (revisió actual ${ara?.revisio ?? "?"}): torna'l a llegir i reaplica els canvis`, "CONFLICT", { revisio: ara?.revisio ?? null });
  }
  const rev = revisionsRecursos(edicio, recursos);
  const exportsDesactualitzats: FormatClip[] = [];
  for (const e of row.exportacions) {
    if (!esFormat(e.format) || exportsDesactualitzats.includes(e.format)) continue;
    if (e.estat !== "COMPLETAT" && !exportActiu(e.estat)) continue;
    if (hashRenderV2(edicio, e.format, rev) !== e.edicioHash) exportsDesactualitzats.push(e.format);
  }
  return { revisio: revisio + 1, duradaSegons: Math.round(duradaProjecte(edicio) * 100) / 100, exportsDesactualitzats, adoptaAmbit };
}

/** `editar_projecte_altaveu`: aplica operacions tipades i desa (o només simula). */
export async function editaProjecte(
  p: PeticioMcp,
  input: { projecteId: string; revisio: number; operacions: unknown; sequenciaId?: string; simula?: boolean; titol?: string; descripcio?: string | null },
) {
  const ctx = await contextMcp(p.user.id, "EDIT");
  const parsed = parseOperacions(input.operacions);
  if (!parsed.ok) throw new ErrorAltaveuMcp(parsed.error, "VALIDATION");
  const { row } = await projecteAmbAcces(ctx, input.projecteId, "EDIT");
  if (row.revisio !== input.revisio) throw new ErrorAltaveuMcp(`La revisió no coincideix (actual ${row.revisio}): torna a llegir el projecte`, "CONFLICT", { revisio: row.revisio });
  const proj = { id: row.id, espaiMunicipalId: row.espaiMunicipalId, slug: row.espaiMunicipal?.slug ?? null };
  const edicio0 = edicioDe(row.edicio, (row.formatPrincipal as FormatClip) ?? "9:16");
  const { ops, nous } = input.simula ? { ops: parsed.ops, nous: [] as string[] } : await resolTramsPle(ctx, proj, parsed.ops);
  if (input.simula && ops.some((o) => o.op === "inserir_tram_ple")) throw new ErrorAltaveuMcp("Les operacions inserir_tram_ple no es poden simular (creen mitjans)", "VALIDATION");
  const espaiCtx = row.espaiMunicipalId ?? (nous.length ? (await prisma.videoProjecte.findUnique({ where: { id: row.id }, select: { espaiMunicipalId: true } }))?.espaiMunicipalId ?? null : null);
  const rows = await recursosPerProjecte(ctx, { id: row.id, espaiMunicipalId: espaiCtx }, [...recursosDe(edicio0), ...recursosDeOperacions(ops)]);
  const ctxOps = await contextOperacions(rows, { ones: ops.some((o) => o.op === "treure_silencis"), espaiId: espaiCtx, dataPle: row.ple?.dataPle ?? null, ctx });
  const r = aplicarOOError(() => aplicaOperacions(edicio0, ops, ctxOps, { sequenciaId: input.sequenciaId }));
  const val = await validaPerProjecte(ctx, { id: row.id, espaiMunicipalId: espaiCtx }, r.e);
  const avisos = avisosManipulacio(val.edicio, ctxOps.transcripcions);
  const resum = resumEdicio(val.edicio, r.sequenciaActiva, { transcripcions: ctxOps.transcripcions, maxLinies: 30 });
  if (input.simula) return { simulacio: true, resultats: r.resultats, avisos: r.avisos, avisosManipulacio: avisos, edicio: resum };
  const desat = await desaEdicio(p, row, input.revisio, val.edicio, val.espaiMunicipalId ?? espaiCtx, val.recursos, { titol: input.titol, descripcio: input.descripcio });
  await auditaMcp(p, "ALTAVEU_MCP_EDICIO", {
    resourceId: row.id,
    espaiId: val.espaiMunicipalId ?? espaiCtx,
    details: { revisio: desat.revisio, operacions: ops.length, tipus: Array.from(new Set(ops.map((o) => o.op))).join(","), mitjansNous: nous.length, avisosManipulacio: avisos.length, proposta: row.propostaEstat ?? undefined },
  });
  return { ...desat, resultats: r.resultats, avisos: r.avisos, avisosManipulacio: avisos, edicio: resum };
}

function aplicarOOError<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (err instanceof ErrorOperacio) throw new ErrorAltaveuMcp(err.message, "VALIDATION");
    throw err;
  }
}

/** `aplicar_edicio_altaveu`: desa una edició JSON completa (validada). */
export async function aplicaEdicioCompleta(p: PeticioMcp, input: { projecteId: string; revisio: number; edicio: unknown; titol?: string; descripcio?: string | null }) {
  const ctx = await contextMcp(p.user.id, "EDIT");
  const { row } = await projecteAmbAcces(ctx, input.projecteId, "EDIT");
  if (row.revisio !== input.revisio) throw new ErrorAltaveuMcp(`La revisió no coincideix (actual ${row.revisio}): torna a llegir el projecte`, "CONFLICT", { revisio: row.revisio });
  const val = await validaPerProjecte(ctx, { id: row.id, espaiMunicipalId: row.espaiMunicipalId }, input.edicio);
  const ctxOps = await contextOperacions(val.recursos, { ctx });
  const avisos = avisosManipulacio(val.edicio, ctxOps.transcripcions);
  const desat = await desaEdicio(p, row, input.revisio, val.edicio, val.espaiMunicipalId, val.recursos, { titol: input.titol, descripcio: input.descripcio });
  await auditaMcp(p, "ALTAVEU_MCP_EDICIO", { resourceId: row.id, espaiId: val.espaiMunicipalId, details: { revisio: desat.revisio, completa: true, avisosManipulacio: avisos.length } });
  return { ...desat, avisosManipulacio: avisos, edicio: resumEdicio(val.edicio, SEQUENCIA_PRINCIPAL, { maxLinies: 30 }) };
}

// ─── Creació de projectes i propostes ─────────────────────────────────────────

interface TramPle {
  pleId: string;
  inici: number;
  fi: number;
}

/** Edició d'un o més trams d'un ple (subtítols, rètols automàtics i ganxo al primer) */
async function edicioDeTrams(ctx: ContextAltaveu, slug: string, espaiId: string, trams: TramPle[], format: FormatClip, op: { ganxo?: string; plantilla?: PlantillaSubtitolsId; subtitols?: boolean; retols?: boolean }): Promise<{ edicio: Edicio; recursos: string[]; titolPle: string | null; dataPle: Date | null }> {
  const edicions: Edicio[] = [];
  const recursos: string[] = [];
  let titolPle: string | null = null;
  let dataPle: Date | null = null;
  for (let i = 0; i < trams.length; i++) {
    const t = trams[i];
    let recursId: string;
    try {
      const { recurs } = await crearRecurs(ctx, { tipus: "PLE_MUNICIPAL", slug, pleId: t.pleId, inici: t.inici, fi: t.fi }, { espaiSlug: slug });
      recursId = recurs.id;
    } catch (err) {
      if (err instanceof ErrorFont) throw new ErrorAltaveuMcp(`Tram ${i} (${hms(t.inici)}–${hms(t.fi)}): ${err.message}`, err.codi);
      throw err;
    }
    const c = await contextPle(espaiId, t.pleId, t.inici - 1, t.fi + 1);
    if (!c.ple) throw new ErrorAltaveuMcp(`Tram ${i}: ple no trobat`, "NOT_FOUND");
    titolPle ??= c.ple.titol;
    dataPle ??= c.ple.dataPle;
    recursos.push(recursId);
    edicions.push(
      edicioPerDefecte({
        tipus: "ple",
        recursId,
        inici: t.inici,
        fi: t.fi,
        format,
        plantilla: op.plantilla,
        segments: c.segments,
        regidors: op.retols === false ? [] : c.regidors,
        subtitols: op.subtitols,
        ganxo: i === 0 ? op.ganxo || undefined : undefined,
      }),
    );
  }
  return { edicio: edicions.length === 1 ? edicions[0] : combinaEdicions(edicions), recursos, titolPle, dataPle };
}

export interface CrearProjecteInput {
  titol?: string;
  descripcio?: string;
  slug?: string;
  format?: FormatClip;
  visibilitat?: VisibilitatAltaveu;
  plantillaId?: string;
  recursos?: string[];
  ple?: { pleId: string; trams: Array<{ inici: number; fi: number }>; ganxo?: string; plantillaSubtitols?: PlantillaSubtitolsId; subtitols?: boolean; retols?: boolean };
  operacions?: unknown[];
}

interface Creacio {
  titol: string;
  descripcio?: string | null;
  edicio: Edicio;
  espaiMunicipalId: string | null;
  origenTipus: string;
  pleId?: string | null;
  plantillaId?: string | null;
  propostaEstat?: string | null;
  proposta?: Prisma.InputJsonValue;
  visibilitat?: VisibilitatAltaveu;
}

/** Valida, aplica les operacions addicionals i crea el projecte */
async function creaProjecte(p: PeticioMcp, ctx: ContextAltaveu, c: Creacio, operacions: unknown[] | undefined, accio: AuditAction): Promise<{ id: string; resultats?: unknown; avisos: string[]; avisosManipulacio: unknown[]; edicio: Edicio }> {
  let edicio = c.edicio;
  let avisos: string[] = [];
  let resultats: unknown;
  if (operacions?.length) {
    const parsed = parseOperacions(operacions);
    if (!parsed.ok) throw new ErrorAltaveuMcp(parsed.error, "VALIDATION");
    const slug = c.espaiMunicipalId ? ctx.espais.get(c.espaiMunicipalId)?.slug ?? null : null;
    const { ops } = await resolTramsPle(ctx, { id: null, espaiMunicipalId: c.espaiMunicipalId, slug }, parsed.ops);
    const rows = await recursosPerProjecte(ctx, { id: null, espaiMunicipalId: c.espaiMunicipalId }, [...recursosDe(edicio), ...recursosDeOperacions(ops)]);
    const ctxOps = await contextOperacions(rows, { ones: ops.some((o) => o.op === "treure_silencis"), espaiId: c.espaiMunicipalId, ctx });
    const r = aplicarOOError(() => aplicaOperacions(edicio, ops, ctxOps));
    edicio = r.e;
    avisos = r.avisos;
    resultats = r.resultats;
  }
  const val = await validaPerProjecte(ctx, { id: null, espaiMunicipalId: c.espaiMunicipalId }, edicio);
  const espai = val.espaiMunicipalId ?? c.espaiMunicipalId;
  if (!potCrear(ctx, espai)) throw new ErrorAltaveuMcp("No pots crear projectes en aquest àmbit", "FORBIDDEN");
  const permeses = visibilitatsPermeses(ctx, espai);
  if (c.visibilitat && !permeses.includes(c.visibilitat)) throw new ErrorAltaveuMcp(`Visibilitat no permesa (permeses: ${permeses.join(", ")})`, "VALIDATION");
  const visibilitat: VisibilitatAltaveu = c.visibilitat ?? (espai ? "ESPAI" : "PRIVAT");
  const ids = recursosDe(val.edicio);
  const nou = await prisma.$transaction(async (tx) => {
    const x = await tx.videoProjecte.create({
      data: {
        titol: c.titol.slice(0, 200),
        descripcio: c.descripcio || null,
        propietariId: p.user.id,
        espaiMunicipalId: espai,
        visibilitat,
        origenTipus: c.origenTipus,
        pleId: c.pleId ?? null,
        plantillaId: c.plantillaId ?? null,
        edicio: val.edicio as unknown as Prisma.InputJsonValue,
        formatPrincipal: val.edicio.formatPrincipal,
        duradaSegons: duradaProjecte(val.edicio),
        editorId: p.user.id,
        editatAt: new Date(),
        ...(c.propostaEstat ? { propostaEstat: c.propostaEstat, proposta: c.proposta } : {}),
      },
      select: { id: true },
    });
    await sincronitzaRecursos(tx, x.id, ids);
    return x;
  });
  const ctxOps = await contextOperacions(val.recursos, { ctx });
  const avisosM = avisosManipulacio(val.edicio, ctxOps.transcripcions);
  await auditaMcp(p, accio, { resourceId: nou.id, espaiId: espai, details: { origen: c.origenTipus, visibilitat, recursos: ids.length, operacions: operacions?.length ?? 0, ...(c.propostaEstat ? { proposta: c.propostaEstat } : {}) } });
  return { id: nou.id, resultats, avisos, avisosManipulacio: avisosM, edicio: val.edicio };
}

/** `crear_projecte_altaveu`: buit, des d'una plantilla, de mitjans o de trams d'un ple. */
export async function creaProjecteMcp(p: PeticioMcp, input: CrearProjecteInput) {
  const ctx = await contextMcp(p.user.id, "EDIT");
  const format: FormatClip = input.format ?? "9:16";
  let espaiId: string | null = null;
  if (input.slug) {
    espaiId = espaiPerSlug(ctx, input.slug);
    if (!espaiId) throw new ErrorAltaveuMcp("Municipi no trobat o sense accés a Altaveu", "NOT_FOUND");
    if (!potCrear(ctx, espaiId)) throw new ErrorAltaveuMcp("No tens permís d'edició d'Altaveu en aquest municipi", "FORBIDDEN");
  }
  const fonts = [input.plantillaId && !input.recursos?.length && !input.ple, !!input.recursos?.length, !!input.ple].filter(Boolean).length;
  if (fonts > 1 && input.ple) throw new ErrorAltaveuMcp("Tria només una font: `ple`, `recursos` o `plantillaId`", "VALIDATION");
  const plantilla = input.plantillaId ? await resolPlantilla(ctx, input.plantillaId, format) : null;
  if (input.plantillaId && !plantilla) throw new ErrorAltaveuMcp("Plantilla no trobada", "NOT_FOUND");
  if (plantilla?.espaiMunicipalId && espaiId && plantilla.espaiMunicipalId !== espaiId) throw new ErrorAltaveuMcp("La plantilla és d'un altre municipi", "AMBIT_INCOMPATIBLE");

  let c: Creacio;
  if (input.ple) {
    if (!input.slug || !espaiId) throw new ErrorAltaveuMcp("Per crear un projecte d'un ple cal `slug`", "VALIDATION");
    const x = await edicioDeTrams(ctx, input.slug, espaiId, input.ple.trams.map((t) => ({ pleId: input.ple!.pleId, ...t })), format, {
      ganxo: input.ple.ganxo,
      plantilla: input.ple.plantillaSubtitols,
      subtitols: input.ple.subtitols,
      retols: input.ple.retols,
    });
    c = { titol: input.titol || (x.titolPle ? `Tall de ${x.titolPle}` : "Projecte sense títol"), edicio: x.edicio, espaiMunicipalId: espaiId, origenTipus: input.ple.trams.length > 1 ? "SELECCIO" : "TORN", pleId: input.ple.pleId };
  } else if (input.recursos?.length) {
    const rows = await recursosPerProjecte(ctx, { id: null, espaiMunicipalId: espaiId ?? plantilla?.espaiMunicipalId ?? null }, input.recursos);
    if (rows.length !== new Set(input.recursos).size) throw new ErrorAltaveuMcp("Algun mitjà no existeix, no hi tens accés o és d'un altre municipi", "NOT_FOUND");
    const ordenats = input.recursos.map((id) => rows.find((r) => r.id === id)!).filter(Boolean);
    c = { titol: input.titol || ordenats[0]?.nom || "Projecte sense títol", edicio: edicioDesDeRecursos(ordenats, format, plantilla?.edicio), espaiMunicipalId: espaiId ?? plantilla?.espaiMunicipalId ?? null, origenTipus: plantilla ? "PLANTILLA" : "MANUAL", plantillaId: input.plantillaId };
  } else {
    c = {
      titol: input.titol || "Projecte sense títol",
      edicio: plantilla ? edicioPerDefecte({ tipus: "plantilla", plantilla: plantilla.edicio, ranures: {} }) : edicioPerDefecte({ tipus: "buit", format }),
      espaiMunicipalId: espaiId ?? plantilla?.espaiMunicipalId ?? null,
      origenTipus: plantilla ? "PLANTILLA" : "MANUAL",
      plantillaId: input.plantillaId,
    };
  }
  c.descripcio = input.descripcio;
  c.visibilitat = input.visibilitat;
  const r = await creaProjecte(p, ctx, c, input.operacions, "ALTAVEU_MCP_PROJECTE_CREATE");
  const nou = await prisma.videoProjecte.findUniqueOrThrow({ where: { id: r.id }, select: { revisio: true, espaiMunicipal: { select: { slug: true } } } });
  return {
    projecteId: r.id,
    revisio: nou.revisio,
    url: `${p.origin}${urlProjecte({ id: r.id, espaiMunicipal: nou.espaiMunicipal }, { municipiOnly: ctx.municipiOnly })}`,
    ...(r.resultats ? { resultats: r.resultats } : {}),
    avisos: r.avisos,
    avisosManipulacio: r.avisosManipulacio,
    edicio: resumEdicio(r.edicio, SEQUENCIA_PRINCIPAL, { maxLinies: 20 }),
  };
}

/** `proposar_video_altaveu`: crea projectes en estat de PROPOSTA (pendents de revisió humana). */
export async function proposaVideos(p: PeticioMcp, input: { slug: string; propostes: PropostaInput[] }) {
  const ctx = await contextMcp(p.user.id, "EDIT");
  const espaiId = espaiPerSlug(ctx, input.slug);
  if (!espaiId) throw new ErrorAltaveuMcp("Municipi no trobat o sense accés a Altaveu", "NOT_FOUND");
  if (!potCrear(ctx, espaiId)) throw new ErrorAltaveuMcp("No tens permís d'edició d'Altaveu en aquest municipi", "FORBIDDEN");
  const creades = [];
  for (let k = 0; k < input.propostes.length; k++) {
    const pr = input.propostes[k];
    const format = pr.format ?? "9:16";
    try {
      const x = await edicioDeTrams(ctx, input.slug, espaiId, pr.trams, format, { ganxo: pr.ganxo, plantilla: pr.plantillaSubtitols, subtitols: pr.subtitols, retols: pr.retols });
      const ops: unknown[] = [];
      for (const t of pr.titols ?? []) ops.push({ op: "afegir_text", text: t.text, inici: t.inici, durada: t.durada, ...(t.funcio ? { funcio: t.funcio } : {}) });
      if (pr.textPublicacio) ops.push({ op: "publicacio", text: pr.textPublicacio });
      ops.push(...(pr.operacions ?? []));
      const plens = new Set(pr.trams.map((t) => t.pleId));
      const r = await creaProjecte(
        p,
        ctx,
        {
          titol: pr.titol,
          descripcio: pr.justificacio.slice(0, 2000),
          edicio: x.edicio,
          espaiMunicipalId: espaiId,
          origenTipus: "MCP",
          pleId: plens.size === 1 ? pr.trams[0].pleId : null,
          propostaEstat: "PENDENT",
          proposta: dadesProposta(pr, p.apiKeyId) as unknown as Prisma.InputJsonValue,
          visibilitat: "ESPAI",
        },
        ops,
        "ALTAVEU_MCP_PROPOSTA",
      );
      creades.push({
        titol: pr.titol,
        projecteId: r.id,
        revisio: 0,
        durada: Math.round(duradaProjecte(r.edicio) * 10) / 10,
        url: `${p.origin}${urlProjecte({ id: r.id, espaiMunicipal: { slug: input.slug } }, { municipiOnly: ctx.municipiOnly })}`,
        avisos: r.avisos,
        avisosManipulacio: r.avisosManipulacio,
      });
    } catch (err) {
      if (err instanceof ErrorAltaveuMcp) creades.push({ titol: pr.titol, error: err.message, codi: err.codi });
      else throw err;
    }
  }
  return {
    propostes: creades,
    nota: "Les propostes queden PENDENTS: una persona del municipi les ha d'acceptar (passen a esborrany) o descartar des d'Altaveu. Mentre són pendents no es poden exportar.",
  };
}

export async function llistaPropostes(ctx: ContextAltaveu, f: { slug?: string; estat?: "PENDENT" | "ACCEPTADA" | "DESCARTADA" | "totes"; limit?: number }, origin: string) {
  const and: Prisma.VideoProjecteWhereInput[] = [filtreProjectesVisibles(ctx), f.estat && f.estat !== "totes" ? { propostaEstat: f.estat } : { propostaEstat: { not: null } }];
  if (f.slug) {
    const espaiId = espaiPerSlug(ctx, f.slug);
    if (!espaiId) return { propostes: [] };
    and.push({ espaiMunicipalId: espaiId });
  }
  const rows = await prisma.videoProjecte.findMany({
    where: { AND: and },
    select: { id: true, titol: true, propostaEstat: true, proposta: true, estat: true, duradaSegons: true, formatPrincipal: true, revisio: true, createdAt: true, espaiMunicipal: { select: { slug: true, nom: true } }, propietari: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: Math.min(100, Math.max(1, f.limit ?? 30)),
  });
  return {
    propostes: rows.map((r) => {
      const d = (r.proposta ?? {}) as Record<string, unknown>;
      return {
        projecteId: r.id,
        titol: r.titol,
        estat: r.propostaEstat,
        estatProjecte: r.estat,
        municipi: r.espaiMunicipal?.nom ?? null,
        format: r.formatPrincipal,
        durada: Math.round(r.duradaSegons * 10) / 10,
        revisio: r.revisio,
        justificacio: d.justificacio ?? null,
        public: d.public ?? null,
        xarxes: d.xarxes ?? [],
        textPublicacio: d.textPublicacio ?? null,
        resolta: d.resoltaAt ? { at: d.resoltaAt, motiu: d.motiu ?? null } : null,
        creadaPer: r.propietari?.name ?? null,
        creadaAt: r.createdAt.toISOString(),
        url: `${origin}${urlProjecte({ id: r.id, espaiMunicipal: r.espaiMunicipal }, { municipiOnly: ctx.municipiOnly })}`,
      };
    }),
  };
}

// ─── Recursos ─────────────────────────────────────────────────────────────────

export async function llistaRecursos(ctx: ContextAltaveu, f: { projecteId?: string; slug?: string; q?: string; tipus?: "VIDEO" | "AUDIO" | "IMATGE"; origen?: string; limit?: number }) {
  const and: Prisma.VideoRecursWhereInput[] = [];
  if (f.projecteId) {
    const { row } = await projecteAmbAcces(ctx, f.projecteId, "VIEW");
    and.push({ projectes: { some: { projecteId: row.id } } });
  } else and.push(filtreRecursosVisibles(ctx));
  if (f.slug) {
    const espaiId = espaiPerSlug(ctx, f.slug);
    if (!espaiId) return { recursos: [] };
    and.push({ OR: [{ espaiMunicipalId: espaiId }, { origenTipus: "BIBLIOTECA" }] });
  }
  if (f.tipus) and.push({ tipus: f.tipus });
  if (f.origen) and.push({ origenTipus: f.origen });
  const q = f.q?.trim().slice(0, 120);
  if (q) and.push({ nom: { contains: q, mode: "insensitive" } });
  and.push({ estat: { not: "ARXIVAT" } });
  const rows = await prisma.videoRecurs.findMany({
    where: { AND: and },
    select: { ...SELECT_RECURS_OP, transcripcio: false, parla: false, onaPath: false, espaiMunicipal: { select: { slug: true } }, progres: true, fase: true, error: true, origenMeta: true },
    orderBy: [{ usatAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    take: Math.min(200, Math.max(1, f.limit ?? 50)),
  });
  const ambTrans = new Set(
    (await prisma.videoRecurs.findMany({ where: { id: { in: rows.map((r) => r.id) }, transcripcio: { not: Prisma.DbNull } }, select: { id: true } }).catch(() => [])).map((x) => x.id),
  );
  return {
    recursos: rows.map((r) => ({
      id: r.id,
      nom: r.nom,
      tipus: r.tipus,
      origen: r.origenTipus,
      estat: r.estat,
      ...(r.estat !== "LLEST" ? { progres: r.progres, fase: r.fase, error: r.error } : {}),
      municipi: r.espaiMunicipal?.slug ?? null,
      interval: r.origenInici != null && r.origenFi != null ? [r.origenInici, r.origenFi] : null,
      durada: r.durada,
      mida: r.amplada && r.alcada ? `${r.amplada}x${r.alcada}` : null,
      pleId: r.pleId,
      transcripcio: ambTrans.has(r.id) || r.origenTipus === "PLE_MUNICIPAL",
    })),
  };
}

export async function afegeixRecursMcp(p: PeticioMcp, input: { origen: OrigenRecursInput; projecteId?: string; slug?: string; nom?: string }) {
  const ctx = await contextMcp(p.user.id, "EDIT");
  let espaiId: string | null = null;
  if (input.slug) {
    espaiId = espaiPerSlug(ctx, input.slug);
    if (!espaiId) throw new ErrorAltaveuMcp("Municipi no trobat o sense accés a Altaveu", "NOT_FOUND");
  }
  if (input.projecteId) {
    const { row } = await projecteAmbAcces(ctx, input.projecteId, "EDIT");
    espaiId ??= row.espaiMunicipalId;
    if (row.espaiMunicipalId && espaiId !== row.espaiMunicipalId) throw new ErrorAltaveuMcp("No es poden barrejar mitjans de dos municipis en un mateix projecte", "AMBIT_INCOMPATIBLE");
  }
  if (input.origen.tipus === "PLE_MUNICIPAL") espaiId = espaiPerSlug(ctx, input.origen.slug);
  if (input.origen.tipus !== "BIBLIOTECA" && input.origen.tipus !== "PLE_PARLAMENT" && !potImportar(ctx, input.origen.tipus, espaiId)) {
    throw new ErrorAltaveuMcp(input.origen.tipus === "YOUTUBE" ? "No tens permís per importar vídeos de YouTube" : input.origen.tipus === "DRIVE" ? "No tens permís per importar fitxers del Drive" : "No tens permís per afegir mitjans en aquest àmbit", "FORBIDDEN");
  }
  let recurs: VideoRecurs;
  let reutilitzat: boolean;
  try {
    ({ recurs, reutilitzat } = await crearRecurs(ctx, input.origen, { espaiSlug: input.slug ?? (input.origen.tipus === "PLE_MUNICIPAL" ? input.origen.slug : null), projecteId: input.projecteId ?? null, nom: input.nom }));
  } catch (err) {
    if (err instanceof ErrorFont) throw new ErrorAltaveuMcp(err.message, err.codi, err.extra ?? {});
    const e = err as { message?: string };
    if (typeof e?.message === "string" && e.message.startsWith("NotImplemented")) throw new ErrorAltaveuMcp("La importació d'aquest origen encara no està disponible", "NOT_IMPLEMENTED");
    throw err;
  }
  await auditaMcp(p, "ALTAVEU_MCP_RECURS_CREATE", { resourceId: input.projecteId ?? null, espaiId: recurs.espaiMunicipalId, details: { recursId: recurs.id, origen: input.origen.tipus, reutilitzat } });
  return {
    recursId: recurs.id,
    nom: recurs.nom,
    tipus: recurs.tipus,
    estat: recurs.estat,
    reutilitzat,
    interval: recurs.origenInici != null && recurs.origenFi != null ? [recurs.origenInici, recurs.origenFi] : null,
    nota: recurs.estat === "LLEST" ? "Mitjà llest" : "El mitjà s'està preparant: ja el pots inserir a l'edició; per exportar cal que estigui LLEST (consulta llistar_recursos_altaveu).",
  };
}

/** Transcripció d'un recurs (si el pot veure directament o a través d'un projecte visible). */
export async function transcripcioDeRecurs(ctx: ContextAltaveu, input: { recursId: string; projecteId?: string; inici?: number; fi?: number }) {
  const noTrobat = new ErrorAltaveuMcp("Mitjà no trobat", "NOT_FOUND");
  if (!ID_RE.test(input.recursId)) throw noTrobat;
  const r = await prisma.videoRecurs.findUnique({ where: { id: input.recursId }, select: { ...SELECT_RECURS_OP, propietariId: true, visibilitat: true } });
  if (!r) throw noTrobat;
  let visible = nivellRecurs(ctx, r) !== "NONE";
  if (!visible && input.projecteId) {
    const { row } = await projecteAmbAcces(ctx, input.projecteId, "VIEW");
    visible = row.recursos.some((x) => x.recurs.id === r.id);
  }
  if (!visible) throw noTrobat;
  // Seguretat (S12): sense el permís municipal `plens`, cap transcripció de ple
  if (!transcripcioVisible(ctx, r)) throw new ErrorAltaveuMcp("No tens accés als plens d'aquest municipi", "FORBIDDEN");
  const segs = (await transcripcioRecurs(r)).filter((s) => (input.inici == null || s.end >= input.inici) && (input.fi == null || s.start <= input.fi));
  let regidors = new Map<string, string>();
  if (r.espaiMunicipalId) {
    const c = await carregarConsistori(r.espaiMunicipalId);
    regidors = new Map(regidorsContext(c, null).map((x) => [x.id, `${x.nom}${x.grup ? ` (${x.grup.sigles || x.grup.nom})` : ""}`]));
  }
  return { recursId: r.id, nom: r.nom, interval: r.origenInici != null && r.origenFi != null ? [r.origenInici, r.origenFi] : null, ...liniesTranscripcio(segs, regidors) };
}

function liniesTranscripcio(segs: SegmentContext[], regidors: Map<string, string>) {
  const MAX = 60_000;
  let text = "";
  let tallat = false;
  for (const s of segs) {
    const qui = s.regidorId ? regidors.get(s.regidorId) ?? s.regidorId : s.speaker ? `Veu ${s.speaker}` : "?";
    const l = `[${s.start.toFixed(1)}–${s.end.toFixed(1)}] ${qui}: ${s.text.trim()}\n`;
    if (text.length + l.length > MAX) {
      tallat = true;
      break;
    }
    text += l;
  }
  return {
    format: "[inici–fi en segons del recurs/ple] Qui (grup): text. Els temps són els que cal fer servir a entrada/sortida, trams i cites.",
    segments: segs.length,
    text,
    ...(tallat ? { avis: "Transcripció retallada: demana un rang més curt (inici/fi)" } : {}),
  };
}

// ─── Plens ────────────────────────────────────────────────────────────────────

/** Espai d'un ple amb accés: Altaveu (≥ VIEW) a l'espai i permís de plens (VIEW) com a membre. */
export async function espaiPle(ctx: ContextAltaveu, user: { id: string }, slug: string): Promise<string> {
  const espaiId = espaiPerSlug(ctx, slug);
  if (!espaiId) throw new ErrorAltaveuMcp("Municipi no trobat o sense accés a Altaveu", "NOT_FOUND");
  const u = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true, municipiOnly: true } });
  const a = u ? await getMunicipiAccess({ id: user.id, role: u.role, municipiOnly: u.municipiOnly }, slug) : null;
  if (!a || !canEnterMunicipi(a) || !(a.membre || a.clioAdmin)) throw new ErrorAltaveuMcp("Municipi no trobat o sense accés", "NOT_FOUND");
  if (!canMunicipi(a, "plens", "VIEW")) throw new ErrorAltaveuMcp("No tens accés als plens d'aquest municipi", "FORBIDDEN");
  return espaiId;
}

export async function transcripcioDePle(ctx: ContextAltaveu, user: { id: string }, input: { slug: string; pleId: string; inici?: number; fi?: number }) {
  const espaiId = await espaiPle(ctx, user, input.slug);
  const ple = await prisma.municipiPle.findFirst({ where: { id: input.pleId, espaiId }, select: { id: true, titol: true, dataPle: true, periodeAny: true, periodeMes: true, duradaSegons: true, youtubeUrl: true, transcripcio: true, parlantsRegidors: true, segmentsRegidors: true } });
  if (!ple) throw new ErrorAltaveuMcp("Ple no trobat", "NOT_FOUND");
  const a = Math.max(0, input.inici ?? 0);
  const b = input.fi ?? a + 1800;
  if (b - a > 3600) throw new ErrorAltaveuMcp("Demana com a màxim una hora de transcripció per crida", "VALIDATION");
  const [{ segments }, c] = await Promise.all([segmentsContext(ple, a, b), carregarConsistori(espaiId)]);
  const regidors = new Map(regidorsContext(c, dataPleDe(ple)).map((x) => [x.id, `${x.nom}${x.grup ? ` (${x.grup.sigles || x.grup.nom})` : ""}`]));
  return { pleId: ple.id, titol: ple.titol, data: ple.dataPle?.toISOString().slice(0, 10) ?? null, duradaPle: ple.duradaSegons, teVideo: !!ple.youtubeUrl, rang: [a, b], ...liniesTranscripcio(segments, regidors) };
}

export async function cercaMomentsPle(ctx: ContextAltaveu, user: { id: string }, input: { slug: string; query: string; pleId?: string; limit?: number }) {
  const espaiId = await espaiPle(ctx, user, input.slug);
  const r = await cercaPlens(espaiId, input.query, { pleId: input.pleId ?? null, limit: input.limit ?? 20, tipus: ["transcripcio", "analisi"] }, { potDecrets: false });
  return {
    mode: r.mode,
    resultats: r.hits
      .filter((h) => h.pleId)
      .map((h) => ({ pleId: h.pleId, ple: h.titol, data: h.dataPle?.slice(0, 10) ?? null, tipus: h.tipus, inici: h.inici, fi: h.fi, qui: h.regidor ? `${h.regidor.nom}${h.regidor.grupNom ? ` (${h.regidor.grupNom})` : ""}` : h.parlant, regidorId: h.regidor?.id ?? null, text: h.text, score: Math.round(h.score * 100) / 100 })),
  };
}

export async function suggereixClipsPle(ctx: ContextAltaveu, user: { id: string }, input: { slug: string; pleId: string; duradaMin?: number; duradaMax?: number; max?: number }) {
  const espaiId = await espaiPle(ctx, user, input.slug);
  const ple = await prisma.municipiPle.findFirst({ where: { id: input.pleId, espaiId }, select: { id: true, titol: true, dataPle: true, periodeAny: true, periodeMes: true, youtubeUrl: true, analisi: true, transcripcio: true, parlantsRegidors: true, segmentsRegidors: true } });
  if (!ple) throw new ErrorAltaveuMcp("Ple no trobat", "NOT_FOUND");
  const an = normalitzaAnalisi(ple.analisi);
  const [{ segments }, c, grups] = await Promise.all([segmentsContext(ple, 0, Number.MAX_SAFE_INTEGER), carregarConsistori(espaiId), prisma.municipiGrup.findMany({ where: { espaiId }, select: { id: true, nom: true, sigles: true } })]);
  const nomGrup = new Map(grups.map((g) => [g.id, g.sigles || g.nom]));
  const regidors = new Map(regidorsContext(c, dataPleDe(ple)).map((x) => [x.id, `${x.nom}${x.grup ? ` (${x.grup.sigles || x.grup.nom})` : ""}`]));
  const evidencies = an ? evidenciesAnalisi(an.analisi, { grup: (id) => nomGrup.get(id) ?? null }) : [];
  const candidats = candidatsClips(evidencies, segments, {
    duradaMin: input.duradaMin,
    duradaMax: input.duradaMax,
    max: input.max,
    nomDe: (s) => (s.regidorId ? regidors.get(s.regidorId) ?? null : s.speaker ? `Veu ${s.speaker}` : null),
  });
  return {
    pleId: ple.id,
    titol: ple.titol,
    data: ple.dataPle?.toISOString().slice(0, 10) ?? null,
    teVideo: !!ple.youtubeUrl,
    teAnalisi: !!an,
    teTranscripcio: segments.length > 0,
    candidats,
    ...(an ? {} : { avis: "Aquest ple no té anàlisi IA acceptada: fes servir cercar_moments_plens_altaveu o transcripcio_altaveu per triar els moments" }),
    seguentPas: "Per crear-ne un vídeo: proposar_video_altaveu amb els trams triats (pleId, inici, fi)",
  };
}

export async function cercaParaulaMcp(ctx: ContextAltaveu, input: { q: string; projecteId?: string; limit?: number }) {
  let espaiMunicipalId: string | null | undefined;
  if (input.projecteId) espaiMunicipalId = (await projecteAmbAcces(ctx, input.projecteId, "VIEW")).row.espaiMunicipalId;
  return cercaParaula(ctx, input.q, { espaiMunicipalId, limit: input.limit });
}

// ─── Exportacions ─────────────────────────────────────────────────────────────

export async function exportaProjecteMcp(p: PeticioMcp, input: { projecteId: string; revisio: number; sortides: Array<{ format: FormatClip; preset: PresetExportId }>; sequenciaId?: string | null }) {
  const ctx = await contextMcp(p.user.id, "EDIT");
  await projecteAmbAcces(ctx, input.projecteId, "EDIT");
  for (const s of input.sortides) if (!(PRESET_EXPORT_IDS as readonly string[]).includes(s.preset)) throw new ErrorAltaveuMcp(`Preset desconegut: ${s.preset}`, "VALIDATION");
  const pr = await prisma.videoProjecte.findUniqueOrThrow({ where: { id: input.projecteId }, select: { ...PROJECTE_EXPORT_SELECT, revisio: true, exportarEnLlest: true } });
  if (pr.revisio !== input.revisio) throw new ErrorAltaveuMcp(`L'edició ha canviat (revisió actual ${pr.revisio})`, "CONFLICT", { revisio: pr.revisio });
  const bloqueig = await comprovaAprovacioExport(pr, sessioDe(p), null);
  if (bloqueig) {
    const body = (await bloqueig.json().catch(() => ({}))) as { error?: string; code?: string; estat?: string };
    throw new ErrorAltaveuMcp(`${body.error ?? "Cal aprovació"}. Flux G2: envia'l a revisió i espera que algú amb permís d'aprovar l'aprovi.`, body.code ?? "APROVACIO_REQUERIDA", { estat: body.estat });
  }
  const edicio = edicioDe(pr.edicio, (pr.formatPrincipal as FormatClip) ?? "9:16");
  const estat = await comprovaRecursos(pr, edicio);
  if ("resposta" in estat) {
    const body = (await estat.resposta.json().catch(() => ({}))) as { error?: string; code?: string };
    throw new ErrorAltaveuMcp(body.error ?? "No es pot exportar", body.code ?? "CONFLICT");
  }
  const avui = new Date();
  avui.setHours(0, 0, 0, 0);
  const fetes = await prisma.videoExport.count({ where: { autorId: p.user.id, tipus: "FINAL", createdAt: { gte: avui } } });
  if (fetes + input.sortides.length > quotaDiaria()) throw new ErrorAltaveuMcp("Has arribat al límit d'exportacions d'avui", "RATE_LIMITED");
  const sortides = input.sortides.filter((s, i) => input.sortides.findIndex((x) => x.format === s.format && x.preset === s.preset) === i) as SortidaExport[];
  let ids: string[] = [];
  let enEspera = false;
  if (estat.esperant) {
    const actuals = (Array.isArray(pr.exportarEnLlest) ? pr.exportarEnLlest : []) as unknown as SortidaExport[];
    const noves = sortides.filter((s) => !actuals.some((a) => a.format === s.format && a.preset === s.preset));
    await prisma.videoProjecte.update({ where: { id: pr.id }, data: { exportarEnLlest: [...actuals, ...noves] as unknown as Prisma.InputJsonValue } });
    enEspera = true;
  } else ids = await crearExportacions(pr, p.user.id, sortides, "FINAL", input.sequenciaId ?? null);
  await auditaMcp(p, "ALTAVEU_MCP_EXPORT", { resourceId: pr.id, espaiId: pr.espaiMunicipalId, details: { sortides: sortides.map((s) => `${s.format}:${s.preset}`).join(","), exportacions: ids.join(","), enEspera } });
  const resums = ids.length ? await resumsDe(ids, pr) : [];
  return {
    exportacions: resums.map((e) => resumExportMcp(e, p.origin)),
    ...(enEspera ? { enEspera: sortides, nota: "Algun mitjà encara s'està preparant: l'exportació començarà sola quan estiguin llestos." } : {}),
  };
}

function resumExportMcp(e: { id: string; format: string; preset: string; estat: string; progres: number; fase: string | null; error: string | null; posicioCua: number | null; desactualitzada: boolean; descarregaUrl: string | null; srtUrl: string | null; durada: number | null; mida: number | null; nomFitxer: string; createdAt: string; sequenciaId?: string | null }, origin: string) {
  return {
    id: e.id,
    format: e.format,
    preset: e.preset,
    estat: e.estat,
    progres: e.progres,
    ...(e.fase ? { fase: e.fase } : {}),
    ...(e.error ? { error: e.error } : {}),
    ...(e.posicioCua ? { posicioCua: e.posicioCua } : {}),
    desactualitzada: e.desactualitzada,
    durada: e.durada,
    mida: e.mida,
    nomFitxer: e.nomFitxer,
    ...(e.sequenciaId ? { sequenciaId: e.sequenciaId } : {}),
    descarrega: e.descarregaUrl ? `${origin}${e.descarregaUrl}` : null,
    subtitols: e.srtUrl ? `${origin}${e.srtUrl}` : null,
    creada: e.createdAt,
  };
}

export async function estatExportacions(ctx: ContextAltaveu, input: { projecteId?: string; exportId?: string }, origin: string) {
  let projecteId = input.projecteId;
  if (input.exportId) {
    if (!ID_RE.test(input.exportId)) throw new ErrorAltaveuMcp("Exportació no trobada", "NOT_FOUND");
    const e = await prisma.videoExport.findUnique({ where: { id: input.exportId }, select: { projecteId: true } });
    if (!e) throw new ErrorAltaveuMcp("Exportació no trobada", "NOT_FOUND");
    projecteId = e.projecteId;
  }
  if (!projecteId) throw new ErrorAltaveuMcp("Cal `projecteId` o `exportId`", "VALIDATION");
  try {
    await projecteAmbAcces(ctx, projecteId, "VIEW");
  } catch (err) {
    if (input.exportId && err instanceof ErrorAltaveuMcp && err.codi === "NOT_FOUND") throw new ErrorAltaveuMcp("Exportació no trobada", "NOT_FOUND");
    throw err;
  }
  const pr = await prisma.videoProjecte.findUniqueOrThrow({ where: { id: projecteId }, select: { ...PROJECTE_EXPORT_SELECT, exportarEnLlest: true, propostaEstat: true, estat: true } });
  const rows = await prisma.videoExport.findMany({ where: { projecteId, tipus: "FINAL", ...(input.exportId ? { id: input.exportId } : {}) }, select: { id: true }, orderBy: { createdAt: "desc" }, take: 30 });
  const resums = await resumsDe(rows.map((r) => r.id), pr);
  return {
    projecteId,
    estatProjecte: pr.estat,
    ...(pr.propostaEstat === "PENDENT" ? { avis: "És una proposta pendent: no es pot exportar fins que algú l'accepti" } : {}),
    enEspera: Array.isArray(pr.exportarEnLlest) ? pr.exportarEnLlest : [],
    exportacions: resums.map((e) => resumExportMcp(e, origin)),
    nota: "Els enllaços de descàrrega necessiten la sessió de Clio de l'usuari (obre'ls al navegador).",
  };
}
