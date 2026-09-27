/**
 * Generador d'argumentaris a partir de fitxers/carpetes del Drive. NOMÉS servidor.
 *
 *  1. Abast: arrels (carpeta o nodes) que l'usuari ha de poder veure TOTES →
 *     fitxers vius del subarbre (lib/drive-ask) visibles i no SECRET.
 *  2. Recuperació: fragments més semblants al tema (DriveChunk) + resultats de
 *     la cerca universal (intervencions, coneixement…, ja filtrats per permís).
 *     Si no hi ha fragments indexats, s'usa el text extret dels fitxers.
 *  3. LLM (lib/llm, JSON): quatre seccions; cada punt amb cites [n]. Fonts
 *     CONFIDENCIAL/SECRET → mai IA externa (allowExternalAIForNodes).
 *  4. DOCX (`docx`, amb estructura; htmlToDocx ho aplanaria tot) amb la llista
 *     de fonts, desat al costat de les fonts.
 */
import type { Session } from "next-auth";
import { Document, ExternalHyperlink, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { getNodesAccess } from "./drive-access";
import { getSubtree } from "./drive-tree";
import { liveFileIdsInSubtree } from "./drive-ask";
import { generateEmbedding } from "./embeddings";
import { searchChunks } from "./drive-chunks-index";
import { runUniversalSearch } from "./cerca-universal";
import { llmComplete } from "./llm";
import { allowTextProcessing, classificacioRank, CLASSIFICACIO_LABELS, type Classificacio } from "./drive-classificacio";
import { allowExternalAIForNodes, getEffectiveClassificacions, getFolderClassificacio } from "./drive-classificacio-server";
import { resolveUploadTarget } from "./drive-upload-server";
import { GeneratedSaveError, saveGeneratedFile } from "./drive-save-generated";
import { ETIQUETA_SECCIO, SECCIONS, nomArgumentari, type ArgumentariSeccions, type FontArgumentari } from "./drive-argumentari-core";
import { buildArgumentariPrompt, fontsCitades, parseArgumentari, totalPunts } from "./drive-argumentari-prompt";

type SessionUser = Session["user"];

export class ArgumentariError extends Error {
  constructor(message: string, public readonly status: number, public readonly code: string) {
    super(message);
  }
}

const MAX_ROOTS = 100;
const MAX_SCOPE_FILES = 5000;
const TOP_K_CHUNKS = 10;
const FALLBACK_FILES = 6;
const MAX_UNIVERSAL = 4;
export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export interface ArgumentariResultat {
  node: { id: string; nom: string; parentId: string | null };
  tema: string;
  seccions: ArgumentariSeccions;
  descartats: number;
  fonts: Array<{ n: number; nom: string; tipus: FontArgumentari["tipus"]; nodeId?: string; url?: string }>;
  provider: string;
}

/** Fonts del Drive + cerca universal, numerades [1..k]. */
async function recollirFonts(user: SessionUser, roots: string[], tema: string): Promise<{ fonts: FontArgumentari[]; classificacioMax: Classificacio }> {
  const rootAccess = await getNodesAccess(user, roots);
  // Cal canView sobre TOTES les fonts indicades
  if (roots.some((id) => !rootAccess.get(id)?.canView)) throw new ArgumentariError("No trobat", 404, "NOT_FOUND");

  const tree = await getSubtree(roots);
  let fileIds = liveFileIdsInSubtree(tree, roots).slice(0, MAX_SCOPE_FILES);
  if (fileIds.length) {
    const acc = await getNodesAccess(user, fileIds);
    // SECRET mai no s'usa com a font (ni text ni fragments)
    fileIds = fileIds.filter((id) => acc.get(id)?.canView && allowTextProcessing(acc.get(id)!.classificacio));
  }
  if (!fileIds.length) throw new ArgumentariError("No hi ha fitxers utilitzables com a font.", 404, "NOT_FOUND");

  const fonts: FontArgumentari[] = [];
  let queryVec: number[] | null = null;
  try {
    queryVec = await generateEmbedding(tema);
  } catch (err) {
    logger.warn({ err }, "[drive-argumentari] Sense embedding del tema: es fa servir el text extret");
  }
  const top = queryVec ? await searchChunks(fileIds, queryVec, TOP_K_CHUNKS) : [];
  const noms = new Map(
    (await prisma.driveNode.findMany({ where: { id: { in: fileIds.slice(0, 2000) } }, select: { id: true, nom: true } })).map((n) => [n.id, n.nom])
  );
  if (top.length) {
    for (const t of top) fonts.push({ n: fonts.length + 1, tipus: "drive", nodeId: t.nodeId, nom: noms.get(t.nodeId) ?? "(sense nom)", text: t.text });
  } else {
    const rows = await prisma.driveNode.findMany({
      where: { id: { in: fileIds }, textExtret: { not: null } },
      select: { id: true, nom: true, textExtret: true },
      orderBy: { updatedAt: "desc" },
      take: FALLBACK_FILES,
    });
    for (const r of rows) if (r.textExtret?.trim()) fonts.push({ n: fonts.length + 1, tipus: "drive", nodeId: r.id, nom: r.nom, text: r.textExtret });
  }
  if (!fonts.length) {
    throw new ArgumentariError("Cap fitxer té contingut indexat. Reprocessa els fitxers amb IA primer.", 404, "NOT_FOUND");
  }

  // Context addicional de Clio (permisos per mòdul ja aplicats a runUniversalSearch)
  try {
    const { hits } = await runUniversalSearch(tema, user.id, user.role);
    for (const h of hits.filter((h) => h.type !== "drive" && h.snippet).slice(0, MAX_UNIVERSAL)) {
      fonts.push({ n: fonts.length + 1, tipus: h.type as FontArgumentari["tipus"], url: h.url, nom: h.title, text: h.snippet! });
    }
  } catch (err) {
    logger.warn({ err }, "[drive-argumentari] Cerca universal no disponible");
  }

  const driveIds = Array.from(new Set(fonts.filter((f) => f.nodeId).map((f) => f.nodeId!)));
  const cls = await getEffectiveClassificacions(driveIds);
  let classificacioMax: Classificacio = "PUBLIC";
  for (const c of Array.from(cls.values())) if (classificacioRank(c) > classificacioRank(classificacioMax)) classificacioMax = c;
  return { fonts, classificacioMax };
}

export async function buildArgumentariDocx(
  tema: string,
  seccions: ArgumentariSeccions,
  fonts: readonly FontArgumentari[],
  origen: string,
  generatAt = new Date()
): Promise<Buffer> {
  const children: Paragraph[] = [];
  const data = generatAt.toLocaleString("ca-ES", { timeZone: "Europe/Madrid", dateStyle: "long", timeStyle: "short" });
  children.push(new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun("Argumentari")] }));
  children.push(new Paragraph({ children: [new TextRun({ text: "Tema: ", bold: true }), new TextRun(tema)] }));
  children.push(new Paragraph({ children: [new TextRun({ text: "Generat: ", bold: true }), new TextRun(data)] }));
  children.push(
    new Paragraph({
      spacing: { before: 200, after: 200 },
      children: [new TextRun({ text: "Esborrany generat amb IA a partir de les fonts citades [n]. Reviseu cada dada abans de fer-la servir.", italics: true, color: "B45309" })],
    })
  );

  for (const s of SECCIONS) {
    if (!seccions[s].length) continue;
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(ETIQUETA_SECCIO[s])] }));
    for (const p of seccions[s]) {
      if (s === "atacsRespostes") {
        children.push(new Paragraph({ bullet: { level: 0 }, children: [new TextRun({ text: "Atac: ", bold: true, color: "B91C1C" }), new TextRun(p.text)] }));
        children.push(new Paragraph({ bullet: { level: 1 }, children: [new TextRun({ text: "Resposta: ", bold: true, color: "15803D" }), new TextRun(p.resposta ?? "")] }));
      } else {
        children.push(new Paragraph({ bullet: { level: 0 }, children: [new TextRun(p.text)] }));
      }
    }
  }

  const citades = new Set(fontsCitades(seccions));
  children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("Fonts")] }));
  for (const f of fonts) {
    if (!citades.has(f.n)) continue;
    const link = f.nodeId ? `${origen}/arxius?obrir=${encodeURIComponent(f.nodeId)}` : f.url ? `${origen}${f.url}` : null;
    const runs: Array<TextRun | ExternalHyperlink> = [new TextRun({ text: `[${f.n}] `, bold: true }), new TextRun(f.nom)];
    if (link) {
      runs.push(new TextRun(" — "));
      runs.push(new ExternalHyperlink({ link, children: [new TextRun({ text: link, style: "Hyperlink", color: "1D4ED8" })] }));
    }
    children.push(new Paragraph({ children: runs }));
  }

  const doc = new Document({ creator: "Clio", title: `Argumentari — ${tema}`, sections: [{ properties: {}, children }] });
  return Packer.toBuffer(doc);
}

