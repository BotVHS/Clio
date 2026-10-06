import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";

type Params = { params: { slug: string; id: string } };

/** DELETE — elimina una cerca desada pròpia. */
export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "cerca.veure");
  if (!perm.ok) return perm.response;
  const r = await prisma.parlamentCercaDesada.deleteMany({
    where: { id: params.id.slice(0, 64), espaiId: perm.access.espai.id, userId: perm.session.user.id },
  });
  if (!r.count) return errorResponse("Cerca desada no trobada", "NOT_FOUND", 404);
  await auditParlament(perm, req, { action: "PARLAMENT_CERCA_DESADA_DELETE", resource: "ParlamentCercaDesada", resourceId: params.id.slice(0, 64) });
  return NextResponse.json({ ok: true });
}
