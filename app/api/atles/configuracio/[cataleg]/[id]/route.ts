import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { auditAtles, cos, guarda, noTrobat } from "@/lib/atles-api";
import { CATALEGS, esCatalegNom } from "@/lib/atles-schemas";
import { actualitzaElement, eliminaElement, llegeixConfiguracio, validaCriteris } from "@/lib/atles-configuracio";
import { invalidaAtles } from "@/lib/atles-dades";
import type { AtlesCatalegEliminat, AtlesCatalegResposta } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/** PATCH /api/atles/configuracio/[cataleg]/[id] — modifica un element (la clau no canvia). Per als paràmetres, [id] és la clau. */
export async function PATCH(req: NextRequest, { params }: { params: { cataleg: string; id: string } }) {
  const g = await guarda(req, "atles.configuracio", "EDIT");
  if (!g.ok) return g.response;
  if (!esCatalegNom(params.cataleg)) return errorResponse("Catàleg desconegut", "NOT_FOUND", 404);
  const id = decodeURIComponent(params.id);
  const b = await cos(req, CATALEGS[params.cataleg].patch);
  if (!b.ok) return b.response;
  const data = b.data as Record<string, unknown>;
  if (params.cataleg === "estats-implantacio") {
    const e = validaCriteris(data.criteris);
    if (e) return errorResponse(e, "VALIDATION_ERROR", 400);
  }
  if (!(await actualitzaElement(params.cataleg, id, data))) return noTrobat("Element del catàleg");
  await auditAtles(g.ctx, "ATLES_CATALEG_UPDATE", "AtlesCataleg", id, { cataleg: params.cataleg, camps: Object.keys(data) });
  invalidaAtles();
  return NextResponse.json({ id, configuracio: await llegeixConfiguracio() } satisfies AtlesCatalegResposta);
}

/** DELETE /api/atles/configuracio/[cataleg]/[id] — esborra; si és del sistema o està en ús, el desactiva. */
export async function DELETE(req: NextRequest, { params }: { params: { cataleg: string; id: string } }) {
  const g = await guarda(req, "atles.configuracio", "EDIT");
  if (!g.ok) return g.response;
  if (!esCatalegNom(params.cataleg)) return errorResponse("Catàleg desconegut", "NOT_FOUND", 404);
  const id = decodeURIComponent(params.id);
  const r = await eliminaElement(params.cataleg, id);
  if (!r) return noTrobat("Element del catàleg");
  await auditAtles(g.ctx, "ATLES_CATALEG_DELETE", "AtlesCataleg", id, { cataleg: params.cataleg, resultat: r });
  invalidaAtles();
  return NextResponse.json({ resultat: r, configuracio: await llegeixConfiguracio() } satisfies AtlesCatalegEliminat);
}
