/**
 * Preparador de mocions — part de servidor (BD, versions, context, dossier,
 * IA en segon pla, exportació i arxiu). NOMÉS servidor. Contracte:
 * lib/municipi-mocions-api.ts; prompts i normalitzadors: lib/municipi-mocions-ia.ts.
 * Compartit per l'API (/api/municipi/[slug]/mocions) i l'MCP
 * (lib/mcp-tools-mocions.ts): l'auditoria la fa qui crida.
 *
 * El DOSSIER d'una moció és tot el que rep la IA: qui som, grups i regidors,
 * la moció (idea, instruccions, text vigent), la configuració del ROM, els
 * adjunts, el context vinculat de la Base de Coneixement (complet), mocions i
 * textos similars de l'arxiu (amb el resultat i la votació de cada grup), la
 * preparació del ple vinculada (ordre del dia), resultats del cercador
 * municipal, punts del programa electoral i, si l'usuari hi té accés, el
 * corpus del partit.
 */

import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { Prisma } from "@prisma/client";
import { Document, HeadingLevel, Packer, Paragraph, TextRun, AlignmentType } from "docx";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { ensureDir, resolvePhysicalPath } from "./drive-storage";
import { extreureText } from "./municipi-plens-documents";
import { safeParseJson } from "./llm";
import { decretsLLMXat, pressupostCaracters, proveidorDecrets } from "./runpod-llm";
import { preferenciaIaEspai } from "./municipi-ia-config";
import { cercaCorpusPartit, type AccesCorpus, type HitCorpus } from "./municipi-preparacio-corpus";
import { cercaUniversalMunicipi } from "./municipi-cerca-universal-server";
import type { FontCerca } from "./municipi-cerca-universal";
import { puntsOrdreDia } from "./municipi-preparacio-api";
import {
  RESULTATS_MOCIO,
  TIPUS_MOCIO,
  type ResultatMocio,
  type TipusMocio,
} from "./municipi-coneixement-api";
import {
  cercaConeixement,
  crearMocioArxiu,
  normalitzaEsmenes,
  normalitzaVotacio,
  paraulesClau,
  actualitzarMocioArxiu,
} from "./municipi-coneixement-server";
import {
  CONFIG_MOCIONS_DEFECTE,
  ESTATS_MOCIO,
  TIPUS_ADJUNT_MOCIO,
  avisosMocio,
  calculaDataLimit,
  composaTextMocio,
  type AdjuntMocio,
  type AnalisiMocio,
  type ArgumentariMocio,
  type ComunicacioMocio,
  type ConfigMocions,
  type EsmenesPrevistesMocio,
  type EstatIA,
  type EstatMocio,
  type MocioCrear,
  type MocioDetall,
  type MocioLlista,
  type MocioPatch,
  type OperacioIA,
  type SuggerimentsContext,
  type VersioMocio,
} from "./municipi-mocions-api";
import {
  MAX_TOKENS_PER_OPERACIO,
  SYSTEM_PER_OPERACIO,
  normalitzarAnalisi,
  normalitzarArgumentari,
  normalitzarComunicacio,
  normalitzarEsmenesPrevistes,
  normalitzarRedaccio,
  netejaAcord,
  type RedaccioMocio,
} from "./municipi-mocions-ia";

export class MocioError extends Error {}

/** Què pot veure l'usuari per construir el context */
export interface AccesMocio {
  corpus: AccesCorpus;
  /** Fonts del cercador municipal permeses */
  fonts: FontCerca[];
  /** Pot veure el programa electoral */
  programa: boolean;
  /** Pot veure la Base de Coneixement del municipi (permís `coneixement`) */
  coneixement: boolean;
}

export const SENSE_ACCES_EXTRA: AccesMocio = { corpus: { intervencions: false, coneixement: false }, fonts: [], programa: false, coneixement: false };

const enLlista = <T extends string>(llista: readonly T[], v: unknown, defecte: T): T => ((llista as readonly string[]).includes(String(v)) ? (v as T) : defecte);
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

function data(v: string | null | undefined): Date | null | undefined {
  if (v === undefined) return undefined;
  if (!v) return null;
  const d = new Date(v);
  if (isNaN(d.getTime())) throw new MocioError(`Data no vàlida: ${v}`);
  return d;
}

const llistaNeta = (v: unknown, max = 40, llarg = 6_000) =>
  (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim().slice(0, llarg)).slice(0, max);

async function noms(ids: Array<string | null>): Promise<Map<string, string>> {
  const unics = Array.from(new Set(ids.filter((x): x is string => !!x)));
  if (!unics.length) return new Map();
  const us = await prisma.user.findMany({ where: { id: { in: unics } }, select: { id: true, name: true } });
  return new Map(us.map((u) => [u.id, u.name]));
}

// ─── Configuració (ROM) ───────────────────────────────────────────────────────

export async function obtenirConfig(espaiId: string): Promise<ConfigMocions> {
  const c = await prisma.municipiMocioConfig.findUnique({ where: { espaiId } });
  if (!c) {
    const espai = await prisma.espaiMunicipal.findUnique({ where: { id: espaiId }, select: { nom: true } });
    return { ...CONFIG_MOCIONS_DEFECTE, nomOficial: espai ? `Ajuntament ${/^[aeiouàèéíòóú]/i.test(espai.nom) ? "d'" : "de "}${espai.nom}` : null };
  }
  return {
    nomOficial: c.nomOficial,
    diesPresentacio: c.diesPresentacio,
    horesEsmenes: c.horesEsmenes,
    limitPerGrup: c.limitPerGrup,
    minutsIntervencio: c.minutsIntervencio,
    formulaPresentacio: c.formulaPresentacio,
    trasllatsHabituals: c.trasllatsHabituals,
    notesRom: c.notesRom,
  };
}

export async function desarConfig(espaiId: string, p: Partial<ConfigMocions>): Promise<ConfigMocions> {
  const actual = await obtenirConfig(espaiId);
  const ent = (v: unknown, min: number, max: number, def: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : def);
  const c: ConfigMocions = {
    nomOficial: p.nomOficial !== undefined ? p.nomOficial?.trim().slice(0, 200) || null : actual.nomOficial,
    diesPresentacio: p.diesPresentacio !== undefined ? ent(p.diesPresentacio, 0, 60, actual.diesPresentacio) : actual.diesPresentacio,
    horesEsmenes: p.horesEsmenes !== undefined ? ent(p.horesEsmenes, 0, 240, actual.horesEsmenes) : actual.horesEsmenes,
    limitPerGrup: p.limitPerGrup !== undefined ? (p.limitPerGrup === null ? null : ent(p.limitPerGrup, 1, 50, 1)) : actual.limitPerGrup,
    minutsIntervencio: p.minutsIntervencio !== undefined ? ent(p.minutsIntervencio, 1, 60, actual.minutsIntervencio) : actual.minutsIntervencio,
    formulaPresentacio: p.formulaPresentacio !== undefined ? p.formulaPresentacio?.trim().slice(0, 2000) || null : actual.formulaPresentacio,
    trasllatsHabituals: p.trasllatsHabituals !== undefined ? llistaNeta(p.trasllatsHabituals, 30, 300) : actual.trasllatsHabituals,
    notesRom: p.notesRom !== undefined ? p.notesRom?.trim().slice(0, 20_000) || null : actual.notesRom,
  };
  await prisma.municipiMocioConfig.upsert({ where: { espaiId }, create: { espaiId, ...c }, update: c });
  return c;
}

// ─── Llista i detall ──────────────────────────────────────────────────────────

const SEL_LLISTA = {
  id: true, titol: true, tipus: true, estat: true, tema: true, preparacioId: true, dataPle: true, dataLimit: true, resultat: true,
  acords: true, contextTextIds: true, contextMocioIds: true, analisi: true, iaEstat: true, autorId: true, updatedAt: true, createdAt: true,
  _count: { select: { adjunts: true } },
} satisfies Prisma.MunicipiMocioSelect;
type FilaLlista = Prisma.MunicipiMocioGetPayload<{ select: typeof SEL_LLISTA }>;

