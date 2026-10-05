/**
 * Conclusions del ple — part de servidor (BD, dossier i generació amb IA).
 * NOMÉS servidor. Contracte de l'API: lib/municipi-conclusions-api.ts; esquema
 * de l'informe: lib/municipi-conclusions.ts.
 *
 * El DOSSIER DE CONCLUSIONS és el que rep la IA (de l'app o externa via MCP)
 * per analitzar un ple ja celebrat: l'informe de preparació vigent (les
 * PREVISIONS), l'ordre del dia, el material del ple adjuntat a la pàgina de
 * conclusions (documents amb fase CONCLUSIONS), la transcripció del ple de
 * Clio vinculat (amb minuts i parlants atribuïts als regidors), la composició
 * del consistori (govern, grup propi, regidors propis) i els compromisos.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { safeParseJson } from "./llm";
import { decretsLLM, decretsLLMXat, pressupostCaracters, proveidorDecrets } from "./runpod-llm";
import { preferenciaIaEspai } from "./municipi-ia-config";
import { formatTemps, nomParlant, type PleTranscripcio } from "./municipi-plens";
import { mapaDe, tornsEfectius } from "./municipi-grups";
import { idsCitats, normalitzarInforme, AVIS_COMPROMISOS_INCOMPLERTS, type InformePreparacio } from "./municipi-preparacio";
import { puntsOrdreDia, type CompromisDossier, type EstatInforme } from "./municipi-preparacio-api";
import {
  afegirDocumentFase,
  actualitzarDocumentFase,
  compromisosEspai,
  errorText,
  esborrarDocument,
  fitxerDocument,
  retalla,
  PreparacioError,
  SEL_DOC,
  type FilaDocument,
} from "./municipi-preparacio-server";
import { normalitzarConclusions, validarRefsConclusions, SYSTEM_CONCLUSIONS, type InformeConclusions } from "./municipi-conclusions";
import {
  TIPUS_DOCUMENT_CONCLUSIONS,
  type ConclusionsDesades,
  type ConclusionsDetall,
  type DocumentConclusions,
  type PleSeleccionable,
  type PleVinculat,
  type TipusDocumentConclusions,
} from "./municipi-conclusions-api";

const FASE = "CONCLUSIONS" as const;

// ─── Documents ────────────────────────────────────────────────────────────────

function serialitzarDocument(d: FilaDocument): DocumentConclusions {
  return {
    id: d.id,
    tipus: ((TIPUS_DOCUMENT_CONCLUSIONS as readonly string[]).includes(d.tipus) ? d.tipus : "ALTRE") as TipusDocumentConclusions,
    nom: d.nom,
    mimeType: d.mimeType,
    mida: d.mida,
    caracters: d.caracters,
    pagines: d.pagines,
    teFitxer: !!d.path,
    createdAt: d.createdAt.toISOString(),
  };
}

export async function afegirDocumentConclusions(opts: {
  espaiId: string;
  preparacioId: string;
  autorId: string | null;
  tipus: TipusDocumentConclusions;
  nom: string;
  buffer?: Buffer;
  text?: string;
}): Promise<DocumentConclusions> {
  return serialitzarDocument(await afegirDocumentFase({ ...opts, fase: FASE, grupId: null }));
}

export async function actualitzarDocumentConclusions(
  espaiId: string,
  preparacioId: string,
  docId: string,
  data: { tipus?: TipusDocumentConclusions; nom?: string }
): Promise<DocumentConclusions | null> {
  const d = await actualitzarDocumentFase(espaiId, preparacioId, docId, FASE, data);
  return d ? serialitzarDocument(d) : null;
}

export function esborrarDocumentConclusions(espaiId: string, preparacioId: string, docId: string): Promise<boolean> {
  return esborrarDocument(espaiId, preparacioId, docId, FASE);
}

export function fitxerDocumentConclusions(espaiId: string, preparacioId: string, docId: string) {
  return fitxerDocument(espaiId, preparacioId, docId, FASE);
}

/** Text complet d'un document de conclusions (per a l'MCP). */
export async function textDocumentConclusions(espaiId: string, preparacioId: string, docId: string) {
  return prisma.municipiPreparacioDocument.findFirst({
    where: { id: docId, preparacioId, espaiId },
    select: { id: true, fase: true, tipus: true, nom: true, text: true, pagines: true },
  });
}

