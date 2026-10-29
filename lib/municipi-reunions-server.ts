/**
 * Reunions — dades: fitxa, participants, blocs de parlants, recursos, detall i
 * esborrat. NOMÉS servidor.
 *
 * Aïllament: aquest mòdul NO escriu a cap taula d'altres mòduls (compromisos,
 * perfils, índex de cerca...). Llegeix decrets, acords, plens i la Base de
 * Coneixement només per adjuntar-los com a recursos, si l'usuari hi té accés.
 */

import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { ensureDir, removeDir, resolvePhysicalPath } from "./drive-storage";
import { extreureText } from "./municipi-plens-documents";
import { serialitzarRegidor } from "./municipi-grups-db";
import { grupEnData, GRUP_NO_ADSCRIT } from "./municipi-grups";
import { municipiLevelAtLeast } from "./municipi-permissions";
import type { MunicipiAccess } from "./municipi-access";
import { nivellReunio, potGestionarAcces, whereReunionsVisibles } from "./municipi-reunions-access";
import {
  bandolDe,
  ESTATS_GRAVACIO_ACTIUS,
  PALETA_BLOCS,
  RECURSOS_REFERENCIA,
  temaReunioSchema,
  type Bandol,
  type EstatGravacio,
  type FaseRecurs,
  type FitxaReunioInput,
  type GrupParlants,
  type ParticipantInput,
  type ParticipantReunio,
  type RecursReunio,
  type ReunioDetall,
  type ReunioResum,
  type TemaReunio,
  type TipusRecurs,
  type VersioInforme,
} from "./municipi-reunions";

export class ReunioError extends Error {
  constructor(missatge: string, public status = 400, public code = "BAD_REQUEST") {
    super(missatge);
  }
}

export const DIR_REUNIONS = "reunions";
export const dirReunio = (espaiId: string, reunioId: string) => path.join(DIR_REUNIONS, espaiId, reunioId);

const RECURS_MAX_BYTES = 40 * 1024 * 1024;
const EXT_RECURS: Record<string, string> = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
};
export const EXTENSIONS_RECURS = Object.keys(EXT_RECURS);
const TEXT_MAX = 2_000_000;

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

// ─── Llista ───────────────────────────────────────────────────────────────────

const SELECT_RESUM = {
  id: true, titol: true, tipus: true, estat: true, dataInici: true, duradaPrevistaMin: true, format: true, lloc: true, visibilitat: true,
  pleId: true, preparacioId: true, etiquetes: true, analisiEstat: true, analisiFase: true, conclusionsEstat: true, conclusionsFase: true, updatedAt: true,
  participants: { select: { id: true, tipus: true, regidorId: true, nom: true, carrec: true, bandol: true, grupMunicipalId: true }, orderBy: { ordre: "asc" } },
  gravacio: { select: { estat: true, progres: true, fase: true, duradaSegons: true } },
  informes: { select: { tipus: true, createdAt: true }, orderBy: { createdAt: "desc" } },
  _count: { select: { recursos: true } },
} satisfies Prisma.MunicipiReunioSelect;

type FilaResum = Prisma.MunicipiReunioGetPayload<{ select: typeof SELECT_RESUM }>;

function resum(r: FilaResum): ReunioResum {
  const darrer = (t: string) => r.informes.find((i) => i.tipus === t)?.createdAt ?? null;
  return {
    id: r.id,
    titol: r.titol,
    tipus: r.tipus as ReunioResum["tipus"],
    estat: r.estat as ReunioResum["estat"],
    dataInici: iso(r.dataInici),
    duradaPrevistaMin: r.duradaPrevistaMin,
    format: r.format as ReunioResum["format"],
    lloc: r.lloc,
    visibilitat: r.visibilitat as ReunioResum["visibilitat"],
    participants: r.participants.map((p) => ({ ...p, tipus: p.tipus as ParticipantReunio["tipus"], bandol: p.bandol as Bandol })),
    pleId: r.pleId,
    preparacioId: r.preparacioId,
    etiquetes: r.etiquetes,
    analisi: { estat: (r.analisiEstat as ReunioResum["analisi"]["estat"]) ?? (darrer("PREVIA") ? "COMPLETAT" : null), fase: r.analisiFase, at: iso(darrer("PREVIA")) },
    conclusions: { estat: (r.conclusionsEstat as ReunioResum["conclusions"]["estat"]) ?? (darrer("CONCLUSIONS") ? "COMPLETAT" : null), fase: r.conclusionsFase, at: iso(darrer("CONCLUSIONS")) },
    gravacio: r.gravacio ? { ...r.gravacio, estat: r.gravacio.estat as EstatGravacio } : null,
    nRecursos: r._count.recursos,
    updatedAt: r.updatedAt.toISOString(),
  };
}

export interface FiltresReunions {
  q?: string | null;
  estat?: string | null;
  tipus?: string | null;
  desde?: Date | null;
  fins?: Date | null;
  regidorId?: string | null;
  limit?: number;
}

