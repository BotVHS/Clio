/**
 * Preparació del ple — part de servidor (BD, dossier, informe IA i xat).
 * NOMÉS servidor. Contracte de l'API: lib/municipi-preparacio-api.ts; esquema
 * de l'informe: lib/municipi-preparacio.ts.
 *
 * El DOSSIER és tot el que la IA (de l'app o externa via MCP) rep per preparar
 * el ple: grups i regidors (qui és dels nostres), ordre del dia, mocions i
 * documents adjunts, decrets i acords de la JGL seleccionats, compromisos
 * (validats i pendents), l'anàlisi transversal vigent dels plens i, si
 * l'usuari hi té accés, el posicionament del partit (corpus de Clio).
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
import { decretsLLM, decretsLLMXat, pressupostCaracters, proveidorDecrets, type XatMissatge } from "./runpod-llm";
import { preferenciaIaEspai } from "./municipi-ia-config";
import { obtenirAcords } from "./municipi-juntes-server";
import { cercaCorpusPartit, type AccesCorpus, type HitCorpus } from "./municipi-preparacio-corpus";
import { normalitzaMulti } from "./municipi-plens-ia";
import {
  normalitzarInforme,
  validarRefs,
  systemPreparacio,
  systemXatPreparacio,
  type InformePreparacio,
} from "./municipi-preparacio";
import {
  puntsOrdreDia,
  TIPUS_DOCUMENT_PREPARACIO,
  type CompromisDossier,
  type DocumentPreparacio,
  type EstatInforme,
  type EstatPreparacio,
  type InformeDesat,
  type MissatgeXat,
  type PreparacioDetall,
  type PreparacioLlista,
  type TipusDocumentPreparacio,
} from "./municipi-preparacio-api";

export class PreparacioError extends Error {}

export function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

// ─── Llista i detall ──────────────────────────────────────────────────────────

/** Fase dels documents: els de la preparació i els del ple celebrat (conclusions) */
export type FaseDocument = "PREPARACIO" | "CONCLUSIONS";
const FASE_PREPARACIO = "PREPARACIO" as const;

const SEL_LLISTA = {
  id: true, titol: true, tipusSessio: true, organNom: true, dataPle: true, estat: true, decretIds: true, acordIds: true, informeEstat: true, updatedAt: true, createdAt: true,
  _count: { select: { documents: { where: { fase: FASE_PREPARACIO } } } },
  informes: { orderBy: { createdAt: "desc" as const }, take: 1, select: { createdAt: true } },
} satisfies Prisma.MunicipiPreparacioSelect;

type RowLlista = Prisma.MunicipiPreparacioGetPayload<{ select: typeof SEL_LLISTA }>;

function serialitzarLlista(p: RowLlista): PreparacioLlista {
  return {
    id: p.id,
    titol: p.titol,
    tipusSessio: p.tipusSessio === "COMISSIO_INFORMATIVA" ? "COMISSIO_INFORMATIVA" : "PLE",
    organNom: p.organNom,
    dataPle: p.dataPle?.toISOString() ?? null,
    estat: p.estat as EstatPreparacio,
    nDocuments: p._count.documents,
    nDecrets: p.decretIds.length,
    nAcords: p.acordIds.length,
    informeEstat: (p.informeEstat as EstatInforme | null) ?? null,
    darrerInformeAt: p.informes[0]?.createdAt.toISOString() ?? null,
    updatedAt: p.updatedAt.toISOString(),
    createdAt: p.createdAt.toISOString(),
  };
}

export async function llistarPreparacions(espaiId: string): Promise<PreparacioLlista[]> {
  const rows = await prisma.municipiPreparacio.findMany({ where: { espaiId }, orderBy: [{ dataPle: "desc" }, { updatedAt: "desc" }], select: SEL_LLISTA, take: 300 });
  return rows.map(serialitzarLlista);
}

export const SEL_DOC = {
  id: true, tipus: true, nom: true, grupId: true, mimeType: true, mida: true, caracters: true, pagines: true, path: true, createdAt: true,
} satisfies Prisma.MunicipiPreparacioDocumentSelect;

function serialitzarDocument(d: Prisma.MunicipiPreparacioDocumentGetPayload<{ select: typeof SEL_DOC }>): DocumentPreparacio {
  return {
    id: d.id,
    tipus: ((TIPUS_DOCUMENT_PREPARACIO as readonly string[]).includes(d.tipus) ? d.tipus : "ALTRE") as TipusDocumentPreparacio,
    nom: d.nom,
    grupId: d.grupId,
    mimeType: d.mimeType,
    mida: d.mida,
    caracters: d.caracters,
    pagines: d.pagines,
    teFitxer: !!d.path,
    createdAt: d.createdAt.toISOString(),
  };
}

const ESTATS_COMPROMIS_DOSSIER = ["INCOMPLERT", "PARCIAL", "COMPLERT", "EN_CURS", "PENDENT_VERIFICACIO"];

