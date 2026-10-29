import { NextResponse } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { catalegUsuari } from "@/lib/mcp-claus";
import { PLANTILLES_PERMISOS } from "@/lib/mcp-permisos";

export const runtime = "nodejs";

// ─── GET /api/me/mcp-cataleg ──────────────────────────────────────────────────
// Àmbits i eines MCP (amb el nivell màxim que l'usuari pot donar segons els seus
// permisos de Clio), els seus municipis i les plantilles de permisos, per a la
// pàgina de creació i edició de claus.
export async function GET() {
  const perm = await checkPermission("mcp", "VIEW");
  if (!perm.ok) return perm.response;
  const u = perm.session.user;
  const cataleg = await catalegUsuari({ id: u.id, email: u.email, name: u.name ?? "", role: u.role });
  return NextResponse.json({ ...cataleg, plantilles: PLANTILLES_PERMISOS }, { headers: { "Cache-Control": "private, no-store" } });
}