// ─── Detall ───────────────────────────────────────────────────────────────────

/** Parlants de la transcripció amb nom o regidor assignat */
function parlantsAssignats(parlants: unknown, parlantsRegidors: unknown): number {
  const s = new Set<string>();
  for (const [k, v] of Object.entries(mapaDe(parlants))) if (v.trim()) s.add(k);
  for (const [k, v] of Object.entries(mapaDe(parlantsRegidors))) if (v.trim()) s.add(k);
  return s.size;
}

async function pleVinculat(espaiId: string, pleId: string | null): Promise<PleVinculat | null> {
  if (!pleId) return null;
  const ple = await prisma.municipiPle.findFirst({
    where: { id: pleId, espaiId },
    select: { id: true, titol: true, dataPle: true, estat: true, duradaSegons: true, parlants: true, parlantsRegidors: true },
  });
  if (!ple) return null;
  // Sense carregar la transcripció sencera: comprova només si n'hi ha
  const teT = await prisma.municipiPle.count({ where: { id: ple.id, transcripcio: { not: Prisma.DbNull } } });
  return {
    id: ple.id,
    titol: ple.titol,
    dataPle: ple.dataPle?.toISOString() ?? null,
    estat: ple.estat,
    duradaSegons: ple.duradaSegons,
    teTranscripcio: teT > 0,
    parlantsAssignats: parlantsAssignats(ple.parlants, ple.parlantsRegidors),
  };
}

async function plensSeleccionables(espaiId: string, dataPle: Date | null): Promise<PleSeleccionable[]> {
  const rows = await prisma.municipiPle.findMany({
    where: { espaiId },
    orderBy: [{ dataPle: "desc" }, { createdAt: "desc" }],
    select: { id: true, titol: true, dataPle: true, estat: true },
    take: 80,
  });
  const ref = dataPle?.getTime();
  // Els més propers a la data del ple, primer
  if (ref) rows.sort((a, b) => Math.abs((a.dataPle?.getTime() ?? 0) - ref) - Math.abs((b.dataPle?.getTime() ?? 0) - ref));
  return rows.map((p) => ({
    id: p.id,
    titol: p.titol,
    dataPle: p.dataPle?.toISOString() ?? null,
    estat: p.estat,
    teTranscripcio: p.estat === "COMPLETAT",
  }));
}

function avisosDe(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

export async function obtenirConclusions(
  espaiId: string,
  id: string,
  opts: { versioId?: string | null; potEditar: boolean }
): Promise<ConclusionsDetall | null> {
  const p = await prisma.municipiPreparacio.findFirst({
    where: { id, espaiId },
    select: {
      id: true, titol: true, dataPle: true, pleId: true,
      conclusionsEstat: true, conclusionsError: true, conclusionsFase: true, conclusionsNotes: true,
      documents: { where: { fase: FASE }, orderBy: { createdAt: "asc" }, select: SEL_DOC },
      informes: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true } },
    },
  });
  if (!p) return null;
  const [ple, seleccionables, versionsRaw, grups, regidors, pref] = await Promise.all([
    pleVinculat(espaiId, p.pleId),
    plensSeleccionables(espaiId, p.dataPle),
    prisma.municipiPreparacioConclusio.findMany({
      where: { preparacioId: id },
      orderBy: { createdAt: "desc" },
      select: { id: true, origen: true, model: true, createdAt: true },
      take: 50,
    }),
    prisma.municipiGrup.findMany({ where: { espaiId, actiu: true }, orderBy: { ordre: "asc" }, select: { id: true, nom: true, sigles: true, color: true, govern: true, propi: true } }),
    prisma.municipiRegidor.findMany({ where: { espaiId }, orderBy: [{ actiu: "desc" }, { ordre: "asc" }], select: { id: true, nom: true, grupId: true, rol: true, carrec: true, propi: true, actiu: true } }),
    preferenciaIaEspai(espaiId, "PREPARACIO"),
  ]);
  const triat = opts.versioId ? versionsRaw.find((v) => v.id === opts.versioId) : versionsRaw[0];
  let conclusions: ConclusionsDesades | null = null;
  if (triat) {
    const row = await prisma.municipiPreparacioConclusio.findUnique({ where: { id: triat.id }, select: { contingut: true, avisos: true, preparacioInformeId: true } });
    if (row) {
      conclusions = {
        id: triat.id,
        origen: triat.origen as "APP" | "MCP",
        model: triat.model,
        createdAt: triat.createdAt.toISOString(),
        contingut: row.contingut,
        avisos: avisosDe(row.avisos),
        preparacioInformeId: row.preparacioInformeId,
      };
    }
  }
  return {
    preparacioId: p.id,
    titol: p.titol,
    dataPle: p.dataPle?.toISOString() ?? null,
    ple,
    plensSeleccionables: seleccionables,
    notes: p.conclusionsNotes,
    documents: p.documents.map(serialitzarDocument),
    tePreparacio: p.informes.length > 0,
    preparacioInformeId: p.informes[0]?.id ?? null,
    estat: (p.conclusionsEstat as EstatInforme | null) ?? null,
    error: p.conclusionsError,
    fase: p.conclusionsFase,
    conclusions,
    versions: versionsRaw.map((v) => ({ id: v.id, origen: v.origen as "APP" | "MCP", model: v.model, createdAt: v.createdAt.toISOString() })),
    grups,
    regidors,
    model: proveidorDecrets(pref, "PREPARACIO")?.model ?? null,
    potEditar: opts.potEditar,
  };
}

