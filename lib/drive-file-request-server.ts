/**
 * Lògica de servidor de les sol·licituds de fitxers (/api/share/[id]/upload/*).
 * NOMÉS servidor.
 *
 * Model de seguretat:
 *  - L'enllaç (token de 256 bits) només permet PUJAR: totes les rutes de lectura
 *    (/api/share/[id]/browse|download|zip|preview|node i /share/[token]) rebutgen
 *    les comparticions NOMES_PUJADA. Les respostes de pujada no retornen mai
 *    l'id del node creat (només l'uploadId opac).
 *  - Les sessions de pujada es lliguen a la compartició + hash (HMAC) de la IP
 *    (`UploadSessionMeta.userId` = "fr:<shareId>:<ipHash>"), no a cap usuari.
 *  - Els fitxers es creen en nom del PROPIETARI de la carpeta (a qui es carrega
 *    la quota), reutilitzant lib/drive-upload-server (permís canEdit revalidat,
 *    quota, espai de disc, extensions bloquejades, IA + zip-guard, indexació).
 *  - Origin obligatori i igual al host de l'app (el middleware eximeix /api/share/ del CSRF).
 *  - Rate limit per IP + enllaç i per enllaç (global).
 *  - Contrasenya opcional (bcrypt) → galeta HttpOnly signada i de vida curta,
 *    limitada al camí /api/share/<token>/upload.
 */

import type { NextRequest } from "next/server";
import type { Session } from "next-auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { shareRateKey } from "@/lib/drive-share-access";
import { shareGate } from "@/lib/drive-embargo";
import { isExpired } from "@/lib/drive-share-management";
import { FILE_REQUEST_PERMIS, checkFileRequestLimits, isAllowedOrigin } from "@/lib/drive-file-request";
import { fileRequestBlocked } from "./drive-classificacio-server";
import {
  UPLOAD_GRANT_COOKIE,
  fileRequestSessionOwner,
  fileRequestSessionPrefix,
  getFileRequestSecret,
  hashIp,
  passwordFingerprint,
  verifyUploadGrant,
} from "@/lib/drive-file-request-crypto";
import {
  acquireLock,
  activeSessionsWithPrefix,
  destroySession,
  getSessionForUser,
  readSessionMeta,
  releaseLock,
  type Fail,
  type UploadSessionMeta,
} from "@/lib/drive-upload-server";

type SessionUser = Session["user"];

export interface UploadShare {
  id: string;
  token: string;
  nodeId: string;
  expiresAt: Date | null;
  maxBytes: bigint | null;
  maxFitxers: number | null;
  passwordHash: string | null;
  usos: number;
  bytesRebuts: bigint;
  missatge: string | null;
  owner: { id: string; email: string; name: string | null; role: SessionUser["role"] };
}

type Result<T> = { ok: true; value: T } | { ok: false; response: Response };

/** Límits de freqüència per tipus de petició: [per IP+enllaç, per enllaç] per minut */
const RATE_LIMITS = {
  verify: { ip: 10, token: 60, windowMs: 15 * 60_000 },
  init: { ip: 60, token: 300, windowMs: 60_000 },
  // Trossos de 8 MB, 3 en paral·lel per fitxer i 3 fitxers alhora
  chunk: { ip: 1200, token: 3000, windowMs: 60_000 },
  control: { ip: 120, token: 600, windowMs: 60_000 },
} as const;
export type FileRequestRateKind = keyof typeof RATE_LIMITS;

export function reqInfo(req: NextRequest) {
  return { ipAddress: getClientIp(req), userAgent: getUserAgent(req) };
}

/** Hosts acceptats a la capçalera Origin: el de la petició i el de NEXTAUTH_URL. */
function allowedHosts(req: NextRequest): string[] {
  const hosts = [req.headers.get("host"), req.headers.get("x-forwarded-host")?.split(",")[0]?.trim()];
  for (const env of [process.env.NEXTAUTH_URL, process.env.AUTH_URL]) {
    if (!env) continue;
    try { hosts.push(new URL(env).host); } catch { /* ignorar */ }
  }
  return hosts.filter((h): h is string => !!h);
}

