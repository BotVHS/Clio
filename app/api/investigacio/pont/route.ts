/**
 * Pont local cap a datoscif (lib/investigacio/pont.ts): l'script
 * tools/investigacio/pont-datoscif.mjs, executat a l'ordinador d'un usuari, demana
 * aquí les peticions pendents (GET, long polling) i retorna les respostes (POST).
 * Autenticació: clau MCP personal (Bearer clio_mcp_...) d'un usuari amb permís
 * `investigacio` EDIT i una clau amb abast d'escriptura a Investigació.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticateMcpRequest } from "@/lib/mcp-auth";
import { hasPermission } from "@/lib/permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { reclamaPeticions, resolPeticio } from "@/lib/investigacio/pont";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function autentica(req: NextRequest) {
  const a = await authenticateMcpRequest(req);
  if (!a) return { error: NextResponse.json({ error: "Clau no vàlida" }, { status: 401 }) };
  // L'abast de la clau també ha de permetre escriure a Investigació
  if (a.permisos.ambits.investigacio !== "ESCRIPTURA") return { error: NextResponse.json({ error: "L'abast d'aquesta clau MCP no inclou escriptura a «Investigació»" }, { status: 403 }) };
  if (!(await hasPermission(a.user.id, a.user.role, "investigacio", "EDIT"))) return { error: NextResponse.json({ error: "Cal el permís «Investigació» (edició)" }, { status: 403 }) };
  return { user: a.user };
}

const connectats = new Set<string>();

export async function GET(req: NextRequest) {
  const a = await autentica(req);
  if ("error" in a) return a.error;
  if (!connectats.has(a.user.id)) {
    connectats.add(a.user.id);
    await audit({ userId: a.user.id, userEmail: a.user.email, action: "INVESTIGACIO_PONT_CONNECT", resource: "InvPont", ipAddress: getClientIp(req), userAgent: getUserAgent(req) }).catch(() => null);
  }
  const espera = Math.min(Number(req.nextUrl.searchParams.get("espera")) || 25_000, 30_000);
  const peticions = await reclamaPeticions(a.user.email, 4, espera);
  return NextResponse.json({ peticions });
}

const zResultats = z.object({
  resultats: z.array(z.union([
    z.object({ id: z.string(), status: z.number().int(), cos: z.string().max(10_000_000) }),
    z.object({ id: z.string(), error: z.string().max(1000) }),
  ])).max(20),
});

export async function POST(req: NextRequest) {
  const a = await autentica(req);
  if ("error" in a) return a.error;
  const parsed = zResultats.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Format invàlid" }, { status: 400 });
  let acceptats = 0;
  for (const r of parsed.data.resultats) if (resolPeticio(r.id, "error" in r ? { error: r.error } : { status: r.status, cos: r.cos })) acceptats++;
  return NextResponse.json({ acceptats });
}
