import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { FORMATS, esFormat } from "@/lib/altaveu/base";
import { requireProjecte } from "@/lib/altaveu/acces";
import { parseEdicio, recursosDe, vistaSequencia } from "@/lib/altaveu/edicio";
import { exportaEdl, exportaFcpxml, type RecursIntercanvi } from "@/lib/altaveu/intercanvi";

export const dynamic = "force-dynamic";

type Params = { params: { id: string } };

function slug(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "clip";
}

/**
 * GET /api/altaveu/projectes/[id]/intercanvi?format=edl|fcpxml[&sequencia=][&mida=16:9] (F12)
 * — l'edició desada en EDL CMX3600 o FCPXML 1.10 per obrir-la en un altre editor.
 * Els mitjans s'hi referencien pel nom de fitxer suggerit (cal descarregar-los a part).
 */
export async function GET(req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "VIEW");
  if (!r.ok) return r.response;
  const format = req.nextUrl.searchParams.get("format");
  if (format !== "edl" && format !== "fcpxml") return errorResponse("Format no vàlid (edl o fcpxml)", "VALIDATION_ERROR", 400);
  const p = await prisma.videoProjecte.findUnique({ where: { id: params.id }, select: { titol: true, edicio: true } });
  if (!p) return errorResponse("Projecte no trobat", "NOT_FOUND", 404);
  let edicio = parseEdicio(p.edicio);
  const seq = req.nextUrl.searchParams.get("sequencia");
  if (seq) edicio = vistaSequencia(edicio, seq);
  const mida = req.nextUrl.searchParams.get("mida");
  const fmt = mida && esFormat(mida) ? mida : edicio.formatPrincipal;
  const rows = await prisma.videoRecurs.findMany({ where: { id: { in: recursosDe(edicio) } }, select: { id: true, nom: true, tipus: true, durada: true, amplada: true, alcada: true, teAudio: true } });
  const recursos = new Map<string, RecursIntercanvi>(
    rows.map((x) => [x.id, { id: x.id, nom: x.nom, tipus: x.tipus as RecursIntercanvi["tipus"], durada: x.durada, amplada: x.amplada, alcada: x.alcada, teAudio: x.teAudio, fitxer: `${slug(x.nom)}-${x.id.slice(-6)}.${x.tipus === "AUDIO" ? "m4a" : x.tipus === "IMATGE" ? "png" : "mp4"}` }]),
  );
  const titol = p.titol || "Projecte Altaveu";
  const entrada = { edicio, recursos, titol, amplada: FORMATS[fmt].w, alcada: FORMATS[fmt].h };
  const cos = format === "edl" ? exportaEdl(entrada) : exportaFcpxml(entrada);
  const nom = `${slug(titol)}.${format === "edl" ? "edl" : "fcpxml"}`;
  return new NextResponse(cos, {
    status: 200,
    headers: { "Content-Type": format === "edl" ? "text/plain; charset=utf-8" : "application/xml; charset=utf-8", "Content-Disposition": `attachment; filename="${nom}"`, "Cache-Control": "private, no-store" },
  });
}