/** PATCH: ple vinculat i notes. Retorna false si el projecte no existeix; llança si el ple no és de l'espai. */
export async function actualitzarConclusions(espaiId: string, id: string, patch: { pleId?: string | null; notes?: string | null }): Promise<boolean> {
  const p = await prisma.municipiPreparacio.findFirst({ where: { id, espaiId }, select: { id: true } });
  if (!p) return false;
  const data: Prisma.MunicipiPreparacioUpdateInput = {};
  if (patch.pleId !== undefined) {
    if (patch.pleId) {
      const ple = await prisma.municipiPle.findFirst({ where: { id: patch.pleId, espaiId }, select: { id: true } });
      if (!ple) throw new PreparacioError("Aquest ple no existeix en aquest municipi");
    }
    data.pleId = patch.pleId || null;
  }
  if (patch.notes !== undefined) data.conclusionsNotes = patch.notes?.trim() ? patch.notes.trim() : null;
  await prisma.municipiPreparacio.update({ where: { id }, data });
  return true;
}

// ─── Dossier ──────────────────────────────────────────────────────────────────

export interface DossierConclusions {
  generatAt: string;
  municipi: { id: string; nom: string };
  preparacio: { id: string; titol: string; dataPle: string | null; objectiusEquip: string | null; notesEquipSobreElPle: string | null };
  nosaltres: { partit: string; grupPropiIds: string[]; regidorsPropisIds: string[]; nota: string };
  grups: Array<{ id: string; nom: string; sigles: string | null; govern: boolean; propi: boolean }>;
  regidors: Array<{ id: string; nom: string; grupId: string | null; rol: string; carrec: string | null; propi: boolean; portaveu: boolean }>;
  ordreDia: { text: string | null; punts: Array<{ numero: number; text: string }> };
  /** Informe de preparació vigent: les PREVISIONS amb què es compara el ple */
  previsions: { preparacioInformeId: string; origen: string; model: string | null; createdAt: string; contingut: InformePreparacio | unknown } | null;
  /** Documents de la preparació (mocions, propostes...): només metadades i un extracte */
  documentsPreparacio: Array<{ id: string; tipus: string; nom: string; presentatPerGrupId: string | null; extracte: string }>;
  /** Material del ple celebrat (acta, transcripció, votacions, notes, premsa...) */
  documents: Array<{ id: string; tipus: string; nom: string; text: string; retallat: boolean }>;
  /** Ple de Clio vinculat (vídeo transcrit) */
  ple: {
    id: string;
    titol: string | null;
    dataPle: string | null;
    youtubeUrl: string;
    duradaSegons: number | null;
    format: string;
    veusSenseIdentificar: string[];
    /** Temps de paraula per regidor identificat (segons, torns i paraules) */
    tempsParaula: Array<{ regidorId: string; nom: string; propi: boolean; torns: number; segons: number; paraules: number }>;
    /** Una línia per torn de paraula */
    transcripcio: string[];
    retallada: boolean;
  } | null;
  compromisos: CompromisDossier[];
  avisCompromisos: string;
  materialDisponible: { previsions: boolean; documents: number; transcripcio: boolean; notes: boolean };
}

