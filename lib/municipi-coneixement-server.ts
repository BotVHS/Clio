/**
 * Base de Coneixement del municipi — part de servidor (BD, fitxers, cerca i
 * extracció de metadades amb IA). NOMÉS servidor. Contracte:
 * lib/municipi-coneixement-api.ts. Compartit per l'API (/api/municipi/[slug]/coneixement)
 * i l'MCP (lib/mcp-tools-mocions.ts): l'auditoria la fa qui crida.
 */

import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { ensureDir, resolvePhysicalPath } from "./drive-storage";
import { extreureText } from "./municipi-plens-documents";
import { safeParseJson } from "./llm";
import { decretsLLM, proveidorDecrets } from "./runpod-llm";
import { preferenciaIaEspai } from "./municipi-ia-config";
import {
  COMPLIMENTS_MOCIO,
  ORIGENS_MOCIO,
  RESULTATS_MOCIO,
  SENTITS_VOT,
  TIPUS_ESMENA,
  TIPUS_MOCIO,
  TIPUS_TEXT_CONEIXEMENT,
  normalitzaEtiquetes,
  type EsmenaMocio,
  type ExtraccioMocio,
  type FacetesMocions,
  type FacetesTextos,
  type GrupMunicipi,
  type MocioArxiu,
  type MocioArxiuDetall,
  type MocioArxiuInput,
  type ResultatMocio,
  type ResumConeixement,
  type TextConeixement,
  type TextConeixementDetall,
  type TextConeixementInput,
  type TipusMocio,
  type TipusTextConeixement,
  type VotGrup,
} from "./municipi-coneixement-api";

export class ConeixementError extends Error {}

export const EXT_PERMESES = [".pdf", ".docx", ".txt", ".md"];
export const CONEIXEMENT_MAX_BYTES = 25 * 1024 * 1024;
const MAX_TEXT = 600_000;

export interface FitxerPujat {
  nom: string;
  buffer: Buffer;
}

// ─── Utilitats ────────────────────────────────────────────────────────────────

const enLlista = <T extends string>(llista: readonly T[], v: unknown, defecte: T): T => ((llista as readonly string[]).includes(String(v)) ? (v as T) : defecte);

