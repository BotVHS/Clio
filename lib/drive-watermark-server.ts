/**
 * Marca d'aigua dinàmica + còpies traçables del Drive (part amb BD). NOMÉS servidor.
 *
 * Quan cal marca d'aigua (vegeu `mustWatermark`):
 *  - el node o algun avantpassat té `DriveNode.marcaAigua` (propietari/admin via
 *    /api/drive/nodes/[id]/marca-aigua),
 *  - DRIVE_WATERMARK_PUBLIC_SHARES=1 i el lliurament és per un enllaç públic,
 *  - o alguna política registrada amb `registerWatermarkPolicy` ho demana
 *    (punt d'extensió per a les etiquetes de confidencialitat).
 *
 * Cada còpia marcada es registra a DriveEntrega (traceId únic). La resposta es
 * genera al vol (l'original no es toca), sense Range ni ETag i amb no-store.
 * Tipus sense suport (DOCX, vídeo…): es serveixen tal qual, tret que
 * DRIVE_WATERMARK_STRICT=1 (llavors es refusa la descàrrega).
 */

import { stat } from "fs/promises";
import { Prisma, type DriveEntregaVia } from "@prisma/client";
import { prisma } from "./prisma";
import { getAncestorChains, type DriveChainRow } from "./drive-access";
import {
  serveFile, readFileContent, safeInlineType, contentDisposition, SANDBOX_CSP, FileNotFoundError,
  type ServeFileOptions, type EncryptionMeta,
} from "./drive-preview";
import { effectiveClassificacio } from "./drive-classificacio";
import { trustedMimeType } from "./drive-file-types";
import { resolvePhysicalPath } from "./drive-storage";
import { applyWatermark, WatermarkUnsupportedError } from "./drive-watermark";
import {
  decideWatermark, hashIp, newTraceId, watermarkKind, watermarkMaxBytes,
} from "./drive-watermark-core";

// ─── Política ────────────────────────────────────────────────────────────────

export interface WatermarkPolicyContext {
  nodeId: string;
  /** Cadena d'avantpassats (node primer) */
  chain: readonly DriveChainRow[];
  publicShare: boolean;
}

/** Política extra (p. ex. etiquetes de confidencialitat): true = cal marca d'aigua */
export type WatermarkPolicy = (ctx: WatermarkPolicyContext) => boolean | Promise<boolean>;

const policies: WatermarkPolicy[] = [];

/** Registra una política addicional. Idempotent per referència. */
export function registerWatermarkPolicy(fn: WatermarkPolicy): void {
  if (!policies.includes(fn)) policies.push(fn);
}

/** Ids de la cadena amb `marcaAigua` activa (1 query per a qualsevol nombre de cadenes) */
async function flaggedIds(chainIds: string[]): Promise<Set<string>> {
  if (!chainIds.length) return new Set();
  const rows = await prisma.driveNode.findMany({
    where: { id: { in: Array.from(new Set(chainIds)) }, marcaAigua: true },
    select: { id: true },
  });
  return new Set(rows.map((r) => r.id));
}

async function decideForChain(chain: readonly DriveChainRow[], flagged: Set<string>, publicShare: boolean): Promise<boolean> {
  const node = chain[0];
  if (!node) return false;
  const inheritedFlag = chain.some((r) => flagged.has(r.id));
  if (inheritedFlag || !policies.length) return decideWatermark({ inheritedFlag, publicShare });
  const votes: boolean[] = [];
  for (const p of policies) {
    try {
      votes.push(!!(await p({ nodeId: node.id, chain, publicShare })));
    } catch (err) {
      // Una política que falla demana marca d'aigua (fail-closed)
      console.error("[drive-watermark] Error en una política:", err);
      votes.push(true);
    }
  }
  return decideWatermark({ inheritedFlag, publicShare, pluginVotes: votes });
}

/**
 * Hook principal: cal aplicar marca d'aigua a aquest node? Accepta el resultat
 * de getNodeAccess (o qualsevol objecte amb la cadena d'avantpassats).
 */
export async function mustWatermark(
  nodeAccess: { chain: readonly DriveChainRow[] },
  opts: { publicShare?: boolean } = {}
): Promise<boolean> {
  const chain = nodeAccess.chain;
  if (!chain.length) return false;
  return decideForChain(chain, await flaggedIds(chain.map((r) => r.id)), !!opts.publicShare);
}

/** Variant per id (carrega la cadena): per a les rutes públiques, sense NodeAccess */
export async function mustWatermarkNode(nodeId: string, opts: { publicShare?: boolean } = {}): Promise<boolean> {
  const chain = (await getAncestorChains([nodeId])).get(nodeId) ?? [];
  return mustWatermark({ chain }, opts);
}