const NOTA_NOSALTRES =
  "Som el grup municipal d'Aliança Catalana (grups amb propi=true) i/o els regidors amb propi=true. L'actuació a avaluar (actuacioRegidors) és la dels NOSTRES regidors; la resta de grups s'analitzen a altresGrups.";

const FORMAT_TRANSCRIPCIO =
  "Una línia per torn: «[segons|hh:mm:ss] Nom (Grup) {regidorId:...}: text». Les línies que comencen amb ★ són dels NOSTRES regidors. «[no identificat]» vol dir que el parlant no està assignat a cap regidor. Fes servir els segons com a `inici` a les cites i referències (tipus PLE amb l'id del ple).";

export async function construirDossierConclusions(espaiId: string, id: string): Promise<DossierConclusions | null> {
  const p = await prisma.municipiPreparacio.findFirst({
    where: { id, espaiId },
    select: {
      id: true, titol: true, dataPle: true, ordreDia: true, notes: true, conclusionsNotes: true, pleId: true,
      espai: { select: { id: true, nom: true } },
      documents: { orderBy: { createdAt: "asc" }, select: { id: true, fase: true, tipus: true, nom: true, grupId: true, text: true } },
      informes: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true, origen: true, model: true, createdAt: true, contingut: true } },
    },
  });
  if (!p) return null;
  const [grups, regidors, compromisos, ple] = await Promise.all([
    prisma.municipiGrup.findMany({ where: { espaiId, actiu: true }, orderBy: { ordre: "asc" }, select: { id: true, nom: true, sigles: true, govern: true, propi: true } }),
    prisma.municipiRegidor.findMany({ where: { espaiId }, orderBy: [{ actiu: "desc" }, { ordre: "asc" }], select: { id: true, nom: true, grupId: true, rol: true, carrec: true, propi: true, portaveu: true, actiu: true, dataBaixa: true } }),
    compromisosEspai(espaiId),
    p.pleId
      ? prisma.municipiPle.findFirst({
          where: { id: p.pleId, espaiId },
          select: { id: true, titol: true, dataPle: true, youtubeUrl: true, duradaSegons: true, ordreDia: true, transcripcio: true, parlants: true, parlantsRegidors: true, segmentsRegidors: true },
        })
      : null,
  ]);

  const grupPerId = new Map(grups.map((g) => [g.id, g]));
  const regPerId = new Map(regidors.map((r) => [r.id, r]));
  const grupsPropis = new Set(grups.filter((g) => g.propi).map((g) => g.id));
  const esPropi = (r: { propi: boolean; grupId: string | null }) => r.propi || (!!r.grupId && grupsPropis.has(r.grupId));

  // Transcripció del ple vinculat, amb els parlants atribuïts als regidors
  let dossierPle: DossierConclusions["ple"] = null;
  if (ple) {
    const t = ple.transcripcio as unknown as PleTranscripcio | null;
    const parlants = mapaDe(ple.parlants);
    const veus = new Set<string>();
    const temps = new Map<string, { torns: number; segons: number; paraules: number }>();
    const linies: string[] = [];
    if (t?.segments?.length) {
      for (const x of tornsEfectius(t.segments, mapaDe(ple.parlantsRegidors), mapaDe(ple.segmentsRegidors))) {
        const r = x.regidorId ? regPerId.get(x.regidorId) : undefined;
        let qui: string;
        let propi = false;
        if (r) {
          const g = r.grupId ? grupPerId.get(r.grupId) : undefined;
          qui = `${r.nom}${g ? ` (${g.sigles || g.nom})` : ""} {regidorId:${r.id}}`;
          propi = esPropi(r);
          const e = temps.get(r.id) ?? { torns: 0, segons: 0, paraules: 0 };
          e.torns++;
          e.segons += Math.max(0, x.end - x.start);
          e.paraules += x.paraules;
          temps.set(r.id, e);
        } else {
          qui = `${nomParlant(x.speaker, parlants)} [no identificat${x.speaker ? `, veu ${x.speaker}` : ""}]`;
          if (x.speaker) veus.add(x.speaker);
        }
        linies.push(`${propi ? "★" : ""}[${Math.round(x.start)}|${formatTemps(x.start)}] ${qui}: ${x.text}`);
      }
    }
    dossierPle = {
      id: ple.id,
      titol: ple.titol,
      dataPle: ple.dataPle?.toISOString() ?? null,
      youtubeUrl: ple.youtubeUrl,
      duradaSegons: ple.duradaSegons,
      format: FORMAT_TRANSCRIPCIO,
      veusSenseIdentificar: Array.from(veus),
      tempsParaula: Array.from(temps.entries())
        .map(([rid, e]) => {
          const r = regPerId.get(rid)!;
          return { regidorId: rid, nom: r.nom, propi: esPropi(r), torns: e.torns, segons: Math.round(e.segons), paraules: e.paraules };
        })
        .sort((a, b) => b.segons - a.segons),
      transcripcio: linies,
      retallada: false,
    };
  }

  const docsConclusions = p.documents.filter((d) => d.fase === FASE);
  const docsPreparacio = p.documents.filter((d) => d.fase !== FASE);
  const perDoc = Math.max(10_000, Math.floor(200_000 / Math.max(1, docsConclusions.length)));
  const informe = p.informes[0];
  const previsions = informe ? normalitzarInforme(informe.contingut).informe ?? informe.contingut : null;
  const ordreText = p.ordreDia || ple?.ordreDia || null;

  return {
    generatAt: new Date().toISOString(),
    municipi: { id: p.espai.id, nom: p.espai.nom },
    preparacio: { id: p.id, titol: p.titol, dataPle: p.dataPle?.toISOString() ?? null, objectiusEquip: p.notes, notesEquipSobreElPle: p.conclusionsNotes },
    nosaltres: {
      partit: "Aliança Catalana",
      grupPropiIds: Array.from(grupsPropis),
      regidorsPropisIds: regidors.filter((r) => r.actiu && esPropi(r)).map((r) => r.id),
      nota: NOTA_NOSALTRES,
    },
    grups: grups.map((g) => ({ id: g.id, nom: g.nom, sigles: g.sigles, govern: g.govern, propi: g.propi })),
    regidors: regidors
      .filter((r) => (r.actiu && !r.dataBaixa) || dossierPle?.tempsParaula.some((t) => t.regidorId === r.id))
      .map((r) => ({ id: r.id, nom: r.nom, grupId: r.grupId, rol: r.rol, carrec: r.carrec, propi: esPropi(r), portaveu: r.portaveu })),
    ordreDia: { text: ordreText, punts: puntsOrdreDia(ordreText) },
    previsions: informe
      ? { preparacioInformeId: informe.id, origen: informe.origen, model: informe.model, createdAt: informe.createdAt.toISOString(), contingut: previsions }
      : null,
    documentsPreparacio: docsPreparacio.map((d) => ({ id: d.id, tipus: d.tipus, nom: d.nom, presentatPerGrupId: d.grupId, extracte: retalla(d.text, 1_500).text })),
    documents: docsConclusions.map((d) => {
      const r = retalla(d.text, perDoc);
      return { id: d.id, tipus: d.tipus, nom: d.nom, text: r.text, retallat: r.retallat };
    }),
    ple: dossierPle,
    compromisos: compromisos.slice(0, 150),
    avisCompromisos: AVIS_COMPROMISOS_INCOMPLERTS,
    materialDisponible: {
      previsions: !!informe,
      documents: docsConclusions.length,
      transcripcio: !!dossierPle?.transcripcio.length,
      notes: !!p.conclusionsNotes?.trim(),
    },
  };
}