export async function llistarReunions(access: MunicipiAccess, userId: string, f: FiltresReunions = {}): Promise<ReunioResum[]> {
  const and: Prisma.MunicipiReunioWhereInput[] = [whereReunionsVisibles(access.espai.id, access, userId)];
  if (f.q?.trim()) {
    const q = f.q.trim();
    and.push({ OR: [{ titol: { contains: q, mode: "insensitive" } }, { objectiu: { contains: q, mode: "insensitive" } }, { participants: { some: { nom: { contains: q, mode: "insensitive" } } } }] });
  }
  if (f.estat) and.push({ estat: f.estat });
  if (f.tipus) and.push({ tipus: f.tipus });
  if (f.desde) and.push({ dataInici: { gte: f.desde } });
  if (f.fins) and.push({ dataInici: { lte: f.fins } });
  if (f.regidorId) and.push({ participants: { some: { regidorId: f.regidorId } } });
  const files = await prisma.municipiReunio.findMany({
    where: { AND: and },
    select: SELECT_RESUM,
    orderBy: [{ dataInici: { sort: "desc", nulls: "first" } }, { updatedAt: "desc" }],
    take: Math.min(Math.max(f.limit ?? 200, 1), 500),
  });
  return files.map(resum);
}

// ─── Fitxa ────────────────────────────────────────────────────────────────────

function netejarTemes(temes: unknown): TemaReunio[] {
  if (!Array.isArray(temes)) return [];
  const vist = new Set<string>();
  const out: TemaReunio[] = [];
  for (const t of temes) {
    const r = temaReunioSchema.safeParse(t);
    if (r.success && !vist.has(r.data.id)) {
      vist.add(r.data.id);
      out.push(r.data);
    }
  }
  return out;
}

async function validarVinculacions(espaiId: string, d: Partial<FitxaReunioInput>, reunioId?: string) {
  if (d.pleId) {
    if (!(await prisma.municipiPle.findFirst({ where: { id: d.pleId, espaiId }, select: { id: true } }))) throw new ReunioError("El ple vinculat no existeix");
  }
  if (d.preparacioId) {
    if (!(await prisma.municipiPreparacio.findFirst({ where: { id: d.preparacioId, espaiId }, select: { id: true } }))) throw new ReunioError("La preparació vinculada no existeix");
  }
  if (d.reunioAnteriorId) {
    if (d.reunioAnteriorId === reunioId) throw new ReunioError("Una reunió no pot ser l'anterior d'ella mateixa");
    if (!(await prisma.municipiReunio.findFirst({ where: { id: d.reunioAnteriorId, espaiId }, select: { id: true } }))) throw new ReunioError("La reunió anterior no existeix");
  }
}

function dadesFitxa(d: Partial<FitxaReunioInput>): Prisma.MunicipiReunioUncheckedUpdateInput {
  const out: Prisma.MunicipiReunioUncheckedUpdateInput = {};
  const camps = [
    "titol", "tipus", "estat", "duradaPrevistaMin", "format", "lloc", "enllac", "convocant", "convocantDetall", "objectiu", "context",
    "resultatDesitjat", "liniesVermelles", "instruccionsIA", "notesResultat", "idioma", "etiquetes", "pleId", "preparacioId", "puntOrdreDia", "reunioAnteriorId",
  ] as const;
  for (const c of camps) if (d[c] !== undefined) (out as Record<string, unknown>)[c] = d[c] === "" ? null : d[c];
  if (d.dataInici !== undefined) out.dataInici = d.dataInici ? new Date(d.dataInici) : null;
  if (d.temes !== undefined) out.temes = netejarTemes(d.temes) as unknown as Prisma.InputJsonValue;
  return out;
}

export async function crearReunio(
  access: MunicipiAccess,
  autorId: string,
  d: FitxaReunioInput & { visibilitat?: "EQUIP" | "RESTRINGIDA"; participants?: ParticipantInput[] }
): Promise<{ id: string; participants: string[]; avisos: string[] }> {
  const espaiId = access.espai.id;
  await validarVinculacions(espaiId, d);
  const r = await prisma.municipiReunio.create({
    data: { ...(dadesFitxa(d) as Prisma.MunicipiReunioUncheckedCreateInput), titol: d.titol, espaiId, autorId, visibilitat: d.visibilitat ?? "EQUIP" },
    select: { id: true },
  });
  const ids: string[] = [];
  const avisos: string[] = [];
  for (const p of d.participants ?? []) {
    try {
      ids.push((await afegirParticipant(espaiId, r.id, p)).id);
    } catch (e) {
      avisos.push(e instanceof Error ? e.message : String(e));
    }
  }
  return { id: r.id, participants: ids, avisos };
}

export async function actualitzarReunio(espaiId: string, reunioId: string, d: Partial<FitxaReunioInput>): Promise<void> {
  await validarVinculacions(espaiId, d, reunioId);
  await prisma.municipiReunio.update({ where: { id: reunioId }, data: dadesFitxa(d) });
}

export async function eliminarReunio(espaiId: string, reunioId: string): Promise<void> {
  // Si hi ha una transcripció en curs, es cancel·la abans (RunPod i ffmpeg)
  const { accioTranscripcio } = await import("./municipi-reunions-pipeline");
  await accioTranscripcio(reunioId, "cancellar").catch(() => null);
  await prisma.municipiReunio.delete({ where: { id: reunioId } });
  await removeDir(dirReunio(espaiId, reunioId)).catch((e) => logger.warn({ err: e, reunioId }, "[reunions] no s'ha pogut esborrar el directori"));
}