function dataOpcional(v: string | null | undefined): Date | null | undefined {
  if (v === undefined) return undefined;
  if (!v) return null;
  const d = new Date(v);
  if (isNaN(d.getTime())) throw new ConeixementError(`Data no vàlida: ${v}`);
  return d;
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const netNom = (n: string) => path.basename(n).replace(/[\u0000-\u001f"\\/]/g, "_").slice(0, 200) || "document";

async function desarFitxer(espaiId: string, carpeta: string, f: FitxerPujat): Promise<{ rel: string; text: string; pagines: number | null; mimeType: string; mida: number }> {
  const ext = path.extname(f.nom).toLowerCase();
  if (!EXT_PERMESES.includes(ext)) throw new ConeixementError("Format no suportat (PDF, DOCX, TXT o MD)");
  if (!f.buffer.length) throw new ConeixementError("El fitxer és buit");
  if (f.buffer.length > CONEIXEMENT_MAX_BYTES) throw new ConeixementError("El fitxer supera 25 MB");
  if (ext === ".pdf" && f.buffer.subarray(0, 5).toString("latin1") !== "%PDF-") throw new ConeixementError("El fitxer no és un PDF vàlid");
  let text = "";
  let pagines: number | null = null;
  try {
    const r = await extreureText(ext, f.buffer);
    text = r.text.slice(0, MAX_TEXT);
    pagines = r.pagines;
  } catch (err) {
    logger.warn({ err: err instanceof Error ? err.message : String(err) }, "[coneixement] no s'ha pogut extreure el text");
  }
  const mimeType = ext === ".pdf" ? "application/pdf" : ext === ".docx" ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "text/plain; charset=utf-8";
  const rel = path.join("plens", espaiId, carpeta, `${crypto.randomUUID()}${ext}`);
  const abs = resolvePhysicalPath(rel);
  await ensureDir(abs);
  await fs.writeFile(abs, f.buffer);
  return { rel, text, pagines, mimeType, mida: f.buffer.length };
}

/** Extreu el text d'un fitxer sense desar-lo (per a l'extracció de metadades). */
export async function textDeFitxer(f: FitxerPujat): Promise<string> {
  const ext = path.extname(f.nom).toLowerCase();
  if (!EXT_PERMESES.includes(ext)) throw new ConeixementError("Format no suportat (PDF, DOCX, TXT o MD)");
  if (f.buffer.length > CONEIXEMENT_MAX_BYTES) throw new ConeixementError("El fitxer supera 25 MB");
  const r = await extreureText(ext, f.buffer);
  return r.text.slice(0, MAX_TEXT);
}

async function noms(ids: Array<string | null>): Promise<Map<string, string>> {
  const unics = Array.from(new Set(ids.filter((x): x is string => !!x)));
  if (!unics.length) return new Map();
  const us = await prisma.user.findMany({ where: { id: { in: unics } }, select: { id: true, name: true } });
  return new Map(us.map((u) => [u.id, u.name]));
}

/** Text sense accents i en minúscules (cerca). */
export function normalitza(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

const STOP = new Set(
  "a al als amb de del dels el els en es i la les per que una un uns unes o ni no sobre seu seva seus seves com mes pel pels aquest aquesta aquests aquestes entre fins sense ha han hi ho lo nos ens li dels ajuntament municipi municipal mocio grup ple acord acords instar".split(" ")
);

export function paraulesClau(s: string): string[] {
  return Array.from(new Set(normalitza(s).split(/[^a-z0-9·]+/).filter((w) => w.length > 2 && !STOP.has(w)))).slice(0, 60);
}

/** Puntuació simple per coincidència de paraules (títol i tema pesen més). */
export function puntua(consulta: string[], camps: { fort: string; feble: string }): number {
  if (!consulta.length) return 0;
  const fort = normalitza(camps.fort);
  const feble = normalitza(camps.feble);
  let p = 0;
  for (const w of consulta) {
    if (fort.includes(w)) p += 3;
    else if (feble.includes(w)) p += 1;
  }
  return Math.round((p / (consulta.length * 3)) * 100) / 100;
}

// ─── Textos ───────────────────────────────────────────────────────────────────

const SEL_TEXT = {
  id: true, titol: true, tipus: true, tema: true, etiquetes: true, descripcio: true, font: true, data: true, caracters: true, pagines: true,
  nomFitxer: true, mimeType: true, mida: true, path: true, origen: true, autorId: true, createdAt: true, updatedAt: true,
} satisfies Prisma.MunicipiConeixementTextSelect;
type FilaText = Prisma.MunicipiConeixementTextGetPayload<{ select: typeof SEL_TEXT }> & { text?: string };

function serialitzarText(t: FilaText, autors: Map<string, string>, extracte: string): TextConeixement {
  return {
    id: t.id,
    titol: t.titol,
    tipus: enLlista(TIPUS_TEXT_CONEIXEMENT, t.tipus, "ALTRE"),
    tema: t.tema,
    etiquetes: t.etiquetes,
    descripcio: t.descripcio,
    font: t.font,
    data: iso(t.data),
    caracters: t.caracters,
    pagines: t.pagines,
    teFitxer: !!t.path,
    nomFitxer: t.nomFitxer,
    mimeType: t.mimeType,
    mida: t.mida,
    origen: t.origen === "MCP" ? "MCP" : "APP",
    autorNom: t.autorId ? autors.get(t.autorId) ?? null : null,
    extracte,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  };
}

/** Extractes dels textos (primers 280 caràcters) sense carregar els textos sencers. */
async function extractesTextos(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const rows = await prisma.$queryRaw<Array<{ id: string; e: string }>>`SELECT "id", left("text", 280) AS e FROM "MunicipiConeixementText" WHERE "id" = ANY(${ids})`;
  return new Map(rows.map((r) => [r.id, r.e.replace(/\s+/g, " ").trim()]));
}

export interface FiltresTextos {
  q?: string | null;
  tipus?: string | null;
  tema?: string | null;
  etiqueta?: string | null;
  limit?: number;
}

export async function llistarTextos(espaiId: string, f: FiltresTextos = {}): Promise<{ items: TextConeixement[]; facetes: FacetesTextos }> {
  const where: Prisma.MunicipiConeixementTextWhereInput = { espaiId };
  if (f.tipus) where.tipus = f.tipus;
  if (f.tema) where.tema = { equals: f.tema, mode: "insensitive" };
  if (f.etiqueta) where.etiquetes = { has: f.etiqueta.toLowerCase() };
  if (f.q?.trim()) {
    const q = f.q.trim();
    where.OR = [
      { titol: { contains: q, mode: "insensitive" } },
      { tema: { contains: q, mode: "insensitive" } },
      { descripcio: { contains: q, mode: "insensitive" } },
      { text: { contains: q, mode: "insensitive" } },
      { etiquetes: { has: q.toLowerCase() } },
    ];
  }
  const [rows, totes] = await Promise.all([
    prisma.municipiConeixementText.findMany({ where, orderBy: { updatedAt: "desc" }, take: Math.min(f.limit ?? 500, 1000), select: SEL_TEXT }),
    prisma.municipiConeixementText.findMany({ where: { espaiId }, select: { tipus: true, tema: true, etiquetes: true } }),
  ]);
  const [autors, extractes] = await Promise.all([noms(rows.map((r) => r.autorId)), extractesTextos(rows.map((r) => r.id))]);
  const perTipus: FacetesTextos["perTipus"] = {};
  for (const t of totes) {
    const k = enLlista(TIPUS_TEXT_CONEIXEMENT, t.tipus, "ALTRE");
    perTipus[k] = (perTipus[k] ?? 0) + 1;
  }
  return {
    items: rows.map((r) => serialitzarText(r, autors, extractes.get(r.id) ?? "")),
    facetes: {
      temes: unicsOrdenats(totes.map((t) => t.tema)),
      etiquetes: unicsOrdenats(totes.flatMap((t) => t.etiquetes)),
      perTipus,
    },
  };
}

function unicsOrdenats(v: Array<string | null>): string[] {
  return Array.from(new Set(v.filter((x): x is string => !!x && !!x.trim()).map((x) => x.trim()))).sort((a, b) => a.localeCompare(b, "ca"));
}

async function usatEnMocions(espaiId: string, camp: "contextTextIds" | "contextMocioIds", id: string) {
  return prisma.municipiMocio.findMany({ where: { espaiId, [camp]: { has: id } }, select: { id: true, titol: true }, orderBy: { updatedAt: "desc" }, take: 50 });
}

export async function obtenirText(espaiId: string, id: string): Promise<TextConeixementDetall | null> {
  const t = await prisma.municipiConeixementText.findFirst({ where: { id, espaiId }, select: { ...SEL_TEXT, text: true } });
  if (!t) return null;
  const [autors, usat] = await Promise.all([noms([t.autorId]), usatEnMocions(espaiId, "contextTextIds", id)]);
  return { ...serialitzarText(t, autors, t.text.slice(0, 280).replace(/\s+/g, " ").trim()), text: t.text, usatEnMocions: usat };
}

function campsText(input: Partial<TextConeixementInput>): Prisma.MunicipiConeixementTextUncheckedUpdateInput {
  const d: Prisma.MunicipiConeixementTextUncheckedUpdateInput = {};
  if (input.titol !== undefined) d.titol = input.titol.trim().slice(0, 300);
  if (input.tipus !== undefined) d.tipus = enLlista(TIPUS_TEXT_CONEIXEMENT, input.tipus, "ALTRE");
  if (input.tema !== undefined) d.tema = input.tema?.trim().slice(0, 120) || null;
  if (input.etiquetes !== undefined) d.etiquetes = normalitzaEtiquetes(input.etiquetes);
  if (input.descripcio !== undefined) d.descripcio = input.descripcio?.trim().slice(0, 4000) || null;
  if (input.font !== undefined) d.font = input.font?.trim().slice(0, 1000) || null;
  if (input.data !== undefined) d.data = dataOpcional(input.data);
  if (input.text !== undefined) {
    const text = input.text.slice(0, MAX_TEXT);
    d.text = text;
    d.caracters = text.length;
  }
  return d;
}

/** Text a desar: el del fitxer i, si no en té (o `prefereixText`), l'enviat. */
function textADesar(fitxer: { text: string } | null, enviat: unknown, prefereixText = false): string {
  const t = typeof enviat === "string" ? enviat : "";
  return ((prefereixText && t.trim() ? t : fitxer?.text) || t).slice(0, MAX_TEXT);
}

export async function crearText(opts: {
  espaiId: string; autorId: string | null; origen: "APP" | "MCP"; input: TextConeixementInput; fitxer?: FitxerPujat; prefereixText?: boolean;
}): Promise<TextConeixementDetall> {
  const camps = campsText(opts.input);
  let fitxer: Awaited<ReturnType<typeof desarFitxer>> | null = null;
  if (opts.fitxer) fitxer = await desarFitxer(opts.espaiId, "coneixement", opts.fitxer);
  const text = textADesar(fitxer, camps.text, opts.prefereixText);
  if (!text.trim() && !fitxer) throw new ConeixementError("Cal un fitxer o un text");
  const titol = (typeof camps.titol === "string" && camps.titol) || (opts.fitxer ? netNom(opts.fitxer.nom).replace(/\.(pdf|docx|txt|md)$/i, "") : "");
  if (!titol) throw new ConeixementError("Cal un títol");
  const t = await prisma.municipiConeixementText.create({
    data: {
      ...(camps as Prisma.MunicipiConeixementTextUncheckedCreateInput),
      espaiId: opts.espaiId,
      titol,
      text,
      caracters: text.length,
      pagines: fitxer?.pagines ?? null,
      nomFitxer: opts.fitxer ? netNom(opts.fitxer.nom) : null,
      mimeType: fitxer?.mimeType ?? null,
      mida: fitxer?.mida ?? null,
      path: fitxer?.rel ?? null,
      origen: opts.origen,
      autorId: opts.autorId,
    },
    select: { id: true },
  });
  return (await obtenirText(opts.espaiId, t.id))!;
}

export async function actualitzarText(espaiId: string, id: string, input: Partial<TextConeixementInput>): Promise<TextConeixementDetall | null> {
  const t = await prisma.municipiConeixementText.findFirst({ where: { id, espaiId }, select: { id: true } });
  if (!t) return null;
  const camps = campsText(input);
  if (camps.titol === "") throw new ConeixementError("Cal un títol");
  await prisma.municipiConeixementText.update({ where: { id }, data: camps });
  return obtenirText(espaiId, id);
}

export async function esborrarText(espaiId: string, id: string): Promise<boolean> {
  const t = await prisma.municipiConeixementText.findFirst({ where: { id, espaiId }, select: { id: true, path: true } });
  if (!t) return false;
  await prisma.municipiConeixementText.delete({ where: { id } });
  if (t.path) await fs.unlink(resolvePhysicalPath(t.path)).catch(() => null);
  // Treu-lo del context de les mocions
  const mocions = await prisma.municipiMocio.findMany({ where: { espaiId, contextTextIds: { has: id } }, select: { id: true, contextTextIds: true } });
  for (const m of mocions) await prisma.municipiMocio.update({ where: { id: m.id }, data: { contextTextIds: m.contextTextIds.filter((x) => x !== id) } });
  return true;
}

export interface ResultatAdjunt {
  nomFitxer: string;
  mida: number;
  pagines: number | null;
  /** Hi havia un original anterior (s'ha substituït i esborrat del disc) */
  substituit: boolean;
  textSubstituit: boolean;
  caracters: number;
}

/**
 * Adjunta (o substitueix) el fitxer ORIGINAL d'un text o d'una moció que ja
 * existeix, p. ex. els afegits per MCP només amb text. No toca el text ni les
 * metadades, llevat de `substituirText` (i només si el fitxer en té).
 */
async function adjuntarOriginal(
  espaiId: string,
  carpeta: "coneixement" | "mocions",
  actual: { path: string | null; caracters: number },
  f: FitxerPujat,
  substituirText: boolean,
  desar: (d: { nomFitxer: string; mimeType: string; mida: number; path: string; pagines: number | null; text?: string; caracters?: number }) => Promise<unknown>
): Promise<ResultatAdjunt> {
  const { path: anterior, caracters } = actual;
  const nou = await desarFitxer(espaiId, carpeta, f);
  const ambText = substituirText && !!nou.text.trim();
  try {
    await desar({
      nomFitxer: netNom(f.nom), mimeType: nou.mimeType, mida: nou.mida, path: nou.rel, pagines: nou.pagines,
      ...(ambText ? { text: nou.text, caracters: nou.text.length } : {}),
    });
  } catch (e) {
    await fs.unlink(resolvePhysicalPath(nou.rel)).catch(() => null);
    throw e;
  }
  if (anterior) await fs.unlink(resolvePhysicalPath(anterior)).catch(() => null);
  return {
    nomFitxer: netNom(f.nom), mida: nou.mida, pagines: nou.pagines, substituit: !!anterior, textSubstituit: ambText,
    caracters: ambText ? nou.text.length : caracters,
  };
}

export async function adjuntarFitxerText(espaiId: string, id: string, f: FitxerPujat, opts: { substituirText?: boolean } = {}): Promise<ResultatAdjunt | null> {
  const t = await prisma.municipiConeixementText.findFirst({ where: { id, espaiId }, select: { id: true, path: true, caracters: true } });
  if (!t) return null;
  return adjuntarOriginal(espaiId, "coneixement", t, f, !!opts.substituirText, (data) => prisma.municipiConeixementText.update({ where: { id }, data }));
}

export async function adjuntarFitxerMocioArxiu(espaiId: string, id: string, f: FitxerPujat, opts: { substituirText?: boolean } = {}): Promise<ResultatAdjunt | null> {
  const m = await prisma.municipiMocioArxiu.findFirst({ where: { id, espaiId }, select: { id: true, path: true, caracters: true } });
  if (!m) return null;
  return adjuntarOriginal(espaiId, "mocions", m, f, !!opts.substituirText, (data) => prisma.municipiMocioArxiu.update({ where: { id }, data }));
}

export async function fitxerText(espaiId: string, id: string) {
  const t = await prisma.municipiConeixementText.findFirst({ where: { id, espaiId }, select: { nomFitxer: true, mimeType: true, path: true } });
  if (!t?.path) return null;
  return { nom: t.nomFitxer ?? "document", mimeType: t.mimeType ?? "application/octet-stream", buffer: await fs.readFile(resolvePhysicalPath(t.path)) };
}

// ─── Mocions (arxiu) ──────────────────────────────────────────────────────────

const SEL_MOCIO = {
  id: true, titol: true, tipus: true, presentant: true, grupId: true, signants: true, adherits: true, dataPresentacio: true, dataPle: true,
  tema: true, etiquetes: true, origen: true, municipiOrigen: true, resultat: true, votacio: true, votacioPerPunts: true, compliment: true,
  resum: true, acords: true, enllac: true, pleId: true, mocioPreparadaId: true, caracters: true, path: true, nomFitxer: true,
  origenRegistre: true, autorId: true, createdAt: true, updatedAt: true,
} satisfies Prisma.MunicipiMocioArxiuSelect;
type FilaMocio = Prisma.MunicipiMocioArxiuGetPayload<{ select: typeof SEL_MOCIO }>;

export function normalitzaVotacio(raw: unknown): VotGrup[] {
  if (!Array.isArray(raw)) return [];
  const out: VotGrup[] = [];
  for (const x of raw.slice(0, 40)) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    const grup = typeof o.grup === "string" ? o.grup.trim().slice(0, 120) : "";
    if (!grup) continue;
    const vots = typeof o.vots === "number" && Number.isFinite(o.vots) ? Math.max(0, Math.round(o.vots)) : null;
    out.push({ grupId: typeof o.grupId === "string" && o.grupId ? o.grupId.slice(0, 64) : null, grup, sentit: enLlista(SENTITS_VOT, o.sentit, "ABSTENCIO"), vots });
  }
  return out;
}

export function normalitzaEsmenes(raw: unknown): EsmenaMocio[] {
  if (!Array.isArray(raw)) return [];
  const out: EsmenaMocio[] = [];
  for (const x of raw.slice(0, 60)) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    const text = typeof o.text === "string" ? o.text.trim().slice(0, 8000) : "";
    if (!text) continue;
    out.push({
      grup: typeof o.grup === "string" ? o.grup.trim().slice(0, 120) : "",
      tipus: enLlista(TIPUS_ESMENA, o.tipus, "MODIFICACIO"),
      punt: typeof o.punt === "number" && Number.isFinite(o.punt) && o.punt > 0 ? Math.round(o.punt) : null,
      text,
      acceptada: typeof o.acceptada === "boolean" ? o.acceptada : null,
    });
  }
  return out;
}

function normalitzaPosicions(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 40)) {
    if (typeof v === "string" && v.trim() && k.trim()) out[k.trim().slice(0, 120)] = v.trim().slice(0, 4000);
  }
  return out;
}

