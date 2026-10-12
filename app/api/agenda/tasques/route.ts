import { NextResponse } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { currentParlamentUser } from "@/lib/parlament-espai-access";
import { tasquesAgenda } from "@/lib/agenda-personal";

export const dynamic = "force-dynamic";

/**
 * GET /api/agenda/tasques — agenda personal: les targetes que tens assignades
 * als taulers dels espais municipals, dels espais parlamentaris i del Jovent.
 */
export async function GET() {
  const perm = await checkPermission("agenda", "VIEW");
  if (!perm.ok) return perm.response;
  const user = await currentParlamentUser(perm.session);
  return NextResponse.json(await tasquesAgenda(user));
}
