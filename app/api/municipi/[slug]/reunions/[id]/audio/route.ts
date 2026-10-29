/**
 * Àudio d'una reunió (usuari autenticat):
 *   GET/HEAD   → àudio de treball (mp3) amb Range; `?fitxer=<id>` un original;
 *                `?descarregar=1` com a descàrrega (auditada)
 *   PATCH      → { conservarAudio } (exclou l'àudio de la retenció)
 *   DELETE     → esborra tots els fitxers d'àudio (la transcripció es conserva)
 */
import path from "path";
import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { auditMunicipi } from "@/lib/municipi-audit";
import { NO_STORE, requireReunioApi } from "@/lib/municipi-reunions-access";
import { servirFitxerAmbRange } from "@/lib/http-range";
import { esborrarAudiosGravacio } from "@/lib/municipi-reunions-pipeline";
import { errorNoStore, jsonNoStore, respostaError } from "@/lib/municipi-reunions-audio-api";

export const dynamic = "force-dynamic";

type Params = { params: { slug: string; id: string } };

const MIME: Record<string, string> = {
  ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".mp4a": "audio/mp4", ".aac": "audio/aac", ".wav": "audio/wav", ".ogg": "audio/ogg", ".oga": "audio/ogg",
  ".opus": "audio/ogg", ".webm": "audio/webm", ".flac": "audio/flac", ".wma": "audio/x-ms-wma", ".amr": "audio/amr", ".3gp": "audio/3gpp",
  ".mp4": "video/mp4", ".mov": "video/quicktime", ".mkv": "video/x-matroska",
};

/** Deduplicació de l'auditoria de reproducció: userId:reunioId → últim registre (ms). */
const reproduccions = new Map<string, number>();
const DEDUP_MS = 30 * 60_000;

function calAuditarPlay(clau: string): boolean {
  const ara = Date.now();
  const ultim = reproduccions.get(clau);
  if (ultim && ara - ultim < DEDUP_MS) return false;
  reproduccions.set(clau, ara);
  if (reproduccions.size > 5000) {
    for (const [k, t] of reproduccions) if (ara - t > DEDUP_MS) reproduccions.delete(k);
  }
  return true;
}

async function servir(req: NextRequest, params: Params["params"], head: boolean): Promise<Response> {
  const r = await requireReunioApi(params.slug, params.id, "VIEW");
  if (!r.ok) return r.response;
  const g = await prisma.municipiReunioGravacio.findUnique({
    where: { reunioId: params.id },
    select: { audioPath: true, fitxers: { orderBy: { ordre: "asc" }, select: { id: true, nom: true, path: true, mimeType: true } } },
  });
  if (!g) return errorNoStore("Aquesta reunió no té àudio", "NOT_FOUND", 404);

  const fitxerId = req.nextUrl.searchParams.get("fitxer");
  let rel: string | null = null;
  let tipus = "audio/mpeg";
  let ext = ".mp3";
  if (fitxerId) {
    const f = g.fitxers.find((x) => x.id === fitxerId);
    rel = f?.path ?? null;
    ext = f ? path.extname(f.nom).toLowerCase() : ext;
    tipus = MIME[ext] ?? f?.mimeType ?? "application/octet-stream";
  } else if (g.audioPath) {
    rel = g.audioPath;
  } else if (g.fitxers.length === 1 && g.fitxers[0].path) {
    // Encara no s'ha convertit: s'escolta l'original (mateixa línia de temps)
    const f = g.fitxers[0];
    rel = f.path;
    ext = path.extname(f.nom).toLowerCase();
    tipus = MIME[ext] ?? f.mimeType ?? "application/octet-stream";
  }
  if (!rel) return errorNoStore("L'àudio no està disponible", "NOT_FOUND", 404);

  const descarregar = req.nextUrl.searchParams.get("descarregar") === "1";
  const range = req.headers.get("range");
  if (!head && (!range || /^bytes=0-$/.test(range.trim()))) {
    if (descarregar) {
      await auditMunicipi(r, req, { action: "MUNICIPI_REUNIO_AUDIO_DOWNLOAD", resource: "MunicipiReunio", resourceId: params.id, details: { reunioId: params.id, origen: "APP", original: !!fitxerId } });
    } else if (calAuditarPlay(`${r.session.user.id}:${params.id}`)) {
      await auditMunicipi(r, req, { action: "MUNICIPI_REUNIO_AUDIO_PLAY", resource: "MunicipiReunio", resourceId: params.id, details: { reunioId: params.id, origen: "APP" } });
    }
  }
  let abs: string;
  try {
    abs = resolvePhysicalPath(rel);
  } catch {
    return errorNoStore("L'àudio no està disponible", "NOT_FOUND", 404);
  }
  return servirFitxerAmbRange(
    req,
    abs,
    {
      "Content-Type": tipus,
      "Content-Disposition": `${descarregar ? "attachment" : "inline"}; filename="reunio${ext}"`,
      ...NO_STORE,
      "X-Content-Type-Options": "nosniff",
    },
    { head }
  );
}

export function GET(req: NextRequest, { params }: Params) {
  return servir(req, params, false);
}

export function HEAD(req: NextRequest, { params }: Params) {
  return servir(req, params, true);
}

const patchSchema = z.object({ conservarAudio: z.boolean() });

export async function PATCH(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorNoStore("Dades no vàlides", "VALIDATION_ERROR", 400);
  const u = await prisma.municipiReunioGravacio.updateMany({ where: { reunioId: params.id }, data: { conservarAudio: parsed.data.conservarAudio } });
  if (!u.count) return errorNoStore("Aquesta reunió no té àudio", "NOT_FOUND", 404);
  await auditMunicipi(r, req, {
    action: "MUNICIPI_REUNIO_UPDATE", resource: "MunicipiReunio", resourceId: params.id,
    details: { reunioId: params.id, origen: "APP", camps: ["conservarAudio"], conservarAudio: parsed.data.conservarAudio },
  });
  return jsonNoStore({ ok: true, conservarAudio: parsed.data.conservarAudio });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  try {
    const { fitxers } = await esborrarAudiosGravacio(params.id);
    await auditMunicipi(r, req, { action: "MUNICIPI_REUNIO_AUDIO_DELETE", resource: "MunicipiReunio", resourceId: params.id, details: { reunioId: params.id, origen: "APP", fitxers }, severity: "WARN" });
    return jsonNoStore({ ok: true, fitxers });
  } catch (e) {
    return respostaError(e, "Error esborrant l'àudio");
  }
}
