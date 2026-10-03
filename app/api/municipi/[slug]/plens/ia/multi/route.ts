import { NextRequest, NextResponse } from "next/server";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { multiVigent } from "@/lib/municipi-plens-ia-server";

/**
 * Anàlisi transversal (fase 2): la vigent o, amb ?propostaId=, una versió
 * anterior. Inclou els indicadors calculats per Clio en directe.
 */
export async function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;
  const propostaId = req.nextUrl.searchParams.get("propostaId")?.slice(0, 60) || null;
  return NextResponse.json(await multiVigent(perm.access.espai.id, propostaId), { headers: { "Cache-Control": "private, no-store" } });
}
