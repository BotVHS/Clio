import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { textCapitols, type Capitol } from "@/lib/altaveu/render/ass";
import { requireExport } from "@/lib/altaveu/render/exportacions";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

/** GET /api/altaveu/exportacions/[id]/capitols — text de capítols per a la descripció de YouTube («0:00 Títol»). */
export async function GET(req: NextRequest, { params }: Params): Promise<Response> {
  const r = await requireExport(params.id, "VIEW");
  if (!r.ok) return r.response;
  const caps = Array.isArray(r.exp.capitols) ? (r.exp.capitols as unknown as Capitol[]) : [];
  if (!caps.length) return errorResponse("Aquesta exportació no té capítols", "NOT_FOUND", 404);
  if (req.nextUrl.searchParams.get("format") === "json") return NextResponse.json({ capitols: caps });
  return new NextResponse(textCapitols(caps), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, max-age=0, must-revalidate" } });
}
