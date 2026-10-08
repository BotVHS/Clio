import { createReadStream } from "fs";
import { NextRequest } from "next/server";
import { ambActor } from "@/lib/programa/api";
import { ProgramaError, obtenirElement, registrarDescarregaFitxer } from "@/lib/programa/servei";
import { prisma } from "@/lib/prisma";
import { fileExists, resolvePhysicalPath } from "@/lib/drive-storage";

type Params = { params: { slug: string; elementId: string } };

/** Descarrega l'adjunt d'un element (acta, document de treball). */
export async function GET(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    // Control d'accés (NOT_FOUND si l'actor no veu el programa)
    const el = await obtenirElement(actor, params.elementId);
    if (!el.fitxer) throw new ProgramaError("Aquest element no té cap fitxer adjunt", "NOT_FOUND");
    const row = await prisma.programaElement.findUnique({ where: { id: params.elementId }, select: { rutaFisica: true } });
    if (!row?.rutaFisica || !(await fileExists(row.rutaFisica))) throw new ProgramaError("Fitxer físic no disponible", "NOT_FOUND");

    await registrarDescarregaFitxer(actor, params.elementId);
    const stream = createReadStream(resolvePhysicalPath(row.rutaFisica));
    const headers: Record<string, string> = {
      "Content-Type": el.fitxer.mime || "application/octet-stream",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(el.fitxer.nom)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    };
    if (el.fitxer.mida) headers["Content-Length"] = String(el.fitxer.mida);
    return new Response(stream as unknown as ReadableStream, { headers });
  });
}
