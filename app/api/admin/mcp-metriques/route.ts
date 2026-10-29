import { NextRequest, NextResponse } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { llegirMetriques } from "@/lib/mcp-metriques";
import { CATALEG_EINES } from "@/lib/mcp-cataleg";

// ─── GET /api/admin/mcp-metriques?dies=7 ──────────────────────────────────────
// Crides, errors per codi i latència de cada eina MCP (lib/mcp-metriques.ts).
export async function GET(req: NextRequest) {
  const perm = await checkPermission("admin.mcp", "VIEW");
  if (!perm.ok) return perm.response;
  const dies = Number(req.nextUrl.searchParams.get("dies") ?? "7") || 7;
  const m = await llegirMetriques(dies);
  return NextResponse.json(
    { ...m, eines: m.eines.map((e) => ({ ...e, ambit: CATALEG_EINES[e.eina]?.ambit ?? null, acces: CATALEG_EINES[e.eina]?.acces ?? null })) },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
