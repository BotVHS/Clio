import { NextRequest, NextResponse } from "next/server";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { carregaTauler } from "@/lib/parlament-espai-tauler-db";

/** GET /api/parlament/espais/[slug]/tauler — columnes, sprints, targetes vives i membres. */
export async function GET(_req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireParlamentApi(params.slug, "tauler", "VIEW");
  if (!perm.ok) return perm.response;
  return NextResponse.json(await carregaTauler(perm.access.espai.id));
}