export async function compromisosEspai(espaiId: string): Promise<CompromisDossier[]> {
  const rows = await prisma.municipiCompromis.findMany({
    where: { espaiId, estat: { in: ESTATS_COMPROMIS_DOSSIER } },
    orderBy: { numero: "desc" },
    take: 300,
    select: {
      id: true, numero: true, text: true, estat: true, tema: true, grupId: true, autorRegidorId: true, pleId: true,
      dataPrevista: true, inici: true, cita: true, seguiment: true, ple: { select: { dataPle: true } },
    },
  });
  return rows.map((c) => {
    const seg = Array.isArray(c.seguiment) ? (c.seguiment as Array<Record<string, unknown>>) : [];
    const darrera = seg[seg.length - 1];
    return {
      id: c.id,
      numero: c.numero,
      text: c.text,
      estat: c.estat,
      tema: c.tema,
      grupId: c.grupId,
      autorRegidorId: c.autorRegidorId,
      pleId: c.pleId,
      dataPle: c.ple.dataPle?.toISOString() ?? null,
      dataPrevista: c.dataPrevista?.toISOString() ?? null,
      inici: c.inici,
      cita: c.cita,
      darreraVerificacio: darrera && typeof darrera.nota === "string" ? darrera.nota : null,
    };
  });
}

async function transversalVigent(espaiId: string) {
  const p = await prisma.municipiAnalisiProposta.findFirst({
    where: { espaiId, fase: "MULTI", estat: "ACCEPTADA" },
    orderBy: { revisatAt: "desc" },
    select: { id: true, contingut: true, revisatAt: true },
  });
  if (!p) return null;
  const norm = normalitzaMulti(p.contingut);
  return { propostaId: p.id, acceptadaAt: p.revisatAt?.toISOString() ?? null, titular: norm?.analisi.titular || null, nPlens: norm?.analisi.pleIds.length ?? 0, contingut: p.contingut };
}

export async function obtenirPreparacio(
  espaiId: string,
  id: string,
  opts: { potCorpus: boolean; informeId?: string | null }
): Promise<PreparacioDetall | null> {
  const p = await prisma.municipiPreparacio.findFirst({
    where: { id, espaiId },
    select: {
      ...SEL_LLISTA, organMembresIds: true, votPonderat: true, ordreDia: true, notes: true, juntaIds: true, pleId: true, informeError: true, informeFase: true,
      documents: { where: { fase: FASE_PREPARACIO }, orderBy: { createdAt: "asc" }, select: SEL_DOC },
    },
  });
  if (!p) return null;
  const [decrets, acords, compromisos, transversal, versionsRaw, grups, regidors, pref] = await Promise.all([
    p.decretIds.length
      ? prisma.municipiDecret.findMany({
          where: { espaiId, id: { in: p.decretIds } },
          orderBy: { data: "desc" },
          select: { id: true, numero: true, titol: true, data: true, categoria: true, importTotal: true, rellevancia: true, resum: true },
        })
      : [],
    obtenirAcords(espaiId, p.acordIds),
    compromisosEspai(espaiId),
    transversalVigent(espaiId),
    prisma.municipiPreparacioInforme.findMany({ where: { preparacioId: id }, orderBy: { createdAt: "desc" }, select: { id: true, origen: true, model: true, createdAt: true }, take: 50 }),
    prisma.municipiGrup.findMany({ where: { espaiId, actiu: true }, orderBy: { ordre: "asc" }, select: { id: true, nom: true, sigles: true, color: true, govern: true, propi: true } }),
    prisma.municipiRegidor.findMany({ where: { espaiId }, orderBy: [{ actiu: "desc" }, { ordre: "asc" }], select: { id: true, nom: true, grupId: true, rol: true, carrec: true, propi: true, actiu: true } }),
    preferenciaIaEspai(espaiId, "PREPARACIO"),
  ]);
  const triat = opts.informeId ? versionsRaw.find((v) => v.id === opts.informeId) : versionsRaw[0];
  let informe: InformeDesat | null = null;
  if (triat) {
    const row = await prisma.municipiPreparacioInforme.findUnique({ where: { id: triat.id }, select: { contingut: true, avisos: true } });
    if (row) {
      informe = {
        id: triat.id,
        origen: triat.origen as "APP" | "MCP",
        model: triat.model,
        createdAt: triat.createdAt.toISOString(),
        contingut: row.contingut,
        avisos: Array.isArray(row.avisos) ? (row.avisos as string[]) : [],
      };
    }
  }
  return {
    ...serialitzarLlista(p),
    organMembresIds: p.organMembresIds,
    votPonderat: p.votPonderat,
    ordreDia: p.ordreDia,
    notes: p.notes,
    decretIds: p.decretIds,
    juntaIds: p.juntaIds,
    acordIds: p.acordIds,
    pleId: p.pleId,
    informeError: p.informeError,
    informeFase: p.informeFase,
    documents: p.documents.map(serialitzarDocument),
    decrets: decrets.map((d) => ({ ...d, data: d.data.toISOString() })),
    acords: acords.map((a) => ({
      id: a.id, juntaId: a.juntaId, juntaNumero: a.juntaNumero, data: a.data, expedient: a.expedient, titol: a.titol,
      categoria: a.categoria, importTotal: a.importTotal, rellevancia: a.rellevancia, resum: a.resum,
    })),
    compromisos,
    transversal: transversal ? { propostaId: transversal.propostaId, acceptadaAt: transversal.acceptadaAt, titular: transversal.titular, nPlens: transversal.nPlens } : null,
    informe,
    versions: versionsRaw.map((v) => ({ id: v.id, origen: v.origen as "APP" | "MCP", model: v.model, createdAt: v.createdAt.toISOString() })),
    grups,
    regidors,
    potCorpus: opts.potCorpus,
    model: proveidorDecrets(pref, "PREPARACIO")?.model ?? null,
  };
}

