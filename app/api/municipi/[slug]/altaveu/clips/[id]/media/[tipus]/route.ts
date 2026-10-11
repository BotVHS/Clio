import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { FileNotFoundError, isNotModified, makeEtag, serveFile } from "@/lib/drive-preview";
import { ID_RE } from "@/lib/altaveu-db";

type Params = { params: { slug: string; id: string; tipus: string } };

export const dynamic = "force-dynamic";

const TIPUS = {
  proxy: { camp: "proxyPath", mime: "video/mp4", nom: "proxy.mp4", cache: undefined },
  font: { camp: "fontPath", mime: "video/mp4", nom: "font.mp4", cache: undefined },
  sprite: { camp: "spritePath", mime: "image/jpeg", nom: "sprite.jpg", cache: "private, max-age=86400" },
  poster: { camp: "posterPath", mime: "image/jpeg", nom: "poster.jpg", cache: "private, max-age=86400" },
  ona: { camp: "onaPath", mime: "application/json", nom: "ona.json", cache: "private, max-age=86400" },
} as const;

/**
 * GET|HEAD /api/municipi/[slug]/altaveu/clips/[id]/media/[tipus] — fitxers de
 * la font d'un clip per a l'editor: proxy|font (MP4 amb Range), sprite|poster
 * (JPEG) i ona (JSON { hz, pics }).
 */
export async function GET(req: NextRequest, { params }: Params): Promise<Response> {
  const perm = await requireMunicipiApi(params.slug, "altaveu", "VIEW");
  if (!perm.ok) return perm.response;
  const t = TIPUS[params.tipus as keyof typeof TIPUS];
  if (!t || !ID_RE.test(params.id)) return errorResponse("No trobat", "NOT_FOUND", 404);

  const clip = await prisma.municipiClip.findFirst({
    where: { id: params.id, espaiId: perm.access.espai.id },
    select: { proxyPath: true, fontPath: true, spritePath: true, posterPath: true, onaPath: true },
  });
  const rel = clip?.[t.camp];
  if (!rel) return errorResponse("Aquest fitxer no està disponible", "NOT_FOUND", 404);
  const abs = resolvePhysicalPath(rel);

  try {
    if (params.tipus === "ona") {
      // JSON petit: es llegeix sencer (serveFile el serviria com a text/plain)
      const st = await fs.stat(abs).catch(() => null);
      if (!st) throw new FileNotFoundError("Fitxer no disponible");
      const etag = makeEtag([st.size, st.mtimeMs, params.id]);
      const headers = { ETag: etag, "Cache-Control": t.cache!, "X-Content-Type-Options": "nosniff" };
      if (isNotModified(req, etag, st.mtime)) return new Response(null, { status: 304, headers });
      return new NextResponse(await fs.readFile(abs), { headers: { ...headers, "Content-Type": "application/json; charset=utf-8" } });
    }
    return await serveFile(req, {
      absPath: abs,
      filename: t.nom,
      mime: t.mime,
      disposition: "inline",
      etagSeed: `${params.id}-${params.tipus}`,
      ...(t.cache ? { cacheControl: t.cache } : {}),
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
