/**
 * Anonimització de documents del Drive (RGPD) — part de servidor.
 *
 * Flux en dos passos:
 *   1. GET  /api/drive/nodes/[id]/anonimitza/proposta → `propostaAnonimitzacio`:
 *      elements detectats (regex de lib/pii-detector + opcionalment noms de
 *      persones privades amb un Ollama LOCAL; mai un servei extern).
 *   2. POST /api/drive/nodes/[id]/anonimitza → `crearCopiaAnonimitzada`:
 *      l'usuari ha revisat la llista; es crea "<nom> (anonimitzat).ext" al
 *      costat de l'original (l'original no es modifica mai).
 *
 * Formats: .docx (substitució dins les runs de text), .txt/.md/.csv (text) i
 * PDF (es regenera un PDF simplificat a partir del text extret, amb avís).
 */

import crypto from "crypto";
import type { Session } from "next-auth";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { extractText, ollamaGenerate, OLLAMA_TEXT_MODEL } from "./drive-ia";
import { readFileContent, isEncrypted, MAX_ENCRYPTED_IN_MEMORY } from "./drive-preview";
import { resolvePhysicalPath, generatePhysicalPath, writeFile, deleteFile, getFileSize } from "./drive-storage";
import { resolveUploadTarget, createUploadedFileNode, checkFreeDiskSpace, hiddenTempPathFor } from "./drive-upload-server";
import { reserveAndIncrementQuota, decrementUsed } from "./drive-quota";
import { validateNodeName } from "./drive-upload";
import { assertSafeZip } from "./zip-guard";
import { findPii, uniquePiiItems, type PiiPropostaItem } from "./pii-detector";
import {
  anonFormatOf,
  anonymizedName,
  AVIS_PDF,
  isDocxTextPart,
  isLocalOllamaHost,
  MARCA_DOCX,
  MARCA_TEXT,
  NOTA_REVISIO,
  parseLlmNames,
  redactDocxXml,
  redactText,
  scrubCoreXml,
  TAG_ANONIMITZAT,
  TAG_REVISIO,
  toPdfSafeText,
  type AnonFormat,
  type RevisioItem,
} from "./drive-anonimitza-core";
import type { NodeAccess } from "./drive-access";

type SessionUser = Session["user"];

/** Mida màxima de l'original que es processa en memòria. */
export const MAX_ANON_BYTES = 50 * 1024 * 1024;
/** Text màxim enviat a l'LLM local per detectar noms. */
const LLM_MAX_CHARS = 12_000;

export class AnonError extends Error {
  constructor(message: string, public status: number, public code: string) {
    super(message);
  }
}

// ─── Buffers ────────────────────────────────────────────────────────────────

export async function redactDocxBuffer(
  buffer: Buffer,
  valors: readonly string[],
  marca = MARCA_DOCX
): Promise<{ buffer: Buffer; count: number }> {
  const { zip } = await assertSafeZip(buffer);
  let count = 0;
  for (const name of Object.keys(zip.files)) {
    const f = zip.files[name];
    if (f.dir) continue;
    if (isDocxTextPart(name)) {
      const xml = await f.async("string");
      const r = redactDocxXml(xml, valors, marca);
      count += r.count;
      if (r.count || r.xml !== xml) zip.file(name, r.xml);
    } else if (name === "docProps/core.xml") {
      zip.file(name, scrubCoreXml(await f.async("string")));
    } else if (/^word\/_rels\/.*\.rels$/.test(name)) {
      // Enllaços (mailto:…) als destins de les relacions
      const xml = await f.async("string");
      const r = redactText(xml, valors.filter((v) => v.length >= 6 && /[\d@]/.test(v)), "ANONIMITZAT");
      if (r.count) zip.file(name, r.text);
    }
  }
  const out = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  return { buffer: out, count };
}

/** PDF nou (format simplificat) a partir del text ja anonimitzat. */
export async function buildSimplifiedPdf(text: string, titol: string): Promise<Buffer> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const margin = 18;
  const width = doc.internal.pageSize.getWidth() - margin * 2;
  const bottom = doc.internal.pageSize.getHeight() - margin;
  let y = margin;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(180, 30, 30);
  doc.text(toPdfSafeText(AVIS_PDF), margin, y);
  y += 6;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(90, 90, 90);
  for (const l of doc.splitTextToSize(toPdfSafeText(`${titol} · ${NOTA_REVISIO}`), width) as string[]) {
    doc.text(l, margin, y);
    y += 4.5;
  }
  y += 4;
  doc.setTextColor(20, 20, 20);
  doc.setFontSize(10);
  const lineH = 5;
  for (const para of toPdfSafeText(text).split(/\n/)) {
    const lines = para.trim() ? (doc.splitTextToSize(para, width) as string[]) : [""];
    for (const l of lines) {
      if (y + lineH > bottom) { doc.addPage(); y = margin; }
      doc.text(l, margin, y);
      y += lineH;
    }
  }
  return Buffer.from(doc.output("arraybuffer"));
}

