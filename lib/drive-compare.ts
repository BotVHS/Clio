/**
 * Comparació de documents del Drive (part amb BD i fitxers). NOMÉS servidor.
 *
 * Referències: "node:<id>" (versió actual d'un fitxer) o "version:<id>"
 * (DriveVersion; l'accés és el del node pare). L'alineació i el diff són a
 * lib/drive-compare-core.ts (pur i testejat).
 *
 * Usat per /api/drive/compare i /api/drive/compare/explica.
 */

import crypto from "crypto";
import type { Prisma } from "@prisma/client";
import { stat } from "fs/promises";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { getNodesAccess, type DriveAccessUser } from "./drive-access";
import { resolvePhysicalPath } from "./drive-storage";
import { resolveMimeType } from "./drive-file-types";
import { readFileContent, isEncrypted, OFFICE_PREVIEW_LIMIT, type EncryptionMeta } from "./drive-preview";
import { llmComplete, llmProviderFor, type LlmCompleteOptions, type LlmCompleteResult } from "./llm";
import {
  compareTexts,
  buildExplicaPrompt,
  normalizeExplicacio,
  EXPLICA_SYSTEM,
  COMPARE_MAX_CHARS,
  type CompareTextResult,
  type ExplicacioCanvis,
} from "./drive-compare-core";

export * from "./drive-compare-core";

/** Mida màxima (bytes) d'un fitxer que es llegeix per comparar */
export const COMPARE_MAX_FILE_BYTES = OFFICE_PREVIEW_LIMIT;
/** Versió del prompt: canviar-la invalida la cache d'explicacions */
const EXPLICA_PROMPT_VERSION = "v1";

export class CompareError extends Error {
  constructor(message: string, public code: string, public status: number) {
    super(message);
  }
}

export type CompareRef = { kind: "node" | "version"; id: string };

export function parseCompareRef(raw: unknown): CompareRef | null {
  if (typeof raw !== "string") return null;
  const m = raw.match(/^(node|version):([A-Za-z0-9_-]{1,64})$/);
  return m ? { kind: m[1] as "node" | "version", id: m[2] } : null;
}

export function formatCompareRef(ref: CompareRef): string {
  return `${ref.kind}:${ref.id}`;
}

export interface ResolvedDoc {
  ref: string;
  nodeId: string;
  nom: string;
  /** Número de versió, o "actual" per a la versió vigent del fitxer */
  versio: number | "actual";
  data: string;
  mimetype: string | null;
  /** El fitxer està xifrat en repòs → confidencial (la IA no surt del servidor) */
  confidencial: boolean;
  /** Identitat del contingut (per a claus de cache) */
  contentKey: string;
  // Intern (mai es retorna al client)
  _rutaFisica: string | null;
  _encryption: EncryptionMeta | null;
  _textExtret: string | null;
}

/** Part pública (sense camps interns) */
export function publicDoc(d: ResolvedDoc) {
  return { ref: d.ref, nodeId: d.nodeId, nom: d.nom, versio: d.versio, data: d.data, mimetype: d.mimetype, confidencial: d.confidencial };
}

/**
 * Resol dues referències i comprova canView (sobre el node, o el node pare de la
 * versió). Llança CompareError 404/403.
 */
