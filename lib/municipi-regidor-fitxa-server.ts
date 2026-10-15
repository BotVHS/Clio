/**
 * Fitxa personal d'un regidor/a — part de servidor: càrrega de dades (plens
 * transcrits amb els torns atribuïts, anàlisis IA, compromisos, transversal
 * vigent), qui és administrador i desament dels documents adjunts.
 * NOMÉS servidor. La part pura és a lib/municipi-regidor-fitxa.ts.
 */

import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { canMunicipi, type MunicipiAccess } from "./municipi-access";
import { ensureDir, resolvePhysicalPath } from "./drive-storage";
import { serialitzarGrup, serialitzarRegidor } from "./municipi-grups-db";
import { dataReferenciaPle, grupEnData, mapaDe, tornsEfectius, type GrupMunicipal, type Regidor } from "./municipi-grups";
import { DOCUMENT_EXTENSIONS, DOCUMENT_MAX_BYTES, periodeEfectiu, type PleTranscripcio } from "./municipi-plens";
import { normalitzaMulti, type AnalisiMultiV2 } from "./municipi-plens-ia";
import { DocumentError, extensioDocument, extreureText } from "./municipi-plens-documents";
import { calcularFitxa, type FitxaPleInput, type FitxaPleResum, type FitxaRegidor } from "./municipi-regidor-fitxa";
import type { DocumentRegidor, TipusDocumentRegidor } from "./municipi-regidor-perfil";

// ─── Permisos ────────────────────────────────────────────────────────────────

/**
 * Administrador del municipi als efectes de la fitxa (adjuntar i esborrar
 * documents): qui gestiona rols i permisos de l'espai (rol «Administrador» o
 * administrador de Clio) i, a més, pot veure els plens.
 */
export function esAdminFitxa(access: MunicipiAccess): boolean {
  return canMunicipi(access, "plens", "VIEW") && canMunicipi(access, "permisos", "EDIT");
}

/** Llançar l'anàlisi de personalitat amb IA: només administradors (com els documents). */
export function potAnalitzarPerfil(access: MunicipiAccess): boolean {
  return esAdminFitxa(access);
}

/**
 * Veure els resultats de l'anàlisi de personalitat: permís configurable
 * `plens.personalitat` (Rols i permisos) o administrador.
 */
export function potVeurePerfil(access: MunicipiAccess): boolean {
  return esAdminFitxa(access) || canMunicipi(access, "plens.personalitat", "VIEW");
}

// ─── Càrrega ─────────────────────────────────────────────────────────────────

/** Torn complet del regidor amb el context de qui parlava just abans (per al perfil IA). */
export interface TornComplet {
  pleId: string;
  /** Índex cronològic del ple */
  ordrePle: number;
  inici: number;
  text: string;
  abans: { regidorId: string | null; text: string } | null;
}

export interface DadesFitxa {
  fitxa: FitxaRegidor;
  regidor: Regidor;
  grups: GrupMunicipal[];
  regidors: Regidor[];
  plens: FitxaPleResum[];
  /** Torns del regidor amb text (només si es demana `ambTorns`) */
  torns: TornComplet[];
  /** Transversal vigent (normalitzada) */
  multi: AnalisiMultiV2 | null;
}

/** Màxim de caràcters dels textos de la resta del consistori (paraules clau). */
const MAX_TEXT_ALTRES = 3_000_000;

/**
 * Calcula la fitxa d'un regidor de l'espai. null si el regidor no existeix.
 * Llegeix totes les transcripcions completades (com les Estadístiques).
 */