const normalitzaLlista = (v: unknown, max = 40, llarg = 4000) =>
  (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim().slice(0, llarg)).slice(0, max);

function serialitzarMocio(m: FilaMocio, autors: Map<string, string>): MocioArxiu {
  return {
    id: m.id,
    titol: m.titol,
    tipus: enLlista(TIPUS_MOCIO, m.tipus, "ORDINARIA"),
    presentant: m.presentant,
    grupId: m.grupId,
    signants: m.signants,
    adherits: m.adherits,
    dataPresentacio: iso(m.dataPresentacio),
    dataPle: iso(m.dataPle),
    tema: m.tema,
    etiquetes: m.etiquetes,
    origen: enLlista(ORIGENS_MOCIO, m.origen, "ALTRE_GRUP"),
    municipiOrigen: m.municipiOrigen,
    resultat: enLlista(RESULTATS_MOCIO, m.resultat, "DESCONEGUT"),
    votacio: normalitzaVotacio(m.votacio),
    votacioPerPunts: m.votacioPerPunts,
    compliment: enLlista(COMPLIMENTS_MOCIO, m.compliment, "NO_APLICA"),
    resum: m.resum,
    acords: m.acords,
    enllac: m.enllac,
    pleId: m.pleId,
    mocioPreparadaId: m.mocioPreparadaId,
    caracters: m.caracters,
    teFitxer: !!m.path,
    nomFitxer: m.nomFitxer,
    origenRegistre: m.origenRegistre === "MCP" ? "MCP" : "APP",
    autorNom: m.autorId ? autors.get(m.autorId) ?? null : null,
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
  };
}

