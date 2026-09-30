import { NextRequest, NextResponse } from "next/server";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { carregaTauler } from "@/lib/municipi-tauler-db";

/** GET /api/municipi/[slug]/tauler — columnes, sprints, targetes vives i membres. */
export async function GET(_req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "tauler", "VIEW");
  if (!perm.ok) return perm.response;
  return NextResponse.json(await carregaTauler(perm.access.espai.id));
}