function serialitzarLlista(m: FilaLlista, ctx: { autors: Map<string, string>; preparacions: Map<string, string>; config: ConfigMocions }): MocioLlista {
  const analisi = m.analisi as { probabilitatAprovacio?: unknown } | null;
  return {
    id: m.id,
    titol: m.titol,
    tipus: enLlista(TIPUS_MOCIO, m.tipus, "ORDINARIA"),
    estat: enLlista(ESTATS_MOCIO, m.estat, "ESBORRANY"),
    tema: m.tema,
    preparacioId: m.preparacioId,
    preparacioTitol: m.preparacioId ? ctx.preparacions.get(m.preparacioId) ?? null : null,
    dataPle: iso(m.dataPle),
    dataLimit: calculaDataLimit(iso(m.dataPle), iso(m.dataLimit), ctx.config.diesPresentacio),
    resultat: m.resultat ? enLlista(RESULTATS_MOCIO, m.resultat, "DESCONEGUT") : null,
    nAcords: m.acords.filter((a) => a.trim()).length,
    nContext: m.contextTextIds.length + m.contextMocioIds.length + m._count.adjunts,
    teAnalisi: !!m.analisi,
    probabilitatAprovacio: analisi && typeof analisi.probabilitatAprovacio === "number" ? analisi.probabilitatAprovacio : null,
    iaEstat: (m.iaEstat as EstatIA | null) ?? null,
    autorNom: m.autorId ? ctx.autors.get(m.autorId) ?? null : null,
    updatedAt: m.updatedAt.toISOString(),
    createdAt: m.createdAt.toISOString(),
  };
}

async function titolsPreparacions(espaiId: string, ids: Array<string | null>): Promise<Map<string, string>> {
  const unics = Array.from(new Set(ids.filter((x): x is string => !!x)));
  if (!unics.length) return new Map();
  const ps = await prisma.municipiPreparacio.findMany({ where: { espaiId, id: { in: unics } }, select: { id: true, titol: true } });
  return new Map(ps.map((p) => [p.id, p.titol]));
}

export async function llistarMocions(espaiId: string, f: { preparacioId?: string | null; estat?: string | null } = {}): Promise<MocioLlista[]> {
  const where: Prisma.MunicipiMocioWhereInput = { espaiId };
  if (f.preparacioId) where.preparacioId = f.preparacioId;
  if (f.estat) where.estat = f.estat;
  const [rows, config] = await Promise.all([
    prisma.municipiMocio.findMany({ where, orderBy: [{ updatedAt: "desc" }], take: 500, select: SEL_LLISTA }),
    obtenirConfig(espaiId),
  ]);
  const [autors, preparacions] = await Promise.all([noms(rows.map((r) => r.autorId)), titolsPreparacions(espaiId, rows.map((r) => r.preparacioId))]);
  return rows.map((r) => serialitzarLlista(r, { autors, preparacions, config }));
}

const SEL_DETALL = {
  ...SEL_LLISTA,
  objectiu: true, instruccions: true, justificacioUrgencia: true, ambits: true, etiquetes: true, signants: true, grupsConjunts: true,
  numeroRegistre: true, dataPresentacio: true, exposicioMotius: true, trasllats: true, votacio: true, esmenesRebudes: true, notesDebat: true,
  analisiAt: true, argumentari: true, argumentariAt: true, comunicacio: true, comunicacioAt: true, esmenesPrevistes: true, esmenesPrevistesAt: true,
  iaOperacio: true, iaFase: true, iaError: true, mocioArxiuId: true,
  adjunts: { orderBy: { createdAt: "asc" as const }, select: { id: true, nom: true, tipus: true, caracters: true, path: true, mimeType: true, createdAt: true } },
  versions: { orderBy: { numero: "desc" as const }, take: 50, select: { id: true, numero: true, titol: true, exposicioMotius: true, acords: true, trasllats: true, origen: true, nota: true, model: true, autorId: true, createdAt: true } },
} satisfies Prisma.MunicipiMocioSelect;

export async function obtenirMocio(espaiId: string, id: string, opts: { potCorpus: boolean }): Promise<MocioDetall | null> {
  const m = await prisma.municipiMocio.findFirst({ where: { id, espaiId }, select: SEL_DETALL });
  if (!m) return null;
  const [config, grups, regidorsPropis, textos, mocionsArxiu, pref] = await Promise.all([
    obtenirConfig(espaiId),
    prisma.municipiGrup.findMany({ where: { espaiId, actiu: true }, orderBy: { ordre: "asc" }, select: { id: true, nom: true, sigles: true, color: true, govern: true, propi: true } }),
    prisma.municipiRegidor.findMany({ where: { espaiId, propi: true, actiu: true, dataBaixa: null }, orderBy: { ordre: "asc" }, select: { id: true, nom: true, carrec: true, portaveu: true } }),
    m.contextTextIds.length ? prisma.municipiConeixementText.findMany({ where: { espaiId, id: { in: m.contextTextIds } }, select: { id: true, titol: true, tipus: true, caracters: true } }) : [],
    m.contextMocioIds.length ? prisma.municipiMocioArxiu.findMany({ where: { espaiId, id: { in: m.contextMocioIds } }, select: { id: true, titol: true, presentant: true, dataPle: true, resultat: true } }) : [],
    preferenciaIaEspai(espaiId, "PREPARACIO"),
  ]);
  const [autors, preparacions] = await Promise.all([
    noms([m.autorId, ...m.versions.map((v) => v.autorId)]),
    titolsPreparacions(espaiId, [m.preparacioId]),
  ]);
  const base = serialitzarLlista(m, { autors, preparacions, config });
  const tipus = enLlista(TIPUS_MOCIO, m.tipus, "ORDINARIA");
  const estat = enLlista(ESTATS_MOCIO, m.estat, "ESBORRANY");
  const versions: VersioMocio[] = m.versions.map((v) => ({
    id: v.id, numero: v.numero, titol: v.titol, exposicioMotius: v.exposicioMotius, acords: v.acords, trasllats: v.trasllats,
    origen: enLlista(["MANUAL", "IA", "MCP", "RESTAURADA"] as const, v.origen, "MANUAL"), nota: v.nota, model: v.model,
    autorNom: v.autorId ? autors.get(v.autorId) ?? null : null, createdAt: v.createdAt.toISOString(),
  }));
  const adjunts: AdjuntMocio[] = m.adjunts.map((a) => ({ id: a.id, nom: a.nom, tipus: a.tipus, caracters: a.caracters, teFitxer: !!a.path, mimeType: a.mimeType, createdAt: a.createdAt.toISOString() }));
  return {
    ...base,
    objectiu: m.objectiu,
    instruccions: m.instruccions,
    justificacioUrgencia: m.justificacioUrgencia,
    ambits: m.ambits,
    etiquetes: m.etiquetes,
    signants: m.signants,
    grupsConjunts: m.grupsConjunts,
    numeroRegistre: m.numeroRegistre,
    dataPresentacio: iso(m.dataPresentacio),
    exposicioMotius: m.exposicioMotius,
    acords: m.acords,
    trasllats: m.trasllats,
    votacio: normalitzaVotacio(m.votacio),
    esmenesRebudes: normalitzaEsmenes(m.esmenesRebudes),
    notesDebat: m.notesDebat,
    analisi: (m.analisi as AnalisiMocio | null) ?? null,
    analisiAt: iso(m.analisiAt),
    argumentari: (m.argumentari as ArgumentariMocio | null) ?? null,
    argumentariAt: iso(m.argumentariAt),
    comunicacio: (m.comunicacio as ComunicacioMocio | null) ?? null,
    comunicacioAt: iso(m.comunicacioAt),
    esmenesPrevistes: (m.esmenesPrevistes as EsmenesPrevistesMocio | null) ?? null,
    esmenesPrevistesAt: iso(m.esmenesPrevistesAt),
    iaOperacio: (m.iaOperacio as OperacioIA | null) ?? null,
    iaFase: m.iaFase,
    iaError: m.iaError,
    adjunts,
    context: {
      textos: m.contextTextIds.map((cid) => textos.find((t) => t.id === cid)).filter((t): t is NonNullable<typeof t> => !!t),
      mocions: m.contextMocioIds
        .map((cid) => mocionsArxiu.find((x) => x.id === cid))
        .filter((x): x is NonNullable<typeof x> => !!x)
        .map((x) => ({ id: x.id, titol: x.titol, presentant: x.presentant, dataPle: iso(x.dataPle), resultat: enLlista(RESULTATS_MOCIO, x.resultat, "DESCONEGUT") })),
    },
    versions,
    mocioArxiuId: m.mocioArxiuId,
    textComplet: composaTextMocio({
      titol: m.titol, tipus, exposicioMotius: m.exposicioMotius, acords: m.acords, trasllats: m.trasllats, signants: m.signants,
      grupsConjunts: m.grupsConjunts, justificacioUrgencia: m.justificacioUrgencia, config, data: m.dataPresentacio ?? undefined,
    }),
    avisos: avisosMocio({
      tipus, estat, titol: m.titol, exposicioMotius: m.exposicioMotius, acords: m.acords, justificacioUrgencia: m.justificacioUrgencia,
      dataLimit: base.dataLimit, dataPle: base.dataPle, signants: m.signants,
    }),
    grups,
    regidorsPropis,
    model: proveidorDecrets(pref, "PREPARACIO")?.model ?? null,
    potCorpus: opts.potCorpus,
  };
}

