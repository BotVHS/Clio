import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { llegirFitxerJunta } from "@/lib/municipi-juntes-server";

export const runtime = "nodejs";

const MIME: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain; charset=utf-8",
};

/** Fitxer original de l'acta (?inline=1 per obrir el PDF al navegador). */
export async function GET(req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "juntes", "VIEW");
  if (!perm.ok) return perm.response;
  const j = await prisma.municipiJunta.findFirst({ where: { id: params.id, espaiId: perm.access.espai.id }, select: { path: true, fitxerNom: true } });
  if (!j?.path) return errorResponse("No trobat", "NOT_FOUND", 404);
  let buffer: Buffer;
  try {
    buffer = await llegirFitxerJunta(j.path);
  } catch {
    return errorResponse("El fitxer ja no és disponible", "NOT_FOUND", 404);
  }
  const ext = j.path.split(".").pop()?.toLowerCase() ?? "pdf";
  const mime = MIME[ext] ?? "application/octet-stream";
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_JUNTA_FITXER_DOWNLOAD", resource: "MunicipiJunta", resourceId: params.id,
    details: { mida: buffer.length, extensio: ext },
  });
  const nom = j.fitxerNom || `acta.${ext}`;
  const ascii = nom.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "_") || "acta";
  const inline = req.nextUrl.searchParams.get("inline") === "1" && mime === "application/pdf";
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": mime,
      "Content-Length": String(buffer.length),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nom)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