// ─── Participants ─────────────────────────────────────────────────────────────

function serialitzarParticipant(p: Prisma.MunicipiReunioParticipantGetPayload<object>): ParticipantReunio {
  return {
    id: p.id, tipus: p.tipus as ParticipantReunio["tipus"], regidorId: p.regidorId, userId: p.userId, nom: p.nom, carrec: p.carrec, entitat: p.entitat,
    rolExtern: p.rolExtern, bandol: p.bandol as Bandol, grupMunicipalId: p.grupMunicipalId, grupParlantsId: p.grupParlantsId, previst: p.previst,
    assistencia: p.assistencia as ParticipantReunio["assistencia"], color: p.color, notes: p.notes, ordre: p.ordre,
  };
}

/** Dades d'un participant REGIDOR a la data de la reunió (nom, càrrec, grup i bàndol). */
async function dadesRegidor(espaiId: string, regidorId: string, data: Date | null) {
  const reg = await prisma.municipiRegidor.findFirst({ where: { id: regidorId, espaiId }, include: { adscripcions: true } });
  if (!reg) throw new ReunioError("El regidor no és d'aquest municipi");
  const r = serialitzarRegidor(reg);
  const g = grupEnData(r, data);
  const grup = g && g !== GRUP_NO_ADSCRIT ? await prisma.municipiGrup.findFirst({ where: { id: g, espaiId }, select: { propi: true, govern: true } }) : null;
  return {
    nom: reg.nom,
    carrec: reg.carrec ?? null,
    grupMunicipalId: g,
    bandol: bandolDe({ tipus: "REGIDOR", regidorPropi: reg.propi, grupPropi: grup?.propi, grupGovern: grup?.govern }),
  };
}

export async function afegirParticipant(espaiId: string, reunioId: string, p: ParticipantInput): Promise<ParticipantReunio> {
  const reunio = await prisma.municipiReunio.findFirst({ where: { id: reunioId, espaiId }, select: { dataInici: true, _count: { select: { participants: true } } } });
  if (!reunio) throw new ReunioError("Reunió no trobada", 404, "NOT_FOUND");
  if (reunio._count.participants >= 60) throw new ReunioError("Massa participants (màxim 60)");
  let data: Prisma.MunicipiReunioParticipantUncheckedCreateInput;
  if (p.tipus === "REGIDOR") {
    if (!p.regidorId) throw new ReunioError("Cal indicar el regidor");
    const ja = await prisma.municipiReunioParticipant.findFirst({ where: { reunioId, regidorId: p.regidorId } });
    if (ja) return serialitzarParticipant(ja);
    const r = await dadesRegidor(espaiId, p.regidorId, reunio.dataInici);
    data = { reunioId, espaiId, tipus: "REGIDOR", regidorId: p.regidorId, nom: r.nom, carrec: p.carrec ?? r.carrec, grupMunicipalId: r.grupMunicipalId, bandol: p.bandol ?? r.bandol };
  } else {
    const nom = p.nom?.trim();
    if (!nom) throw new ReunioError("Cal el nom del participant");
    data = {
      reunioId, espaiId, tipus: p.tipus, nom, carrec: p.carrec ?? null, entitat: p.entitat ?? null,
      rolExtern: p.tipus === "EXTERN" ? (p.rolExtern ?? null) : null, userId: p.tipus === "EQUIP" ? (p.userId ?? null) : null,
      bandol: p.bandol ?? bandolDe({ tipus: p.tipus }),
    };
  }
  const creat = await prisma.municipiReunioParticipant.create({
    data: { ...data, previst: p.previst ?? true, assistencia: p.assistencia ?? "DESCONEGUDA", notes: p.notes ?? null, ordre: reunio._count.participants },
  });
  return serialitzarParticipant(creat);
}

export async function actualitzarParticipant(espaiId: string, reunioId: string, participantId: string, p: Partial<ParticipantInput> & { color?: string | null; grupParlantsId?: string | null }): Promise<ParticipantReunio> {
  const actual = await prisma.municipiReunioParticipant.findFirst({ where: { id: participantId, reunioId, espaiId } });
  if (!actual) throw new ReunioError("Participant no trobat", 404, "NOT_FOUND");
  if (p.grupParlantsId) {
    if (!(await prisma.municipiReunioGrupParlants.findFirst({ where: { id: p.grupParlantsId, reunioId } }))) throw new ReunioError("El bloc no és d'aquesta reunió");
  }
  const data: Prisma.MunicipiReunioParticipantUncheckedUpdateInput = {};
  if (actual.tipus !== "REGIDOR" && p.nom !== undefined) {
    if (!p.nom?.trim()) throw new ReunioError("Cal el nom del participant");
    data.nom = p.nom.trim();
  }
  for (const c of ["carrec", "entitat", "rolExtern", "bandol", "previst", "assistencia", "notes", "color", "grupParlantsId"] as const) {
    if (p[c] !== undefined) (data as Record<string, unknown>)[c] = p[c];
  }
  return serialitzarParticipant(await prisma.municipiReunioParticipant.update({ where: { id: participantId }, data }));
}