/** Ids que la IA pot citar (per validar les referències de les conclusions). */
export function idsDossierConclusions(d: DossierConclusions): Set<string> {
  const ids = new Set<string>([d.preparacio.id, d.municipi.id]);
  for (const x of d.grups) ids.add(x.id);
  for (const x of d.regidors) ids.add(x.id);
  for (const x of d.documents) ids.add(x.id);
  for (const x of d.documentsPreparacio) ids.add(x.id);
  if (d.ple) ids.add(d.ple.id);
  for (const x of d.compromisos) {
    ids.add(x.id);
    ids.add(x.pleId);
  }
  if (d.previsions) {
    ids.add(d.previsions.preparacioInformeId);
    const norm = normalitzarInforme(d.previsions.contingut);
    if (norm.informe) for (const id of idsCitats(norm.informe)) ids.add(id);
  }
  return ids;
}

/** Text compacte del dossier per al model (JSON sense espais), retallat a `maxCaracters`. */
export function dossierConclusionsPerModel(d: DossierConclusions, maxCaracters: number): string {
  let s = JSON.stringify(d);
  if (s.length <= maxCaracters) return s;
  const copia: DossierConclusions = JSON.parse(s);
  // 1. Documents de la preparació i compromisos: ja hi són a les previsions
  for (const doc of copia.documentsPreparacio) doc.extracte = retalla(doc.extracte, 300).text;
  copia.compromisos = copia.compromisos.slice(0, 60);
  s = JSON.stringify(copia);
  if (s.length <= maxCaracters) return s;
  // 2. Torns dels altres grups i documents, progressivament (els nostres torns es conserven més)
  for (const lim of [1_500, 800, 400, 200]) {
    if (copia.ple) {
      copia.ple.transcripcio = copia.ple.transcripcio.map((l) => (l.startsWith("★") ? retallaLinia(l, lim * 4) : retallaLinia(l, lim)));
      copia.ple.retallada = true;
    }
    for (const doc of copia.documents) doc.text = retalla(doc.text, lim * 40).text;
    s = JSON.stringify(copia);
    if (s.length <= maxCaracters) return s;
  }
  // 3. Previsions compactes (sense fonts) i, si encara cal, tall final
  if (copia.previsions) copia.previsions.contingut = JSON.parse(JSON.stringify(copia.previsions.contingut, (k, v) => (k === "fonts" || k === "fontsConsultades" ? undefined : v)));
  s = JSON.stringify(copia);
  return s.length <= maxCaracters ? s : s.slice(0, maxCaracters);
}

