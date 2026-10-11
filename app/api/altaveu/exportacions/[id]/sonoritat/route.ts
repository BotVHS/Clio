import { NextResponse } from "next/server";
import fs from "fs/promises";
import { errorResponse } from "@/lib/api-utils";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { camiInformeSonoritat } from "@/lib/altaveu/audio/sonoritat-server";
import { requireExport } from "@/lib/altaveu/render/exportacions";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

/**
 * GET /api/altaveu/exportacions/[id]/sonoritat — v3 (D3, P4): informe de
 * sonoritat de l'MP4 exportat (ebur128: integrat, LRA, pic real, màxims M/S,
 * objectiu del màster). `InformeSonoritat` de lib/altaveu/audio/loudnorm.ts;
 * els valors −∞ (silenci) arriben com a null.
 */
export async function GET(_req: Request, { params }: Params): Promise<Response> {
  const r = await requireExport(params.id, "VIEW");
  if (!r.ok) return r.response;
  if (!r.exp.path) return errorResponse("Aquesta exportació encara no té fitxer", "NOT_FOUND", 404);
  try {
    const json = await fs.readFile(resolvePhysicalPath(camiInformeSonoritat(r.exp.path)), "utf8");
    return new NextResponse(json, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, max-age=0, must-revalidate" } });
  } catch {
    return errorResponse("No hi ha informe de sonoritat d'aquesta exportació", "NOT_FOUND", 404);
  }
}
