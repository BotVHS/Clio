import { NextRequest, NextResponse } from "next/server";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { resumConeixement } from "@/lib/municipi-coneixement-server";
import { NO_STORE } from "@/lib/municipi-mocions-access";

export async function GET(_req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "coneixement", "VIEW");
  if (!perm.ok) return perm.response;
  return NextResponse.json(await resumConeixement(perm.access.espai.id), { headers: NO_STORE });
}