export async function redactBuffer(
  format: AnonFormat,
  buffer: Buffer,
  valors: readonly string[],
  opts: { mimetype: string | null; nom: string }
): Promise<{ buffer: Buffer; count: number; mimetype: string; nom: string }> {
  if (format === "docx") {
    const r = await redactDocxBuffer(buffer, valors);
    return { ...r, mimetype: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", nom: anonymizedName(opts.nom) };
  }
  if (format === "text") {
    const r = redactText(buffer.toString("utf-8"), valors, MARCA_TEXT);
    return { buffer: Buffer.from(r.text, "utf-8"), count: r.count, mimetype: opts.mimetype || "text/plain", nom: anonymizedName(opts.nom) };
  }
  const text = (await extractText("application/pdf", buffer, opts.nom)) ?? "";
  if (!text.trim()) throw new AnonError("No s'ha pogut extreure text del PDF (potser és escanejat)", 422, "NO_TEXT");
  const r = redactText(text, valors, MARCA_TEXT);
  const nom = anonymizedName(opts.nom.replace(/\.[^.]*$/, "") + ".pdf");
  return { buffer: await buildSimplifiedPdf(r.text, nom), count: r.count, mimetype: "application/pdf", nom };
}

// ─── Lectura de l'original ──────────────────────────────────────────────────

const NODE_SELECT = {
  id: true, nom: true, tipus: true, eliminat: true, mimetype: true, mida: true, rutaFisica: true,
  parentId: true, esCompartit: true,
  encryptedFileKey: true, encryptionIV: true, encryptionAuthTag: true,
} as const;

async function loadOriginal(nodeId: string) {
  const node = await prisma.driveNode.findUnique({ where: { id: nodeId }, select: NODE_SELECT });
  if (!node || node.eliminat || node.tipus !== "FITXER" || !node.rutaFisica) {
    throw new AnonError("Fitxer no trobat", 404, "NOT_FOUND");
  }
  const format = anonFormatOf(node.nom, node.mimetype);
  if (!format) {
    throw new AnonError("Format no suportat per a l'anonimització (només .docx, .pdf, .txt, .md i .csv)", 400, "UNSUPPORTED");
  }
  const size = Number(node.mida ?? 0);
  if (size > MAX_ANON_BYTES || (isEncrypted(node) && size > MAX_ENCRYPTED_IN_MEMORY)) {
    throw new AnonError("Fitxer massa gran per anonimitzar-lo", 413, "PAYLOAD_TOO_LARGE");
  }
  const buffer = await readFileContent(resolvePhysicalPath(node.rutaFisica), node, node.nom);
  return { node, format, buffer };
}

async function textOf(format: AnonFormat, buffer: Buffer, nom: string, mimetype: string | null): Promise<string> {
  if (format === "text") return buffer.toString("utf-8");
  return (await extractText(format === "pdf" ? "application/pdf" : mimetype ?? "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer, nom)) ?? "";
}

// ─── LLM local (noms de persones privades) ──────────────────────────────────

export type LlmEstat = "ok" | "desactivat" | "no-local" | "error";

export async function detectarNomsOllamaLocal(text: string): Promise<{ estat: LlmEstat; noms: string[] }> {
  // Garantia: mai s'envia a un host extern (vegeu isLocalOllamaHost)
  if (!isLocalOllamaHost(process.env.OLLAMA_HOST)) return { estat: "no-local", noms: [] };
  const fragment = text.slice(0, LLM_MAX_CHARS);
  const prompt =
    "Extreu els noms i cognoms de PERSONES PRIVADES (particulars, militants, afiliats, veïns…) que apareixen al text. " +
    "NO incloguis càrrecs públics en exercici, institucions, empreses, partits ni llocs. " +
    'Respon NOMÉS amb JSON: {"noms": ["Nom Cognom", ...]} copiant cada nom exactament com apareix.\n\nTEXT:\n' +
    fragment;
  const raw = await ollamaGenerate(OLLAMA_TEXT_MODEL, prompt, 90_000);
  if (raw === null) return { estat: "error", noms: [] };
  return { estat: "ok", noms: parseLlmNames(raw, fragment) };
}

// ─── Pas 1: proposta ────────────────────────────────────────────────────────

export interface PropostaAnonimitzacio {
  format: AnonFormat;
  nomResultat: string;
  items: PiiPropostaItem[];
  llm: LlmEstat;
  truncat: boolean;
}

export async function propostaAnonimitzacio(nodeId: string, opts: { llm: boolean }): Promise<PropostaAnonimitzacio> {
  const { node, format, buffer } = await loadOriginal(nodeId);
  const text = await textOf(format, buffer, node.nom, node.mimetype);
  const items = uniquePiiItems(findPii(text));
  let llm: LlmEstat = "desactivat";
  if (opts.llm && text.trim()) {
    const r = await detectarNomsOllamaLocal(text);
    llm = r.estat;
    const existing = new Set(items.map((i) => i.valor));
    for (const n of r.noms) {
      if (existing.has(n)) continue;
      const count = text.split(n).length - 1;
      items.push({ tipus: "NOM_PERSONA", valor: n, count, accioSuggerida: "ocultar" });
    }
  }
  const MAX = 500;
  return {
    format,
    nomResultat: format === "pdf" ? anonymizedName(node.nom.replace(/\.[^.]*$/, "") + ".pdf") : anonymizedName(node.nom),
    items: items.slice(0, MAX),
    llm,
    truncat: items.length > MAX,
  };
}

// ─── Pas 2: còpia anonimitzada ──────────────────────────────────────────────

async function uniqueSiblingName(parentId: string | null, esCompartit: boolean, ownerId: string | null, nom: string): Promise<string> {
  const dot = nom.lastIndexOf(".");
  const base = dot > 0 ? nom.slice(0, dot) : nom;
  const ext = dot > 0 ? nom.slice(dot) : "";
  for (let i = 1; i <= 50; i++) {
    const candidate = i === 1 ? nom : `${base} ${i}${ext}`;
    const exists = await prisma.driveNode.findFirst({
      where: { parentId, esCompartit, eliminat: false, nom: candidate, ...(parentId ? {} : { ownerId }) },
      select: { id: true },
    });
    if (!exists) return candidate;
  }
  return `${base} ${Date.now()}${ext}`;
}

export interface ResultatAnonimitzacio {
  nodeId: string;
  nom: string;
  substitucions: number;
  format: AnonFormat;
}

export async function crearCopiaAnonimitzada(
  user: SessionUser,
  nodeId: string,
  revisio: RevisioItem[],
  srcAccess: NodeAccess
): Promise<ResultatAnonimitzacio> {
  if (!srcAccess.canView) throw new AnonError("Fitxer no trobat", 404, "NOT_FOUND");
  const { node, format, buffer } = await loadOriginal(nodeId);
  const valors = revisio.filter((r) => r.accio === "ocultar").map((r) => r.valor);

  const target = await resolveUploadTarget(user, node.parentId, node.esCompartit);
  if (!target.ok) throw new AnonError(target.error, target.status, target.code);

  const redacted = await redactBuffer(format, buffer, valors, { mimetype: node.mimetype, nom: node.nom });
  const nomBase = redacted.nom;
  const nameErr = validateNodeName(nomBase, "FITXER");
  if (nameErr) throw new AnonError(nameErr, 400, "VALIDATION_ERROR");
  const nom = await uniqueSiblingName(target.value.parentId, target.value.esCompartit, target.value.ownerId ?? user.id, nomBase);

  const mida = BigInt(redacted.buffer.length);
  const diskErr = await checkFreeDiskSpace(mida);
  if (diskErr) throw new AnonError(diskErr.error, diskErr.status, diskErr.code);

  const destPath = generatePhysicalPath(
    nom,
    target.value.esCompartit ? null : (target.value.ownerId ?? user.id),
    target.value.esCompartit,
    target.value.parentFolderPath
  );
  const tempPath = hiddenTempPathFor(destPath);
  await writeFile(tempPath, redacted.buffer);
  const size = await getFileSize(tempPath);
  try {
    await reserveAndIncrementQuota(target.value.quotaUserId, size);
  } catch {
    await deleteFile(tempPath).catch(() => null);
    throw new AnonError("Quota d'emmagatzematge exhaurida", 507, "INSUFFICIENT_STORAGE");
  }

  let created: { id: string; nom: string };
  try {
    created = await createUploadedFileNode({
      user,
      nom,
      mimetype: redacted.mimetype,
      mida: size,
      rutaFisica: destPath,
      target: target.value,
      tempPath,
      sha256: crypto.createHash("sha256").update(redacted.buffer).digest("hex"),
    });
  } catch (err) {
    await deleteFile(tempPath).catch(() => null);
    await decrementUsed(target.value.quotaUserId, size).catch(() => null);
    throw err;
  }

  // Marca de "revisió humana obligatòria": etiquetes (visibles i filtrables) +
  // comentari al fil del document (el resum IA el sobreescriu el processament).
  try {
    await prisma.driveNode.update({ where: { id: created.id }, data: { tags: [TAG_ANONIMITZAT, TAG_REVISIO] } });
    await prisma.driveComentari.create({
      data: {
        nodeId: created.id,
        userId: user.id,
        text: `⚠ ${NOTA_REVISIO} Original: "${node.nom}". Substitucions: ${redacted.count}.${format === "pdf" ? ` ${AVIS_PDF}.` : ""}`,
      },
    });
  } catch (err) {
    logger.warn({ err, nodeId: created.id }, "[drive-anonimitza] No s'ha pogut marcar la revisió obligatòria");
  }

  return { nodeId: created.id, nom: created.nom, substitucions: redacted.count, format };
}
