import { NextRequest, NextResponse } from "next/server";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { carregaComissions } from "@/lib/parlament-sessions-server";

type Params = { params: { slug: string } };

/** GET /api/parlament/espais/[slug]/comissions — comissions i òrgans amb composició, membres propis i sessions. */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, [["comissions", "VIEW"], ["agenda", "VIEW"]]);
  if (!perm.ok) return perm.response;
  return NextResponse.json(await carregaComissions(perm.access.espai, { legislatura: req.nextUrl.searchParams.get("legislatura") }));
}