export async function carregarFitxa(espaiId: string, regidorId: string, opts: { ambTorns?: boolean } = {}): Promise<DadesFitxa | null> {
  const existeix = await prisma.municipiRegidor.count({ where: { id: regidorId, espaiId } });
  if (!existeix) return null;
  const [grupsRaw, regidorsRaw, plensRaw, compromisos, multiRaw] = await Promise.all([
    prisma.municipiGrup.findMany({ where: { espaiId }, orderBy: [{ ordre: "asc" }, { nom: "asc" }] }),
    prisma.municipiRegidor.findMany({ where: { espaiId }, include: { adscripcions: true }, orderBy: [{ ordre: "asc" }, { nom: "asc" }] }),
    prisma.municipiPle.findMany({
      where: { espaiId, estat: "COMPLETAT" },
      take: 1000,
      orderBy: [{ periodeAny: "asc" }, { periodeMes: "asc" }, { dataPle: "asc" }, { createdAt: "asc" }],
      select: {
        id: true, titol: true, youtubeId: true, font: true, youtubeUrl: true, dataPle: true, periodeAny: true, periodeMes: true, duradaSegons: true,
        transcripcio: true, parlantsRegidors: true, segmentsRegidors: true, analisi: true,
      },
    }),
    prisma.municipiCompromis.findMany({ where: { espaiId, autorRegidorId: regidorId }, orderBy: { numero: "desc" }, take: 500 }),
    prisma.municipiAnalisiProposta.findFirst({
      where: { espaiId, fase: "MULTI", estat: "ACCEPTADA" },
      orderBy: { revisatAt: "desc" },
      select: { contingut: true },
    }),
  ]);
  const grups = grupsRaw.map(serialitzarGrup);
  const regidors = regidorsRaw.map(serialitzarRegidor);
  const perId = new Map(regidors.map((r) => [r.id, r]));
  const regidor = perId.get(regidorId)!;

  const plens: FitxaPleInput[] = [];
  const resum: FitxaPleResum[] = [];
  const propis: string[] = [];
  const altres: string[] = [];
  let midaAltres = 0;
  const torns: TornComplet[] = [];
  for (const p of plensRaw) {
    const dataPle = p.dataPle?.toISOString() ?? null;
    resum.push({ id: p.id, titol: p.titol, dataPle, periodeAny: p.periodeAny, periodeMes: p.periodeMes, youtubeId: p.youtubeId, font: p.font, youtubeUrl: p.youtubeUrl });
    const t = p.transcripcio as unknown as PleTranscripcio | null;
    const periode = periodeEfectiu({ periodeAny: p.periodeAny, periodeMes: p.periodeMes, dataPle });
    const ref = dataReferenciaPle({ dataPle, periodeAny: periode?.any, periodeMes: periode?.mes });
    // Assignacions a regidors esborrats → no identificat
    const pr = Object.fromEntries(Object.entries(mapaDe(p.parlantsRegidors)).filter(([, v]) => perId.has(v)));
    const sr = Object.fromEntries(Object.entries(mapaDe(p.segmentsRegidors)).map(([k, v]) => [k, v && !perId.has(v) ? "" : v]));
    const efectius = t?.segments?.length ? tornsEfectius(t.segments, pr, sr) : [];
    efectius.forEach((x, i) => {
      if (x.regidorId === regidorId) {
        propis.push(x.text);
        if (opts.ambTorns) {
          const prev = efectius[i - 1];
          torns.push({
            pleId: p.id,
            ordrePle: plens.length,
            inici: x.start,
            text: x.text,
            abans: prev && prev.regidorId !== regidorId ? { regidorId: prev.regidorId, text: prev.text.slice(-600) } : null,
          });
        }
      } else if (x.regidorId && midaAltres < MAX_TEXT_ALTRES) {
        altres.push(x.text);
        midaAltres += x.text.length;
      }
    });
    plens.push({
      id: p.id,
      titol: p.titol,
      dataPle,
      periodeAny: p.periodeAny,
      periodeMes: p.periodeMes,
      duradaSegons: p.duradaSegons ?? (t?.segments?.length ? Math.round(t.segments[t.segments.length - 1].end) : null),
      torns: efectius.map((x) => ({
        s: Math.round(x.start * 10) / 10,
        e: Math.round(x.end * 10) / 10,
        r: x.regidorId,
        g: x.regidorId && perId.has(x.regidorId) ? grupEnData(perId.get(x.regidorId)!, ref) : null,
        p: x.paraules,
      })),
      analisi: p.analisi,
    });
  }

  const multi = multiRaw ? normalitzaMulti(multiRaw.contingut)?.analisi ?? null : null;
  const fitxa = calcularFitxa({
    regidorId,
    grups,
    regidors,
    plens,
    compromisos: compromisos.map((c) => ({
      id: c.id, numero: c.numero, text: c.text, pleId: c.pleId, estat: c.estat, tipus: c.tipus, tema: c.tema,
      dataPrevista: c.dataPrevista?.toISOString().slice(0, 10) ?? null, inici: c.inici, cita: c.cita,
    })),
    multi,
    textos: { propis, altres },
  });
  return { fitxa, regidor, grups, regidors, plens: resum, torns, multi };
}