export async function grupsEspai(espaiId: string): Promise<GrupMunicipi[]> {
  return prisma.municipiGrup.findMany({
    where: { espaiId },
    orderBy: [{ actiu: "desc" }, { ordre: "asc" }],
    select: { id: true, nom: true, sigles: true, color: true, govern: true, propi: true, actiu: true },
  });
}

export interface FiltresMocions {
  q?: string | null;
  grupId?: string | null;
  presentant?: string | null;
  tema?: string | null;
  tipus?: string | null;
  resultat?: string | null;
  origen?: string | null;
  desde?: string | null;
  fins?: string | null;
  limit?: number;
}

export async function llistarMocionsArxiu(espaiId: string, f: FiltresMocions = {}): Promise<{ items: MocioArxiu[]; facetes: FacetesMocions; grups: GrupMunicipi[] }> {
  const where: Prisma.MunicipiMocioArxiuWhereInput = { espaiId };
  const and: Prisma.MunicipiMocioArxiuWhereInput[] = [];
  if (f.grupId) where.grupId = f.grupId;
  if (f.presentant) where.presentant = { contains: f.presentant, mode: "insensitive" };
  if (f.tema) where.tema = { equals: f.tema, mode: "insensitive" };
  if (f.tipus) where.tipus = f.tipus;
  if (f.resultat) where.resultat = f.resultat;
  if (f.origen) where.origen = f.origen;
  const desde = dataOpcional(f.desde ?? undefined);
  const fins = dataOpcional(f.fins ?? undefined);
  if (desde || fins) {
    const rang = { ...(desde ? { gte: desde } : {}), ...(fins ? { lte: new Date(fins.getTime() + 86_399_999) } : {}) };
    and.push({ OR: [{ dataPle: rang }, { dataPle: null, dataPresentacio: rang }] });
  }
  if (f.q?.trim()) {
    const q = f.q.trim();
    and.push({
      OR: [
        { titol: { contains: q, mode: "insensitive" } },
        { tema: { contains: q, mode: "insensitive" } },
        { presentant: { contains: q, mode: "insensitive" } },
        { resum: { contains: q, mode: "insensitive" } },
        { text: { contains: q, mode: "insensitive" } },
        { etiquetes: { has: q.toLowerCase() } },
      ],
    });
  }
  if (and.length) where.AND = and;
  const [rows, totes, grups] = await Promise.all([
    prisma.municipiMocioArxiu.findMany({ where, orderBy: [{ dataPle: { sort: "desc", nulls: "last" } }, { dataPresentacio: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }], take: Math.min(f.limit ?? 500, 1000), select: SEL_MOCIO }),
    prisma.municipiMocioArxiu.findMany({ where: { espaiId }, select: { tema: true, presentant: true, etiquetes: true, resultat: true, origen: true, dataPle: true, dataPresentacio: true } }),
    grupsEspai(espaiId),
  ]);
  const autors = await noms(rows.map((r) => r.autorId));
  const perResultat: FacetesMocions["perResultat"] = {};
  const perOrigen: FacetesMocions["perOrigen"] = {};
  const anys = new Set<number>();
  for (const m of totes) {
    const r = enLlista(RESULTATS_MOCIO, m.resultat, "DESCONEGUT");
    perResultat[r] = (perResultat[r] ?? 0) + 1;
    const o = enLlista(ORIGENS_MOCIO, m.origen, "ALTRE_GRUP");
    perOrigen[o] = (perOrigen[o] ?? 0) + 1;
    const d = m.dataPle ?? m.dataPresentacio;
    if (d) anys.add(d.getUTCFullYear());
  }
  return {
    items: rows.map((r) => serialitzarMocio(r, autors)),
    facetes: {
      temes: unicsOrdenats(totes.map((t) => t.tema)),
      presentants: unicsOrdenats(totes.map((t) => t.presentant)),
      etiquetes: unicsOrdenats(totes.flatMap((t) => t.etiquetes)),
      perResultat,
      perOrigen,
      anys: Array.from(anys).sort((a, b) => b - a),
    },
    grups,
  };
}