/** Selecciona automàticament els decrets i les sessions de la JGL dels darrers `dies` abans del ple. */
export async function autoseleccionar(espaiId: string, id: string, opts: { dies: number; decrets: boolean; juntes: boolean }): Promise<boolean> {
  const p = await prisma.municipiPreparacio.findFirst({ where: { id, espaiId }, select: { id: true, dataPle: true, decretIds: true, acordIds: true, juntaIds: true } });
  if (!p) return false;
  const fins = p.dataPle ?? new Date();
  const desde = new Date(fins.getTime() - opts.dies * 86_400_000);
  const data: Prisma.MunicipiPreparacioUpdateInput = {};
  if (opts.decrets) {
    const ds = await prisma.municipiDecret.findMany({ where: { espaiId, data: { gte: desde, lte: fins } }, select: { id: true }, take: 3000 });
    data.decretIds = Array.from(new Set([...p.decretIds, ...ds.map((d) => d.id)]));
  }
  if (opts.juntes) {
    const js = await prisma.municipiJunta.findMany({ where: { espaiId, data: { gte: desde, lte: fins } }, select: { id: true, acords: { select: { id: true } } } });
    data.juntaIds = Array.from(new Set([...p.juntaIds, ...js.map((j) => j.id)]));
    data.acordIds = Array.from(new Set([...p.acordIds, ...js.flatMap((j) => j.acords.map((a) => a.id))]));
  }
  await prisma.municipiPreparacio.update({ where: { id }, data });
  return true;
}

// ─── Documents ────────────────────────────────────────────────────────────────

const DOC_EXT = [".pdf", ".docx", ".txt", ".md"];
export const DOC_MAX_BYTES = 25 * 1024 * 1024;
const MAX_TEXT_DOC = 400_000;

export type FilaDocument = Prisma.MunicipiPreparacioDocumentGetPayload<{ select: typeof SEL_DOC }>;

export async function afegirDocument(opts: {
  espaiId: string;
  preparacioId: string;
  autorId: string | null;
  tipus: TipusDocumentPreparacio;
  grupId: string | null;
  nom: string;
  buffer?: Buffer;
  text?: string;
}): Promise<DocumentPreparacio> {
  return serialitzarDocument(await afegirDocumentFase({ ...opts, fase: FASE_PREPARACIO }));
}

/** Tipus de document de preparació per a cada tipus de text de la Base de Coneixement */
function tipusDesDeText(tipus: string): TipusDocumentPreparacio {
  return ["INFORME", "PRESSUPOST", "DADES", "NORMATIVA", "ORDENANCA", "PLA"].includes(tipus) ? "INFORME" : "ALTRE";
}

/**
 * Copia textos i mocions de l'arxiu de la Base de Coneixement del municipi com
 * a documents del projecte (la IA els rep al dossier). Els que ja hi són (mateix
 * nom) o no tenen text se salten. Retorna els documents creats i els omesos.
 */
