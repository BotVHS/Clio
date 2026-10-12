import { NextResponse } from "next/server";
import { requireJoventTaulerApi } from "@/lib/jovent-tauler-access";
import { carregaTauler } from "@/lib/jovent-tauler-db";

/** GET /api/jovent/tauler — columnes, sprints, targetes vives i membres. */
export async function GET() {
  const perm = await requireJoventTaulerApi("veure");
  if (!perm.ok) return perm.response;
  return NextResponse.json(await carregaTauler());
}