// ─── Documents adjunts ───────────────────────────────────────────────────────

const MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};

export const DOCUMENT_REGIDOR_SELECT = {
  id: true, tipus: true, nom: true, url: true, mimeType: true, mida: true, path: true, caracters: true, data: true, notes: true, autorId: true, createdAt: true,
} as const;

type DocRow = { id: string; tipus: string; nom: string; url: string | null; mimeType: string | null; mida: number | null; path: string | null; caracters: number; data: Date | null; notes: string | null; autorId: string | null; createdAt: Date };

export function serialitzarDocumentRegidor(d: DocRow, autors: Map<string, string>): DocumentRegidor {
  return {
    id: d.id,
    tipus: d.tipus as TipusDocumentRegidor,
    nom: d.nom,
    url: d.url,
    mimeType: d.mimeType,
    mida: d.mida,
    teFitxer: !!d.path,
    caracters: d.caracters,
    data: d.data?.toISOString().slice(0, 10) ?? null,
    notes: d.notes,
    autorNom: d.autorId ? autors.get(d.autorId) ?? null : null,
    createdAt: d.createdAt.toISOString(),
  };
}

/** Noms dels autors (els models nous no tenen relació amb User). */
export async function nomsUsuaris(ids: Array<string | null>): Promise<Map<string, string>> {
  const unics = Array.from(new Set(ids.filter((x): x is string => !!x)));
  if (!unics.length) return new Map();
  const us = await prisma.user.findMany({ where: { id: { in: unics } }, select: { id: true, name: true } });
  return new Map(us.map((u) => [u.id, u.name]));
}

function nomNet(nom: string): string {
  const base = path.basename(nom).replace(/[\u0000-\u001f"\\/]/g, "_").trim();
  return (base || "document").slice(0, 200);
}

/** Desa un fitxer adjunt (pdf/docx/txt/md) a plens/<espaiId>/regidors i n'extreu el text. */
export async function desarFitxerRegidor(opts: {
  espaiId: string;
  regidorId: string;
  autorId: string | null;
  tipus: TipusDocumentRegidor;
  nom: string;
  buffer: Buffer;
  data: Date | null;
  notes: string | null;
}): Promise<DocRow> {
  const ext = extensioDocument(opts.nom);
  if (!ext) throw new DocumentError(`Format no suportat. Accepta: ${DOCUMENT_EXTENSIONS.join(", ")}`);
  if (!opts.buffer.length) throw new DocumentError("El fitxer és buit");
  if (opts.buffer.length > DOCUMENT_MAX_BYTES) throw new DocumentError(`El fitxer supera ${DOCUMENT_MAX_BYTES / 1024 / 1024} MB`);
  if (ext === ".pdf" && opts.buffer.subarray(0, 5).toString("latin1") !== "%PDF-") throw new DocumentError("El fitxer no és un PDF vàlid");

  let textExtret = "";
  try {
    textExtret = (await extreureText(ext, opts.buffer)).text;
  } catch (e) {
    logger.warn({ err: e, regidorId: opts.regidorId }, "[regidors] no s'ha pogut extreure el text del document");
  }
  const rel = path.join("plens", opts.espaiId, "regidors", `${crypto.randomUUID()}${ext}`);
  const abs = resolvePhysicalPath(rel);
  await ensureDir(abs);
  await fs.writeFile(abs, opts.buffer);
  try {
    return await prisma.municipiRegidorDocument.create({
      data: {
        regidorId: opts.regidorId,
        espaiId: opts.espaiId,
        tipus: opts.tipus,
        nom: nomNet(opts.nom),
        mimeType: MIME[ext],
        mida: opts.buffer.length,
        path: rel,
        text: textExtret || null,
        caracters: textExtret.length,
        data: opts.data,
        notes: opts.notes,
        autorId: opts.autorId,
      },
      select: DOCUMENT_REGIDOR_SELECT,
    });
  } catch (e) {
    await fs.unlink(abs).catch(() => null);
    throw e;
  }
}