/** Variant per lots (ZIP): ids que requereixen marca d'aigua */
export async function watermarkedNodeIds(nodeIds: string[], opts: { publicShare?: boolean } = {}): Promise<Set<string>> {
  const chains = await getAncestorChains(nodeIds);
  const all: string[] = [];
  chains.forEach((c) => c.forEach((r) => all.push(r.id)));
  const flagged = await flaggedIds(all);
  const out = new Set<string>();
  for (const id of nodeIds) {
    if (await decideForChain(chains.get(id) ?? [], flagged, !!opts.publicShare)) out.add(id);
  }
  return out;
}

/** Estat del flag per a la UI: propi i/o heretat d'un avantpassat */
export async function getMarcaAiguaState(chain: readonly DriveChainRow[]): Promise<{
  actiu: boolean;
  propi: boolean;
  heretatDe: { id: string; nom: string } | null;
  publicShares: boolean;
}> {
  const flagged = await flaggedIds(chain.map((r) => r.id));
  const propi = !!chain[0] && flagged.has(chain[0].id);
  const anc = chain.slice(1).find((r) => flagged.has(r.id)) ?? null;
  return {
    actiu: propi || !!anc,
    propi,
    heretatDe: anc ? { id: anc.id, nom: anc.nom } : null,
    publicShares: process.env.DRIVE_WATERMARK_PUBLIC_SHARES === "1",
  };
}

// ─── Lliurament ──────────────────────────────────────────────────────────────

export interface WatermarkDelivery {
  nodeId: string;
  versionId?: string | null;
  userId?: string | null;
  shareId?: string | null;
  /** Nom visible del destinatari ("Enllaç públic" per a enllaços sense login) */
  nom: string;
  email?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  via: DriveEntregaVia;
  nomFitxer?: string | null;
}

export function sessionDelivery(
  user: { id: string; name?: string | null; email?: string | null },
  req: Request,
  base: { nodeId: string; versionId?: string | null; via: DriveEntregaVia; nomFitxer?: string | null }
): WatermarkDelivery {
  return {
    ...base,
    userId: user.id,
    nom: user.name?.trim() || user.email || "Usuari",
    email: user.email ?? null,
    ip: clientIp(req),
    userAgent: req.headers.get("user-agent"),
  };
}

export function publicShareDelivery(
  shareId: string,
  req: Request,
  base: { nodeId: string; via?: DriveEntregaVia; nomFitxer?: string | null }
): WatermarkDelivery {
  return {
    nodeId: base.nodeId,
    nomFitxer: base.nomFitxer,
    via: base.via ?? "SHARE",
    shareId,
    nom: "Enllaç públic",
    email: null,
    ip: clientIp(req),
    userAgent: req.headers.get("user-agent"),
  };
}

/** Mateix criteri que getClientIp (lib/audit-logger.ts), per a qualsevol Request */
function clientIp(req: Request): string | null {
  return req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
}