export async function resolveCompareDocs(user: DriveAccessUser, refs: CompareRef[]): Promise<ResolvedDoc[]> {
  const nodeIds = refs.filter((r) => r.kind === "node").map((r) => r.id);
  const versionIds = refs.filter((r) => r.kind === "version").map((r) => r.id);

  const versions = versionIds.length
    ? await prisma.driveVersion.findMany({
        where: { id: { in: versionIds } },
        select: { id: true, nodeId: true, versio: true, rutaFisica: true, createdAt: true },
      })
    : [];
  const versionMap = new Map(versions.map((v) => [v.id, v]));
  const allNodeIds = Array.from(new Set([...nodeIds, ...versions.map((v) => v.nodeId)]));
  const nodes = allNodeIds.length
    ? await prisma.driveNode.findMany({
        where: { id: { in: allNodeIds } },
        select: {
          id: true, nom: true, tipus: true, mimetype: true, eliminat: true, rutaFisica: true,
          encryptedFileKey: true, encryptionIV: true, encryptionAuthTag: true,
          textExtret: true, sha256: true, updatedAt: true,
        },
      })
    : [];
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const access = await getNodesAccess(user, allNodeIds);

  return refs.map((ref) => {
    const version = ref.kind === "version" ? versionMap.get(ref.id) : null;
    const nodeId = ref.kind === "node" ? ref.id : version?.nodeId;
    const node = nodeId ? nodeMap.get(nodeId) : undefined;
    if (!node || node.eliminat || (ref.kind === "version" && !version)) {
      throw new CompareError("Document no trobat", "NOT_FOUND", 404);
    }
    const acc = access.get(node.id);
    if (!acc?.canView) {
      throw acc?.trashed
        ? new CompareError("Document no trobat", "NOT_FOUND", 404)
        : new CompareError("Sense permisos", "FORBIDDEN", 403);
    }
    if (node.tipus !== "FITXER") throw new CompareError("Només es poden comparar fitxers", "BAD_REQUEST", 400);
    const encryption: EncryptionMeta = {
      encryptedFileKey: node.encryptedFileKey,
      encryptionIV: node.encryptionIV,
      encryptionAuthTag: node.encryptionAuthTag,
    };
    const confidencial = isEncrypted(encryption);
    if (version) {
      return {
        ref: formatCompareRef(ref),
        nodeId: node.id,
        nom: node.nom,
        versio: version.versio,
        data: version.createdAt.toISOString(),
        mimetype: node.mimetype,
        confidencial,
        // Les versions són immutables
        contentKey: `version:${version.id}:${version.createdAt.getTime()}`,
        // Com a /api/drive/versions/[id]/preview: els fitxers de versió es llegeixen en clar
        _rutaFisica: version.rutaFisica,
        _encryption: null,
        _textExtret: null,
      };
    }
    return {
      ref: formatCompareRef(ref),
      nodeId: node.id,
      nom: node.nom,
      versio: "actual" as const,
      data: node.updatedAt.toISOString(),
      mimetype: node.mimetype,
      confidencial,
      contentKey: `node:${node.id}:${node.sha256 ?? node.updatedAt.getTime()}`,
      _rutaFisica: node.rutaFisica,
      _encryption: confidencial ? encryption : null,
      _textExtret: node.textExtret,
    };
  });
}

// ─── Extracció de text ────────────────────────────────────────────────────────

const HTML_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** HTML (mammoth / ODT) → text pla amb paràgrafs separats per línia en blanc */
export function htmlToPlainText(html: string): string {
  return html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|h[1-6]|li|tr|div|blockquote|table|ul|ol)>/gi, "\n\n")
    .replace(/<\/t[dh]>/gi, "\t")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
      }
      return HTML_ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Text pla d'un document resolt. DOCX/ODT via HTML (conserva els paràgrafs),
 * la resta via extractText (PDF, XLSX, TXT…); PPTX via la previsualització per
 * diapositives. Si no hi ha fitxer llegible, es fa servir textExtret (node).
 */
export async function extractDocText(doc: ResolvedDoc): Promise<string> {
  const mime = resolveMimeType(doc.mimetype, doc.nom);
  let text: string | null = null;
  if (doc._rutaFisica) {
    try {
      const absPath = resolvePhysicalPath(doc._rutaFisica);
      const { size } = await stat(absPath);
      if (size > COMPARE_MAX_FILE_BYTES) {
        throw new CompareError(`"${doc.nom}" és massa gran per comparar-lo`, "PAYLOAD_TOO_LARGE", 413);
      }
      const { buildPreviewJson } = await import("./drive-preview-content");
      const preview = await buildPreviewJson({ absPath, nom: doc.nom, mime, encryption: doc._encryption, mode: "preview" });
      if (preview.type === "html") text = htmlToPlainText(preview.content);
      else if (preview.type === "slides") {
        text = preview.slides
          .map((s) => [`Diapositiva ${s.index}${s.title ? `: ${s.title}` : ""}`, ...s.paragraphs].join("\n\n"))
          .join("\n\n");
      } else if (preview.type === "presentation") {
        const { elementPlainText } = await import("./office/slides/model");
        text = preview.deck.slides
          .map((s, i) => [`Diapositiva ${i + 1}`, ...s.elements.map((e) => elementPlainText(e).trim()).filter(Boolean), ...(s.notes ? [s.notes] : [])].join("\n\n"))
          .join("\n\n");
      } else if (preview.type === "text" && !preview.truncated) text = preview.content;
      if (text == null) {
        const { extractText } = await import("./drive-ia");
        const buffer = await readFileContent(absPath, doc._encryption, doc.nom);
        text = await extractText(mime, buffer, doc.nom);
      }
    } catch (err) {
      if (err instanceof CompareError) throw err;
      logger.warn({ err, ref: doc.ref }, "[drive-compare] No s'ha pogut llegir el fitxer");
    }
  }
  if (!text?.trim() && doc._textExtret) text = doc._textExtret;
  if (!text?.trim()) {
    throw new CompareError(`No s'ha pogut extreure text de "${doc.nom}"`, "UNPROCESSABLE", 422);
  }
  return text.length > COMPARE_MAX_CHARS ? text.slice(0, COMPARE_MAX_CHARS) : text;
}