export async function obtenirMocioArxiu(espaiId: string, id: string): Promise<MocioArxiuDetall | null> {
  const m = await prisma.municipiMocioArxiu.findFirst({
    where: { id, espaiId },
    select: { ...SEL_MOCIO, text: true, notes: true, seguiment: true, esmenes: true, resumDebat: true, posicionsGrups: true },
  });
  if (!m) return null;
  const [autors, usat] = await Promise.all([noms([m.autorId]), usatEnMocions(espaiId, "contextMocioIds", id)]);
  return {
    ...serialitzarMocio(m, autors),
    text: m.text,
    notes: m.notes,
    seguiment: m.seguiment,
    esmenes: normalitzaEsmenes(m.esmenes),
    resumDebat: m.resumDebat,
    posicionsGrups: normalitzaPosicions(m.posicionsGrups),
    usatEnMocions: usat,
  };
}

async function grupValid(espaiId: string, grupId: string | null | undefined): Promise<string | null | undefined> {
  if (grupId === undefined) return undefined;
  if (!grupId) return null;
  return (await prisma.municipiGrup.findFirst({ where: { id: grupId, espaiId }, select: { id: true } }))?.id ?? null;
}

async function pleValid(espaiId: string, pleId: string | null | undefined): Promise<string | null | undefined> {
  if (pleId === undefined) return undefined;
  if (!pleId) return null;
  return (await prisma.municipiPle.findFirst({ where: { id: pleId, espaiId }, select: { id: true } }))?.id ?? null;
}

async function campsMocio(espaiId: string, input: Partial<MocioArxiuInput>): Promise<Prisma.MunicipiMocioArxiuUncheckedUpdateInput> {
  const d: Prisma.MunicipiMocioArxiuUncheckedUpdateInput = {};
  if (input.titol !== undefined) d.titol = input.titol.trim().slice(0, 400);
  if (input.presentant !== undefined) d.presentant = input.presentant.trim().slice(0, 200);
  if (input.tipus !== undefined) d.tipus = enLlista(TIPUS_MOCIO, input.tipus, "ORDINARIA");
  if (input.grupId !== undefined) d.grupId = await grupValid(espaiId, input.grupId);
  if (input.signants !== undefined) d.signants = input.signants?.trim().slice(0, 500) || null;
  if (input.adherits !== undefined) d.adherits = normalitzaLlista(input.adherits, 20, 200);
  if (input.dataPresentacio !== undefined) d.dataPresentacio = dataOpcional(input.dataPresentacio);
  if (input.dataPle !== undefined) d.dataPle = dataOpcional(input.dataPle);
  if (input.tema !== undefined) d.tema = input.tema?.trim().slice(0, 120) || null;
  if (input.etiquetes !== undefined) d.etiquetes = normalitzaEtiquetes(input.etiquetes);
  if (input.origen !== undefined) d.origen = enLlista(ORIGENS_MOCIO, input.origen, "ALTRE_GRUP");
  if (input.municipiOrigen !== undefined) d.municipiOrigen = input.municipiOrigen?.trim().slice(0, 120) || null;
  if (input.resultat !== undefined) d.resultat = enLlista(RESULTATS_MOCIO, input.resultat, "DESCONEGUT");
  if (input.votacio !== undefined) d.votacio = normalitzaVotacio(input.votacio) as unknown as Prisma.InputJsonValue;
  if (input.votacioPerPunts !== undefined) d.votacioPerPunts = !!input.votacioPerPunts;
  if (input.esmenes !== undefined) d.esmenes = normalitzaEsmenes(input.esmenes) as unknown as Prisma.InputJsonValue;
  if (input.resumDebat !== undefined) d.resumDebat = input.resumDebat?.trim().slice(0, 20_000) || null;
  if (input.posicionsGrups !== undefined) d.posicionsGrups = normalitzaPosicions(input.posicionsGrups) as unknown as Prisma.InputJsonValue;
  if (input.compliment !== undefined) d.compliment = enLlista(COMPLIMENTS_MOCIO, input.compliment, "NO_APLICA");
  if (input.seguiment !== undefined) d.seguiment = input.seguiment?.trim().slice(0, 20_000) || null;
  if (input.resum !== undefined) d.resum = input.resum?.trim().slice(0, 4000) || null;
  if (input.acords !== undefined) d.acords = normalitzaLlista(input.acords, 40, 6000);
  if (input.enllac !== undefined) d.enllac = input.enllac?.trim().slice(0, 1000) || null;
  if (input.pleId !== undefined) d.pleId = await pleValid(espaiId, input.pleId);
  if (input.notes !== undefined) d.notes = input.notes?.trim().slice(0, 20_000) || null;
  if (input.text !== undefined) {
    const text = input.text.slice(0, MAX_TEXT);
    d.text = text;
    d.caracters = text.length;
  }
  return d;
}

