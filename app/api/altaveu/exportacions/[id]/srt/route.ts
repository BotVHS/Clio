import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import { errorResponse } from "@/lib/api-utils";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { contentDisposition } from "@/lib/drive-preview";
import { esFormat, nomFitxerExport } from "@/lib/altaveu/base";
import { srtAVtt } from "@/lib/altaveu/render/ass";
import { requireExport } from "@/lib/altaveu/render/exportacions";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

/** GET|HEAD /api/altaveu/exportacions/[id]/srt[?format=vtt][&descarrega=1] — subtítols tancats. */
export async function GET(req: NextRequest, { params }: Params): Promise<Response> {
  const r = await requireExport(params.id, "VIEW");
  if (!r.ok) return r.response;
  if (!r.exp.srtPath) return errorResponse("Aquesta exportació no té subtítols", "NOT_FOUND", 404);
  let srt: string;
  try {
    srt = await fs.readFile(resolvePhysicalPath(r.exp.srtPath), "utf8");
  } catch {
    return errorResponse("El fitxer de subtítols ja no és al servidor", "NOT_FOUND", 404);
  }
  const vtt = req.nextUrl.searchParams.get("format") === "vtt";
  const base = nomFitxerExport({ data: r.projecte.ple?.dataPle?.toISOString() ?? r.exp.createdAt.toISOString(), titol: r.projecte.titol, format: esFormat(r.exp.format) ? r.exp.format : "9:16" }).replace(/\.mp4$/, "");
  const cos = vtt ? srtAVtt(srt) : srt;
  return new NextResponse(req.method === "HEAD" ? null : cos, {
    headers: {
      "Content-Type": vtt ? "text/vtt; charset=utf-8" : "application/x-subrip; charset=utf-8",
      "Content-Disposition": contentDisposition(req.nextUrl.searchParams.get("descarrega") === "1" ? "attachment" : "inline", `${base}.${vtt ? "vtt" : "srt"}`),
      "Cache-Control": "private, max-age=0, must-revalidate",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function HEAD(req: NextRequest, ctx: Params): Promise<Response> {
  return GET(req, ctx);
}
