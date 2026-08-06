import { NextRequest, NextResponse } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { revokeAllTokensForUser } from "@/lib/mcp-oauth";

// ─── DELETE /api/me/mcp-oauth-grants/[id] ─────────────────────────────────────
// Revoca un grant OAuth propi (autoservei).
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const perm = await checkPermission("mcp", "VIEW");
  if (!perm.ok) return perm.response;

  await revokeAllTokensForUser(perm.session.user.id, params.id);
  return NextResponse.json({ ok: true });
}
