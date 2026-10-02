import { NextResponse } from "next/server";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { multiVigent } from "@/lib/municipi-plens-ia-server";

/** Anàlisi transversal vigent (fase 2). */
export async function GET(_req: Request, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;
  return NextResponse.json(await multiVigent(perm.access.espai.id));
}
