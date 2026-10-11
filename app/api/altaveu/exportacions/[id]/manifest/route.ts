import fs from "fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { auditAltaveuParams } from "@/lib/altaveu/db";
import { requireExport } from "@/lib/altaveu/render/exportacions";
import { esManifest } from "@/lib/altaveu/render/procedencia";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

/**
 * GET /api/altaveu/exportacions/[id]/manifest[?descarrega=1] — manifest de
 * procedència (G6) escrit al costat de l'MP4. Si el fitxer ja no hi és, es
 * retorna la còpia desada a `VideoExport.procedencia`.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const r = await requireExport(params.id, "VIEW");
  if (!r.ok) return r.response;
  const e = r.exp as typeof r.exp & { manifestPath?: string | null; procedencia?: unknown };
  let manifest: unknown = null;
  if (e.manifestPath) {
    try {
      manifest = JSON.parse(await fs.readFile(resolvePhysicalPath(e.manifestPath), "utf8"));
    } catch {
      manifest = null;
    }
  }
  if (!esManifest(manifest)) manifest = esManifest(e.procedencia) ? e.procedencia : null;
  if (!manifest) return errorResponse("Aquesta exportació no té manifest de procedència", "NOT_FOUND", 404);
  const descarrega = req.nextUrl.searchParams.get("descarrega") === "1";
  if (descarrega) {
    await audit(
      auditAltaveuParams(r.session, req, {
        action: "ALTAVEU_MANIFEST_DOWNLOAD",
        resource: "VideoExport",
        resourceId: e.id,
        espaiId: r.projecte.espaiMunicipalId,
        details: { projecteId: e.projecteId },
      }),
    );
  }
  return new NextResponse(`${JSON.stringify(manifest, null, 2)}\n`, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, no-store",
      ...(descarrega ? { "Content-Disposition": `attachment; filename="${e.id}.procedencia.json"` } : {}),
    },
  });
}