/**
 * Comprovacions comunes abans de tocar la BD: Origin (anti-CSRF) i rate limit
 * per IP + enllaç i per enllaç.
 */
export function guardRequest(req: NextRequest, token: string, kind: FileRequestRateKind): Response | null {
  const ok = isAllowedOrigin({
    method: req.method,
    origin: req.headers.get("origin"),
    secFetchSite: req.headers.get("sec-fetch-site"),
    allowedHosts: allowedHosts(req),
  });
  if (!ok) {
    audit({
      action: "DRIVE_SHARE_ACCESS_FAILED", resource: "DriveShare",
      details: { reason: "ORIGIN_INVALID", anonymous: true, via: "file-request", step: kind },
      outcome: "FAILURE", severity: "WARN", ...reqInfo(req),
    }).catch(() => null);
    return errorResponse("Origen no permès", "CSRF_ERROR", 403);
  }
  const ip = getClientIp(req) ?? "unknown";
  const lim = RATE_LIMITS[kind];
  const perIp = checkRateLimit(shareRateKey(`fr-${kind}`, ip, token), lim.ip, lim.windowMs);
  const perToken = perIp.allowed
    ? checkRateLimit(shareRateKey(`fr-${kind}-all`, "*", token), lim.token, lim.windowMs)
    : perIp;
  if (!perIp.allowed || !perToken.allowed) {
    return errorResponse("Massa peticions. Torna a intentar-ho més tard.", "RATE_LIMITED", 429);
  }
  return null;
}

/**
 * Carrega i valida una sol·licitud de fitxers pel token: PUBLIC + NOMES_PUJADA,
 * carpeta viva, no caducada i amb propietari actiu. Qualsevol altre cas → 404
 * genèric (no es revela si l'enllaç existeix amb un altre permís).
 */
export async function loadUploadShare(req: NextRequest, token: string, step: string): Promise<Result<UploadShare>> {
  if (typeof token !== "string" || token.length < 16 || token.length > 128) {
    return { ok: false, response: errorResponse("Enllaç no vàlid", "NOT_FOUND", 404) };
  }
  const share = await prisma.driveShare.findUnique({
    where: { token },
    select: {
      id: true, token: true, tipus: true, permis: true, nodeId: true, expiresAt: true, actiuDes: true,
      maxBytes: true, maxFitxers: true, passwordHash: true, usos: true, bytesRebuts: true, missatge: true,
      node: {
        select: {
          tipus: true, eliminat: true,
          owner: { select: { id: true, email: true, name: true, role: true, active: true } },
        },
      },
    },
  });
  const fail = async (reason: string, status: 404 | 410, msg: string): Promise<Result<UploadShare>> => {
    await audit({
      action: "DRIVE_SHARE_ACCESS_FAILED", resource: "DriveNode", resourceId: share?.nodeId ?? null,
      details: { reason, anonymous: true, via: "file-request", step, ...(share ? { shareId: share.id } : {}) },
      outcome: "FAILURE", severity: "WARN", ...reqInfo(req),
    }).catch(() => null);
    return { ok: false, response: errorResponse(msg, status === 410 ? "GONE" : "NOT_FOUND", status) };
  };

  if (!share || share.tipus !== "PUBLIC" || share.permis !== FILE_REQUEST_PERMIS || !share.token) {
    return fail("TOKEN_INVALID", 404, "Enllaç no vàlid");
  }
  if (share.node.eliminat || share.node.tipus !== "CARPETA") return fail("CARPETA_NO_DISPONIBLE", 404, "Enllaç no vàlid");
  if (isExpired(share.expiresAt)) return fail("CADUCAT", 410, "Aquest enllaç ha caducat");
  const embargat = shareGate(req, share, "UPLOAD");
  if (embargat) return { ok: false, response: embargat };
  const owner = share.node.owner;
  if (!owner || !owner.active) return fail("SENSE_PROPIETARI_ACTIU", 404, "Enllaç no vàlid");
  // Etiqueta de confidencialitat: la carpeta ha passat a SECRET després de crear la sol·licitud
  const blocked = await fileRequestBlocked(share.nodeId, req, null);
  if (blocked) return fail("POLICY_BLOCKED", 404, "Enllaç no vàlid");

  return {
    ok: true,
    value: {
      id: share.id,
      token: share.token,
      nodeId: share.nodeId,
      expiresAt: share.expiresAt,
      maxBytes: share.maxBytes,
      maxFitxers: share.maxFitxers,
      passwordHash: share.passwordHash,
      usos: share.usos,
      bytesRebuts: share.bytesRebuts,
      missatge: share.missatge,
      owner: { id: owner.id, email: owner.email, name: owner.name, role: owner.role },
    },
  };
}

