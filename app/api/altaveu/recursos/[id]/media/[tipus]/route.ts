import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { FileNotFoundError, isNotModified, makeEtag, serveFile } from "@/lib/drive-preview";
import { requireRecurs, transcripcioVisible } from "@/lib/altaveu/acces";
import type { MediaTipus } from "@/lib/altaveu/api";

export const dynamic = "force-dynamic";

type Params = { params: { id: string; tipus: string } };

type Camp = "fontPath" | "proxyPath" | "proxyMobilPath" | "spritePath" | "onaPath" | "posterPath";

/** Camp, MIME (null = segons l'extensió) i memòria cau de cada fitxer. */
const TIPUS: Record<Exclude<MediaTipus, "transcripcio">, { camp: Camp; mime: string | null; cache?: string }> = {
  proxy: { camp: "proxyPath", mime: "video/mp4" },
  "proxy-360": { camp: "proxyMobilPath", mime: "video/mp4" },
  font: { camp: "fontPath", mime: null },
  imatge: { camp: "fontPath", mime: null, cache: "private, max-age=3600" },
  "proxy-imatge": { camp: "proxyPath", mime: "image/webp", cache: "private, max-age=3600" },
  sprite: { camp: "spritePath", mime: "image/jpeg", cache: "private, max-age=3600" },
  ona: { camp: "onaPath", mime: "application/json", cache: "private, max-age=3600" },
  poster: { camp: "posterPath", mime: "image/jpeg", cache: "private, max-age=3600" },
};

function mimeDe(p: string): string {
  const ext = p.split(".").pop()?.toLowerCase();
  return ({ mp4: "video/mp4", m4a: "audio/mp4", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" } as Record<string, string>)[ext ?? ""] ?? "application/octet-stream";
}

/**
 * GET|HEAD /api/altaveu/recursos/[id]/media/[tipus][?projecte=] — fitxers d'un
 * recurs: proxy | proxy-360 | font (MP4/M4A amb Range), imatge | proxy-imatge |
 * sprite | poster (imatges), ona (JSON { hz, pics }) i transcripció (JSON
 * SegmentContext[] en temps del recurs). L'accés és pel recurs o, amb
 * `?projecte=`, a través d'un projecte visible que el conté.
 */
export async function GET(req: NextRequest, { params }: Params): Promise<Response> {
  const tipus = params.tipus as MediaTipus;
  if (tipus !== "transcripcio" && !(tipus in TIPUS)) return errorResponse("No trobat", "NOT_FOUND", 404);
  const g = await requireRecurs(params.id, "VIEW", { projecteId: req.nextUrl.searchParams.get("projecte") });
  if (!g.ok) return g.response;

  if (tipus === "transcripcio") {
    // Seguretat (S12): la transcripció d'un ple municipal exigeix el permís municipal `plens`
    if (!transcripcioVisible(g.ctx, g.recurs)) return errorResponse("Sense transcripció", "NOT_FOUND", 404);
    const r = await prisma.videoRecurs.findUnique({ where: { id: params.id }, select: { transcripcio: true, updatedAt: true } });
    if (!r?.transcripcio) return errorResponse("Sense transcripció", "NOT_FOUND", 404);
    const etag = makeEtag([params.id, "transcripcio", r.updatedAt.getTime()]);
    const headers = { ETag: etag, "Cache-Control": "private, max-age=0, must-revalidate", "X-Content-Type-Options": "nosniff" };
    if (isNotModified(req, etag)) return new Response(null, { status: 304, headers });
    return NextResponse.json({ segments: r.transcripcio }, { headers });
  }

  const t = TIPUS[tipus];
  const r = await prisma.videoRecurs.findUnique({
    where: { id: params.id },
    select: { tipus: true, fitxerRevisio: true, fontPath: true, proxyPath: true, proxyMobilPath: true, spritePath: true, onaPath: true, posterPath: true },
  });
  const rel = r?.[t.camp];
  if (!r || !rel) return errorResponse("Aquest fitxer no està disponible", "NOT_FOUND", 404);
  // `imatge`/`proxy-imatge` només per a imatges i la resta (vídeo/àudio) no; el pòster
  // (miniatura) existeix per a tots dos (prepImatge també el genera)
  if (tipus !== "poster" && (tipus === "imatge" || tipus === "proxy-imatge") !== (r.tipus === "IMATGE")) return errorResponse("No trobat", "NOT_FOUND", 404);
  const abs = resolvePhysicalPath(rel);
  // Rendiment: les URL amb la revisió del fitxer (?v=) apunten a un contingut que no canvia mai
  const immutable = req.nextUrl.searchParams.get("v") === String(r.fitxerRevisio);
  const cache = immutable ? "private, max-age=31536000, immutable" : t.cache;
  try {
    if (tipus === "ona") {
      // JSON petit: es llegeix sencer (serveFile el serviria com a text/plain)
      const st = await fs.stat(abs).catch(() => null);
      if (!st) throw new FileNotFoundError("Fitxer no disponible");
      const etag = makeEtag([st.size, st.mtimeMs, params.id, r.fitxerRevisio]);
      const headers = { ETag: etag, "Cache-Control": cache!, "X-Content-Type-Options": "nosniff" };
      if (isNotModified(req, etag, st.mtime)) return new Response(null, { status: 304, headers });
      return new NextResponse(await fs.readFile(abs), { headers: { ...headers, "Content-Type": "application/json; charset=utf-8" } });
    }
    const nom = rel.split("/").pop() ?? "media";
    return await serveFile(req, {
      absPath: abs,
      filename: nom,
      mime: t.mime ?? mimeDe(rel),
      disposition: "inline",
      etagSeed: `${params.id}-${tipus}-${r.fitxerRevisio}`,
      ...(cache ? { cacheControl: cache } : {}),
    });
  } catch (err) {
    if (err instanceof FileNotFoundError) return errorResponse("El fitxer ja no és al servidor", "NOT_FOUND", 404);
    throw err;
  }
}

/** HEAD: mateixes capçaleres (mida, Accept-Ranges) sense cos; serveFile ho gestiona. */
export async function HEAD(req: NextRequest, ctx: Params): Promise<Response> {
  return GET(req, ctx);
}