// ─── Creació i edició ─────────────────────────────────────────────────────────

async function idsValids(espaiId: string, textIds: string[] | undefined, mocioIds: string[] | undefined) {
  const [t, m] = await Promise.all([
    textIds ? prisma.municipiConeixementText.findMany({ where: { espaiId, id: { in: textIds.slice(0, 200) } }, select: { id: true } }) : null,
    mocioIds ? prisma.municipiMocioArxiu.findMany({ where: { espaiId, id: { in: mocioIds.slice(0, 200) } }, select: { id: true } }) : null,
  ]);
  // Conserva l'ordre demanat
  return {
    textIds: t ? textIds!.filter((x, i, a) => a.indexOf(x) === i && t.some((y) => y.id === x)) : undefined,
    mocioIds: m ? mocioIds!.filter((x, i, a) => a.indexOf(x) === i && m.some((y) => y.id === x)) : undefined,
  };
}

async function preparacioValida(espaiId: string, id: string | null | undefined): Promise<string | null | undefined> {
  if (id === undefined) return undefined;
  if (!id) return null;
  const p = await prisma.municipiPreparacio.findFirst({ where: { id, espaiId }, select: { id: true } });
  if (!p) throw new MocioError("La preparació del ple indicada no existeix en aquest municipi");
  return p.id;
}

async function novaVersio(
  tx: Prisma.TransactionClient,
  mocioId: string,
  v: { titol: string; exposicioMotius: string; acords: string[]; trasllats: string[]; origen: VersioMocio["origen"]; nota: string | null; model: string | null; autorId: string | null }
) {
  const darrera = await tx.municipiMocioVersio.findFirst({ where: { mocioId }, orderBy: { numero: "desc" }, select: { numero: true } });
  await tx.municipiMocioVersio.create({ data: { mocioId, numero: (darrera?.numero ?? 0) + 1, ...v } });
}

export async function crearMocio(opts: { espaiId: string; autorId: string | null; origen: "APP" | "MCP"; input: MocioCrear }): Promise<string> {
  const { espaiId, input } = opts;
  const titol = input.titol.trim().slice(0, 400);
  if (!titol) throw new MocioError("Cal un títol");
  const preparacioId = await preparacioValida(espaiId, input.preparacioId);
  let dataPle = data(input.dataPle) ?? null;
  if (!dataPle && preparacioId) dataPle = (await prisma.municipiPreparacio.findUnique({ where: { id: preparacioId }, select: { dataPle: true } }))?.dataPle ?? null;
  const ctx = await idsValids(espaiId, input.contextTextIds ?? [], input.contextMocioIds ?? []);
  let base: { exposicioMotius: string; acords: string[]; tema: string | null; etiquetes: string[] } = { exposicioMotius: "", acords: [], tema: input.tema?.trim() || null, etiquetes: [] };
  const contextMocioIds = ctx.mocioIds ?? [];
  if (input.desDeMocioArxiuId) {
    const a = await prisma.municipiMocioArxiu.findFirst({ where: { id: input.desDeMocioArxiuId, espaiId }, select: { id: true, text: true, acords: true, tema: true, etiquetes: true } });
    if (!a) throw new MocioError("La moció de l'arxiu no existeix en aquest municipi");
    base = { exposicioMotius: a.acords.length ? extreureExposicio(a.text) : a.text.slice(0, 60_000), acords: a.acords, tema: base.tema ?? a.tema, etiquetes: a.etiquetes };
    if (!contextMocioIds.includes(a.id)) contextMocioIds.unshift(a.id);
  }
  const m = await prisma.$transaction(async (tx) => {
    const creada = await tx.municipiMocio.create({
      data: {
        espaiId,
        titol,
        tipus: enLlista(TIPUS_MOCIO, input.tipus, "ORDINARIA"),
        estat: base.exposicioMotius ? "ESBORRANY" : "IDEA",
        objectiu: input.objectiu?.trim().slice(0, 8_000) || null,
        preparacioId: preparacioId ?? null,
        dataPle,
        tema: base.tema?.slice(0, 120) ?? null,
        etiquetes: base.etiquetes,
        exposicioMotius: base.exposicioMotius,
        acords: base.acords,
        contextTextIds: ctx.textIds ?? [],
        contextMocioIds,
        autorId: opts.autorId,
      },
      select: { id: true },
    });
    if (base.exposicioMotius || base.acords.length) {
      await novaVersio(tx, creada.id, {
        titol, exposicioMotius: base.exposicioMotius, acords: base.acords, trasllats: [], origen: opts.origen === "MCP" ? "MCP" : "MANUAL",
        nota: "Creada a partir d'una moció de l'arxiu", model: null, autorId: opts.autorId,
      });
    }
    return creada;
  });
  return m.id;
}