/** true si la sol·licitud no té contrasenya o la galeta signada és vàlida. */
export function hasValidGrant(req: NextRequest, share: UploadShare): boolean {
  if (!share.passwordHash) return true;
  return verifyUploadGrant(
    req.cookies.get(UPLOAD_GRANT_COOKIE)?.value,
    share.id,
    passwordFingerprint(share.passwordHash),
    getFileRequestSecret()
  );
}

/** Carrega la sol·licitud i exigeix la contrasenya (galeta) si en té. */
export async function loadAuthorizedShare(req: NextRequest, token: string, step: string): Promise<Result<UploadShare>> {
  const res = await loadUploadShare(req, token, step);
  if (!res.ok) return res;
  if (!hasValidGrant(req, res.value)) {
    await audit({
      action: "DRIVE_SHARE_ACCESS_FAILED", resource: "DriveNode", resourceId: res.value.nodeId,
      details: { reason: "CONTRASENYA_REQUERIDA", anonymous: true, via: "file-request", step, shareId: res.value.id },
      outcome: "FAILURE", severity: "WARN", ...reqInfo(req),
    }).catch(() => null);
    return { ok: false, response: errorResponse("Cal la contrasenya", "PASSWORD_REQUIRED", 401) };
  }
  return res;
}

/** Identificador de "propietari" de les sessions d'aquest visitant (compartició + IP). */
export function sessionOwnerFor(req: NextRequest, share: UploadShare): string {
  const ip = getClientIp(req) ?? "unknown";
  return fileRequestSessionOwner(share.id, hashIp(ip, getFileRequestSecret()));
}

/** La sessió de pujada, només si pertany a aquesta sol·licitud i a aquesta IP. */
export async function getFileRequestSession(
  req: NextRequest,
  share: UploadShare,
  uploadId: string
): Promise<UploadSessionMeta | null> {
  const meta = await getSessionForUser(uploadId, sessionOwnerFor(req, share));
  if (!meta || meta.fileRequest?.shareId !== share.id) return null;
  return meta;
}

/**
 * Usuari "efectiu" per a lib/drive-upload-server: el propietari de la carpeta.
 * Així es revaliden els permisos (canEdit sobre la carpeta, sense paperera pel
 * camí), la quota es carrega al propietari i els nodes són seus.
 */
export function ownerAsSessionUser(share: UploadShare): SessionUser {
  return {
    id: share.owner.id,
    email: share.owner.email,
    name: share.owner.name ?? "",
    role: share.owner.role,
  } as SessionUser;
}

/**
 * Comprovació de límits en iniciar una pujada (cridada dins el bloqueig de
 * creació de sessions): llegeix l'ús ACTUAL de la BD i hi suma les pujades en curs.
 */
export async function fileRequestPrecheck(shareId: string, mida: number): Promise<Fail | null> {
  const [row, pending] = await Promise.all([
    prisma.driveShare.findUnique({
      where: { id: shareId },
      select: { maxBytes: true, maxFitxers: true, usos: true, bytesRebuts: true, expiresAt: true },
    }),
    activeSessionsWithPrefix(fileRequestSessionPrefix(shareId)),
  ]);
  if (!row || isExpired(row.expiresAt)) return { ok: false, error: "Enllaç no vàlid", status: 404, code: "NOT_FOUND" };
  const err = checkFileRequestLimits(
    { ...row, pendingFiles: pending.count, pendingBytes: pending.bytes },
    mida
  );
  return err ? { ok: false, error: err, status: 413, code: "FILE_REQUEST_LIMIT" } : null;
}