export async function crearMocioArxiu(opts: {
  espaiId: string;
  autorId: string | null;
  origen: "APP" | "MCP";
  input: MocioArxiuInput;
  fitxer?: FitxerPujat;
  prefereixText?: boolean;
  mocioPreparadaId?: string | null;
}): Promise<MocioArxiuDetall> {
  const camps = await campsMocio(opts.espaiId, opts.input);
  let fitxer: Awaited<ReturnType<typeof desarFitxer>> | null = null;
  if (opts.fitxer) fitxer = await desarFitxer(opts.espaiId, "mocions", opts.fitxer);
  const text = textADesar(fitxer, camps.text, opts.prefereixText);
  if (!text.trim() && !fitxer) throw new ConeixementError("Cal un fitxer o el text de la moció");
  const titol = (typeof camps.titol === "string" && camps.titol) || (opts.fitxer ? netNom(opts.fitxer.nom).replace(/\.(pdf|docx|txt|md)$/i, "") : "");
  if (!titol) throw new ConeixementError("Cal un títol");
  const presentant = typeof camps.presentant === "string" ? camps.presentant : "";
  if (!presentant) throw new ConeixementError("Cal indicar qui presenta la moció");
  const m = await prisma.municipiMocioArxiu.create({
    data: {
      ...(camps as Prisma.MunicipiMocioArxiuUncheckedCreateInput),
      espaiId: opts.espaiId,
      titol,
      presentant,
      text,
      caracters: text.length,
      pagines: fitxer?.pagines ?? null,
      nomFitxer: opts.fitxer ? netNom(opts.fitxer.nom) : null,
      mimeType: fitxer?.mimeType ?? null,
      mida: fitxer?.mida ?? null,
      path: fitxer?.rel ?? null,
      mocioPreparadaId: opts.mocioPreparadaId ?? null,
      origenRegistre: opts.origen,
      autorId: opts.autorId,
    },
    select: { id: true },
  });
  return (await obtenirMocioArxiu(opts.espaiId, m.id))!;
}

export async function actualitzarMocioArxiu(espaiId: string, id: string, input: Partial<MocioArxiuInput>): Promise<MocioArxiuDetall | null> {
  const m = await prisma.municipiMocioArxiu.findFirst({ where: { id, espaiId }, select: { id: true } });
  if (!m) return null;
  const camps = await campsMocio(espaiId, input);
  if (camps.titol === "") throw new ConeixementError("Cal un títol");
  if (camps.presentant === "") throw new ConeixementError("Cal indicar qui presenta la moció");
  await prisma.municipiMocioArxiu.update({ where: { id }, data: camps });
  return obtenirMocioArxiu(espaiId, id);
}

export async function esborrarMocioArxiu(espaiId: string, id: string): Promise<boolean> {
  const m = await prisma.municipiMocioArxiu.findFirst({ where: { id, espaiId }, select: { id: true, path: true } });
  if (!m) return false;
  await prisma.municipiMocioArxiu.delete({ where: { id } });
  if (m.path) await fs.unlink(resolvePhysicalPath(m.path)).catch(() => null);
  const mocions = await prisma.municipiMocio.findMany({ where: { espaiId, OR: [{ contextMocioIds: { has: id } }, { mocioArxiuId: id }] }, select: { id: true, contextMocioIds: true, mocioArxiuId: true } });
  for (const x of mocions) {
    await prisma.municipiMocio.update({ where: { id: x.id }, data: { contextMocioIds: x.contextMocioIds.filter((c) => c !== id), ...(x.mocioArxiuId === id ? { mocioArxiuId: null } : {}) } });
  }
  return true;
}

export async function fitxerMocioArxiu(espaiId: string, id: string) {
  const m = await prisma.municipiMocioArxiu.findFirst({ where: { id, espaiId }, select: { nomFitxer: true, mimeType: true, path: true } });
  if (!m?.path) return null;
  return { nom: m.nomFitxer ?? "mocio", mimeType: m.mimeType ?? "application/octet-stream", buffer: await fs.readFile(resolvePhysicalPath(m.path)) };
}

// ─── Resum ────────────────────────────────────────────────────────────────────

