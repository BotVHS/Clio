// POST /api/admin/drive/traca — eina de traça de filtracions (NOMÉS ADMIN)
//
// multipart/form-data:
//   fitxer   (opcional) PDF o imatge filtrada → se n'extreu l'identificador de traça
//            (metadades, text ocult, text visible "#XXXXXXXXXX")
//   traceId  (opcional) identificador escrit a mà (p. ex. llegit d'una foto/captura)
//   ip       (opcional) IP sospitosa: es compara amb l'HMAC desat (mai es desa la IP en clar)
// Retorna els lliuraments (DriveEntrega) trobats: qui, quan, per on i quin fitxer.
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { checkRateLimit } from "@/lib/rate-limit";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { extractTraceCandidates } from "@/lib/drive-watermark";
import { hashIp, normalizeTraceId, watermarkMaxBytes, type TraceCandidate } from "@/lib/drive-watermark-core";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  if (session.user.role !== "ADMIN") return errorResponse("Només administradors", "FORBIDDEN", 403);

  const rl = checkRateLimit(`drive-traca:${session.user.id}`, 20, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa consultes. Torna-ho a provar d'aquí a uns minuts.", "RATE_LIMITED", 429);

  const len = Number(req.headers.get("content-length") || 0);
  if (len > watermarkMaxBytes() + 1024 * 1024) return errorResponse("Fitxer massa gran", "PAYLOAD_TOO_LARGE", 413);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return errorResponse("Cal multipart/form-data", "BAD_REQUEST", 400);
  }

  const file = form.get("fitxer");
  const manual = normalizeTraceId(form.get("traceId"));
  const ipRaw = form.get("ip");
  const ip = typeof ipRaw === "string" && ipRaw.trim() ? ipRaw.trim().slice(0, 64) : null;

  let candidates: TraceCandidate[] = [];
  let kind: string | null = null;
  let fileName: string | null = null;
  if (file && typeof file !== "string") {
    if (file.size > watermarkMaxBytes()) return errorResponse("Fitxer massa gran", "PAYLOAD_TOO_LARGE", 413);
    fileName = file.name?.slice(0, 200) ?? null;
    const buf = Buffer.from(await file.arrayBuffer());
    const res = await extractTraceCandidates(buf);
    kind = res.kind;
    candidates = res.candidates;
  }
  if (manual && !candidates.some((c) => c.traceId === manual)) candidates.unshift({ traceId: manual, source: "manual" });
  if (!file && !manual) return errorResponse("Cal un fitxer o un identificador de traça", "VALIDATION_ERROR", 400);

  const ids = candidates.slice(0, 20).map((c) => c.traceId);
  const entregues = ids.length
    ? await prisma.driveEntrega.findMany({ where: { traceId: { in: ids } } })
    : [];

  const userIds = Array.from(new Set(entregues.map((e) => e.userId).filter((x): x is string => !!x)));
  const nodeIds = Array.from(new Set(entregues.map((e) => e.nodeId)));
  const shareIds = Array.from(new Set(entregues.map((e) => e.shareId).filter((x): x is string => !!x)));
  const [users, nodes, shares] = await Promise.all([
    userIds.length ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, email: true } }) : [],
    nodeIds.length ? prisma.driveNode.findMany({ where: { id: { in: nodeIds } }, select: { id: true, nom: true, eliminat: true } }) : [],
    shareIds.length
      ? prisma.driveShare.findMany({ where: { id: { in: shareIds } }, select: { id: true, tipus: true, createdAt: true, expiresAt: true } })
      : [],
  ]);
  const userMap = new Map(users.map((u) => [u.id, u]));
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const shareMap = new Map(shares.map((s) => [s.id, s]));
  const ipHash = ip ? hashIp(ip) : null;

  const resultats = candidates.slice(0, 20).map((c) => {
    const e = entregues.find((x) => x.traceId === c.traceId);
    if (!e) return { traceId: c.traceId, origen: c.source, entrega: null };
    const node = nodeMap.get(e.nodeId);
    const share = e.shareId ? shareMap.get(e.shareId) : null;
    return {
      traceId: c.traceId,
      origen: c.source,
      entrega: {
        id: e.id,
        createdAt: e.createdAt.toISOString(),
        via: e.via,
        destinatari: e.destinatari,
        usuari: e.userId ? userMap.get(e.userId) ?? { id: e.userId, name: null, email: null } : null,
        node: { id: e.nodeId, nom: node?.nom ?? e.nomFitxer, existeix: !!node && !node.eliminat },
        versionId: e.versionId,
        share: e.shareId
          ? share
            ? { id: share.id, tipus: share.tipus, createdAt: share.createdAt.toISOString(), expiresAt: share.expiresAt?.toISOString() ?? null }
            : { id: e.shareId, tipus: null, createdAt: null, expiresAt: null }
          : null,
        userAgent: e.userAgent,
        ipHash: e.ipHash,
        ipCoincideix: ipHash && e.ipHash ? ipHash === e.ipHash : null,
      },
    };
  });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_TRACE_LOOKUP",
    resource: "DriveEntrega",
    details: { fitxer: fileName, kind, candidats: ids, trobats: entregues.map((e) => e.traceId) },
    outcome: "SUCCESS",
    severity: "WARN",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ kind, resultats });
}
