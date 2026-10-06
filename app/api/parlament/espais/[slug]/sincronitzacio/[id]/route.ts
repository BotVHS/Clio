import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { cancellaSync, execucioSync } from "@/lib/parlament-sync";

type Params = { params: { slug: string; id: string } };

/** GET — una execució amb el registre (log) complet. */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "sincronitzacio.veure");
  if (!perm.ok) return perm.response;
  const e = await execucioSync(perm.access.espai.id, params.id.slice(0, 64));
  if (!e) return errorResponse("Execució no trobada", "NOT_FOUND", 404);
  return NextResponse.json(e);
}

/** DELETE — cancel·la una execució en curs. */
export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "sincronitzacio.cancellar");
  if (!perm.ok) return perm.response;
  const e = await execucioSync(perm.access.espai.id, params.id.slice(0, 64));
  if (!e) return errorResponse("Execució no trobada", "NOT_FOUND", 404);
  if (e.estat !== "EN_CURS") return errorResponse("L'execució ja ha acabat", "CONFLICT", 409);
  const ok = cancellaSync(e.id);
  await auditParlament(perm, req, {
    action: "PARLAMENT_SYNC_CANCEL", resource: "ParlamentSincronitzacio", resourceId: e.id,
    details: { font: e.font, enAquestProces: ok },
  });
  if (!ok) return errorResponse("L'execució no corre en aquest servidor; es tancarà sola en superar el temps màxim", "CONFLICT", 409);
  return NextResponse.json({ ok: true });
}