/** Esborra un participant; les assignacions de veus i segments que hi apuntaven passen a «no identificat». */
export async function eliminarParticipant(espaiId: string, reunioId: string, participantId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const p = await tx.municipiReunioParticipant.findFirst({ where: { id: participantId, reunioId, espaiId }, select: { id: true } });
    if (!p) throw new ReunioError("Participant no trobat", 404, "NOT_FOUND");
    const g = await tx.municipiReunioGravacio.findUnique({ where: { reunioId }, select: { id: true, parlantsParticipants: true, segmentsParticipants: true } });
    if (g) {
      const pp = { ...((g.parlantsParticipants as Record<string, string> | null) ?? {}) };
      const sp = { ...((g.segmentsParticipants as Record<string, string> | null) ?? {}) };
      let canvi = false;
      for (const k of Object.keys(pp)) if (pp[k] === participantId) { delete pp[k]; canvi = true; }
      for (const k of Object.keys(sp)) if (sp[k] === participantId) { sp[k] = ""; canvi = true; }
      if (canvi) await tx.municipiReunioGravacio.update({ where: { id: g.id }, data: { parlantsParticipants: pp, segmentsParticipants: sp, versio: { increment: 1 } } });
    }
    await tx.municipiReunioParticipant.delete({ where: { id: participantId } });
  });
}

export async function ordenarParticipants(reunioId: string, ids: string[]): Promise<void> {
  const existents = new Set((await prisma.municipiReunioParticipant.findMany({ where: { reunioId }, select: { id: true } })).map((p) => p.id));
  await prisma.$transaction(ids.filter((id) => existents.has(id)).map((id, i) => prisma.municipiReunioParticipant.update({ where: { id }, data: { ordre: i } })));
}

// ─── Blocs de parlants ────────────────────────────────────────────────────────

export async function desarGrups(
  reunioId: string,
  input: { grups: Array<{ id?: string; clau?: string; nom: string; color?: string; bandol?: string | null }>; assignacio: Record<string, string | null> }
): Promise<GrupParlants[]> {
  return prisma.$transaction(async (tx) => {
    const existents = await tx.municipiReunioGrupParlants.findMany({ where: { reunioId }, select: { id: true } });
    const idsExistents = new Set(existents.map((g) => g.id));
    const mantinguts = new Set<string>();
    const perClau = new Map<string, string>();
    let i = 0;
    for (const g of input.grups) {
      const data = { nom: g.nom, color: g.color ?? PALETA_BLOCS[i % PALETA_BLOCS.length], bandol: g.bandol ?? null, ordre: i };
      let id: string;
      if (g.id && idsExistents.has(g.id)) {
        await tx.municipiReunioGrupParlants.update({ where: { id: g.id }, data });
        id = g.id;
      } else {
        id = (await tx.municipiReunioGrupParlants.create({ data: { ...data, reunioId }, select: { id: true } })).id;
      }
      mantinguts.add(id);
      perClau.set(g.id ?? g.clau ?? id, id);
      if (g.clau) perClau.set(g.clau, id);
      i++;
    }
    const sobrants = [...idsExistents].filter((id) => !mantinguts.has(id));
    if (sobrants.length) await tx.municipiReunioGrupParlants.deleteMany({ where: { id: { in: sobrants } } });
    const participants = await tx.municipiReunioParticipant.findMany({ where: { reunioId }, select: { id: true } });
    for (const p of participants) {
      if (!(p.id in input.assignacio)) continue;
      const v = input.assignacio[p.id];
      const grupId = v ? (perClau.get(v) ?? (mantinguts.has(v) ? v : null)) : null;
      await tx.municipiReunioParticipant.update({ where: { id: p.id }, data: { grupParlantsId: grupId } });
    }
    const grups = await tx.municipiReunioGrupParlants.findMany({ where: { reunioId }, orderBy: { ordre: "asc" } });
    return grups.map((g) => ({ id: g.id, nom: g.nom, color: g.color, bandol: (g.bandol as Bandol | null) ?? null, ordre: g.ordre }));
  });
}

// ─── Recursos ─────────────────────────────────────────────────────────────────

type FilaRecurs = Prisma.MunicipiReunioRecursGetPayload<object>;

function serialitzarRecurs(r: FilaRecurs, noDisponible = false): RecursReunio {
  return {
    id: r.id, fase: r.fase as FaseRecurs, tipus: r.tipus as TipusRecurs, refId: r.refId, refRang: (r.refRang as RecursReunio["refRang"]) ?? null,
    nom: r.nom, descripcio: r.descripcio, url: r.url, mimeType: r.mimeType, mida: r.mida, teFitxer: !!r.path, caracters: r.caracters,
    pagines: r.pagines, incloure: r.incloure, ...(noDisponible ? { noDisponible: true } : {}), createdAt: r.createdAt.toISOString(),
  };
}

export function extensioRecurs(nom: string): string | null {
  const ext = path.extname(nom).toLowerCase();
  return ext in EXT_RECURS ? ext : null;
}