export async function resumConeixement(espaiId: string): Promise<ResumConeixement> {
  const [textos, mocions, perResultatRaw, darrersTextos, darreresMocions, temesT, temesM, grups] = await Promise.all([
    prisma.municipiConeixementText.count({ where: { espaiId } }),
    prisma.municipiMocioArxiu.count({ where: { espaiId } }),
    prisma.municipiMocioArxiu.groupBy({ by: ["resultat"], where: { espaiId }, _count: { _all: true } }),
    prisma.municipiConeixementText.findMany({ where: { espaiId }, orderBy: { updatedAt: "desc" }, take: 5, select: SEL_TEXT }),
    prisma.municipiMocioArxiu.findMany({ where: { espaiId }, orderBy: { updatedAt: "desc" }, take: 5, select: SEL_MOCIO }),
    prisma.municipiConeixementText.groupBy({ by: ["tema"], where: { espaiId, tema: { not: null } }, _count: { _all: true } }),
    prisma.municipiMocioArxiu.groupBy({ by: ["tema"], where: { espaiId, tema: { not: null } }, _count: { _all: true } }),
    grupsEspai(espaiId),
  ]);
  const [autors, extractes] = await Promise.all([
    noms([...darrersTextos.map((t) => t.autorId), ...darreresMocions.map((m) => m.autorId)]),
    extractesTextos(darrersTextos.map((t) => t.id)),
  ]);
  const mocionsPerResultat: ResumConeixement["mocionsPerResultat"] = {};
  for (const r of perResultatRaw) {
    const k = enLlista(RESULTATS_MOCIO, r.resultat, "DESCONEGUT");
    mocionsPerResultat[k] = (mocionsPerResultat[k] ?? 0) + r._count._all;
  }
  const temes = new Map<string, number>();
  for (const t of [...temesT, ...temesM]) if (t.tema) temes.set(t.tema, (temes.get(t.tema) ?? 0) + t._count._all);
  return {
    textos,
    mocions,
    mocionsPerResultat,
    darrersTextos: darrersTextos.map((t) => serialitzarText(t, autors, extractes.get(t.id) ?? "")),
    darreresMocions: darreresMocions.map((m) => serialitzarMocio(m, autors)),
    temes: Array.from(temes.entries()).map(([tema, n]) => ({ tema, n })).sort((a, b) => b.n - a.n).slice(0, 20),
    grups,
  };
}

// ─── Cerca (suggeriments i MCP) ───────────────────────────────────────────────

export interface HitConeixement {
  tipus: "TEXT" | "MOCIO";
  id: string;
  titol: string;
  tema: string | null;
  puntuacio: number;
  /** Mocions */
  presentant?: string;
  dataPle?: string | null;
  resultat?: ResultatMocio;
  /** Textos */
  tipusText?: TipusTextConeixement;
  extracte: string;
}

/**
 * Cerca per paraules clau a la Base de Coneixement (títol, tema, etiquetes,
 * resum/acords i els primers 4.000 caràcters del text). Sense embeddings: el
 * volum per municipi és petit i així no depèn del servei d'embeddings.
 */
export async function cercaConeixement(espaiId: string, consulta: string, opts: { limit?: number; textos?: boolean; mocions?: boolean; excloure?: Set<string> } = {}): Promise<HitConeixement[]> {
  const paraules = paraulesClau(consulta);
  if (!paraules.length) return [];
  const limit = opts.limit ?? 10;
  const hits: HitConeixement[] = [];
  if (opts.textos !== false) {
    const rows = await prisma.$queryRaw<Array<{ id: string; titol: string; tipus: string; tema: string | null; etiquetes: string[]; descripcio: string | null; inici: string }>>`
      SELECT "id", "titol", "tipus", "tema", "etiquetes", "descripcio", left("text", 4000) AS inici
      FROM "MunicipiConeixementText" WHERE "espaiId" = ${espaiId} ORDER BY "updatedAt" DESC LIMIT 2000`;
    for (const r of rows) {
      if (opts.excloure?.has(r.id)) continue;
      const p = puntua(paraules, { fort: `${r.titol} ${r.tema ?? ""} ${r.etiquetes.join(" ")}`, feble: `${r.descripcio ?? ""} ${r.inici}` });
      if (p > 0.08) hits.push({ tipus: "TEXT", id: r.id, titol: r.titol, tema: r.tema, puntuacio: p, tipusText: enLlista(TIPUS_TEXT_CONEIXEMENT, r.tipus, "ALTRE"), extracte: (r.descripcio || r.inici).replace(/\s+/g, " ").slice(0, 300) });
    }
  }
  if (opts.mocions !== false) {
    const rows = await prisma.$queryRaw<Array<{ id: string; titol: string; tema: string | null; etiquetes: string[]; resum: string | null; acords: string[]; presentant: string; dataPle: Date | null; resultat: string; inici: string }>>`
      SELECT "id", "titol", "tema", "etiquetes", "resum", "acords", "presentant", "dataPle", "resultat", left("text", 4000) AS inici
      FROM "MunicipiMocioArxiu" WHERE "espaiId" = ${espaiId} ORDER BY "updatedAt" DESC LIMIT 3000`;
    for (const r of rows) {
      if (opts.excloure?.has(r.id)) continue;
      const p = puntua(paraules, { fort: `${r.titol} ${r.tema ?? ""} ${r.etiquetes.join(" ")}`, feble: `${r.resum ?? ""} ${r.acords.join(" ")} ${r.inici}` });
      if (p > 0.08)
        hits.push({
          tipus: "MOCIO", id: r.id, titol: r.titol, tema: r.tema, puntuacio: p, presentant: r.presentant, dataPle: iso(r.dataPle),
          resultat: enLlista(RESULTATS_MOCIO, r.resultat, "DESCONEGUT"), extracte: (r.resum || r.acords.join(" · ") || r.inici).replace(/\s+/g, " ").slice(0, 300),
        });
    }
  }
  return hits.sort((a, b) => b.puntuacio - a.puntuacio).slice(0, limit);
}

// ─── Extracció de metadades d'una moció (IA amb reserva heurística) ──────────

const SYSTEM_EXTRACCIO = `Ets un assistent que llegeix mocions municipals de Catalunya i n'extreu les metadades. Respon ÚNICAMENT amb un objecte JSON vàlid amb aquestes claus (null si no consta; no inventis res):
{"titol": string, "presentant": string (grup o partit que la presenta, p.ex. "Grup Municipal d'ERC"), "signants": string|null, "adherits": string[], "tipus": "ORDINARIA"|"URGENCIA"|"INSTITUCIONAL"|"CONJUNTA"|"DECLARACIO"|"PROPOSICIO", "dataPresentacio": "YYYY-MM-DD"|null, "dataPle": "YYYY-MM-DD"|null, "tema": string|null (2-4 paraules, p.ex. "Seguretat ciutadana"), "etiquetes": string[] (3-6, minúscules), "resum": string (2-3 frases), "acords": string[] (cada punt d'acord, sense la numeració), "resultat": "APROVADA"|"APROVADA_ESMENADA"|"REBUTJADA"|"RETIRADA"|"PENDENT"|"DESCONEGUT", "votacio": [{"grup": string, "sentit": "FAVOR"|"CONTRA"|"ABSTENCIO"|"ABSENT", "vots": number|null}], "municipiOrigen": string|null (municipi de l'ajuntament que hi consta)}`;

