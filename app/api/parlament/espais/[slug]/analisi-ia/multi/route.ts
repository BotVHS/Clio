import { NextRequest, NextResponse } from "next/server";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { multiVigent } from "@/lib/parlament-plens-ia-server";

type Params = { params: { slug: string } };

/** Anàlisi transversal vigent i indicadors calculats per Clio (plens.veure). → MultiResponse */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "plens.veure");
  if (!perm.ok) return perm.response;
  return NextResponse.json(await multiVigent(perm.access.espai.id), { headers: { "Cache-Control": "private, no-store" } });
}