function retallaLinia(l: string, n: number): string {
  return l.length > n ? `${l.slice(0, n)}…` : l;
}

// ─── Generació a l'app ────────────────────────────────────────────────────────

const enCurs = new Set<string>();

async function faseConclusions(id: string, conclusionsFase: string) {
  await prisma.municipiPreparacio.update({ where: { id }, data: { conclusionsFase } }).catch(() => null);
}

/** Inicia la generació de les conclusions en segon pla (mateix model que l'informe de preparació). */
export async function iniciarConclusions(espaiId: string, id: string, autorId: string): Promise<EstatInforme> {
  const prov = proveidorDecrets(await preferenciaIaEspai(espaiId, "PREPARACIO"), "PREPARACIO");
  if (!prov) throw new PreparacioError("No hi ha cap model d'IA configurat (Configuració → Model d'IA). Pots fer servir una IA externa via MCP (enviar_conclusions).");
  const p = await prisma.municipiPreparacio.findFirst({
    where: { id, espaiId },
    select: { id: true, pleId: true, conclusionsNotes: true, _count: { select: { documents: { where: { fase: FASE } } } } },
  });
  if (!p) throw new PreparacioError("Projecte no trobat");
  if (!p.pleId && !p._count.documents && !p.conclusionsNotes?.trim())
    throw new PreparacioError("Cal adjuntar material del ple celebrat (acta, transcripció, votacions o notes) o vincular-hi un ple de Clio");
  if (enCurs.has(id)) return "PROCESSANT";
  enCurs.add(id);
  await prisma.municipiPreparacio.update({ where: { id }, data: { conclusionsEstat: "PROCESSANT", conclusionsError: null, conclusionsFase: "Preparant el dossier del ple" } });
  void generarConclusions(espaiId, id, autorId).finally(() => enCurs.delete(id));
  return "PROCESSANT";
}