/**
 * Reserva atòmica (una sola sentència) d'un fitxer de `mida` bytes contra els
 * límits de la sol·licitud. false si se superaria maxFitxers o maxBytes o si la
 * compartició ja no existeix / ha caducat.
 */
export async function claimUsage(shareId: string, mida: bigint): Promise<boolean> {
  const n = await prisma.$executeRaw`
    UPDATE "DriveShare"
    SET "usos" = "usos" + 1, "bytesRebuts" = "bytesRebuts" + ${mida}
    WHERE id = ${shareId}
      AND ("expiresAt" IS NULL OR "expiresAt" > (NOW() AT TIME ZONE 'UTC'))
      AND ("maxFitxers" IS NULL OR "usos" < "maxFitxers")
      AND ("maxBytes" IS NULL OR "bytesRebuts" + ${mida} <= "maxBytes")
  `;
  return n === 1;
}

/** Desfà una reserva de claimUsage (la pujada no s'ha pogut completar). */
export async function releaseUsage(shareId: string, mida: bigint): Promise<void> {
  await prisma.$executeRaw`
    UPDATE "DriveShare"
    SET "usos" = GREATEST("usos" - 1, 0), "bytesRebuts" = GREATEST("bytesRebuts" - ${mida}, 0)
    WHERE id = ${shareId}
  `;
}

// Serialitza els `complete` d'una mateixa sessió dins el procés: així una
// sessió ja completada mai no torna a comptar als límits de la sol·licitud.
const completeChains = new Map<string, Promise<unknown>>();
export function withCompleteLock<T>(uploadId: string, fn: () => Promise<T>): Promise<T> {
  const prev = completeChains.get(uploadId) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  const tail = run.catch(() => null);
  completeChains.set(uploadId, tail);
  tail.then(() => { if (completeChains.get(uploadId) === tail) completeChains.delete(uploadId); });
  return run;
}

/**
 * Avorta una sessió de pujada d'una sol·licitud (DELETE /upload/<uploadId> i
 * POST /upload/<uploadId>/abort). Idempotent; allibera la quota reservada.
 */
export async function abortFileRequestUpload(req: NextRequest, token: string, uploadId: string): Promise<Response> {
  const blocked = guardRequest(req, token, "control");
  if (blocked) return blocked;
  const res = await loadAuthorizedShare(req, token, "abort");
  if (!res.ok) return res.response;
  const share = res.value;

  const meta = await getFileRequestSession(req, share, uploadId);
  if (!meta) return new Response(null, { status: 204 });
  if (meta.completed) return errorResponse("La pujada ja s'ha completat", "CONFLICT", 409);
  if (!(await acquireLock(meta.uploadId))) {
    return errorResponse("La pujada s'està completant", "UPLOAD_BUSY", 409);
  }
  // Rellegir sota el bloqueig (un `complete` concurrent pot haver acabat)
  const fresh = await readSessionMeta(meta.uploadId);
  if (!fresh || fresh.completed) {
    await releaseLock(meta.uploadId).catch(() => null);
    if (!fresh) return new Response(null, { status: 204 });
    return errorResponse("La pujada ja s'ha completat", "CONFLICT", 409);
  }
  await destroySession(fresh, true);
  await audit({
    action: "DRIVE_SHARE_ACCESS", resource: "DriveNode", resourceId: share.nodeId,
    details: {
      shareId: share.id, anonymous: true, via: "file-request", step: "abort",
      uploadId: fresh.uploadId, nom: fresh.nom, mida: fresh.mida,
    },
    outcome: "SUCCESS", severity: "INFO", ...reqInfo(req),
  }).catch(() => null);
  return new Response(null, { status: 204 });
}
