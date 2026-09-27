/**
 * Embargament i kit de premsa dels enllaços públics del Drive. NOMÉS servidor.
 *
 *  - shareGate(): comprovació única que criden totes les rutes públiques
 *    (/api/share/[id]/*) després de validar el token i la caducitat:
 *      · enllaç embargat (actiuDes futur) → 403 { code: "EMBARGAT", actiuDes }
 *      · kit de premsa amb "demana mitjà" i descàrrega sense mitjà → 403 { code: "MITJA_REQUERIT" }
 *  - Galeta signada (HMAC, 2 h) amb el mitjà declarat per qui descarrega.
 *  - registerEmbargoCron(): cada minut passa a PUBLICAT els comunicats amb
 *    l'embargament vençut i avisa el propietari i qui pot veure el node.
 */

import crypto from "crypto";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { isEmbargoed, normalizeMitja } from "@/lib/drive-comunicat-core";

// ─── Gate ─────────────────────────────────────────────────────────────────────

export interface GateShare {
  id: string;
  actiuDes?: Date | null;
  kitPremsa?: boolean;
  demanaMitja?: boolean;
}

export type GateVia = "DOWNLOAD" | "ZIP" | "PREVIEW" | "BROWSE" | "UPLOAD";

/** Resposta 403 d'enllaç embargat (JSON, amb la data perquè el client en mostri el compte enrere). */
export function embargoResponse(actiuDes: Date): Response {
  return Response.json(
    {
      error: `Aquest enllaç està embargat fins a ${formatEmbargo(actiuDes)}`,
      code: "EMBARGAT",
      actiuDes: actiuDes.toISOString(),
    },
    { status: 403, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } }
  );
}

export function formatEmbargo(d: Date): string {
  return d.toLocaleString("ca-ES", { timeZone: "Europe/Madrid", dateStyle: "long", timeStyle: "short" });
}

/**
 * Comprovació d'accés comuna de les rutes públiques. null = pot continuar.
 * Cal cridar-la després de validar el token i la caducitat.
 */
export function shareGate(req: NextRequest | Request, share: GateShare, via: GateVia, now: number = Date.now()): Response | null {
  if (share.actiuDes && isEmbargoed(share.actiuDes, now)) return embargoResponse(share.actiuDes);
  if ((via === "DOWNLOAD" || via === "ZIP") && share.kitPremsa && share.demanaMitja) {
    if (!readMitja(req, share.id, now)) {
      return Response.json(
        { error: "Cal indicar el mitjà abans de descarregar", code: "MITJA_REQUERIT" },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }
  }
  return null;
}

// ─── Galeta del mitjà ─────────────────────────────────────────────────────────

export const MITJA_COOKIE = "clio_share_mitja";
export const MITJA_TTL_MS = 2 * 60 * 60 * 1000;

function secret(): string {
  const s = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET;
  if (!s) throw new Error("NEXTAUTH_SECRET no configurat");
  return s;
}

function mac(data: string, key: string = secret()): Buffer {
  // Clau derivada per a aquest ús: una signatura d'aquí no val en cap altre context
  const k = crypto.createHmac("sha256", key).update("clio:drive-share-mitja").digest();
  return crypto.createHmac("sha256", k).update(data).digest();
}

/** Valor de la galeta: v1.<exp>.<mitja b64url>.<mac> */
export function signMitja(shareId: string, mitja: string, exp: number, key?: string): string {
  const m = Buffer.from(mitja, "utf8").toString("base64url");
  return `v1.${exp}.${m}.${mac(`mitja|${shareId}|${m}|${exp}`, key).toString("base64url")}`;
}

export function verifyMitja(token: string | null | undefined, shareId: string, now: number = Date.now(), key?: string): string | null {
  if (!token || token.length > 400) return null;
  const p = token.split(".");
  if (p.length !== 4 || p[0] !== "v1" || !/^\d{1,15}$/.test(p[1])) return null;
  const exp = Number(p[1]);
  if (!Number.isSafeInteger(exp) || exp <= now) return null;
  let expected: Buffer;
  try {
    expected = mac(`mitja|${shareId}|${p[2]}|${exp}`, key);
  } catch {
    return null;
  }
  const given = Buffer.from(p[3], "base64url");
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  return normalizeMitja(Buffer.from(p[2], "base64url").toString("utf8"));
}

function cookieValue(req: NextRequest | Request, name: string): string | null {
  const r = req as NextRequest;
  if (r.cookies && typeof r.cookies.get === "function") return r.cookies.get(name)?.value ?? null;
  const raw = req.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

/** Mitjà declarat (galeta signada vigent) o null. */
export function readMitja(req: NextRequest | Request, shareId: string, now: number = Date.now()): string | null {
  return verifyMitja(cookieValue(req, MITJA_COOKIE), shareId, now);
}

// ─── Cron: publicació automàtica ──────────────────────────────────────────────

/**
 * Publica els comunicats amb l'embargament vençut. Cada comunicat es reclama
 * amb un updateMany condicional (estat = EMBARGAT): si dos processos corren a
 * la vegada, només un el publica i notifica.
 */
export async function publishDueEmbargoes(now: Date = new Date()): Promise<number> {
  const due = await prisma.driveComunicat.findMany({
    where: { estat: "EMBARGAT", embargoFins: { lte: now } },
    select: { nodeId: true, embargoFins: true },
    orderBy: { embargoFins: "asc" },
    take: 100,
  });
  let published = 0;
  for (const c of due) {
    const claimed = await prisma.driveComunicat.updateMany({
      where: { nodeId: c.nodeId, estat: "EMBARGAT", embargoFins: { lte: now } },
      data: { estat: "PUBLICAT", publicatAt: c.embargoFins ?? now },
    });
    if (!claimed.count) continue;
    published++;
    // L'enllaç ja s'obre sol en arribar actiuDes; es neteja per coherència
    await prisma.driveShare
      .updateMany({ where: { nodeId: c.nodeId, tipus: "PUBLIC", actiuDes: { lte: now } }, data: { actiuDes: null } })
      .catch(() => null);
    const { notifyComunicat } = await import("@/lib/drive-comunicat");
    await notifyComunicat(c.nodeId, "PUBLICAT", null).catch(() => null);
    const { audit } = await import("@/lib/audit-logger");
    await audit({
      action: "DRIVE_NODE_UPDATE", resource: "DriveNode", resourceId: c.nodeId,
      details: { op: "COMUNICAT_ESTAT", de: "EMBARGAT", a: "PUBLICAT", automatic: true },
      outcome: "SUCCESS", severity: "WARN",
    }).catch(() => null);
  }
  return published;
}

type CronLike = { schedule: (expr: string, fn: () => void | Promise<void>) => unknown };

export function registerEmbargoCron(cron: CronLike): void {
  let running = false;
  cron.schedule("* * * * *", async () => {
    if (running) return;
    running = true;
    try {
      const n = await publishDueEmbargoes();
      if (n) logger.info({ n }, "[cron] Comunicats embargats publicats");
    } catch (err) {
      logger.error({ err: String(err) }, "[cron] Error publicant comunicats embargats");
    } finally {
      running = false;
    }
  });
  console.log("[scheduler] Drive embargo publisher scheduled every minute");
}
