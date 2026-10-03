import { NextRequest, NextResponse } from "next/server";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { cercaAcords } from "@/lib/municipi-juntes-server";

/** GET ?q=&limit= → { hits: AcordHit[] } (cerca híbrida als acords de la JGL) */
export async function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "juntes", "VIEW");
  if (!perm.ok) return perm.response;
  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 300);
  const limit = parseInt(req.nextUrl.searchParams.get("limit") ?? "30", 10) || 30;
  const hits = await cercaAcords(perm.access.espai.id, q, { limit });
  return NextResponse.json({ hits }, { headers: { "Cache-Control": "private, no-store" } });
}
