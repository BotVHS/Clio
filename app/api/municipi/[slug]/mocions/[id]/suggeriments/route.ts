import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { suggeriments } from "@/lib/municipi-mocions-server";
import { NO_STORE, accesMocioSessio } from "@/lib/municipi-mocions-access";

export async function GET(_req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "VIEW");
  if (!perm.ok) return perm.response;
  const r = await suggeriments(perm.access.espai.id, params.id, await accesMocioSessio(perm.session, perm.access));
  if (!r) return errorResponse("No trobat", "NOT_FOUND", 404);
  return NextResponse.json(r, { headers: NO_STORE });
}