async function seguentOrdre(reunioId: string): Promise<number> {
  const a = await prisma.municipiReunioRecurs.aggregate({ where: { reunioId }, _max: { ordre: true } });
  return (a._max.ordre ?? -1) + 1;
}

export async function afegirRecursFitxer(opts: {
  espaiId: string; reunioId: string; autorId: string | null; nom: string; buffer: Buffer; tipus?: "FITXER" | "ACTA" | "NOTES"; fase?: FaseRecurs; descripcio?: string | null;
}): Promise<RecursReunio> {
  const ext = extensioRecurs(opts.nom);
  if (!ext) throw new ReunioError(`Format no suportat. Accepta: ${EXTENSIONS_RECURS.join(", ")}`);
  if (!opts.buffer.length) throw new ReunioError("El fitxer és buit");
  if (opts.buffer.length > RECURS_MAX_BYTES) throw new ReunioError(`El fitxer supera ${RECURS_MAX_BYTES / 1024 / 1024} MB`);
  if (ext === ".pdf" && opts.buffer.subarray(0, 5).toString("latin1") !== "%PDF-") throw new ReunioError("El fitxer no és un PDF vàlid");
  let extret: { text: string; pagines: number | null } = { text: "", pagines: null };
  try {
    extret = await extreureText(ext === ".csv" ? ".txt" : ext, opts.buffer);
  } catch (e) {
    logger.warn({ err: e, reunioId: opts.reunioId }, "[reunions] no s'ha pogut extreure el text del recurs");
  }
  const rel = path.join(dirReunio(opts.espaiId, opts.reunioId), "recursos", `${crypto.randomUUID()}${ext}`);
  const abs = resolvePhysicalPath(rel);
  await ensureDir(abs);
  await fs.writeFile(abs, opts.buffer);
  const tipus = opts.tipus ?? "FITXER";
  const text = extret.text.slice(0, TEXT_MAX);
  const r = await prisma.municipiReunioRecurs.create({
    data: {
      reunioId: opts.reunioId, espaiId: opts.espaiId, fase: opts.fase ?? (tipus === "ACTA" ? "RESULTAT" : "PREPARACIO"), tipus,
      nom: path.basename(opts.nom).replace(/[\u0000-\u001f"\\/]/g, "_").slice(0, 200) || "document", descripcio: opts.descripcio ?? null,
      mimeType: EXT_RECURS[ext], mida: opts.buffer.length, path: rel, text: text || null, caracters: text.length, pagines: extret.pagines,
      autorId: opts.autorId, ordre: await seguentOrdre(opts.reunioId),
    },
  });
  return serialitzarRecurs(r);
}

export async function afegirRecursText(opts: {
  espaiId: string; reunioId: string; autorId: string | null; tipus: "TEXT" | "ACTA" | "NOTES" | "ENLLAC"; nom: string; text?: string | null; url?: string | null; fase?: FaseRecurs;
}): Promise<RecursReunio> {
  const text = (opts.text ?? "").trim().slice(0, TEXT_MAX);
  if (opts.tipus === "ENLLAC") {
    if (!opts.url || !/^https?:\/\//i.test(opts.url)) throw new ReunioError("L'enllaç ha de començar per http:// o https://");
  } else if (!text) throw new ReunioError("El text és buit");
  const r = await prisma.municipiReunioRecurs.create({
    data: {
      reunioId: opts.reunioId, espaiId: opts.espaiId, tipus: opts.tipus, nom: opts.nom.slice(0, 200),
      fase: opts.fase ?? (opts.tipus === "ACTA" || opts.tipus === "NOTES" ? "RESULTAT" : "PREPARACIO"),
      text: text || null, caracters: text.length, url: opts.url ?? null, autorId: opts.autorId, ordre: await seguentOrdre(opts.reunioId),
    },
  });
  return serialitzarRecurs(r);
}

export type RefRecursInput =
  | { tipus: "DECRET" | "JUNTA_ACORD" | "CONEIXEMENT" | "REUNIO"; refIds: string[] }
  | { tipus: "PLE"; refIds: string[]; rang?: { inici?: number; fi?: number; regidorId?: string } };

/**
 * Afegeix recursos per referència. Cada font exigeix el seu permís; la Base de
 * Coneixement es COPIA (com a la preparació), la resta es referencia (viva).
 */
export async function afegirRecursosRef(
  access: MunicipiAccess,
  userId: string,
  reunioId: string,
  input: RefRecursInput,
  fase: FaseRecurs = "PREPARACIO"
): Promise<{ afegits: RecursReunio[]; omesos: string[] }> {
  const espaiId = access.espai.id;
  const permis: Record<RefRecursInput["tipus"], string> = { DECRET: "decrets", JUNTA_ACORD: "juntes", CONEIXEMENT: "coneixement", PLE: "plens", REUNIO: "reunions" };
  if (!municipiLevelAtLeast(access.permisos[permis[input.tipus]], "VIEW")) throw new ReunioError("No tens accés a aquesta font", 403, "FORBIDDEN");
  const ids = [...new Set(input.refIds)].slice(0, 50);
  const ja = new Set((await prisma.municipiReunioRecurs.findMany({ where: { reunioId, tipus: input.tipus, refId: { in: ids } }, select: { refId: true, refRang: true } }))
    .filter((r) => input.tipus !== "PLE" || !r.refRang)
    .map((r) => r.refId));
  const omesos: string[] = [];
  const afegits: RecursReunio[] = [];
  let ordre = await seguentOrdre(reunioId);
  const crea = async (d: Omit<Prisma.MunicipiReunioRecursUncheckedCreateInput, "reunioId" | "espaiId" | "ordre" | "fase">) => {
    afegits.push(serialitzarRecurs(await prisma.municipiReunioRecurs.create({ data: { ...d, reunioId, espaiId, fase, autorId: userId, ordre: ordre++ } })));
  };
  for (const id of ids) {
    if (ja.has(id) && !(input.tipus === "PLE" && input.rang)) { omesos.push(`${id}: ja adjuntat`); continue; }
    switch (input.tipus) {
      case "DECRET": {
        const d = await prisma.municipiDecret.findFirst({ where: { id, espaiId }, select: { id: true, titol: true, numero: true, data: true, resum: true } });
        if (!d) { omesos.push(`${id}: decret no trobat`); break; }
        await crea({ tipus: "DECRET", refId: d.id, nom: `Decret ${d.numero ?? ""} · ${d.titol}`.slice(0, 200), descripcio: d.data.toISOString().slice(0, 10), caracters: d.resum?.length ?? 0 });
        break;
      }
      case "JUNTA_ACORD": {
        const a = await prisma.municipiJuntaAcord.findFirst({ where: { id, espaiId }, select: { id: true, titol: true, text: true } });
        if (!a) { omesos.push(`${id}: acord no trobat`); break; }
        await crea({ tipus: "JUNTA_ACORD", refId: a.id, nom: a.titol.slice(0, 200), caracters: a.text.length });
        break;
      }
      case "CONEIXEMENT": {
        const t = await prisma.municipiConeixementText.findFirst({ where: { id, espaiId }, select: { id: true, titol: true, text: true, descripcio: true } });
        if (!t) { omesos.push(`${id}: text no trobat`); break; }
        const text = t.text.slice(0, TEXT_MAX);
        await crea({ tipus: "CONEIXEMENT", refId: t.id, nom: t.titol.slice(0, 200), descripcio: t.descripcio, text, caracters: text.length });
        break;
      }
      case "PLE": {
        const p = await prisma.municipiPle.findFirst({ where: { id, espaiId }, select: { id: true, titol: true, dataPle: true } });
        if (!p) { omesos.push(`${id}: ple no trobat`); break; }
        const rang = input.rang && (input.rang.inici != null || input.rang.fi != null || input.rang.regidorId) ? input.rang : null;
        await crea({ tipus: "PLE", refId: p.id, refRang: rang ?? undefined, nom: (p.titol ?? `Ple ${p.dataPle?.toISOString().slice(0, 10) ?? ""}`).slice(0, 200), descripcio: p.dataPle?.toISOString().slice(0, 10) ?? null });
        break;
      }
      case "REUNIO": {
        if (id === reunioId) { omesos.push(`${id}: és aquesta mateixa reunió`); break; }
        const r = await prisma.municipiReunio.findFirst({ where: { id, espaiId }, select: { id: true, titol: true, visibilitat: true, autorId: true, dataInici: true } });
        if (!r || !municipiLevelAtLeast(await nivellReunio(access, userId, r), "VIEW")) { omesos.push(`${id}: reunió no trobada`); break; }
        await crea({ tipus: "REUNIO", refId: r.id, nom: r.titol.slice(0, 200), descripcio: r.dataInici?.toISOString().slice(0, 10) ?? null });
        break;
      }
    }
  }
  return { afegits, omesos };
}

export async function actualitzarRecurs(reunioId: string, recursId: string, d: { nom?: string; incloure?: boolean; fase?: FaseRecurs; ordre?: number; descripcio?: string | null }): Promise<RecursReunio> {
  const r = await prisma.municipiReunioRecurs.findFirst({ where: { id: recursId, reunioId } });
  if (!r) throw new ReunioError("Recurs no trobat", 404, "NOT_FOUND");
  return serialitzarRecurs(await prisma.municipiReunioRecurs.update({ where: { id: recursId }, data: d }));
}

export async function eliminarRecurs(reunioId: string, recursId: string): Promise<void> {
  const r = await prisma.municipiReunioRecurs.findFirst({ where: { id: recursId, reunioId }, select: { id: true, path: true } });
  if (!r) throw new ReunioError("Recurs no trobat", 404, "NOT_FOUND");
  await prisma.municipiReunioRecurs.delete({ where: { id: recursId } });
  if (r.path) await fs.unlink(resolvePhysicalPath(r.path)).catch(() => null);
}

export async function fitxerRecurs(reunioId: string, recursId: string): Promise<{ nom: string; mimeType: string; buffer: Buffer } | null> {
  const r = await prisma.municipiReunioRecurs.findFirst({ where: { id: recursId, reunioId }, select: { nom: true, mimeType: true, path: true } });
  if (!r?.path) return null;
  const buffer = await fs.readFile(resolvePhysicalPath(r.path)).catch(() => null);
  if (!buffer) return null;
  return { nom: r.nom, mimeType: r.mimeType ?? "application/octet-stream", buffer };
}

/** Marca com a «no disponible» les referències trencades o sense permís. */
async function disponibilitatRecursos(access: MunicipiAccess, userId: string, recursos: FilaRecurs[]): Promise<Set<string>> {
  const no = new Set<string>();
  const per = (t: string) => recursos.filter((r) => r.tipus === t && r.refId).map((r) => r.refId!);
  const pot = (k: string) => municipiLevelAtLeast(access.permisos[k], "VIEW");
  const espaiId = access.espai.id;
  const [dec, acr, ple, reu] = await Promise.all([
    pot("decrets") ? prisma.municipiDecret.findMany({ where: { espaiId, id: { in: per("DECRET") } }, select: { id: true } }) : [],
    pot("juntes") ? prisma.municipiJuntaAcord.findMany({ where: { espaiId, id: { in: per("JUNTA_ACORD") } }, select: { id: true } }) : [],
    pot("plens") ? prisma.municipiPle.findMany({ where: { espaiId, id: { in: per("PLE") } }, select: { id: true } }) : [],
    prisma.municipiReunio.findMany({ where: { AND: [whereReunionsVisibles(espaiId, access, userId), { id: { in: per("REUNIO") } }] }, select: { id: true } }),
  ]);
  const ok = new Set([...dec, ...acr, ...ple, ...reu].map((x) => x.id));
  for (const r of recursos) if (RECURSOS_REFERENCIA.includes(r.tipus as TipusRecurs) && r.refId && !ok.has(r.refId)) no.add(r.id);
  return no;
}

// ─── Detall ───────────────────────────────────────────────────────────────────

const SELECT_DETALL = {
  ...SELECT_RESUM,
  convocant: true, convocantDetall: true, enllac: true, objectiu: true, context: true, temes: true, resultatDesitjat: true, liniesVermelles: true,
  instruccionsIA: true, notesResultat: true, idioma: true, puntOrdreDia: true, reunioAnteriorId: true, analisiError: true, conclusionsError: true,
  autorId: true, createdAt: true,
  ple: { select: { id: true, titol: true, dataPle: true } },
  preparacio: { select: { id: true, titol: true } },
  grupsParlants: { orderBy: { ordre: "asc" } },
  recursos: { orderBy: [{ fase: "asc" }, { ordre: "asc" }] },
} satisfies Prisma.MunicipiReunioSelect;

export async function detallReunio(access: MunicipiAccess, userId: string, reunioId: string): Promise<ReunioDetall | null> {
  const fila = await prisma.municipiReunio.findFirst({ where: { id: reunioId, espaiId: access.espai.id }, select: SELECT_DETALL });
  if (!fila) return null;
  const nivell = await nivellReunio(access, userId, { id: fila.id, visibilitat: fila.visibilitat, autorId: fila.autorId });
  if (!municipiLevelAtLeast(nivell, "VIEW")) return null;

  const [participants, gravacio, informes, noDisp] = await Promise.all([
    prisma.municipiReunioParticipant.findMany({ where: { reunioId }, orderBy: { ordre: "asc" } }),
    prisma.municipiReunioGravacio.findUnique({
      where: { reunioId },
      select: {
        estat: true, progres: true, fase: true, error: true, duradaSegons: true, numParlants: true, numSegments: true, audioPath: true, audioMida: true,
        conservarAudio: true, audioEsborratAt: true, iniciatAt: true, completatAt: true, versio: true, idioma: true,
        fitxers: { orderBy: { ordre: "asc" }, select: { id: true, ordre: true, nom: true, mida: true, duradaSegons: true, teVideo: true, path: true } },
      },
    }),
    prisma.municipiReunioInforme.findMany({ where: { reunioId }, orderBy: { createdAt: "desc" }, select: { id: true, tipus: true, origen: true, model: true, createdAt: true, autorId: true } }),
    disponibilitatRecursos(access, userId, fila.recursos),
  ]);
  const autors = new Map(
    (await prisma.user.findMany({ where: { id: { in: [...new Set(informes.map((i) => i.autorId).filter(Boolean) as string[])] } }, select: { id: true, name: true, email: true } }))
      .map((u) => [u.id, u.name ?? u.email])
  );
  const versio = (i: (typeof informes)[number]): VersioInforme => ({ id: i.id, origen: i.origen as VersioInforme["origen"], model: i.model, createdAt: i.createdAt.toISOString(), autorNom: i.autorId ? (autors.get(i.autorId) ?? null) : null });
  const potEditar = nivell === "EDIT";
  return {
    ...resum(fila),
    convocant: fila.convocant, convocantDetall: fila.convocantDetall, enllac: fila.enllac, objectiu: fila.objectiu, context: fila.context,
    temes: netejarTemes(fila.temes), resultatDesitjat: fila.resultatDesitjat, liniesVermelles: fila.liniesVermelles, instruccionsIA: fila.instruccionsIA,
    notesResultat: fila.notesResultat, idioma: fila.idioma, puntOrdreDia: fila.puntOrdreDia, reunioAnteriorId: fila.reunioAnteriorId,
    ple: fila.ple ? { id: fila.ple.id, titol: fila.ple.titol ?? "Ple", dataPle: iso(fila.ple.dataPle) } : null,
    preparacio: fila.preparacio,
    participants: participants.map(serialitzarParticipant),
    grupsParlants: fila.grupsParlants.map((g) => ({ id: g.id, nom: g.nom, color: g.color, bandol: (g.bandol as Bandol | null) ?? null, ordre: g.ordre })),
    recursos: fila.recursos.map((x) => serialitzarRecurs(x, noDisp.has(x.id))),
    gravacio: gravacio
      ? {
          estat: gravacio.estat as EstatGravacio, progres: gravacio.progres, fase: gravacio.fase, error: gravacio.error, duradaSegons: gravacio.duradaSegons,
          numParlants: gravacio.numParlants, numSegments: gravacio.numSegments, audioDisponible: !!gravacio.audioPath, audioMida: gravacio.audioMida,
          conservarAudio: gravacio.conservarAudio, audioEsborratAt: iso(gravacio.audioEsborratAt), iniciatAt: iso(gravacio.iniciatAt), completatAt: iso(gravacio.completatAt),
          versio: gravacio.versio, idioma: gravacio.idioma,
          fitxers: gravacio.fitxers.map((f) => ({ id: f.id, ordre: f.ordre, nom: f.nom, mida: f.mida, duradaSegons: f.duradaSegons, teVideo: f.teVideo, disponible: !!f.path })),
        }
      : null,
    versionsPrevia: informes.filter((i) => i.tipus === "PREVIA").map(versio),
    versionsConclusions: informes.filter((i) => i.tipus === "CONCLUSIONS").map(versio),
    analisiError: fila.analisiError,
    conclusionsError: fila.conclusionsError,
    autorId: fila.autorId,
    createdAt: fila.createdAt.toISOString(),
    potEditar,
    potEliminar: potEditar && municipiLevelAtLeast(access.permisos["reunions.eliminar"], "EDIT"),
    potConfidencial: municipiLevelAtLeast(access.permisos["reunions.confidencial"], "VIEW"),
    potGestionarAcces: potGestionarAcces(access, userId, { autorId: fila.autorId }, nivell),
  };
}

// ─── Accés (visibilitat i llista) ─────────────────────────────────────────────

export async function llegirAcces(espaiId: string, reunioId: string) {
  const [r, llista, membres] = await Promise.all([
    prisma.municipiReunio.findUnique({ where: { id: reunioId }, select: { visibilitat: true, autorId: true } }),
    prisma.municipiReunioAcces.findMany({ where: { reunioId }, select: { membreId: true, nivell: true } }),
    prisma.municipiMembre.findMany({ where: { espaiId }, select: { id: true, userId: true, user: { select: { name: true, email: true } }, rol: { select: { nom: true, sistema: true, permisos: true } } } }),
  ]);
  const { rolPermisos } = await import("./municipi-db");
  return {
    visibilitat: r?.visibilitat ?? "EQUIP",
    autorId: r?.autorId ?? null,
    membres: membres
      .map((m) => ({ membreId: m.id, userId: m.userId, nom: m.user.name ?? m.user.email, rol: m.rol.nom, nivellRol: rolPermisos(m.rol)["reunions"] ?? "NONE" }))
      .filter((m) => m.nivellRol !== "NONE"),
    llista: llista.map((a) => ({ membreId: a.membreId, nivell: a.nivell as "VIEW" | "EDIT" })),
  };
}

export async function desarAcces(espaiId: string, reunioId: string, d: { visibilitat: "EQUIP" | "RESTRINGIDA"; membres: Array<{ membreId: string; nivell: "VIEW" | "EDIT" }> }) {
  const actual = await llegirAcces(espaiId, reunioId);
  const nivellRol = new Map(actual.membres.map((m) => [m.membreId, m.nivellRol]));
  const valids = d.membres.filter((m) => nivellRol.has(m.membreId)).map((m) => ({ ...m, nivell: m.nivell === "EDIT" && nivellRol.get(m.membreId) !== "EDIT" ? ("VIEW" as const) : m.nivell }));
  await prisma.$transaction([
    prisma.municipiReunio.update({ where: { id: reunioId }, data: { visibilitat: d.visibilitat } }),
    prisma.municipiReunioAcces.deleteMany({ where: { reunioId } }),
    ...(valids.length ? [prisma.municipiReunioAcces.createMany({ data: valids.map((m) => ({ reunioId, membreId: m.membreId, nivell: m.nivell })) })] : []),
  ]);
  return { membres: valids.length };
}

export function gravacioActiva(estat: string | null | undefined): boolean {
  return !!estat && (ESTATS_GRAVACIO_ACTIUS as string[]).includes(estat);
}

/** Resposta d'error d'una ruta de reunions (ReunioError → codi; la resta → 500). */
export function respostaErrorReunio(e: unknown): Response {
  if (e instanceof ReunioError) return Response.json({ error: e.message, code: e.code }, { status: e.status, headers: { "Cache-Control": "private, no-store" } });
  logger.error({ err: e }, "[reunions] error inesperat");
  return Response.json({ error: "Error intern", code: "INTERNAL_ERROR" }, { status: 500 });
}