export async function afegirDesDeConeixement(opts: {
  espaiId: string;
  preparacioId: string;
  autorId: string | null;
  textIds?: string[];
  mocioArxiuIds?: string[];
}): Promise<{ documents: DocumentPreparacio[]; omesos: Array<{ id: string; motiu: string }> }> {
  const textIds = Array.from(new Set(opts.textIds ?? [])).slice(0, 100);
  const mocioIds = Array.from(new Set(opts.mocioArxiuIds ?? [])).slice(0, 100);
  const [textos, mocions, existents] = await Promise.all([
    textIds.length
      ? prisma.municipiConeixementText.findMany({ where: { espaiId: opts.espaiId, id: { in: textIds } }, select: { id: true, titol: true, tipus: true, text: true } })
      : [],
    mocioIds.length
      ? prisma.municipiMocioArxiu.findMany({ where: { espaiId: opts.espaiId, id: { in: mocioIds } }, select: { id: true, titol: true, presentant: true, grupId: true, text: true } })
      : [],
    prisma.municipiPreparacioDocument.findMany({ where: { preparacioId: opts.preparacioId, espaiId: opts.espaiId, fase: FASE_PREPARACIO }, select: { nom: true } }),
  ]);
  const noms = new Set(existents.map((d) => d.nom));
  const trobats = new Set([...textos.map((t) => t.id), ...mocions.map((m) => m.id)]);
  const omesos = [...textIds, ...mocioIds].filter((id) => !trobats.has(id)).map((id) => ({ id, motiu: "No trobat a la Base de Coneixement del municipi" }));
  const candidats = [
    ...textos.map((t) => ({ id: t.id, nom: t.titol, tipus: tipusDesDeText(t.tipus), grupId: null as string | null, text: t.text })),
    ...mocions.map((m) => ({ id: m.id, nom: m.titol, tipus: "MOCIO" as TipusDocumentPreparacio, grupId: m.grupId, text: m.text })),
  ];
  const documents: DocumentPreparacio[] = [];
  for (const c of candidats) {
    const nom = c.nom.replace(/[\u0000-\u001f"\\/]/g, "_").slice(0, 200) || "document";
    if (!c.text.trim()) {
      omesos.push({ id: c.id, motiu: "No té text" });
      continue;
    }
    if (noms.has(nom)) {
      omesos.push({ id: c.id, motiu: "Ja és als documents del projecte" });
      continue;
    }
    noms.add(nom);
    documents.push(await afegirDocument({ espaiId: opts.espaiId, preparacioId: opts.preparacioId, autorId: opts.autorId, tipus: c.tipus, grupId: c.grupId, nom, text: c.text }));
  }
  return { documents, omesos };
}

/**
 * Desa un document (fitxer amb extracció de text, o text enganxat) a la fase
 * indicada del projecte. Compartit per la preparació i les conclusions.
 */
export async function afegirDocumentFase(opts: {
  espaiId: string;
  preparacioId: string;
  autorId: string | null;
  fase: FaseDocument;
  tipus: string;
  grupId: string | null;
  nom: string;
  buffer?: Buffer;
  text?: string;
}): Promise<FilaDocument> {
  let text = opts.text?.slice(0, MAX_TEXT_DOC) ?? "";
  let pagines: number | null = null;
  let rel: string | null = null;
  let mimeType: string | null = opts.buffer ? null : "text/plain";
  if (opts.buffer) {
    const ext = path.extname(opts.nom).toLowerCase();
    if (!DOC_EXT.includes(ext)) throw new PreparacioError("Format no suportat (PDF, DOCX, TXT o MD)");
    if (!opts.buffer.length) throw new PreparacioError("El fitxer és buit");
    if (opts.buffer.length > DOC_MAX_BYTES) throw new PreparacioError("El fitxer supera 25 MB");
    if (ext === ".pdf" && opts.buffer.subarray(0, 5).toString("latin1") !== "%PDF-") throw new PreparacioError("El fitxer no és un PDF vàlid");
    try {
      const r = await extreureText(ext, opts.buffer);
      text = r.text.slice(0, MAX_TEXT_DOC);
      pagines = r.pagines;
    } catch (err) {
      logger.warn({ err: errorText(err) }, "[preparacio] no s'ha pogut extreure el text del document");
    }
    mimeType = ext === ".pdf" ? "application/pdf" : ext === ".docx" ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "text/plain; charset=utf-8";
    rel = path.join("plens", opts.espaiId, opts.fase === "CONCLUSIONS" ? "conclusions" : "preparacions", `${crypto.randomUUID()}${ext}`);
    const abs = resolvePhysicalPath(rel);
    await ensureDir(abs);
    await fs.writeFile(abs, opts.buffer);
  } else if (!text.trim()) {
    throw new PreparacioError("Cal un fitxer o un text");
  }
  const d = await prisma.municipiPreparacioDocument.create({
    data: {
      preparacioId: opts.preparacioId,
      espaiId: opts.espaiId,
      fase: opts.fase,
      tipus: opts.tipus,
      nom: path.basename(opts.nom).replace(/[\u0000-\u001f"\\/]/g, "_").slice(0, 200) || "document",
      grupId: opts.grupId,
      mimeType,
      mida: opts.buffer?.length ?? text.length,
      path: rel,
      text: text || null,
      caracters: text.length,
      pagines,
      autorId: opts.autorId,
    },
    select: SEL_DOC,
  });
  await prisma.municipiPreparacio.update({ where: { id: opts.preparacioId }, data: { updatedAt: new Date() } });
  return d;
}

export async function actualitzarDocument(espaiId: string, preparacioId: string, docId: string, data: { tipus?: TipusDocumentPreparacio; grupId?: string | null; nom?: string }) {
  const d = await actualitzarDocumentFase(espaiId, preparacioId, docId, FASE_PREPARACIO, data);
  return d ? serialitzarDocument(d) : null;
}

export async function actualitzarDocumentFase(
  espaiId: string,
  preparacioId: string,
  docId: string,
  fase: FaseDocument,
  data: { tipus?: string; grupId?: string | null; nom?: string }
): Promise<FilaDocument | null> {
  const d = await prisma.municipiPreparacioDocument.findFirst({ where: { id: docId, preparacioId, espaiId, fase }, select: { id: true } });
  if (!d) return null;
  return prisma.municipiPreparacioDocument.update({ where: { id: docId }, data, select: SEL_DOC });
}

export async function esborrarDocument(espaiId: string, preparacioId: string, docId: string, fase: FaseDocument = FASE_PREPARACIO): Promise<boolean> {
  const d = await prisma.municipiPreparacioDocument.findFirst({ where: { id: docId, preparacioId, espaiId, fase }, select: { id: true, path: true } });
  if (!d) return false;
  await prisma.municipiPreparacioDocument.delete({ where: { id: d.id } });
  if (d.path) await fs.unlink(resolvePhysicalPath(d.path)).catch(() => null);
  return true;
}

export async function fitxerDocument(espaiId: string, preparacioId: string, docId: string, fase: FaseDocument = FASE_PREPARACIO) {
  const d = await prisma.municipiPreparacioDocument.findFirst({ where: { id: docId, preparacioId, espaiId, fase }, select: { nom: true, mimeType: true, path: true } });
  if (!d?.path) return null;
  return { nom: d.nom, mimeType: d.mimeType ?? "application/octet-stream", buffer: await fs.readFile(resolvePhysicalPath(d.path)) };
}

export async function esborrarPreparacio(espaiId: string, id: string): Promise<boolean> {
  const p = await prisma.municipiPreparacio.findFirst({ where: { id, espaiId }, select: { id: true, documents: { select: { path: true } } } });
  if (!p) return false;
  await prisma.municipiPreparacio.delete({ where: { id } });
  for (const d of p.documents) if (d.path) await fs.unlink(resolvePhysicalPath(d.path)).catch(() => null);
  return true;
}

// ─── Dossier ──────────────────────────────────────────────────────────────────

export interface Dossier {
  generatAt: string;
  municipi: { nom: string };
  preparacio: { id: string; titol: string; dataPle: string | null; instruccions: string | null };
  /** Sessió que es prepara: un ple o una comissió informativa (amb els seus membres) */
  sessio: {
    tipus: "PLE" | "COMISSIO_INFORMATIVA";
    organ: string | null;
    membres: Array<{ regidorId: string; nom: string; grupId: string | null; propi: boolean }>;
    votPonderat: boolean;
    nota: string;
  };
  nosaltres: { partit: string; grupPropiIds: string[]; regidorsPropisIds: string[]; nota: string };
  grups: Array<{ id: string; nom: string; sigles: string | null; govern: boolean; propi: boolean }>;
  regidors: Array<{ id: string; nom: string; grupId: string | null; rol: string; carrec: string | null; delegacions: string | null; propi: boolean; portaveu: boolean }>;
  ordreDia: { text: string | null; punts: Array<{ numero: number; text: string }> };
  documents: Array<{ id: string; tipus: string; nom: string; presentatPerGrupId: string | null; text: string; retallat: boolean }>;
  decrets: Array<{ id: string; numero: string | null; data: string; titol: string; resum: string | null; categoria: string | null; importTotal: number | null; rellevancia: number | null; alertes: unknown; beneficiaris: unknown }>;
  acordsJunta: Array<{ id: string; juntaId: string; sessio: string | null; data: string; expedient: string | null; titol: string; resultat: string | null; resum: string | null; categoria: string | null; importTotal: number | null; beneficiaris: string[]; alertes: unknown; resolucio: string }>;
  compromisos: CompromisDossier[];
  avisCompromisos: string;
  transversal: { propostaId: string; acceptadaAt: string | null; nota: string; contingut: unknown } | null;
  posicionamentPartit: Array<{ tema: string; fonts: HitCorpus[] }>;
  senseCorpus: boolean;
  /** Mocions PRÒPIES preparades per a aquest ple (preparador de mocions) */
  mocionsPropies: Array<{ id: string; titol: string; tipus: string; estat: string; acords: string[]; probabilitatAprovacio: number | null }>;
}

export function retalla(t: string | null | undefined, n: number): { text: string; retallat: boolean } {
  const s = (t ?? "").trim();
  return s.length > n ? { text: `${s.slice(0, n)}\n[…retallat]`, retallat: true } : { text: s, retallat: false };
}

/** Temes per cercar el posicionament del partit: punts de l'ordre del dia, mocions i notes. */
function temesPosicionament(p: { ordreDia: string | null; notes: string | null }, docs: Array<{ tipus: string; nom: string; text: string | null }>): string[] {
  const temes = puntsOrdreDia(p.ordreDia).map((x) => x.text).filter((t) => t.length > 12 && !/^(aprovaci[oó] de l'acta|precs i preguntes|donar compte)/i.test(t));
  for (const d of docs) if (d.tipus === "MOCIO" || d.tipus === "PROPOSTA") temes.push(`${d.nom.replace(/\.(pdf|docx|txt|md)$/i, "")}. ${(d.text ?? "").slice(0, 400)}`);
  return Array.from(new Set(temes)).slice(0, 14);
}

export async function construirDossier(espaiId: string, id: string, acces: AccesCorpus): Promise<Dossier | null> {
  const p = await prisma.municipiPreparacio.findFirst({
    where: { id, espaiId },
    select: {
      id: true, titol: true, dataPle: true, ordreDia: true, notes: true, decretIds: true, acordIds: true,
      tipusSessio: true, organNom: true, organMembresIds: true, votPonderat: true,
      espai: { select: { nom: true } },
      documents: { where: { fase: FASE_PREPARACIO }, orderBy: { createdAt: "asc" }, select: { id: true, tipus: true, nom: true, grupId: true, text: true } },
    },
  });
  if (!p) return null;
  const [grups, regidors, decrets, acords, compromisos, transversal, mocionsPropies] = await Promise.all([
    prisma.municipiGrup.findMany({ where: { espaiId, actiu: true }, orderBy: { ordre: "asc" }, select: { id: true, nom: true, sigles: true, govern: true, propi: true } }),
    prisma.municipiRegidor.findMany({ where: { espaiId, actiu: true, dataBaixa: null }, orderBy: { ordre: "asc" }, select: { id: true, nom: true, grupId: true, rol: true, carrec: true, delegacions: true, propi: true, portaveu: true } }),
    p.decretIds.length
      ? prisma.municipiDecret.findMany({
          where: { espaiId, id: { in: p.decretIds } },
          orderBy: { data: "asc" },
          select: { id: true, numero: true, data: true, titol: true, resum: true, categoria: true, importTotal: true, rellevancia: true, ia: true },
        })
      : [],
    obtenirAcords(espaiId, p.acordIds),
    compromisosEspai(espaiId),
    transversalVigent(espaiId),
    prisma.municipiMocio.findMany({
      where: { espaiId, preparacioId: id, estat: { notIn: ["DESCARTADA", "RETIRADA"] } },
      orderBy: { createdAt: "asc" },
      select: { id: true, titol: true, tipus: true, estat: true, acords: true, analisi: true },
    }),
  ]);

  const perDoc = Math.max(8_000, Math.floor(160_000 / Math.max(1, p.documents.length)));
  const temes = temesPosicionament(p, p.documents);
  const posicionament: Dossier["posicionamentPartit"] = [];
  if (acces.intervencions || acces.coneixement) {
    for (const tema of temes) {
      const fonts = await cercaCorpusPartit(tema, acces, 5);
      if (fonts.length) posicionament.push({ tema: tema.slice(0, 200), fonts });
    }
  }
  const { AVIS_COMPROMISOS_INCOMPLERTS } = await import("./municipi-preparacio");

  return {
    generatAt: new Date().toISOString(),
    municipi: { nom: p.espai.nom },
    preparacio: { id: p.id, titol: p.titol, dataPle: p.dataPle?.toISOString() ?? null, instruccions: p.notes },
    sessio: sessioDossier(p, regidors),
    nosaltres: {
      partit: "Aliança Catalana",
      grupPropiIds: grups.filter((g) => g.propi).map((g) => g.id),
      regidorsPropisIds: regidors.filter((r) => r.propi).map((r) => r.id),
      nota: "Som el grup municipal d'Aliança Catalana (grups amb propi=true) i/o els regidors amb propi=true. Les recomanacions de vot, l'argumentari i les oportunitats són per a NOSALTRES. A 'mocionsPropies' hi ha les mocions que NOSALTRES portem a aquest ple (preparador de mocions): tingues-les en compte a l'estratègia.",
    },
    grups,
    regidors,
    ordreDia: { text: p.ordreDia, punts: puntsOrdreDia(p.ordreDia) },
    documents: p.documents.map((d) => {
      const r = retalla(d.text, perDoc);
      return { id: d.id, tipus: d.tipus, nom: d.nom, presentatPerGrupId: d.grupId, text: r.text, retallat: r.retallat };
    }),
    decrets: decrets.map((d) => {
      const ia = (d.ia && typeof d.ia === "object" ? d.ia : {}) as Record<string, unknown>;
      return {
        id: d.id, numero: d.numero, data: d.data.toISOString().slice(0, 10), titol: d.titol, resum: d.resum, categoria: d.categoria,
        importTotal: d.importTotal, rellevancia: d.rellevancia, alertes: ia.alertes ?? [], beneficiaris: ia.beneficiaris ?? [],
      };
    }),
    acordsJunta: acords.map((a) => ({
      id: a.id, juntaId: a.juntaId, sessio: a.juntaNumero, data: a.data.slice(0, 10), expedient: a.expedient, titol: a.titol, resultat: a.resultat,
      resum: a.resum, categoria: a.categoria, importTotal: a.importTotal, beneficiaris: a.beneficiaris, alertes: a.alertes,
      resolucio: retalla(a.resolucio || a.text, 1_500).text,
    })),
    compromisos,
    avisCompromisos: AVIS_COMPROMISOS_INCOMPLERTS,
    transversal: transversal
      ? {
          propostaId: transversal.propostaId,
          acceptadaAt: transversal.acceptadaAt,
          nota: "Anàlisi transversal ACCEPTADA dels plens anteriors. Creua-la amb l'ordre del dia i les mocions; marca com a 'caldriaRevalidar' el que pugui haver quedat desfasat.",
          contingut: transversal.contingut,
        }
      : null,
    posicionamentPartit: posicionament,
    senseCorpus: !acces.intervencions && !acces.coneixement,
    mocionsPropies: mocionsPropies.map((m) => {
      const prob = (m.analisi as { probabilitatAprovacio?: unknown } | null)?.probabilitatAprovacio;
      return { id: m.id, titol: m.titol, tipus: m.tipus, estat: m.estat, acords: m.acords, probabilitatAprovacio: typeof prob === "number" ? prob : null };
    }),
  };
}

function sessioDossier(
  p: { tipusSessio: string; organNom: string | null; organMembresIds: string[]; votPonderat: boolean },
  regidors: Array<{ id: string; nom: string; grupId: string | null; propi: boolean }>
): Dossier["sessio"] {
  if (p.tipusSessio !== "COMISSIO_INFORMATIVA") {
    return { tipus: "PLE", organ: null, membres: [], votPonderat: false, nota: "Preparació d'una sessió del Ple." };
  }
  const membres = regidors.filter((r) => p.organMembresIds.includes(r.id)).map((r) => ({ regidorId: r.id, nom: r.nom, grupId: r.grupId, propi: r.propi }));
  return {
    tipus: "COMISSIO_INFORMATIVA",
    organ: p.organNom,
    membres,
    votPonderat: p.votPonderat,
    nota:
      "Preparació d'una sessió de COMISSIÓ INFORMATIVA: es dictaminen els assumptes que aniran al Ple i es fa el seguiment de la gestió. " +
      (membres.length ? "'membres' són els regidors que hi seuen (propi = nostres). " : "No consten els membres de la comissió: dedueix la composició dels grups (proporcional al Ple) i digues-ho a 'limitacions'. ") +
      (p.votPonderat ? "Vota amb VOT PONDERAT: cada membre vota amb el pes dels regidors del seu grup al Ple." : "Sense vot ponderat indicat: cada membre, un vot (comprova-ho al ROM)."),
  };
}

/** Ids que la IA pot citar (per validar les referències de l'informe). */
export function idsDossier(d: Dossier): Set<string> {
  const ids = new Set<string>([d.preparacio.id]);
  for (const x of d.grups) ids.add(x.id);
  for (const x of d.regidors) ids.add(x.id);
  for (const x of d.documents) ids.add(x.id);
  for (const x of d.decrets) ids.add(x.id);
  for (const x of d.acordsJunta) {
    ids.add(x.id);
    ids.add(x.juntaId);
  }
  for (const x of d.compromisos) {
    ids.add(x.id);
    ids.add(x.pleId);
  }
  if (d.transversal) {
    ids.add(d.transversal.propostaId);
    const pleIds = (d.transversal.contingut as { pleIds?: unknown } | null)?.pleIds;
    if (Array.isArray(pleIds)) for (const p of pleIds) if (typeof p === "string") ids.add(p);
  }
  for (const t of d.posicionamentPartit) for (const f of t.fonts) ids.add(f.id);
  for (const m of d.mocionsPropies ?? []) ids.add(m.id);
  return ids;
}

/** Text compacte del dossier per al model (JSON sense espais). */
export function dossierPerModel(d: Dossier, maxCaracters: number): string {
  let s = JSON.stringify(d);
  if (s.length <= maxCaracters) return s;
  // Massa gran: es retallen primer els textos dels documents i les resolucions
  const copia: Dossier = JSON.parse(s);
  for (const lim of [20_000, 10_000, 5_000, 2_500]) {
    for (const doc of copia.documents) doc.text = retalla(doc.text, lim).text;
    for (const a of copia.acordsJunta) a.resolucio = retalla(a.resolucio, Math.min(800, lim / 4)).text;
    s = JSON.stringify(copia);
    if (s.length <= maxCaracters) return s;
  }
  copia.transversal = copia.transversal ? { ...copia.transversal, contingut: retalla(JSON.stringify(copia.transversal.contingut), 20_000).text } : null;
  return JSON.stringify(copia).slice(0, maxCaracters);
}

// ─── Informe (generació a l'app) ──────────────────────────────────────────────

const enCurs = new Set<string>();

/** Inicia la generació de l'informe en segon pla. */
export async function iniciarInforme(espaiId: string, id: string, autorId: string, acces: AccesCorpus): Promise<EstatInforme> {
  const prov = proveidorDecrets(await preferenciaIaEspai(espaiId, "PREPARACIO"), "PREPARACIO");
  if (!prov) throw new PreparacioError("No hi ha cap model d'IA configurat (Configuració → Model d'IA)");
  if (enCurs.has(id)) return "PROCESSANT";
  enCurs.add(id);
  await prisma.municipiPreparacio.update({ where: { id }, data: { informeEstat: "PROCESSANT", informeError: null, informeFase: "Preparant el dossier" } });
  void generarInforme(espaiId, id, autorId, acces).finally(() => enCurs.delete(id));
  return "PROCESSANT";
}

async function fase(id: string, informeFase: string) {
  await prisma.municipiPreparacio.update({ where: { id }, data: { informeFase } }).catch(() => null);
}

async function generarInforme(espaiId: string, id: string, autorId: string, acces: AccesCorpus): Promise<void> {
  try {
    const dossier = await construirDossier(espaiId, id, acces);
    if (!dossier) return;
    const preferit = await preferenciaIaEspai(espaiId, "PREPARACIO");
    const prov = proveidorDecrets(preferit, "PREPARACIO");
    if (!prov) throw new Error("Cap model d'IA configurat");
    const maxSortida = 16_000;
    const pressupost = Math.min(600_000, pressupostCaracters(prov.id, maxSortida));
    await fase(id, `Analitzant amb ${prov.model}`);
    const comissio = dossier.sessio.tipus === "COMISSIO_INFORMATIVA";
    const system = systemPreparacio(dossier.sessio.tipus);
    const user = `DOSSIER ${comissio ? "DE LA COMISSIÓ INFORMATIVA" : "DEL PLE"} (JSON):\n${dossierPerModel(dossier, pressupost)}\n\nRetorna NOMÉS l'informe en JSON (versio: 1)${comissio ? ", amb la secció «comissio» completa" : ""}.`;
    let r = await decretsLLM(system, user, { json: true, maxTokens: maxSortida, temperature: 0.3, preferit, us: "PREPARACIO", timeoutMs: 25 * 60_000, interactiu: true });
    let { informe, errors } = normalitzarInforme(safeParseJson(r.text));
    if (!informe) {
      await fase(id, "Corregint el format de la resposta");
      r = await decretsLLMXat(
        system,
        [
          { role: "user", content: user },
          { role: "assistant", content: r.text.slice(0, 60_000) },
          { role: "user", content: `La resposta no és un JSON vàlid de l'esquema (${errors.slice(0, 8).join("; ")}). Torna-la a enviar COMPLETA i només en JSON.` },
        ],
        { json: true, maxTokens: maxSortida, temperature: 0, preferit, us: "PREPARACIO", timeoutMs: 15 * 60_000, interactiu: true }
      );
      ({ informe, errors } = normalitzarInforme(safeParseJson(r.text)));
    }
    if (!informe) throw new Error(`La IA no ha retornat un informe vàlid: ${errors.slice(0, 3).join("; ")}`);
    await fase(id, "Validant i desant");
    await desarInforme({ preparacioId: id, informe, origen: "APP", model: r.model, autorId, avisos: [...errors, ...validarRefs(informe, idsDossier(dossier)).map((a) => a.missatge)] });
    await prisma.municipiPreparacio.update({ where: { id }, data: { informeEstat: "COMPLETAT", informeError: null, informeFase: null } });
  } catch (err) {
    logger.warn({ err: errorText(err), preparacioId: id }, "[preparacio] la generació de l'informe ha fallat");
    await prisma.municipiPreparacio
      .update({ where: { id }, data: { informeEstat: "ERROR", informeError: errorText(err).slice(0, 500), informeFase: null } })
      .catch(() => null);
  }
}

export async function desarInforme(opts: { preparacioId: string; informe: InformePreparacio; origen: "APP" | "MCP"; model: string | null; autorId: string | null; avisos: string[] }) {
  return prisma.municipiPreparacioInforme.create({
    data: {
      preparacioId: opts.preparacioId,
      contingut: opts.informe as unknown as Prisma.InputJsonValue,
      origen: opts.origen,
      model: opts.model,
      autorId: opts.autorId,
      avisos: opts.avisos.slice(0, 200) as unknown as Prisma.InputJsonValue,
    },
    select: { id: true, createdAt: true },
  });
}

/** En reiniciar Clio, les generacions a mitges queden en error (es poden tornar a llançar). */
export async function netejarInformesOrfes(): Promise<void> {
  await prisma.municipiPreparacio
    .updateMany({ where: { informeEstat: { in: ["PENDENT", "PROCESSANT"] } }, data: { informeEstat: "ERROR", informeError: "Clio s'ha reiniciat durant la generació: torna-la a llançar", informeFase: null } })
    .catch(() => null);
  // Conclusions del ple (lib/municipi-conclusions-server.ts)
  await prisma.municipiPreparacio
    .updateMany({ where: { conclusionsEstat: { in: ["PENDENT", "PROCESSANT"] } }, data: { conclusionsEstat: "ERROR", conclusionsError: "Clio s'ha reiniciat durant la generació: torna-la a llançar", conclusionsFase: null } })
    .catch(() => null);
}

// ─── Xat ──────────────────────────────────────────────────────────────────────

function serialitzarMissatge(m: { id: string; role: string; content: string; model: string | null; createdAt: Date }): MissatgeXat {
  return { id: m.id, role: m.role === "assistant" ? "assistant" : "user", content: m.content, model: m.model, createdAt: m.createdAt.toISOString() };
}

export async function missatgesXat(preparacioId: string): Promise<MissatgeXat[]> {
  const rows = await prisma.municipiPreparacioMissatge.findMany({ where: { preparacioId }, orderBy: { createdAt: "asc" }, take: 200 });
  return rows.map(serialitzarMissatge);
}

export async function preguntarXat(espaiId: string, id: string, autorId: string, missatge: string, acces: AccesCorpus): Promise<{ pregunta: MissatgeXat; resposta: MissatgeXat }> {
  const preferit = await preferenciaIaEspai(espaiId, "PREPARACIO");
  const prov = proveidorDecrets(preferit, "PREPARACIO");
  if (!prov) throw new PreparacioError("No hi ha cap model d'IA configurat (Configuració → Model d'IA)");
  const dossier = await construirDossier(espaiId, id, { intervencions: false, coneixement: false });
  if (!dossier) throw new PreparacioError("Projecte no trobat");
  // Posicionament específic per a la pregunta (en lloc del de tot l'ordre del dia)
  if (acces.intervencions || acces.coneixement) {
    const fonts = await cercaCorpusPartit(missatge, acces, 6);
    dossier.posicionamentPartit = fonts.length ? [{ tema: missatge.slice(0, 200), fonts }] : [];
    dossier.senseCorpus = false;
  }
  const informe = await prisma.municipiPreparacioInforme.findFirst({ where: { preparacioId: id }, orderBy: { createdAt: "desc" }, select: { contingut: true } });
  const historial = (await prisma.municipiPreparacioMissatge.findMany({ where: { preparacioId: id }, orderBy: { createdAt: "desc" }, take: 12 })).reverse();
  const pressupost = Math.min(300_000, pressupostCaracters(prov.id, 4_000));
  const context =
    `DOSSIER ${dossier.sessio.tipus === "COMISSIO_INFORMATIVA" ? "DE LA COMISSIÓ INFORMATIVA" : "DEL PLE"} (JSON):\n${dossierPerModel(dossier, Math.floor(pressupost * 0.75))}` +
    (informe ? `\n\nINFORME DE PREPARACIÓ VIGENT (JSON):\n${JSON.stringify(informe.contingut).slice(0, Math.floor(pressupost * 0.2))}` : "");
  const messages: XatMissatge[] = [
    { role: "user", content: `${context}\n\nRespon les preguntes que et faré a partir d'aquestes dades.` },
    { role: "assistant", content: `Entesos. Tinc el dossier ${dossier.sessio.tipus === "COMISSIO_INFORMATIVA" ? "de la comissió" : "del ple"}. Què necessites?` },
    ...historial
      .filter((m, i) => !(i === historial.length - 1 && m.role === "user" && m.content === missatge))
      .map((m) => ({ role: (m.role === "assistant" ? "assistant" : "user") as "assistant" | "user", content: m.content.slice(0, 8_000) })),
    { role: "user", content: missatge },
  ];
  // Reintent després d'un error: la darrera pregunta sense resposta és aquesta mateixa i no es duplica
  const darrer = historial[historial.length - 1];
  const pregunta =
    darrer && darrer.role === "user" && darrer.content === missatge
      ? darrer
      : await prisma.municipiPreparacioMissatge.create({ data: { preparacioId: id, role: "user", content: missatge, autorId } });
  const r = await decretsLLMXat(systemXatPreparacio(dossier.sessio.tipus), messages, { maxTokens: 3_000, temperature: 0.4, preferit, us: "PREPARACIO", timeoutMs: 8 * 60_000, interactiu: true });
  const resposta = await prisma.municipiPreparacioMissatge.create({ data: { preparacioId: id, role: "assistant", content: r.text.trim() || "(sense resposta)", model: r.model } });
  return { pregunta: serialitzarMissatge(pregunta), resposta: serialitzarMissatge(resposta) };
}