/** Carpeta destí "al costat de les fonts": la carpeta indicada o la del primer node. */
async function resolDesti(user: SessionUser, carpetaId: string | null, nodeIds: string[]) {
  if (carpetaId) return resolveUploadTarget(user, carpetaId, false);
  const first = await prisma.driveNode.findUnique({ where: { id: nodeIds[0] }, select: { parentId: true, esCompartit: true } });
  if (!first) return { ok: false as const, error: "No trobat", status: 404, code: "NOT_FOUND" };
  return resolveUploadTarget(user, first.parentId, first.parentId ? false : first.esCompartit);
}

export async function generaArgumentari(params: {
  user: SessionUser;
  tema: string;
  carpetaId: string | null;
  nodeIds: string[];
  origen: string;
}): Promise<ArgumentariResultat> {
  const { user, tema, carpetaId, nodeIds, origen } = params;
  const roots = Array.from(new Set([...(carpetaId ? [carpetaId] : []), ...nodeIds])).slice(0, MAX_ROOTS);
  if (!roots.length) throw new ArgumentariError("Cal indicar una carpeta o uns fitxers", 400, "VALIDATION_ERROR");

  const { fonts, classificacioMax } = await recollirFonts(user, roots, tema);

  // Destí validat ABANS de gastar la crida al LLM
  const desti = await resolDesti(user, carpetaId, nodeIds.length ? nodeIds : roots);
  if (!desti.ok) throw new ArgumentariError(desti.error, desti.status, desti.code);
  const clsDesti = await getFolderClassificacio(desti.value.parentId);
  if (classificacioRank(classificacioMax) > classificacioRank(clsDesti)) {
    throw new ArgumentariError(
      `Les fonts són ${CLASSIFICACIO_LABELS[classificacioMax]} i la carpeta destí té una etiqueta inferior (${CLASSIFICACIO_LABELS[clsDesti]}). Genera l'argumentari des d'una carpeta amb l'etiqueta adequada.`,
      409,
      "CLASSIFICATION_CONFLICT"
    );
  }

  const driveIds = Array.from(new Set(fonts.filter((f) => f.nodeId).map((f) => f.nodeId!)));
  const allowExternal = await allowExternalAIForNodes(driveIds);
  const llm = await llmComplete({
    prompt: buildArgumentariPrompt(tema, fonts),
    tier: "smart",
    json: true,
    maxTokens: 3000,
    feature: "drive-argumentari",
    userId: user.id,
    allowExternal,
  });
  const { seccions, descartats } = parseArgumentari(llm.data, fonts.length);
  if (!totalPunts(seccions)) throw new ArgumentariError("La IA no ha generat cap punt amb fonts citades. Torna-ho a provar.", 502, "BAD_GATEWAY");

  const buffer = await buildArgumentariDocx(tema, seccions, fonts, origen);
  let node;
  try {
    node = await saveGeneratedFile({ user, target: desti.value, nom: nomArgumentari(tema), mimetype: DOCX_MIME, buffer });
  } catch (err) {
    if (err instanceof GeneratedSaveError) throw new ArgumentariError(err.message, err.status, err.code);
    throw err;
  }

  return {
    node,
    tema,
    seccions,
    descartats,
    fonts: fonts.map((f) => ({ n: f.n, nom: f.nom, tipus: f.tipus, ...(f.nodeId ? { nodeId: f.nodeId } : {}), ...(f.url ? { url: f.url } : {}) })),
    provider: llm.provider,
  };
}