export interface CompareResponse {
  a: ReturnType<typeof publicDoc>;
  b: ReturnType<typeof publicDoc>;
  hunks: CompareTextResult["hunks"];
  stats: CompareTextResult["stats"];
  truncated: boolean;
}

/** Resol, comprova accés, extreu i compara. */
export async function compareDocs(
  user: DriveAccessUser,
  a: CompareRef,
  b: CompareRef
): Promise<{ docs: [ResolvedDoc, ResolvedDoc]; result: CompareTextResult }> {
  const [da, db] = await resolveCompareDocs(user, [a, b]);
  const [ta, tb] = await Promise.all([extractDocText(da), extractDocText(db)]);
  return { docs: [da, db], result: compareTexts(ta, tb) };
}

// ─── Explicació IA (amb cache) ────────────────────────────────────────────────

export interface ExplicaResult {
  explicacio: ExplicacioCanvis;
  model: string;
  cached: boolean;
  /** true si la llista de canvis enviada al model s'ha retallat */
  truncated: boolean;
}

type LlmFn = (opts: LlmCompleteOptions) => Promise<LlmCompleteResult>;

export function explicaCacheKey(da: ResolvedDoc, db: ResolvedDoc, provider: string): string {
  return crypto
    .createHash("sha256")
    .update(["compare", EXPLICA_PROMPT_VERSION, provider, da.contentKey, db.contentKey].join("|"))
    .digest("hex");
}

/**
 * Explica políticament els canvis entre A i B. Els documents confidencials
 * (xifrats) només es processen amb el model local. Resultat en cache
 * (DriveAnalisi) per parella de continguts.
 */
export async function explainCompare(
  user: DriveAccessUser,
  a: CompareRef,
  b: CompareRef,
  opts: { llm?: LlmFn } = {}
): Promise<ExplicaResult> {
  const [da, db] = await resolveCompareDocs(user, [a, b]);
  // Xifrat en repòs o etiqueta CONFIDENCIAL/SECRET → només IA local
  const { allowExternalAIForNodes } = await import("./drive-classificacio-server");
  const allowExternal =
    !da.confidencial && !db.confidencial && (await allowExternalAIForNodes([da.nodeId, db.nodeId]));
  const { provider } = llmProviderFor({ tier: "smart", allowExternal });
  const clau = explicaCacheKey(da, db, provider);

  const cached = await prisma.driveAnalisi.findUnique({ where: { clau }, select: { resultat: true, model: true } });
  if (cached) {
    const explicacio = normalizeExplicacio((cached.resultat as { explicacio?: unknown })?.explicacio);
    if (explicacio) {
      return { explicacio, model: cached.model, cached: true, truncated: !!(cached.resultat as { truncated?: boolean }).truncated };
    }
  }

  const [ta, tb] = await Promise.all([extractDocText(da), extractDocText(db)]);
  const { hunks } = compareTexts(ta, tb);
  const label = (d: ResolvedDoc) => `${d.nom} (${d.versio === "actual" ? "versió actual" : `versió ${d.versio}`})`;
  const built = buildExplicaPrompt(hunks, { a: label(da), b: label(db) });
  if (!built) {
    return {
      explicacio: { resum: "Els dos textos són idèntics: no hi ha canvis a analitzar.", canvisSubstancials: [], veredicte: "Sense canvis." },
      model: "cap",
      cached: false,
      truncated: false,
    };
  }

  const llm = opts.llm ?? llmComplete;
  const res = await llm({
    system: EXPLICA_SYSTEM,
    prompt: built.prompt,
    tier: "smart",
    json: true,
    maxTokens: 2_000,
    feature: "drive-compare-explica",
    userId: user.id,
    allowExternal,
    timeoutMs: 180_000,
  });
  const explicacio = normalizeExplicacio(res.data);
  if (!explicacio) throw new CompareError("La IA no ha retornat una anàlisi vàlida. Torna-ho a provar.", "BAD_GATEWAY", 502);

  const resultat = { explicacio, truncated: built.truncated, a: da.ref, b: db.ref } as unknown as Prisma.InputJsonObject;
  await prisma.driveAnalisi
    .upsert({
      where: { clau },
      create: { tipus: "compare", clau, resultat, model: res.model },
      update: { resultat, model: res.model, createdAt: new Date() },
    })
    .catch((err) => logger.warn({ err }, "[drive-compare] No s'ha pogut desar la cache"));

  return { explicacio, model: res.model, cached: false, truncated: built.truncated };
}
