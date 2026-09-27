// GET  /api/share/[id]/mitja — { requerit, mitja } (kit de premsa: cal indicar el mitjà?)
// POST /api/share/[id]/mitja — { mitja } → galeta HttpOnly signada (2 h) limitada a /api/share/<token>
// El mitjà queda registrat a les estadístiques de descàrrega (DriveShareDescarrega.mitja).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/audit-logger";
import { shareRateKey } from "@/lib/drive-share-access";
import { isExpired } from "@/lib/drive-share-management";
import { normalizeMitja } from "@/lib/drive-comunicat-core";
import { MITJA_COOKIE, MITJA_TTL_MS, readMitja, shareGate, signMitja } from "@/lib/drive-embargo";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function loadShare(token: string) {
  const share = await prisma.driveShare.findUnique({
    where: { token },
    select: {
      id: true, token: true, tipus: true, permis: true, expiresAt: true, actiuDes: true,
      kitPremsa: true, demanaMitja: true, node: { select: { eliminat: true } },
    },
  });
  if (!share || share.tipus !== "PUBLIC" || share.permis === "NOMES_PUJADA" || share.node.eliminat) return null;
  if (isExpired(share.expiresAt)) return null;
  return share;
}

export async function GET(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const ip = getClientIp(req) ?? "unknown";
  if (!checkRateLimit(shareRateKey("share-mitja", ip, id), 60, 60_000).allowed) {
    return errorResponse("Massa peticions. Torna a intentar-ho més tard.", "RATE_LIMITED", 429);
  }
  const share = await loadShare(id);
  if (!share) return errorResponse("Link no vàlid", "NOT_FOUND", 404);
  const blocked = shareGate(req, share, "BROWSE");
  if (blocked) return blocked;
  return Response.json(
    { requerit: share.kitPremsa && share.demanaMitja, mitja: readMitja(req, share.id) },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const ip = getClientIp(req) ?? "unknown";
  if (!checkRateLimit(shareRateKey("share-mitja-set", ip, id), 10, 60_000).allowed) {
    return errorResponse("Massa peticions. Torna a intentar-ho més tard.", "RATE_LIMITED", 429);
  }
  const share = await loadShare(id);
  if (!share || !share.kitPremsa) return errorResponse("Link no vàlid", "NOT_FOUND", 404);
  const blocked = shareGate(req, share, "BROWSE");
  if (blocked) return blocked;

  const body = (await req.json().catch(() => null)) as { mitja?: unknown } | null;
  const mitja = normalizeMitja(body?.mitja);
  if (!mitja) return errorResponse("Indica el nom del mitjà", "VALIDATION_ERROR", 400);

  const exp = Date.now() + MITJA_TTL_MS;
  const out = NextResponse.json({ mitja, expiresAt: new Date(exp).toISOString() });
  out.cookies.set(MITJA_COOKIE, signMitja(share.id, mitja, exp), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: `/api/share/${encodeURIComponent(share.token!)}`,
    maxAge: Math.floor(MITJA_TTL_MS / 1000),
  });
  out.headers.set("Cache-Control", "no-store");
  return out;
}