/** Heurística sense IA: títol, presentant, acords i dates. */
export function extreureHeuristica(text: string): ExtraccioMocio["proposta"] {
  const linies = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const capcalera = linies.find((l) => /^moci[oó]/i.test(l)) ?? linies[0] ?? "";
  const titol = capcalera.replace(/^moci[oó]\s+(d'urg[eè]ncia\s+)?(que presenta\s+.+?\s+(per|sobre|de|en)\s+)?/i, "").replace(/^[«"]|[»"]$/g, "").trim().slice(0, 300) || capcalera.slice(0, 300);
  const pres = text.match(/grup municipal (?:de |d'|del )?([A-ZÀ-Ú][^\n,.;]{1,60})/i);
  const acords: string[] = [];
  const idx = text.search(/\n\s*(acords|acorda|ACORDS)\b/);
  if (idx >= 0) {
    const cos = text.slice(idx).split(/\n/).slice(1).join("\n");
    for (const m of Array.from(cos.matchAll(/(?:^|\n)\s*(?:primer|segon|tercer|quart|cinquè|sisè|setè|vuitè|novè|desè|\d{1,2})[.)\-–:\s]+[-–]?\s*([\s\S]+?)(?=\n\s*(?:primer|segon|tercer|quart|cinquè|sisè|setè|vuitè|novè|desè|\d{1,2})[.)\-–:\s]|\n\s*\n[A-ZÀ-Ú][^\n]{0,40},\s*\d|$)/gi)))
      if (m[1].trim().length > 10) acords.push(m[1].replace(/\s+/g, " ").trim().slice(0, 3000));
  }
  const MESOS: Record<string, number> = { gener: 1, febrer: 2, març: 3, abril: 4, maig: 5, juny: 6, juliol: 7, agost: 8, setembre: 9, octubre: 10, novembre: 11, desembre: 12 };
  let dataPresentacio: string | null = null;
  const dm = text.match(/(\d{1,2}) d[e']\s?(gener|febrer|març|abril|maig|juny|juliol|agost|setembre|octubre|novembre|desembre) (?:de |del )?(\d{4})/i);
  if (dm) dataPresentacio = `${dm[3]}-${String(MESOS[dm[2].toLowerCase()]).padStart(2, "0")}-${dm[1].padStart(2, "0")}`;
  else {
    const dn = text.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/);
    if (dn) dataPresentacio = `${dn[3]}-${dn[2].padStart(2, "0")}-${dn[1].padStart(2, "0")}`;
  }
  return {
    text,
    titol,
    presentant: pres ? `Grup Municipal ${pres[0].replace(/^grup municipal\s*/i, "").trim()}` : "",
    tipus: /urg[eè]ncia/i.test(capcalera) ? "URGENCIA" : /institucional/i.test(capcalera) ? "INSTITUCIONAL" : "ORDINARIA",
    acords: acords.slice(0, 20),
    dataPresentacio,
  };
}

export async function extreureMetadadesMocio(espaiId: string, text: string): Promise<ExtraccioMocio> {
  const base = extreureHeuristica(text);
  const avisos: string[] = [];
  const preferit = await preferenciaIaEspai(espaiId, "PREPARACIO");
  const prov = proveidorDecrets(preferit, "PREPARACIO");
  if (!prov) return { proposta: base, metode: "HEURISTICA", model: null, avisos: ["No hi ha cap model d'IA configurat: s'han extret les dades bàsiques automàticament. Revisa-les."] };
  try {
    const r = await decretsLLM(SYSTEM_EXTRACCIO, `TEXT DE LA MOCIÓ:\n${text.slice(0, 60_000)}`, { json: true, maxTokens: 3_000, temperature: 0, preferit, us: "PREPARACIO", timeoutMs: 4 * 60_000, interactiu: true });
    const j = safeParseJson(r.text);
    if (!j || typeof j !== "object") throw new Error("Resposta no JSON");
    const o = j as Record<string, unknown>;
    const s = (v: unknown, n = 400) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
    const dataIso = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
    const proposta: ExtraccioMocio["proposta"] = {
      text,
      titol: s(o.titol, 400) ?? base.titol,
      presentant: s(o.presentant, 200) ?? base.presentant,
      signants: s(o.signants, 500),
      adherits: normalitzaLlista(o.adherits, 20, 200),
      tipus: enLlista<TipusMocio>(TIPUS_MOCIO, o.tipus, base.tipus ?? "ORDINARIA"),
      dataPresentacio: dataIso(o.dataPresentacio) ?? base.dataPresentacio ?? null,
      dataPle: dataIso(o.dataPle),
      tema: s(o.tema, 120),
      etiquetes: normalitzaEtiquetes(o.etiquetes),
      resum: s(o.resum, 4000),
      acords: normalitzaLlista(o.acords, 40, 6000).length ? normalitzaLlista(o.acords, 40, 6000) : base.acords,
      resultat: enLlista<ResultatMocio>(RESULTATS_MOCIO, o.resultat, "DESCONEGUT"),
      votacio: normalitzaVotacio(o.votacio),
      municipiOrigen: s(o.municipiOrigen, 120),
    };
    if (!proposta.presentant) avisos.push("No s'ha pogut identificar qui presenta la moció.");
    return { proposta, metode: "IA", model: r.model, avisos };
  } catch (err) {
    logger.warn({ err: err instanceof Error ? err.message : String(err) }, "[coneixement] extracció de metadades amb IA fallida");
    return { proposta: base, metode: "HEURISTICA", model: null, avisos: ["La IA no ha pogut llegir la moció: s'han extret les dades bàsiques automàticament. Revisa-les."] };
  }
}
