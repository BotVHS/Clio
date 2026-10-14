import { NextResponse, type NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { errorResponse } from "@/lib/api-utils";
import { auditAtles, cos, guarda } from "@/lib/atles-api";
import { CATALEGS, esCatalegNom } from "@/lib/atles-schemas";
import { creaElement, llegeixConfiguracio, validaCriteris } from "@/lib/atles-configuracio";
import { invalidaAtles } from "@/lib/atles-dades";
import type { AtlesCatalegResposta } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/**
 * POST /api/atles/configuracio/[cataleg] — afegeix un element a un catàleg editable
 * (tipus-organ, tipus-carrec, quadre-minim, estats-implantacio, estats-candidatura,
 * regles-alerta) o crea/actualitza un paràmetre (parametres).
 */
export async function POST(req: NextRequest, { params }: { params: { cataleg: string } }) {
  const g = await guarda(req, "atles.configuracio", "EDIT");
  if (!g.ok) return g.response;
  if (!esCatalegNom(params.cataleg)) return errorResponse("Catàleg desconegut", "NOT_FOUND", 404);
  const b = await cos(req, CATALEGS[params.cataleg].crea);
  if (!b.ok) return b.response;
  const data = b.data as Record<string, unknown>;
  if (params.cataleg === "estats-implantacio") {
    const e = validaCriteris(data.criteris);
    if (e) return errorResponse(e, "VALIDATION_ERROR", 400);
  }
  try {
    const id = await creaElement(params.cataleg, data);
    await auditAtles(g.ctx, "ATLES_CATALEG_CREATE", "AtlesCataleg", id, { cataleg: params.cataleg, clau: data.clau });
    invalidaAtles();
    return NextResponse.json({ id, configuracio: await llegeixConfiguracio() } satisfies AtlesCatalegResposta, { status: 201 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return errorResponse("Ja existeix un element amb aquesta clau", "DUPLICAT", 409);
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2003") return errorResponse("Referència a un element inexistent", "VALIDATION_ERROR", 400);
    throw e;
  }
}