/** Genera la còpia marcada i en desa la traça (reintenta en cas de col·lisió del traceId) */
export async function createWatermarkedCopy(
  content: Buffer,
  mime: string,
  d: WatermarkDelivery
): Promise<{ buffer: Buffer; mime: string; traceId: string }> {
  for (let attempt = 0; ; attempt++) {
    const traceId = newTraceId();
    const out = await applyWatermark(content, mime, {
      nom: d.nom, email: d.email, ip: d.ip, date: new Date(), traceId,
    });
    try {
      await prisma.driveEntrega.create({
        data: {
          traceId,
          nodeId: d.nodeId,
          versionId: d.versionId ?? null,
          userId: d.userId ?? null,
          shareId: d.shareId ?? null,
          ipHash: hashIp(d.ip),
          userAgent: d.userAgent?.slice(0, 500) ?? null,
          via: d.via,
          nomFitxer: d.nomFitxer?.slice(0, 500) ?? null,
          destinatari: (d.email ? `${d.nom} <${d.email}>` : d.nom).slice(0, 300),
        },
      });
      return { ...out, traceId };
    } catch (err) {
      if (attempt < 3 && err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") continue;
      throw err;
    }
  }
}

function jsonError(error: string, code: string, status: number): Response {
  return Response.json({ error, code }, { status, headers: { "Cache-Control": "no-store" } });
}

export function watermarkTooLargeResponse(): Response {
  const mb = Math.round(watermarkMaxBytes() / (1024 * 1024));
  return jsonError(
    `Aquest fitxer requereix marca d'aigua i és massa gran per generar-la (màx. ${mb} MB). Demana'n una còpia al propietari.`,
    "WATERMARK_TOO_LARGE",
    413
  );
}

/**
 * Serveix un fitxer: tal qual (serveFile, amb Range/ETag) si `wm` és null;
 * si no, una còpia marcada generada al vol i registrada a DriveEntrega.
 * Llança FileNotFoundError com serveFile.
 */
export async function serveMaybeWatermarked(
  req: Request,
  opts: ServeFileOptions,
  wm: WatermarkDelivery | null
): Promise<Response> {
  if (!wm) return serveFile(req, opts);

  const mime = trustedMimeType(opts.mime, opts.filename);
  if (!watermarkKind(mime)) {
    if (process.env.DRIVE_WATERMARK_STRICT === "1") {
      return jsonError("Aquest fitxer requereix marca d'aigua i el seu tipus no la suporta", "WATERMARK_UNSUPPORTED", 415);
    }
    return serveFile(req, { ...opts, extraHeaders: { ...opts.extraHeaders, "X-Clio-Marca-Aigua": "no-suportada" } });
  }

  let size: number;
  try {
    const st = await stat(opts.absPath);
    if (!st.isFile()) throw new Error("no és un fitxer");
    size = st.size;
  } catch {
    throw new FileNotFoundError("Fitxer físic no disponible");
  }
  if (size > watermarkMaxBytes()) return watermarkTooLargeResponse();

  const safe = opts.disposition === "inline"
    ? safeInlineType(mime, opts.filename)
    : { contentType: mime, disposition: "attachment" as const, headers: { "Content-Security-Policy": SANDBOX_CSP } };
  const extra = { ...opts.extraHeaders };
  delete extra.ETag;
  const headers: Record<string, string> = {
    "Content-Type": safe.contentType,
    "Content-Disposition": contentDisposition(safe.disposition, opts.filename),
    // Còpia única per petició: sense Range, sense ETag, sense cap caché
    "Accept-Ranges": "none",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Clio-Marca-Aigua": "1",
    ...(safe.disposition === "inline" ? { "X-Frame-Options": "SAMEORIGIN" } : {}),
    ...safe.headers,
    ...extra,
  };
  // HEAD: no es genera cap còpia (ni es registra cap lliurament)
  if (req.method === "HEAD") return new Response(null, { status: 200, headers });

  let copy;
  try {
    const content = await readFileContent(opts.absPath, opts.encryption, opts.filename);
    copy = await createWatermarkedCopy(content, mime, wm);
  } catch (err) {
    if (err instanceof WatermarkUnsupportedError) {
      return jsonError(`No s'ha pogut aplicar la marca d'aigua: ${err.message}`, "WATERMARK_FAILED", 422);
    }
    throw err;
  }
  headers["Content-Length"] = String(copy.buffer.length);
  return new Response(copy.buffer as unknown as BodyInit, { status: 200, headers });
}

// ─── ZIP ─────────────────────────────────────────────────────────────────────

export interface ZipWatermarkNode {
  id: string;
  nom: string;
  mimetype: string | null;
  encryption?: EncryptionMeta | null;
}

/**
 * Transformació d'una entrada de ZIP que cal marcar: llegeix (i desxifra) el
 * fitxer, hi aplica la marca d'aigua i en registra el lliurament.
 * null = el tipus no suporta marca d'aigua (s'afegeix tal qual, tret de STRICT).
 */
export function zipEntryTransform(
  node: ZipWatermarkNode,
  delivery: Omit<WatermarkDelivery, "nodeId" | "nomFitxer" | "via">
): ((abs: string) => Promise<Buffer>) | null {
  const mime = trustedMimeType(node.mimetype, node.nom);
  if (!watermarkKind(mime)) return null;
  return async (abs: string) => {
    const content = await readFileContent(abs, node.encryption, node.nom);
    const copy = await createWatermarkedCopy(content, mime, { ...delivery, nodeId: node.id, nomFitxer: node.nom, via: "ZIP" });
    return copy.buffer;
  };
}

/** Comprovació prèvia d'un ZIP amb entrades marcades: mida i tipus suportats */
export async function checkZipWatermarkable(
  items: { node: ZipWatermarkNode; rutaFisica: string }[]
): Promise<Response | null> {
  for (const { node, rutaFisica } of items) {
    let abs: string;
    try {
      abs = resolvePhysicalPath(rutaFisica);
    } catch {
      continue; // buildZipResponse ja omet els fitxers no disponibles
    }
    const mime = trustedMimeType(node.mimetype, node.nom);
    if (!watermarkKind(mime)) {
      if (process.env.DRIVE_WATERMARK_STRICT === "1") {
        return jsonError(`"${node.nom}" requereix marca d'aigua i el seu tipus no la suporta`, "WATERMARK_UNSUPPORTED", 415);
      }
      continue;
    }
    const st = await stat(abs).catch(() => null);
    if (st && st.size > watermarkMaxBytes()) return watermarkTooLargeResponse();
  }
  return null;
}

// Etiquetes de confidencialitat: CONFIDENCIAL i SECRET sempre es lliuren amb
// marca d'aigua (còpia traçable per destinatari).
registerWatermarkPolicy(({ chain }) => {
  const c = effectiveClassificacio(chain);
  return c === "CONFIDENCIAL" || c === "SECRET";
});
