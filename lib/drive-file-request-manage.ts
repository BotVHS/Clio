/**
 * Creació / edició d'una sol·licitud de fitxers des de
 * POST /api/drive/nodes/[id]/share amb { tipus: "PUBLIC", permis: "NOMES_PUJADA", ... }.
 * NOMÉS servidor. El cridant ja ha comprovat que l'usuari és el propietari del
 * node o un admin (canManage).
 */

import crypto from "crypto";
import { hash } from "bcryptjs";
import type { NextRequest } from "next/server";
import type { Session } from "next-auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { FILE_REQUEST_PERMIS, parseFileRequestConfig, serializeShare } from "@/lib/drive-file-request";
import { fileRequestBlocked, getEffectiveClassificacio, policyBlockedResponse } from "@/lib/drive-classificacio-server";
import { resolveShareExpiry } from "@/lib/drive-classificacio";

const BCRYPT_ROUNDS = 12;

export async function upsertFileRequest(
  req: NextRequest,
  user: Session["user"],
  nodeId: string,
  body: unknown
): Promise<Response> {
  const parsed = parseFileRequestConfig(body);
  if (!parsed.ok) return errorResponse(parsed.error, "VALIDATION_ERROR", 400);
  const cfg = parsed.value;

  const node = await prisma.driveNode.findUnique({
    where: { id: nodeId },
    select: { tipus: true, eliminat: true, ownerId: true },
  });
  if (!node || node.eliminat) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (node.tipus !== "CARPETA") {
    return errorResponse("Les sol·licituds de fitxers només es poden crear sobre carpetes", "VALIDATION_ERROR", 400);
  }
  // Els fitxers rebuts es carreguen a la quota del propietari de la carpeta:
  // sense propietari (Espai Comú arrel) no hi hauria a qui carregar-los.
  if (!node.ownerId) {
    return errorResponse("Aquesta carpeta no té propietari: no s'hi poden sol·licitar fitxers", "VALIDATION_ERROR", 400);
  }

  // Etiqueta de confidencialitat: prohibida a SECRET; caducitat obligatòria a CONFIDENCIAL
  const classificacio = await getEffectiveClassificacio(nodeId);
  const blocked = await fileRequestBlocked(nodeId, req, user);
  if (blocked) return blocked;
  const expiry = resolveShareExpiry(classificacio, cfg.expiresAt);
  if (!expiry.ok) {
    return policyBlockedResponse({
      rule: "SHARE_EXPIRY", classificacio, nodeId, user, req, message: expiry.error, status: 400,
      details: { via: "file-request" },
    });
  }
  cfg.expiresAt = expiry.expiresAt;

  const existing = await prisma.driveShare.findFirst({
    where: { nodeId, tipus: "PUBLIC", permis: FILE_REQUEST_PERMIS },
    select: { id: true, token: true, passwordHash: true },
  });

  const passwordHash =
    cfg.password === undefined
      ? (existing?.passwordHash ?? null)
      : cfg.password === null
        ? null
        : await hash(cfg.password, BCRYPT_ROUNDS);

  const data = {
    expiresAt: cfg.expiresAt,
    maxBytes: cfg.maxBytes,
    maxFitxers: cfg.maxFitxers,
    missatge: cfg.missatge,
    passwordHash,
  };

  const share = existing
    ? await prisma.driveShare.update({
        where: { id: existing.id },
        data: { ...data, ...(existing.token ? {} : { token: crypto.randomBytes(32).toString("base64url") }) },
      })
    : await prisma.driveShare.create({
        data: {
          ...data,
          nodeId,
          tipus: "PUBLIC",
          permis: FILE_REQUEST_PERMIS,
          // 256 bits aleatoris (no el cuid per defecte)
          token: crypto.randomBytes(32).toString("base64url"),
        },
      });

  // Permet a anònims escriure a la carpeta → severitat crítica, com els enllaços públics
  await audit({
    userId: user.id, userEmail: user.email,
    action: "DRIVE_SHARE_CREATE", resource: "DriveNode", resourceId: nodeId,
    details: {
      tipus: "PUBLIC", permis: FILE_REQUEST_PERMIS, op: existing ? "UPDATE" : "CREATE", shareId: share.id,
      expiresAt: cfg.expiresAt?.toISOString() ?? null,
      maxBytes: cfg.maxBytes?.toString() ?? null, maxFitxers: cfg.maxFitxers,
      ambContrasenya: !!passwordHash, contrasenyaCanviada: cfg.password !== undefined,
    },
    outcome: "SUCCESS", severity: "CRITICAL",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  return Response.json(serializeShare(share), { status: existing ? 200 : 201 });
}