async function generarConclusions(espaiId: string, id: string, autorId: string): Promise<void> {
  try {
    const dossier = await construirDossierConclusions(espaiId, id);
    if (!dossier) return;
    const preferit = await preferenciaIaEspai(espaiId, "PREPARACIO");
    const prov = proveidorDecrets(preferit, "PREPARACIO");
    if (!prov) throw new Error("Cap model d'IA configurat");
    const maxSortida = 16_000;
    const pressupost = Math.min(600_000, pressupostCaracters(prov.id, maxSortida));
    await faseConclusions(id, `Analitzant el ple amb ${prov.model}`);
    const user =
      `DOSSIER DE CONCLUSIONS DEL PLE (JSON):\n${dossierConclusionsPerModel(dossier, pressupost)}\n\n` +
      (dossier.previsions ? "" : "ATENCIÓ: no hi ha informe de preparació; no es poden avaluar previsions (deixa precisioPrevisions buit i explica-ho a limitacions).\n") +
      (dossier.materialDisponible.transcripcio ? "" : "ATENCIÓ: no hi ha transcripció del vídeo; no posis `inici` i explica a limitacions què no s'ha pogut avaluar.\n") +
      "Retorna NOMÉS les conclusions en JSON (versio: 1).";
    let r = await decretsLLM(SYSTEM_CONCLUSIONS, user, { json: true, maxTokens: maxSortida, temperature: 0.3, preferit, us: "PREPARACIO", timeoutMs: 25 * 60_000, interactiu: true });
    let { conclusions, errors } = normalitzarConclusions(safeParseJson(r.text) ?? r.text);
    if (!conclusions) {
      await faseConclusions(id, "Corregint el format de la resposta");
      r = await decretsLLMXat(
        SYSTEM_CONCLUSIONS,
        [
          { role: "user", content: user },
          { role: "assistant", content: r.text.slice(0, 60_000) },
          { role: "user", content: `La resposta no és un JSON vàlid de l'esquema (${errors.slice(0, 8).join("; ")}). Torna-la a enviar COMPLETA i només en JSON.` },
        ],
        { json: true, maxTokens: maxSortida, temperature: 0, preferit, us: "PREPARACIO", timeoutMs: 15 * 60_000, interactiu: true }
      );
      ({ conclusions, errors } = normalitzarConclusions(safeParseJson(r.text) ?? r.text));
    }
    if (!conclusions) throw new Error(`La IA no ha retornat unes conclusions vàlides: ${errors.slice(0, 3).join("; ")}`);
    await faseConclusions(id, "Validant i desant");
    await desarConclusions({
      preparacioId: id,
      conclusions,
      origen: "APP",
      model: r.model,
      autorId,
      preparacioInformeId: dossier.previsions?.preparacioInformeId ?? null,
      avisos: [...errors, ...validarRefsConclusions(conclusions, idsDossierConclusions(dossier)).map((a) => a.missatge)],
    });
    await prisma.municipiPreparacio.update({ where: { id }, data: { conclusionsEstat: "COMPLETAT", conclusionsError: null, conclusionsFase: null } });
  } catch (err) {
    logger.warn({ err: errorText(err), preparacioId: id }, "[conclusions] la generació de les conclusions ha fallat");
    await prisma.municipiPreparacio
      .update({ where: { id }, data: { conclusionsEstat: "ERROR", conclusionsError: errorText(err).slice(0, 500), conclusionsFase: null } })
      .catch(() => null);
  }
}

export async function desarConclusions(opts: {
  preparacioId: string;
  conclusions: InformeConclusions;
  origen: "APP" | "MCP";
  model: string | null;
  autorId: string | null;
  preparacioInformeId: string | null;
  avisos: string[];
}) {
  const desat = await prisma.municipiPreparacioConclusio.create({
    data: {
      preparacioId: opts.preparacioId,
      contingut: opts.conclusions as unknown as Prisma.InputJsonValue,
      origen: opts.origen,
      model: opts.model,
      autorId: opts.autorId,
      preparacioInformeId: opts.preparacioInformeId,
      avisos: opts.avisos.slice(0, 200) as unknown as Prisma.InputJsonValue,
    },
    select: { id: true, createdAt: true },
  });
  await prisma.municipiPreparacio.update({ where: { id: opts.preparacioId }, data: { updatedAt: new Date() } }).catch(() => null);
  return desat;
}