/** Exposició de motius d'un text de moció: el que hi ha abans dels acords. */
function extreureExposicio(text: string): string {
  const idx = text.search(/\n\s*(per tot (aix[oò]|el que s'ha exposat)|acords\b|ACORDS\b|proposa(?:m)? al ple)/i);
  return (idx > 0 ? text.slice(0, idx) : text).trim().slice(0, 60_000);
}

export async function actualitzarMocio(
  espaiId: string,
  id: string,
  p: MocioPatch,
  opts: { autorId: string | null; origen: "MANUAL" | "MCP" }
): Promise<{ camps: string[]; novaVersio: boolean } | null> {
  const m = await prisma.municipiMocio.findFirst({
    where: { id, espaiId },
    select: { id: true, titol: true, exposicioMotius: true, acords: true, trasllats: true, analisi: true, estat: true },
  });
  if (!m) return null;
  const d: Prisma.MunicipiMocioUncheckedUpdateInput = {};
  const s = (v: string | null | undefined, n: number) => (v === undefined ? undefined : v?.trim().slice(0, n) || null);
  if (p.titol !== undefined) {
    const t = p.titol.trim().slice(0, 400);
    if (!t) throw new MocioError("Cal un títol");
    d.titol = t;
  }
  if (p.tipus !== undefined) d.tipus = enLlista(TIPUS_MOCIO, p.tipus, "ORDINARIA");
  if (p.estat !== undefined) d.estat = enLlista(ESTATS_MOCIO, p.estat, "ESBORRANY");
  if (p.objectiu !== undefined) d.objectiu = s(p.objectiu, 8_000);
  if (p.instruccions !== undefined) d.instruccions = s(p.instruccions, 8_000);
  if (p.justificacioUrgencia !== undefined) d.justificacioUrgencia = s(p.justificacioUrgencia, 8_000);
  if (p.tema !== undefined) d.tema = s(p.tema, 120);
  if (p.ambits !== undefined) d.ambits = llistaNeta(p.ambits, 20, 80);
  if (p.etiquetes !== undefined) d.etiquetes = llistaNeta(p.etiquetes, 20, 40).map((x) => x.toLowerCase());
  if (p.signants !== undefined) d.signants = s(p.signants, 500);
  if (p.grupsConjunts !== undefined) d.grupsConjunts = llistaNeta(p.grupsConjunts, 15, 200);
  if (p.numeroRegistre !== undefined) d.numeroRegistre = s(p.numeroRegistre, 100);
  if (p.preparacioId !== undefined) d.preparacioId = await preparacioValida(espaiId, p.preparacioId);
  if (p.dataPle !== undefined) d.dataPle = data(p.dataPle);
  if (p.dataLimit !== undefined) d.dataLimit = data(p.dataLimit);
  if (p.dataPresentacio !== undefined) d.dataPresentacio = data(p.dataPresentacio);
  if (p.exposicioMotius !== undefined) d.exposicioMotius = p.exposicioMotius.slice(0, 60_000);
  if (p.acords !== undefined) d.acords = llistaNeta(p.acords, 30).map(netejaAcord).filter(Boolean);
  if (p.trasllats !== undefined) d.trasllats = llistaNeta(p.trasllats, 20, 400);
  if (p.resultat !== undefined) d.resultat = p.resultat ? enLlista(RESULTATS_MOCIO, p.resultat, "DESCONEGUT") : null;
  if (p.votacio !== undefined) d.votacio = normalitzaVotacio(p.votacio) as unknown as Prisma.InputJsonValue;
  if (p.esmenesRebudes !== undefined) d.esmenesRebudes = normalitzaEsmenes(p.esmenesRebudes) as unknown as Prisma.InputJsonValue;
  if (p.notesDebat !== undefined) d.notesDebat = s(p.notesDebat, 20_000);
  if (p.contextTextIds !== undefined || p.contextMocioIds !== undefined) {
    const v = await idsValids(espaiId, p.contextTextIds, p.contextMocioIds);
    if (v.textIds) d.contextTextIds = v.textIds;
    if (v.mocioIds) d.contextMocioIds = v.mocioIds;
  }
  if (p.checklist) {
    const a = m.analisi as AnalisiMocio | null;
    if (a && Array.isArray(a.checklist) && a.checklist[p.checklist.index]) {
      a.checklist[p.checklist.index] = { ...a.checklist[p.checklist.index], feta: !!p.checklist.feta };
      d.analisi = a as unknown as Prisma.InputJsonValue;
    }
  }
  // Text: si canvia, versió nova
  const titol = (d.titol as string | undefined) ?? m.titol;
  const exposicio = (d.exposicioMotius as string | undefined) ?? m.exposicioMotius;
  const acords = (d.acords as string[] | undefined) ?? m.acords;
  const trasllats = (d.trasllats as string[] | undefined) ?? m.trasllats;
  const canviText =
    titol !== m.titol || exposicio !== m.exposicioMotius || JSON.stringify(acords) !== JSON.stringify(m.acords) || JSON.stringify(trasllats) !== JSON.stringify(m.trasllats);
  if (canviText && m.estat === "IDEA" && p.estat === undefined && (exposicio.trim() || acords.length)) d.estat = "ESBORRANY";
  const textModificat = canviText && (p.exposicioMotius !== undefined || p.acords !== undefined || p.trasllats !== undefined);
  await prisma.$transaction(async (tx) => {
    await tx.municipiMocio.update({ where: { id }, data: d });
    if (textModificat) {
      await novaVersio(tx, id, { titol, exposicioMotius: exposicio, acords, trasllats, origen: opts.origen, nota: p.notaVersio?.trim().slice(0, 500) || null, model: null, autorId: opts.autorId });
    }
  });
  return { camps: Object.keys(p).filter((k) => k !== "notaVersio"), novaVersio: textModificat };
}

/** Desa una redacció (IA de l'app o MCP) com a text vigent i versió nova. */
export async function desarRedaccio(
  espaiId: string,
  id: string,
  r: RedaccioMocio,
  opts: { origen: "IA" | "MCP"; model: string | null; autorId: string | null }
): Promise<number> {
  const m = await prisma.municipiMocio.findFirst({ where: { id, espaiId }, select: { id: true, estat: true, tipus: true } });
  if (!m) throw new MocioError("Moció no trobada");
  return prisma.$transaction(async (tx) => {
    await tx.municipiMocio.update({
      where: { id },
      data: {
        titol: r.titol,
        exposicioMotius: r.exposicioMotius,
        acords: r.acords,
        trasllats: r.trasllats,
        ...(m.tipus === "URGENCIA" && r.justificacioUrgencia ? { justificacioUrgencia: r.justificacioUrgencia } : {}),
        ...(m.estat === "IDEA" ? { estat: "ESBORRANY" } : {}),
      },
    });
    await novaVersio(tx, id, { titol: r.titol, exposicioMotius: r.exposicioMotius, acords: r.acords, trasllats: r.trasllats, origen: opts.origen, nota: r.nota, model: opts.model, autorId: opts.autorId });
    return (await tx.municipiMocioVersio.count({ where: { mocioId: id } })) || 1;
  });
}

export type TipusResultatIA = "ANALISI" | "ARGUMENTARI" | "COMUNICACIO" | "ESMENES";

/** Valida i desa un resultat d'IA (anàlisi, argumentari, comunicació o esmenes previstes). */
export async function desarResultatIA(espaiId: string, id: string, tipus: TipusResultatIA, raw: unknown): Promise<{ errors: string[] }> {
  const m = await prisma.municipiMocio.findFirst({ where: { id, espaiId }, select: { id: true } });
  if (!m) throw new MocioError("Moció no trobada");
  const config = await obtenirConfig(espaiId);
  const ara = new Date();
  let d: Prisma.MunicipiMocioUncheckedUpdateInput;
  let errors: string[];
  if (tipus === "ANALISI") {
    const r = normalitzarAnalisi(raw);
    errors = r.errors;
    if (!r.valor) return { errors };
    d = { analisi: r.valor as unknown as Prisma.InputJsonValue, analisiAt: ara };
  } else if (tipus === "ARGUMENTARI") {
    const r = normalitzarArgumentari(raw, config.minutsIntervencio);
    errors = r.errors;
    if (!r.valor) return { errors };
    d = { argumentari: r.valor as unknown as Prisma.InputJsonValue, argumentariAt: ara };
  } else if (tipus === "COMUNICACIO") {
    const r = normalitzarComunicacio(raw);
    errors = r.errors;
    if (!r.valor) return { errors };
    d = { comunicacio: r.valor as unknown as Prisma.InputJsonValue, comunicacioAt: ara };
  } else {
    const r = normalitzarEsmenesPrevistes(raw);
    errors = r.errors;
    if (!r.valor) return { errors };
    d = { esmenesPrevistes: r.valor as unknown as Prisma.InputJsonValue, esmenesPrevistesAt: ara };
  }
  await prisma.municipiMocio.update({ where: { id }, data: d });
  return { errors: [] };
}

export async function esborrarMocio(espaiId: string, id: string): Promise<boolean> {
  const m = await prisma.municipiMocio.findFirst({ where: { id, espaiId }, select: { id: true, adjunts: { select: { path: true } } } });
  if (!m) return false;
  await prisma.municipiMocio.delete({ where: { id } });
  for (const a of m.adjunts) if (a.path) await fs.unlink(resolvePhysicalPath(a.path)).catch(() => null);
  return true;
}

export async function duplicarMocio(espaiId: string, id: string, autorId: string | null): Promise<string | null> {
  const m = await prisma.municipiMocio.findFirst({
    where: { id, espaiId },
    select: {
      titol: true, tipus: true, objectiu: true, instruccions: true, justificacioUrgencia: true, tema: true, ambits: true, etiquetes: true,
      signants: true, grupsConjunts: true, preparacioId: true, dataPle: true, exposicioMotius: true, acords: true, trasllats: true,
      contextTextIds: true, contextMocioIds: true,
      adjunts: { select: { nom: true, tipus: true, text: true, caracters: true, mimeType: true, mida: true } },
    },
  });
  if (!m) return null;
  const { adjunts, ...camps } = m;
  const titol = `${m.titol} (còpia)`.slice(0, 400);
  const nova = await prisma.$transaction(async (tx) => {
    const n = await tx.municipiMocio.create({
      data: {
        ...camps,
        titol,
        espaiId,
        estat: m.exposicioMotius.trim() ? "ESBORRANY" : "IDEA",
        autorId,
        // Els adjunts es copien com a text (sense el fitxer original)
        adjunts: { create: adjunts.map((a) => ({ ...a, espaiId, autorId })) },
      },
      select: { id: true },
    });
    if (m.exposicioMotius.trim() || m.acords.length) {
      await novaVersio(tx, n.id, { titol, exposicioMotius: m.exposicioMotius, acords: m.acords, trasllats: m.trasllats, origen: "MANUAL", nota: "Duplicada", model: null, autorId });
    }
    return n;
  });
  return nova.id;
}

export async function restaurarVersio(espaiId: string, id: string, versioId: string, autorId: string | null): Promise<boolean> {
  const v = await prisma.municipiMocioVersio.findFirst({ where: { id: versioId, mocioId: id, mocio: { espaiId } } });
  if (!v) return false;
  await prisma.$transaction(async (tx) => {
    await tx.municipiMocio.update({ where: { id }, data: { titol: v.titol, exposicioMotius: v.exposicioMotius, acords: v.acords, trasllats: v.trasllats } });
    await novaVersio(tx, id, { titol: v.titol, exposicioMotius: v.exposicioMotius, acords: v.acords, trasllats: v.trasllats, origen: "RESTAURADA", nota: `Restaurada la versió ${v.numero}`, model: null, autorId });
  });
  return true;
}

// ─── Adjunts ──────────────────────────────────────────────────────────────────

const EXT_ADJUNT = [".pdf", ".docx", ".txt", ".md"];
export const ADJUNT_MAX_BYTES = 25 * 1024 * 1024;
const MAX_TEXT_ADJUNT = 400_000;

export async function afegirAdjunt(opts: { espaiId: string; mocioId: string; autorId: string | null; nom: string; tipus?: string | null; buffer?: Buffer; text?: string }): Promise<AdjuntMocio> {
  const m = await prisma.municipiMocio.findFirst({ where: { id: opts.mocioId, espaiId: opts.espaiId }, select: { id: true } });
  if (!m) throw new MocioError("Moció no trobada");
  let text = opts.text?.slice(0, MAX_TEXT_ADJUNT) ?? "";
  let rel: string | null = null;
  let mimeType: string | null = opts.buffer ? null : "text/plain";
  if (opts.buffer) {
    const ext = path.extname(opts.nom).toLowerCase();
    if (!EXT_ADJUNT.includes(ext)) throw new MocioError("Format no suportat (PDF, DOCX, TXT o MD)");
    if (!opts.buffer.length) throw new MocioError("El fitxer és buit");
    if (opts.buffer.length > ADJUNT_MAX_BYTES) throw new MocioError("El fitxer supera 25 MB");
    if (ext === ".pdf" && opts.buffer.subarray(0, 5).toString("latin1") !== "%PDF-") throw new MocioError("El fitxer no és un PDF vàlid");
    try {
      text = (await extreureText(ext, opts.buffer)).text.slice(0, MAX_TEXT_ADJUNT);
    } catch (err) {
      logger.warn({ err: errorText(err) }, "[mocions] no s'ha pogut extreure el text de l'adjunt");
    }
    mimeType = ext === ".pdf" ? "application/pdf" : ext === ".docx" ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "text/plain; charset=utf-8";
    rel = path.join("plens", opts.espaiId, "mocions-adjunts", `${crypto.randomUUID()}${ext}`);
    const abs = resolvePhysicalPath(rel);
    await ensureDir(abs);
    await fs.writeFile(abs, opts.buffer);
  } else if (!text.trim()) {
    throw new MocioError("Cal un fitxer o un text");
  }
  const a = await prisma.municipiMocioAdjunt.create({
    data: {
      mocioId: m.id,
      espaiId: opts.espaiId,
      nom: path.basename(opts.nom).replace(/[\u0000-\u001f"\\/]/g, "_").slice(0, 200) || "context",
      tipus: enLlista(TIPUS_ADJUNT_MOCIO, opts.tipus, "CONTEXT"),
      text,
      caracters: text.length,
      mimeType,
      mida: opts.buffer?.length ?? text.length,
      path: rel,
      autorId: opts.autorId,
    },
    select: { id: true, nom: true, tipus: true, caracters: true, path: true, mimeType: true, createdAt: true },
  });
  await prisma.municipiMocio.update({ where: { id: m.id }, data: { updatedAt: new Date() } });
  return { id: a.id, nom: a.nom, tipus: a.tipus, caracters: a.caracters, teFitxer: !!a.path, mimeType: a.mimeType, createdAt: a.createdAt.toISOString() };
}

export async function esborrarAdjunt(espaiId: string, mocioId: string, adjuntId: string): Promise<boolean> {
  const a = await prisma.municipiMocioAdjunt.findFirst({ where: { id: adjuntId, mocioId, espaiId }, select: { id: true, path: true } });
  if (!a) return false;
  await prisma.municipiMocioAdjunt.delete({ where: { id: a.id } });
  if (a.path) await fs.unlink(resolvePhysicalPath(a.path)).catch(() => null);
  return true;
}

export async function fitxerAdjunt(espaiId: string, mocioId: string, adjuntId: string) {
  const a = await prisma.municipiMocioAdjunt.findFirst({ where: { id: adjuntId, mocioId, espaiId }, select: { nom: true, mimeType: true, path: true } });
  if (!a?.path) return null;
  return { nom: a.nom, mimeType: a.mimeType ?? "application/octet-stream", buffer: await fs.readFile(resolvePhysicalPath(a.path)) };
}

// ─── Suggeriments de context ──────────────────────────────────────────────────

function consultaMocio(m: { titol: string; objectiu: string | null; tema: string | null; etiquetes: string[]; acords: string[] }): string {
  return [m.titol, m.tema, m.objectiu, m.etiquetes.join(" "), m.acords.slice(0, 3).join(" ")].filter(Boolean).join(". ").slice(0, 800);
}

export async function suggeriments(espaiId: string, id: string, acces: AccesMocio): Promise<SuggerimentsContext | null> {
  const m = await prisma.municipiMocio.findFirst({ where: { id, espaiId }, select: { titol: true, objectiu: true, tema: true, etiquetes: true, acords: true, contextTextIds: true, contextMocioIds: true } });
  if (!m) return null;
  const q = consultaMocio(m);
  const [hits, municipal] = await Promise.all([
    acces.coneixement ? cercaConeixement(espaiId, q, { limit: 24 }) : Promise.resolve([]),
    acces.fonts.length ? cercaUniversalMunicipi(espaiId, q, { fonts: new Set(acces.fonts), limit: 12 }).catch(() => ({ hits: [] })) : Promise.resolve({ hits: [] }),
  ]);
  return {
    mocions: hits
      .filter((h) => h.tipus === "MOCIO")
      .slice(0, 12)
      .map((h) => ({ id: h.id, titol: h.titol, presentant: h.presentant ?? "", dataPle: h.dataPle ?? null, resultat: h.resultat ?? "DESCONEGUT", tema: h.tema, puntuacio: h.puntuacio, vinculada: m.contextMocioIds.includes(h.id) })),
    textos: hits
      .filter((h) => h.tipus === "TEXT")
      .slice(0, 12)
      .map((h) => ({ id: h.id, titol: h.titol, tipus: h.tipusText ?? "ALTRE", tema: h.tema, puntuacio: h.puntuacio, vinculat: m.contextTextIds.includes(h.id) })),
    municipal: municipal.hits.map((h) => ({ font: h.font, id: h.id, titol: h.titol, data: h.data, extracte: h.text.slice(0, 300), url: h.ruta || null })),
  };
}

// ─── Dossier ──────────────────────────────────────────────────────────────────

export interface DossierMocio {
  generatAt: string;
  municipi: { nom: string; nomOficial: string | null };
  nosaltres: { partit: string; grupPropiIds: string[]; regidorsPropis: Array<{ id: string; nom: string; carrec: string | null; portaveu: boolean }>; nota: string };
  grups: Array<{ id: string; nom: string; sigles: string | null; govern: boolean; propi: boolean; regidors: number }>;
  config: ConfigMocions;
  mocio: {
    id: string; titol: string; tipus: TipusMocio; estat: EstatMocio; objectiu: string | null; instruccions: string | null; justificacioUrgencia: string | null;
    tema: string | null; ambits: string[]; etiquetes: string[]; signants: string | null; grupsConjunts: string[];
    dataPle: string | null; dataLimit: string | null; exposicioMotius: string; acords: string[]; trasllats: string[];
    resultat: ResultatMocio | null; votacio: unknown; esmenesRebudes: unknown; notesDebat: string | null;
  };
  adjunts: Array<{ id: string; nom: string; tipus: string; text: string; retallat: boolean }>;
  contextVinculat: {
    textos: Array<{ id: string; titol: string; tipus: string; tema: string | null; font: string | null; text: string; retallat: boolean }>;
    mocions: Array<{ id: string; titol: string; presentant: string; dataPle: string | null; resultat: string; votacio: unknown; esmenes: unknown; resumDebat: string | null; text: string; retallat: boolean }>;
  };
  mocionsSimilars: Array<{ id: string; titol: string; presentant: string; dataPle: string | null; resultat: string; votacio: unknown; acords: string[]; resum: string | null }>;
  textosSimilars: Array<{ id: string; titol: string; tipus: string; extracte: string }>;
  /** Historial de vot de cada grup a les mocions de l'arxiu (per preveure vots) */
  historialVots: Array<{ grup: string; favor: number; contra: number; abstencio: number; mocions: number }>;
  preparacioPle: { id: string; titol: string; dataPle: string | null; ordreDia: Array<{ numero: number; text: string }> } | null;
  cercaMunicipal: Array<{ font: string; id: string; titol: string; data: string | null; text: string }>;
  programaElectoral: Array<{ id: string; titol: string; resum: string | null; missatgeClau: string | null }>;
  posicionamentPartit: HitCorpus[];
  senseCorpus: boolean;
}

function retalla(t: string | null | undefined, n: number): { text: string; retallat: boolean } {
  const s = (t ?? "").trim();
  return s.length > n ? { text: `${s.slice(0, n)}\n[…retallat]`, retallat: true } : { text: s, retallat: false };
}

export async function construirDossierMocio(espaiId: string, id: string, acces: AccesMocio): Promise<DossierMocio | null> {
  const m = await prisma.municipiMocio.findFirst({
    where: { id, espaiId },
    include: { adjunts: { orderBy: { createdAt: "asc" }, select: { id: true, nom: true, tipus: true, text: true } }, espai: { select: { nom: true } } },
  });
  if (!m) return null;
  const q = consultaMocio(m);
  const [config, grups, regidors, textos, mocionsCtx, similars, votsArxiu, preparacio, municipal, programa, corpus] = await Promise.all([
    obtenirConfig(espaiId),
    prisma.municipiGrup.findMany({ where: { espaiId, actiu: true }, orderBy: { ordre: "asc" }, select: { id: true, nom: true, sigles: true, govern: true, propi: true, _count: { select: { regidors: { where: { actiu: true, dataBaixa: null } } } } } }),
    prisma.municipiRegidor.findMany({ where: { espaiId, propi: true, actiu: true, dataBaixa: null }, orderBy: { ordre: "asc" }, select: { id: true, nom: true, carrec: true, portaveu: true } }),
    acces.coneixement && m.contextTextIds.length ? prisma.municipiConeixementText.findMany({ where: { espaiId, id: { in: m.contextTextIds } }, select: { id: true, titol: true, tipus: true, tema: true, font: true, text: true } }) : [],
    acces.coneixement && m.contextMocioIds.length
      ? prisma.municipiMocioArxiu.findMany({ where: { espaiId, id: { in: m.contextMocioIds } }, select: { id: true, titol: true, presentant: true, dataPle: true, resultat: true, votacio: true, esmenes: true, resumDebat: true, text: true } })
      : [],
    acces.coneixement ? cercaConeixement(espaiId, q, { limit: 16, excloure: new Set([...m.contextTextIds, ...m.contextMocioIds]) }) : Promise.resolve([]),
    !acces.coneixement ? Promise.resolve([]) : prisma.municipiMocioArxiu.findMany({ where: { espaiId, votacio: { not: Prisma.DbNull } }, select: { votacio: true }, take: 2000, orderBy: { dataPle: "desc" } }),
    m.preparacioId ? prisma.municipiPreparacio.findFirst({ where: { id: m.preparacioId, espaiId }, select: { id: true, titol: true, dataPle: true, ordreDia: true } }) : null,
    acces.fonts.length ? cercaUniversalMunicipi(espaiId, q, { fonts: new Set(acces.fonts), limit: 15 }).catch(() => ({ hits: [] })) : Promise.resolve({ hits: [] }),
    acces.programa ? programaRelacionat(espaiId, q) : Promise.resolve([]),
    acces.corpus.intervencions || acces.corpus.coneixement ? cercaCorpusPartit(q, acces.corpus, 8).catch(() => []) : Promise.resolve([]),
  ]);
  const idsSimilars = similars.filter((h) => h.tipus === "MOCIO").map((h) => h.id);
  const detallsSimilars = idsSimilars.length
    ? await prisma.municipiMocioArxiu.findMany({ where: { id: { in: idsSimilars } }, select: { id: true, titol: true, presentant: true, dataPle: true, resultat: true, votacio: true, acords: true, resum: true } })
    : [];
  const historial = new Map<string, { favor: number; contra: number; abstencio: number; mocions: number }>();
  for (const v of votsArxiu) {
    for (const g of normalitzaVotacio(v.votacio)) {
      const h = historial.get(g.grup) ?? { favor: 0, contra: 0, abstencio: 0, mocions: 0 };
      h.mocions++;
      if (g.sentit === "FAVOR") h.favor++;
      else if (g.sentit === "CONTRA") h.contra++;
      else if (g.sentit === "ABSTENCIO") h.abstencio++;
      historial.set(g.grup, h);
    }
  }
  const nDocs = Math.max(1, m.adjunts.length + textos.length + mocionsCtx.length);
  const perDoc = Math.max(6_000, Math.floor(180_000 / nDocs));
  const dataPle = iso(m.dataPle);
  return {
    generatAt: new Date().toISOString(),
    municipi: { nom: m.espai.nom, nomOficial: config.nomOficial },
    nosaltres: {
      partit: "Aliança Catalana",
      grupPropiIds: grups.filter((g) => g.propi).map((g) => g.id),
      regidorsPropis: regidors,
      nota: "La moció és NOSTRA (grup municipal d'Aliança Catalana, grups amb propi=true). Tot el que redactis i recomanis és per a NOSALTRES.",
    },
    grups: grups.map((g) => ({ id: g.id, nom: g.nom, sigles: g.sigles, govern: g.govern, propi: g.propi, regidors: g._count.regidors })),
    config,
    mocio: {
      id: m.id, titol: m.titol, tipus: enLlista(TIPUS_MOCIO, m.tipus, "ORDINARIA"), estat: enLlista(ESTATS_MOCIO, m.estat, "ESBORRANY"),
      objectiu: m.objectiu, instruccions: m.instruccions, justificacioUrgencia: m.justificacioUrgencia, tema: m.tema, ambits: m.ambits, etiquetes: m.etiquetes,
      signants: m.signants, grupsConjunts: m.grupsConjunts, dataPle, dataLimit: calculaDataLimit(dataPle, iso(m.dataLimit), config.diesPresentacio),
      exposicioMotius: m.exposicioMotius, acords: m.acords, trasllats: m.trasllats,
      resultat: m.resultat ? enLlista(RESULTATS_MOCIO, m.resultat, "DESCONEGUT") : null, votacio: m.votacio, esmenesRebudes: m.esmenesRebudes, notesDebat: m.notesDebat,
    },
    adjunts: m.adjunts.map((a) => ({ id: a.id, nom: a.nom, tipus: a.tipus, ...retalla(a.text, perDoc) })),
    contextVinculat: {
      textos: textos.map((t) => ({ id: t.id, titol: t.titol, tipus: t.tipus, tema: t.tema, font: t.font, ...retalla(t.text, perDoc) })),
      mocions: mocionsCtx.map((x) => ({ id: x.id, titol: x.titol, presentant: x.presentant, dataPle: iso(x.dataPle), resultat: x.resultat, votacio: x.votacio, esmenes: x.esmenes, resumDebat: x.resumDebat, ...retalla(x.text, perDoc) })),
    },
    mocionsSimilars: detallsSimilars.map((x) => ({ id: x.id, titol: x.titol, presentant: x.presentant, dataPle: iso(x.dataPle), resultat: x.resultat, votacio: x.votacio, acords: x.acords.slice(0, 8), resum: x.resum })),
    textosSimilars: similars.filter((h) => h.tipus === "TEXT").slice(0, 8).map((h) => ({ id: h.id, titol: h.titol, tipus: h.tipusText ?? "ALTRE", extracte: h.extracte })),
    historialVots: Array.from(historial.entries()).map(([grup, h]) => ({ grup, ...h })).sort((a, b) => b.mocions - a.mocions),
    preparacioPle: preparacio ? { id: preparacio.id, titol: preparacio.titol, dataPle: iso(preparacio.dataPle), ordreDia: puntsOrdreDia(preparacio.ordreDia) } : null,
    cercaMunicipal: municipal.hits.map((h) => ({ font: h.font, id: h.id, titol: h.titol, data: h.data, text: h.text.slice(0, 1_200) })),
    programaElectoral: programa,
    posicionamentPartit: corpus,
    senseCorpus: !acces.corpus.intervencions && !acces.corpus.coneixement,
  };
}

async function programaRelacionat(espaiId: string, q: string): Promise<DossierMocio["programaElectoral"]> {
  const paraules = paraulesClau(q).slice(0, 8);
  if (!paraules.length) return [];
  const punts = await prisma.programaPunt.findMany({
    where: { programa: { espaiId }, estat: { not: "DESCARTAT" }, OR: paraules.map((w) => ({ titol: { contains: w, mode: "insensitive" as const } })) },
    select: { id: true, titol: true, resum: true, missatgeClau: true },
    take: 8,
  });
  return punts;
}

export function idsDossierMocio(d: DossierMocio): Set<string> {
  const ids = new Set<string>([d.mocio.id]);
  for (const g of d.grups) ids.add(g.id);
  for (const r of d.nosaltres.regidorsPropis) ids.add(r.id);
  for (const a of d.adjunts) ids.add(a.id);
  for (const t of d.contextVinculat.textos) ids.add(t.id);
  for (const t of d.contextVinculat.mocions) ids.add(t.id);
  for (const t of d.mocionsSimilars) ids.add(t.id);
  for (const t of d.textosSimilars) ids.add(t.id);
  for (const t of d.cercaMunicipal) ids.add(t.id);
  for (const t of d.programaElectoral) ids.add(t.id);
  for (const t of d.posicionamentPartit) ids.add(t.id);
  if (d.preparacioPle) ids.add(d.preparacioPle.id);
  return ids;
}

export function dossierMocioPerModel(d: DossierMocio, max: number): string {
  let s = JSON.stringify(d);
  if (s.length <= max) return s;
  const copia: DossierMocio = JSON.parse(s);
  for (const lim of [15_000, 8_000, 4_000, 2_000]) {
    for (const a of copia.adjunts) a.text = retalla(a.text, lim).text;
    for (const t of copia.contextVinculat.textos) t.text = retalla(t.text, lim).text;
    for (const t of copia.contextVinculat.mocions) t.text = retalla(t.text, lim).text;
    s = JSON.stringify(copia);
    if (s.length <= max) return s;
  }
  return s.slice(0, max);
}

// ─── IA (segon pla) ───────────────────────────────────────────────────────────

const enCurs = new Set<string>();

export async function iniciarIA(
  espaiId: string,
  id: string,
  autorId: string | null,
  operacio: OperacioIA,
  opts: { instruccions?: string | null; minuts?: number | null },
  acces: AccesMocio
): Promise<EstatIA> {
  const prov = proveidorDecrets(await preferenciaIaEspai(espaiId, "PREPARACIO"), "PREPARACIO");
  if (!prov) throw new MocioError("No hi ha cap model d'IA configurat (Configuració → Model d'IA)");
  const m = await prisma.municipiMocio.findFirst({ where: { id, espaiId }, select: { id: true, exposicioMotius: true, acords: true, objectiu: true } });
  if (!m) throw new MocioError("Moció no trobada");
  if (operacio !== "REDACTAR" && !m.exposicioMotius.trim() && !m.acords.length) throw new MocioError("Primer cal redactar la moció (o fer servir «Redactar»)");
  if (operacio === "REDACTAR" && !m.objectiu?.trim() && !m.exposicioMotius.trim()) throw new MocioError("Explica la idea o l'objectiu de la moció abans de redactar-la");
  if (operacio === "MILLORAR" && !opts.instruccions?.trim()) throw new MocioError("Indica què cal millorar");
  if (enCurs.has(id)) return "PROCESSANT";
  enCurs.add(id);
  await prisma.municipiMocio.update({ where: { id }, data: { iaEstat: "PROCESSANT", iaOperacio: operacio, iaError: null, iaFase: "Preparant el dossier" } });
  void executarIA(espaiId, id, autorId, operacio, opts, acces).finally(() => enCurs.delete(id));
  return "PROCESSANT";
}

async function fase(id: string, iaFase: string) {
  await prisma.municipiMocio.update({ where: { id }, data: { iaFase } }).catch(() => null);
}

const TIPUS_PER_OPERACIO: Partial<Record<OperacioIA, TipusResultatIA>> = { ANALITZAR: "ANALISI", ARGUMENTARI: "ARGUMENTARI", COMUNICACIO: "COMUNICACIO", ESMENES: "ESMENES" };

async function executarIA(espaiId: string, id: string, autorId: string | null, operacio: OperacioIA, opts: { instruccions?: string | null; minuts?: number | null }, acces: AccesMocio) {
  try {
    const dossier = await construirDossierMocio(espaiId, id, acces);
    if (!dossier) return;
    const preferit = await preferenciaIaEspai(espaiId, "PREPARACIO");
    const prov = proveidorDecrets(preferit, "PREPARACIO");
    if (!prov) throw new Error("Cap model d'IA configurat");
    const maxSortida = MAX_TOKENS_PER_OPERACIO[operacio];
    const pressupost = Math.min(400_000, pressupostCaracters(prov.id, maxSortida));
    const minuts = opts.minuts && opts.minuts > 0 ? Math.min(60, Math.round(opts.minuts)) : dossier.config.minutsIntervencio;
    const extra = [
      opts.instruccions?.trim() ? `INSTRUCCIONS PER A AQUESTA OPERACIÓ: ${opts.instruccions.trim().slice(0, 4_000)}` : "",
      operacio === "ARGUMENTARI" ? `La intervenció oral ha de durar ${minuts} minuts.` : "",
    ].filter(Boolean).join("\n");
    const user = `DOSSIER DE LA MOCIÓ (JSON):\n${dossierMocioPerModel(dossier, pressupost)}\n\n${extra}\n\nRetorna NOMÉS el JSON demanat.`;
    await fase(id, `Treballant amb ${prov.model}`);
    const system = SYSTEM_PER_OPERACIO[operacio];
    const crida = (missatges: Array<{ role: "user" | "assistant"; content: string }>, temperatura: number) =>
      decretsLLMXat(system, missatges, { json: true, maxTokens: maxSortida, temperature: temperatura, preferit, us: "PREPARACIO", timeoutMs: 15 * 60_000, interactiu: true });
    let r = await crida([{ role: "user", content: user }], operacio === "COMUNICACIO" ? 0.6 : 0.35);
    const tipus = TIPUS_PER_OPERACIO[operacio];
    const valida = (text: string): string[] => {
      const j = safeParseJson(text);
      if (!tipus) return normalitzarRedaccio(j).errors;
      if (tipus === "ANALISI") return normalitzarAnalisi(j).errors;
      if (tipus === "ARGUMENTARI") return normalitzarArgumentari(j, minuts).errors;
      if (tipus === "COMUNICACIO") return normalitzarComunicacio(j).errors;
      return normalitzarEsmenesPrevistes(j).errors;
    };
    let errors = valida(r.text);
    if (errors.length) {
      await fase(id, "Corregint el format de la resposta");
      r = await crida(
        [
          { role: "user", content: user },
          { role: "assistant", content: r.text.slice(0, 40_000) },
          { role: "user", content: `La resposta no és vàlida (${errors.slice(0, 6).join("; ")}). Torna-la a enviar COMPLETA i només en JSON.` },
        ],
        0
      );
      errors = valida(r.text);
      if (errors.length) throw new Error(`La IA no ha retornat un resultat vàlid: ${errors.slice(0, 3).join("; ")}`);
    }
    await fase(id, "Desant");
    const j = safeParseJson(r.text);
    if (!tipus) {
      const { redaccio } = normalitzarRedaccio(j);
      await desarRedaccio(espaiId, id, redaccio!, { origen: "IA", model: r.model, autorId });
    } else {
      await desarResultatIA(espaiId, id, tipus, j);
    }
    await prisma.municipiMocio.update({ where: { id }, data: { iaEstat: "COMPLETAT", iaFase: null, iaError: null } });
  } catch (err) {
    logger.warn({ err: errorText(err), mocioId: id, operacio }, "[mocions] l'operació d'IA ha fallat");
    await prisma.municipiMocio.update({ where: { id }, data: { iaEstat: "ERROR", iaFase: null, iaError: errorText(err).slice(0, 500) } }).catch(() => null);
  }
}

/** En reiniciar Clio, les operacions a mitges queden en error. */
export async function netejarIAMocionsOrfes(): Promise<void> {
  await prisma.municipiMocio
    .updateMany({ where: { iaEstat: "PROCESSANT" }, data: { iaEstat: "ERROR", iaError: "Clio s'ha reiniciat durant l'operació: torna-la a llançar", iaFase: null } })
    .catch(() => null);
}

// ─── Exportació ───────────────────────────────────────────────────────────────

export async function exportarMocio(espaiId: string, id: string, format: "docx" | "md"): Promise<{ nom: string; mimeType: string; buffer: Buffer } | null> {
  const m = await prisma.municipiMocio.findFirst({ where: { id, espaiId } });
  if (!m) return null;
  const config = await obtenirConfig(espaiId);
  const tipus = enLlista(TIPUS_MOCIO, m.tipus, "ORDINARIA");
  const md = composaTextMocio({
    titol: m.titol, tipus, exposicioMotius: m.exposicioMotius, acords: m.acords, trasllats: m.trasllats, signants: m.signants,
    grupsConjunts: m.grupsConjunts, justificacioUrgencia: m.justificacioUrgencia, config, data: m.dataPresentacio ?? undefined,
  });
  const base = `Mocio - ${m.titol}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 ._-]+/g, "").slice(0, 80).trim() || "mocio";
  if (format === "md") return { nom: `${base}.md`, mimeType: "text/markdown; charset=utf-8", buffer: Buffer.from(md, "utf-8") };
  return { nom: `${base}.docx`, mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: await markdownMocioADocx(md) };
}

/** DOCX a partir del Markdown de composaTextMocio (només fa servir #, ##, ### i **negreta**). */
async function markdownMocioADocx(md: string): Promise<Buffer> {
  const runs = (text: string): TextRun[] =>
    text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((t) => (t.startsWith("**") && t.endsWith("**") ? new TextRun({ text: t.slice(2, -2), bold: true }) : new TextRun({ text: t })));
  const paragrafs: Paragraph[] = [];
  for (const linia of md.split("\n")) {
    if (!linia.trim()) continue;
    if (linia.startsWith("# ")) paragrafs.push(new Paragraph({ heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER, spacing: { after: 240 }, children: [new TextRun({ text: linia.slice(2), bold: true })] }));
    else if (linia.startsWith("## ")) paragrafs.push(new Paragraph({ heading: HeadingLevel.HEADING_2, alignment: AlignmentType.CENTER, spacing: { before: 240, after: 240 }, children: [new TextRun({ text: linia.slice(3), bold: true })] }));
    else if (linia.startsWith("### ")) paragrafs.push(new Paragraph({ heading: HeadingLevel.HEADING_3, spacing: { before: 240, after: 120 }, children: [new TextRun({ text: linia.slice(4).toUpperCase(), bold: true })] }));
    else paragrafs.push(new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: { after: 160, line: 320 }, children: runs(linia) }));
  }
  const doc = new Document({
    styles: { default: { document: { run: { font: "Arial", size: 22 } } } },
    sections: [{ properties: { page: { margin: { top: 1418, bottom: 1418, left: 1701, right: 1418 } } }, children: paragrafs }],
  });
  return Packer.toBuffer(doc);
}

// ─── Arxiu ────────────────────────────────────────────────────────────────────

/** Copia (o actualitza) la moció a l'arxiu de la Base de Coneixement amb el resultat. */
export async function arxivarMocio(espaiId: string, id: string, autorId: string | null, origen: "APP" | "MCP"): Promise<{ mocioArxiuId: string; nova: boolean }> {
  const m = await prisma.municipiMocio.findFirst({ where: { id, espaiId } });
  if (!m) throw new MocioError("Moció no trobada");
  if (!m.exposicioMotius.trim() && !m.acords.length) throw new MocioError("La moció encara no té text");
  const config = await obtenirConfig(espaiId);
  const grupPropi = await prisma.municipiGrup.findFirst({ where: { espaiId, propi: true, actiu: true }, select: { id: true, nom: true } });
  const tipus = enLlista(TIPUS_MOCIO, m.tipus, "ORDINARIA");
  const text = composaTextMocio({
    titol: m.titol, tipus, exposicioMotius: m.exposicioMotius, acords: m.acords, trasllats: m.trasllats, signants: m.signants,
    grupsConjunts: m.grupsConjunts, justificacioUrgencia: m.justificacioUrgencia, config, data: m.dataPresentacio ?? undefined,
  });
  const acords = [...m.acords];
  if (m.trasllats.length) acords.push(`Traslladar aquests acords a ${m.trasllats.join(", ")}.`);
  const input = {
    titol: m.titol,
    presentant: grupPropi?.nom ?? "Grup Municipal d'Aliança Catalana",
    tipus,
    grupId: grupPropi?.id ?? null,
    signants: m.signants,
    adherits: m.grupsConjunts,
    dataPresentacio: iso(m.dataPresentacio),
    dataPle: iso(m.dataPle),
    tema: m.tema,
    etiquetes: m.etiquetes,
    origen: "PROPIA" as const,
    resultat: m.resultat ? enLlista(RESULTATS_MOCIO, m.resultat, "DESCONEGUT") : m.estat === "PRESENTADA" ? ("PENDENT" as const) : m.estat === "RETIRADA" ? ("RETIRADA" as const) : ("DESCONEGUT" as const),
    votacio: normalitzaVotacio(m.votacio),
    esmenes: normalitzaEsmenes(m.esmenesRebudes),
    resumDebat: m.notesDebat,
    resum: m.objectiu?.slice(0, 1_000) ?? null,
    acords,
    text,
  };
  if (m.mocioArxiuId) {
    const r = await actualitzarMocioArxiu(espaiId, m.mocioArxiuId, input);
    if (r) return { mocioArxiuId: r.id, nova: false };
  }
  const a = await crearMocioArxiu({ espaiId, autorId, origen, input, mocioPreparadaId: m.id });
  await prisma.municipiMocio.update({ where: { id }, data: { mocioArxiuId: a.id } });
  return { mocioArxiuId: a.id, nova: true };
}
